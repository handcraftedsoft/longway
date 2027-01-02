// Comprehensive Phase 1 GPU profiler for the Endless Road GPU-driven experiment.
// Measures:
//  1) Clean un-instrumented GPU/CPU timing at 1920x1080 Native High
//  2) Per-pass WebGPU timestamp queries (all compute & render passes, cascades, views, post)
//  3) Exact direct + indirect draw calls, triangles, instance counts, pipeline switches & unique pipelines
//  4) Sub-pass category isolation inside the 1920x1080 Main Scene Pass (terrain, massif, district layers,
//     vegetation/grass, instanced props, water, sky, car/cabin)
//  5) Overdraw / HSR analysis (opaque vs alpha-discard vs blended triangle/draw breakdown + depth-prepass probe)
//
// Usage:
//   URL_BASE=http://127.0.0.1:4321/ node tools/gpu-exp-profile.mjs [output-json]
import {chromium} from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4321/'
const OUT_JSON=process.argv[2]||process.env.OUT_JSON||'.cache/bench/gpu-exp-profile-baseline.json'
const FRAMES=+(process.env.FRAMES||36)
const ISO_FRAMES=+(process.env.ISO_FRAMES||8)
const FILTER=process.env.ONLY?new Set(process.env.ONLY.split(',')):null

const SCENARIOS=[
  {id:'harbour-driver',   name:'Harbour (735-760 m) — Driver',       query:'car=targa&color=1&branch=harbour&u=735&view=2&quality=high&intro=0&rolling'},
  {id:'harbour-chase',    name:'Harbour (735-760 m) — Chase',        query:'car=targa&color=1&branch=harbour&u=735&view=1&quality=high&intro=0&rolling'},
  {id:'porto-driver',     name:'Porto Lario Quay (475 m) — Driver',  query:'car=targa&color=1&branch=harbour&u=475&view=2&quality=high&intro=0&rolling'},
  {id:'porto-chase',      name:'Porto Lario Quay (475 m) — Chase',   query:'car=targa&color=1&branch=harbour&u=475&view=1&quality=high&intro=0&rolling'},
  {id:'forest-driver',    name:'Silver Forest (16600 m) — Driver',   query:'car=targa&color=1&s=16600&view=2&quality=high&intro=0&rolling'},
  {id:'forest-chase',     name:'Silver Forest (16600 m) — Chase',    query:'car=targa&color=1&s=16600&view=1&quality=high&intro=0&rolling'},
  {id:'pass-driver',      name:'Passo delle Torri (1150 m) — Driver',query:'car=targa&color=1&branch=pass&u=1150&view=2&quality=high&intro=0&rolling'},
  {id:'pass-chase',       name:'Passo delle Torri (1150 m) — Chase', query:'car=targa&color=1&branch=pass&u=1150&view=1&quality=high&intro=0&rolling'},
].filter(s=>!FILTER||FILTER.has(s.id))

function quantile(arr,q){
  if(!arr.length)return 0
  const s=[...arr].sort((a,b)=>a-b)
  return s[Math.min(s.length-1,Math.floor(q*(s.length-1)))]
}
function mean(arr){return arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:0}

const browser=await chromium.launch({channel:'chrome',args:[
  '--mute-audio','--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding'
]})

const report={
  timestamp:new Date().toISOString(),
  url:URL_BASE,
  frames:FRAMES,
  isoFrames:ISO_FRAMES,
  scenarios:{}
}

try{
  for(const sc of SCENARIOS){
    console.log(`\n=== Profiling ${sc.id}: ${sc.name} ===`)
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
    page.setDefaultTimeout(120000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})

    await page.addInitScript(()=>{
      const texSize=new WeakMap()
      const origCreateTex=GPUDevice.prototype.createTexture
      GPUDevice.prototype.createTexture=function(d){
        const t=origCreateTex.call(this,d)
        const w=Array.isArray(d.size)?d.size[0]:d.size.width
        const h=Array.isArray(d.size)?d.size[1]:d.size.height
        const s=`${w}x${h}`
        texSize.set(t,{w,h,size:s,label:d.label||'',fmt:d.format})
        const origView=t.createView.bind(t)
        t.createView=function(vd){
          const v=origView(vd)
          texSize.set(v,{w,h,size:s,label:vd?.label||d.label||'',fmt:d.format,mip:vd?.baseMipLevel||0,layer:vd?.baseArrayLayer||0})
          return v
        }
        return t
      }
      window.__gpuProf={
        active:false,tsOn:false,current:null,stage:'',device:null,
        querySet:null,resolveBuf:null,readBuf:null,maxPasses:256,texSize,
        pipelinesCreated:[],uniqueRenderPipes:new Set(),uniqueComputePipes:new Set(),
        pipeMeta:new WeakMap()
      }
      const origReq=GPUAdapter.prototype.requestDevice
      GPUAdapter.prototype.requestDevice=async function(desc){
        const d=desc?{...desc}:{}
        const feats=new Set(d.requiredFeatures||[])
        if(this.features.has('timestamp-query'))feats.add('timestamp-query')
        d.requiredFeatures=[...feats]
        const dev=await origReq.call(this,d)
        window.__gpuProf.device=dev
        if(dev.features.has('timestamp-query')){
          const maxSlots=window.__gpuProf.maxPasses*2
          window.__gpuProf.querySet=dev.createQuerySet({type:'timestamp',count:maxSlots})
          window.__gpuProf.resolveBuf=dev.createBuffer({size:maxSlots*8,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC})
          window.__gpuProf.readBuf=dev.createBuffer({size:maxSlots*8,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
        }
        for(const method of ['createRenderPipeline','createRenderPipelineAsync','createComputePipeline','createComputePipelineAsync']){
          const orig=dev[method].bind(dev)
          dev[method]=function(pd){
            const t0=performance.now()
            const res=orig(pd)
            const isRender=method.includes('Render')
            const isAsync=method.endsWith('Async')
            const rec={method,isAsync,isRender,label:pd?.label||'',t0,ms:0}
            window.__gpuProf.pipelinesCreated.push(rec)
            const recordPipe=p=>{
              if(p){
                if(isRender)window.__gpuProf.uniqueRenderPipes.add(p)
                else window.__gpuProf.uniqueComputePipes.add(p)
                window.__gpuProf.pipeMeta.set(p,{label:pd?.label||'',targets:pd?.fragment?.targets?.length||0,blend:!!pd?.fragment?.targets?.[0]?.blend})
              }
            }
            if(res?.then){
              res.then(p=>{rec.ms=performance.now()-t0;recordPipe(p)},()=>{rec.failed=true})
            }else{
              rec.ms=performance.now()-t0
              recordPipe(res)
            }
            return res
          }
        }
        const origBeginRender=GPUCommandEncoder.prototype.beginRenderPass
        const origBeginCompute=GPUCommandEncoder.prototype.beginComputePass
        function wrapRender(pass,rec){
          let lastPipe=null,lastLabel=''
          const wrap=(name,fn)=>{const o=pass[name];if(!o)return;pass[name]=function(...args){fn(...args);return o.apply(this,args)}}
          wrap('setPipeline',p=>{
            const l=p?.label||'unnamed'
            rec.usedPipes.add(p)
            if(p!==lastPipe){rec.pipeSwitches++;lastPipe=p;lastLabel=l}
          })
          const add=(vc,ic,ind)=>{
            rec.draws++;rec.verts+=vc*ic;if(ind)rec.indirect++
            let st=rec.byPipe[lastLabel];if(!st)st=rec.byPipe[lastLabel]={draws:0,ind:0,verts:0}
            st.draws++;st.verts+=vc*ic;if(ind)st.ind++
          }
          wrap('draw',(vc,ic=1)=>add(vc,ic,false))
          wrap('drawIndexed',(ic,inst=1)=>add(ic,inst,false))
          wrap('drawIndirect',()=>add(0,0,true))
          wrap('drawIndexedIndirect',()=>add(0,0,true))
          wrap('executeBundles',b=>{rec.bundles+=b.length})
          return pass
        }
        function wrapCompute(pass,rec){
          let lastPipe=null
          const oPipe=pass.setPipeline
          pass.setPipeline=function(p){
            rec.usedPipes.add(p)
            if(p!==lastPipe){rec.pipeSwitches++;lastPipe=p}
            return oPipe.call(this,p)
          }
          const oDisp=pass.dispatchWorkgroups
          pass.dispatchWorkgroups=function(x,y=1,z=1){rec.dispatches++;rec.groups+=x*y*z;return oDisp.call(this,x,y,z)}
          return pass
        }
        GPUCommandEncoder.prototype.beginRenderPass=function(desc){
          const prof=window.__gpuProf
          if(!prof.active||!prof.current||prof.current.passes.length>=prof.maxPasses)return origBeginRender.call(this,desc)
          const idx=prof.current.passes.length
          const c0=desc.colorAttachments?.[0]?.view
          const d0=desc.depthStencilAttachment?.view
          const info=texSize.get(c0)||texSize.get(d0)||{w:0,h:0,size:'?',label:'',fmt:''}
          const att=desc.colorAttachments?.length||0
          const hasDepth=!!desc.depthStencilAttachment
          const baseLabel=desc.label||this.label||`render(${info.size} c=${att} d=${hasDepth?1:0} ${info.label})`
          const stage=prof.stage||'frame'
          const label=`${stage} :: ${baseLabel} [${info.size} c=${att} d=${hasDepth?1:0}]`
          const rec={kind:'render',stage,baseLabel,label,size:info.size,att,hasDepth,idx,draws:0,indirect:0,bundles:0,verts:0,pipeSwitches:0,usedPipes:new Set(),byPipe:{},dispatches:0,groups:0}
          prof.current.passes.push(rec)
          let d2=desc
          if(prof.tsOn&&prof.querySet&&!desc.timestampWrites){
            d2={...desc,timestampWrites:{querySet:prof.querySet,beginningOfPassWriteIndex:idx*2,endOfPassWriteIndex:idx*2+1}}
          }
          return wrapRender(origBeginRender.call(this,d2),rec)
        }
        GPUCommandEncoder.prototype.beginComputePass=function(desc){
          const prof=window.__gpuProf
          if(!prof.active||!prof.current||prof.current.passes.length>=prof.maxPasses)return origBeginCompute.call(this,desc)
          const idx=prof.current.passes.length
          const baseLabel=desc?.label||this.label||'compute'
          const stage=prof.stage||'frame'
          const label=`${stage} :: ${baseLabel}`
          const rec={kind:'compute',stage,baseLabel,label,idx,draws:0,indirect:0,bundles:0,verts:0,pipeSwitches:0,usedPipes:new Set(),byPipe:{},dispatches:0,groups:0}
          prof.current.passes.push(rec)
          let d2=desc?{...desc}:{}
          if(prof.tsOn&&prof.querySet&&!d2.timestampWrites){
            d2.timestampWrites={querySet:prof.querySet,beginningOfPassWriteIndex:idx*2,endOfPassWriteIndex:idx*2+1}
          }else if(d2.timestampWrites){rec.skippedTs=true}
          return wrapCompute(origBeginCompute.call(this,d2),rec)
        }
        return dev
      }
    })

    await page.goto(URL_BASE+'?'+sc.query+'&paused',{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started&&!document.querySelector('#loader')&&window.endlessRoad.settled,null,{timeout:90000})

    const data=await page.evaluate(async({frames,isoFrames})=>{
      const prof=window.__gpuProf
      const {rt,drive,director}=window.longway
      const {world}=rt
      const {scene,renderer}=world
      const dev=prof.device
      rt.scale(1)

      // Instrument high-level stage names so every pass is cleanly tagged
      const stageHooks=[
        [world,'update','update'],
        [world.sun,'render','sun'],
        [world.volume,'update','lightgrid'],
        [world,'reflect','probe'],
        [world.auto.dash,'reflect','mirrors'],
        [world.reflection,'draw','water-refl'],
        [rt.temporal,'draw','main-post'],
      ]
      for(const [obj,m,name] of stageHooks){
        const orig=obj[m]
        obj[m]=function(...args){
          const prev=prof.stage;prof.stage=name
          try{return orig.apply(this,args)}
          finally{prof.stage=prev}
        }
      }
      // Also tag develop.show (final tonemap/optics/CAS/grain)
      const origShow=rt.temporal.stock.show
      rt.temporal.stock.show=function(...args){
        const prev=prof.stage;prof.stage='develop'
        try{return origShow.apply(this,args)}
        finally{prof.stage=prev}
      }
      // Tag sky cumulus update inside world.light
      const origLightUpdate=world.light.update
      world.light.update=function(...args){
        const prev=prof.stage;prof.stage='sky-clouds'
        try{return origLightUpdate.apply(this,args)}
        finally{prof.stage=prev}
      }
      // Tag pavement cache update
      const origPave=world.pavementCache.update
      world.pavementCache.update=function(...args){
        const prev=prof.stage;prof.stage='pavement'
        try{return origPave.apply(this,args)}
        finally{prof.stage=prev}
      }

      // Reset position cleanly before measuring
      const startS=drive.state.s,startBranch=drive.state.branch,startU=drive.state.u
      function resetPose(){
        if(!drive.state.assistance)drive.pilot(true)
        if(startBranch)drive.place(startBranch,startU)
        else drive.seek(startS)
        drive.state.speed=Math.max(drive.state.speed||0,12)
      }

      // 1) Clean un-instrumented GPU & CPU rolling pass
      resetPose()
      const cleanGpu=[],cleanCpu=[],cleanDraws=[],cleanU=[],cleanS=[]
      const pipesBeforeDrive=prof.pipelinesCreated.length
      for(let f=0;f<frames+8;f++){
        drive.tick(1/24,{})
        const v=drive.state
        const {shot}=director.frame(v,1/24,1920/1080)
        const res=await rt.render(v,shot,1/24,f===0,f===0,1,0)
        if(f>=8){
          cleanGpu.push(res.gpu)
          cleanCpu.push(res.cpu)
          cleanDraws.push(rt.profile.draws)
          cleanU.push(v.u??0)
          cleanS.push(v.s)
        }
      }
      const pipesDuringCleanDrive=prof.pipelinesCreated.slice(pipesBeforeDrive)

      // 2) Per-pass timestamped rolling pass + indirect geometry readback on middle frame
      resetPose()
      // Warmup 8 frames first
      for(let f=0;f<8;f++){
        drive.tick(1/24,{})
        const v=drive.state
        const {shot}=director.frame(v,1/24,1920/1080)
        await rt.render(v,shot,1/24,f===0,f===0,1,0)
      }

      // Hook indirect + direct triangle counts on frame 12 (representative moving frame)
      const indRead=dev.createBuffer({size:262144,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
      let geomCapture=null,geomOffset=0
      const origAfter=scene.onAfterRender
      const origInfoUpdate=renderer.info.update
      let currentDirect={}
      renderer.info.update=function(obj,n,repeat){
        if(geomCapture&&n>0){
          const mat=obj.material
          const alpha=!!(mat?.alphaTest>0||mat?.maskNode)
          const blend=!!mat?.transparent||(mat?.blending&&mat.blending!==1)
          const label=(obj.geometry?.userData?.lod?'ground':obj.name||mat?.name||mat?.type||'mesh')
          let e=currentDirect[label]
          if(!e)e=currentDirect[label]={draws:0,tris:0,alpha,blend,mat:mat?.name||mat?.type||''}
          e.draws++
          e.tris+=n*repeat/3
        }
        return origInfoUpdate.call(this,obj,n,repeat)
      }
      scene.onAfterRender=function(r,sc2,cam){
        origAfter?.call(sc2,r,sc2,cam)
        if(!geomCapture)return
        const target=r.getRenderTarget()
        const view=target?.isCubeRenderTarget?'probe':target?.width===619?'rear-mirror':target?.width===220?'wing-mirror':target?.isPlanar?'water-refl':'main'
        const enc=dev.createCommandEncoder({label:'prof-indirect-copy'})
        const list=[]
        scene.traverseVisible(o=>{
          if(!o.isMesh||!o.geometry?.indirect)return
          const arg=renderer.backend.get(o.geometry.indirect)?.buffer
          if(!arg||geomOffset+20>262144)return
          const shape=world.props.active.find(v=>v.levels.some(l=>l.mesh===o))
          const mat=o.material
          const alpha=!!(mat?.alphaTest>0||mat?.maskNode)
          const blend=!!mat?.transparent
          const label=o.name||mat?.name||Object.keys(o.geometry.attributes).join('/')
          enc.copyBufferToBuffer(arg,0,indRead,geomOffset,20)
          list.push({offset:geomOffset,label,total:shape?.count?.[0]||0,alpha,blend,mat:mat?.name||mat?.type||''})
          geomOffset+=20
        })
        dev.queue.submit([enc.finish()])
        geomCapture.push({view,list,direct:currentDirect})
        currentDirect={}
      }

      const collected=[]
      let geomSnapshot=null
      for(let f=0;f<frames;f++){
        drive.tick(1/24,{})
        const v=drive.state
        const {shot}=director.frame(v,1/24,1920/1080)
        const rec={passes:[]}
        prof.current=rec;prof.active=true;prof.tsOn=true
        if(f===Math.floor(frames/2)){geomCapture=[];geomOffset=0;currentDirect={}}
        const res=await rt.render(v,shot,1/24,false,false,1,0)
        prof.active=false;prof.tsOn=false;prof.current=null
        if(geomCapture){
          await indRead.mapAsync(GPUMapMode.READ,0,Math.max(20,geomOffset))
          const u32=new Uint32Array(indRead.getMappedRange(0,Math.max(20,geomOffset)))
          geomSnapshot=geomCapture.map(viewRec=>({
            view:viewRec.view,
            direct:viewRec.direct,
            indirect:viewRec.list.map(it=>({
              label:it.label,mat:it.mat,alpha:it.alpha,blend:it.blend,
              totalSource:it.total,
              indexCount:u32[it.offset/4],
              instanceCount:u32[it.offset/4+1],
              tris:(u32[it.offset/4]/3)*u32[it.offset/4+1]
            }))
          }))
          indRead.unmap()
          geomCapture=null
        }
        const count=rec.passes.length
        if(prof.querySet&&count>0){
          const enc=dev.createCommandEncoder({label:'prof-resolve'})
          enc.resolveQuerySet(prof.querySet,0,count*2,prof.resolveBuf,0)
          enc.copyBufferToBuffer(prof.resolveBuf,0,prof.readBuf,0,count*2*8)
          dev.queue.submit([enc.finish()])
          await prof.readBuf.mapAsync(GPUMapMode.READ,0,count*2*8)
          const raw=new BigUint64Array(prof.readBuf.getMappedRange(0,count*2*8))
          for(let i=0;i<count;i++){
            const p=rec.passes[i]
            const a=raw[i*2],b=raw[i*2+1]
            p.gpuMs=(!p.skippedTs&&b>a)?Number(b-a)*1e-6:0
            p.uniquePipes=p.usedPipes.size
            delete p.usedPipes
          }
          prof.readBuf.unmap()
        }
        const sumPassesMs=rec.passes.reduce((s,p)=>s+(p.gpuMs||0),0)
        collected.push({totalGpu:res.gpu,sumPassesMs,bubbleMs:+(res.gpu-sumPassesMs).toFixed(3),cpu:res.cpu,water:rt.profile.water,probe:rt.profile.probe,deferSun:rt.profile.deferSun,passes:rec.passes})
      }
      scene.onAfterRender=origAfter
      renderer.info.update=origInfoUpdate
      indRead.destroy()

      // 3) Sub-pass category isolation inside the 1920x1080 Main Scene Pass!
      // Freeze at midpoint pose and measure ONLY the main-post :: [1920x1080 c=2 d=1] render pass
      // while hiding one category at a time.
      const midS=cleanS[Math.floor(cleanS.length/2)],midU=cleanU[Math.floor(cleanU.length/2)]
      if(startBranch)drive.place(startBranch,midU)
      else drive.seek(midS)
      drive.state.speed=0
      const vMid=drive.state
      const {shot:shotMid}=director.frame(vMid,0,1920/1080)

      // Classify every mesh in scene into clean categories
      const categories={
        terrain_ground:[],
        terrain_road:[],
        massif_peaks:[],
        district_opaque:[],
        district_canopy:[],
        district_trim_shrubs:[],
        district_glazing_boats:[],
        vegetation_grass_cards:[],
        vegetation_impostors:[],
        props_trees:[],
        props_rocks_other:[],
        water:[],
        sky_dome:[],
        car_cabin:[],
        other:[]
      }
      const districtMeshes=new Set()
      const groundMeshes=new Set()
      const roadMeshes=new Set()
      for(const tile of world.corridor.values()){
        if(tile.ground)groundMeshes.add(tile.ground)
        if(tile.road)roadMeshes.add(tile.road)
        if(tile.slip)roadMeshes.add(tile.slip)
        for(const d of tile.district||[])districtMeshes.add(d)
      }
      const propMeshes=new Map()
      for(const pool of world.props.active){
        for(const lvl of pool.levels)propMeshes.set(lvl.mesh,pool.shape.name||'')
      }
      const massifSet=new Set(world.peaks.parts||[])
      const waterSet=new Set(world.reflection.group.children||[])
      const carSet=new Set()
      world.auto.car.traverse(o=>{if(o.isMesh)carSet.add(o)})

      scene.traverse(o=>{
        if(!o.isMesh)return
        if(carSet.has(o))categories.car_cabin.push(o)
        else if(groundMeshes.has(o))categories.terrain_ground.push(o)
        else if(roadMeshes.has(o))categories.terrain_road.push(o)
        else if(massifSet.has(o))categories.massif_peaks.push(o)
        else if(waterSet.has(o))categories.water.push(o)
        else if(districtMeshes.has(o)){
          const layer=o.userData.layer
          if(layer==='canopy')categories.district_canopy.push(o)
          else if(layer==='trim'||layer==='shrubs')categories.district_trim_shrubs.push(o)
          else if(layer==='glazing'||layer==='watercraft')categories.district_glazing_boats.push(o)
          else categories.district_opaque.push(o)
        }else if(propMeshes.has(o)){
          const n=propMeshes.get(o)
          if(n.startsWith('pine')||n==='scrub'||n.includes('tree'))categories.props_trees.push(o)
          else categories.props_rocks_other.push(o)
        }else if(o.geometry?.type==='SphereGeometry'&&o.renderOrder===3){
          categories.sky_dome.push(o)
        }else if(o.renderOrder===6||o.renderOrder===7||o.renderOrder===9){
          const nm=o.material?.name||o.name||''
          if(nm.includes('impostor')||nm.includes('Lario / octahedral')||nm.includes('Woodland / octahedral'))
            categories.vegetation_impostors.push(o)
          else categories.vegetation_grass_cards.push(o)
        }else{
          categories.other.push(o)
        }
      })

      async function measureMainPass(hideList=[]){
        const saved=hideList.map(m=>[m,m.visible])
        // Temporarily override onBeforeRender? No, let onBeforeRender run then hide before renderer.render in main pass
        const origRender=renderer.render
        renderer.render=function(sc2,cam2,...rest){
          const t=renderer.getRenderTarget()
          const isMain=t===rt.temporal.image
          if(isMain)for(const m of hideList)m.visible=false
          try{return origRender.call(this,sc2,cam2,...rest)}
          finally{if(isMain)for(const [m,v] of saved)m.visible=v}
        }
        const times=[]
        try{
          // 2 warmup frames + isoFrames measured
          for(let f=0;f<isoFrames+2;f++){
            const rec={passes:[]}
            prof.current=rec;prof.active=true;prof.tsOn=true
            await rt.render(vMid,shotMid,1/24,false,false,1,0)
            prof.active=false;prof.tsOn=false;prof.current=null
            const count=rec.passes.length
            if(prof.querySet&&count>0){
              const enc=dev.createCommandEncoder({label:'iso-resolve'})
              enc.resolveQuerySet(prof.querySet,0,count*2,prof.resolveBuf,0)
              enc.copyBufferToBuffer(prof.resolveBuf,0,prof.readBuf,0,count*2*8)
              dev.queue.submit([enc.finish()])
              await prof.readBuf.mapAsync(GPUMapMode.READ,0,count*2*8)
              const raw=new BigUint64Array(prof.readBuf.getMappedRange(0,count*2*8))
              let mainMs=0
              for(let i=0;i<count;i++){
                const p=rec.passes[i]
                if(p.kind==='render'&&p.stage==='main-post'&&p.size==='1920x1080'&&p.att===2){
                  const a=raw[i*2],b=raw[i*2+1]
                  if(b>a)mainMs+=Number(b-a)*1e-6
                }
              }
              prof.readBuf.unmap()
              if(f>=2)times.push(mainMs)
            }
          }
        }finally{
          renderer.render=origRender
          for(const [m,v] of saved)m.visible=v
        }
        times.sort((a,b)=>a-b)
        return {median:times[Math.floor(times.length/2)]||0,avg:times.reduce((a,b)=>a+b,0)/(times.length||1),samples:times}
      }

      const baseMain=await measureMainPass([])
      const isolation={baseMain,categories:{}}
      for(const [cat,list] of Object.entries(categories)){
        if(!list.length)continue
        const without=await measureMainPass(list)
        isolation.categories[cat]={
          meshCount:list.length,
          withoutMs:without.median,
          deltaMs:+(baseMain.median-without.median).toFixed(3)
        }
      }
      // Also measure hiding ALL alpha-tested/discard categories together to gauge TBDR HSR/overdraw impact!
      const alphaCats=[...categories.district_canopy,...categories.district_trim_shrubs,...categories.vegetation_impostors,...categories.vegetation_grass_cards,...categories.props_trees]
      const withoutAllFoliage=await measureMainPass(alphaCats)
      isolation.allFoliageAlphaDeltaMs=+(baseMain.median-withoutAllFoliage.median).toFixed(3)

      const vram=renderer.info.memory
      return {
        startS,startU,endS:cleanS.at(-1),endU:cleanU.at(-1),
        cleanGpu,cleanCpu,cleanDraws,
        pipesDuringCleanDrive,
        totalUniqueRenderPipes:prof.uniqueRenderPipes.size,
        totalUniqueComputePipes:prof.uniqueComputePipes.size,
        collected,geomSnapshot,isolation,vram
      }
    },{frames:FRAMES,isoFrames:ISO_FRAMES})

    // Aggregate pass metrics
    const agg=new Map()
    const n=data.collected.length
    for(const f of data.collected){
      for(const p of f.passes){
        const key=`${p.kind}:${p.label}`
        let a=agg.get(key)
        if(!a){a={key,kind:p.kind,stage:p.stage,baseLabel:p.baseLabel,size:p.size||'',calls:0,gpuMsSum:0,gpuSamples:[],draws:0,ind:0,pipes:0,uniquePipesMax:0,verts:0,dispatches:0};agg.set(key,a)}
        a.calls++
        a.gpuMsSum+=p.gpuMs||0
        a.gpuSamples.push(p.gpuMs||0)
        a.draws+=p.draws
        a.ind+=p.indirect
        a.pipes+=p.pipeSwitches
        a.uniquePipesMax=Math.max(a.uniquePipesMax,p.uniquePipes||0)
        a.verts+=p.verts
        a.dispatches+=p.dispatches
      }
    }
    const passesSummary=[...agg.values()].map(a=>({
      pass:a.key,kind:a.kind,stage:a.stage,size:a.size,
      callsPerFrame:+(a.calls/n).toFixed(2),
      avgMsPerFrame:+(a.gpuMsSum/n).toFixed(3),
      avgMsWhenCalled:+(a.gpuMsSum/a.calls).toFixed(3),
      p95MsWhenCalled:+quantile(a.gpuSamples,0.95).toFixed(3),
      maxMs:+Math.max(...a.gpuSamples).toFixed(3),
      drawsPerFrame:+(a.draws/n).toFixed(1),
      indDrawsPerFrame:+(a.ind/n).toFixed(1),
      pipeSwitchesPerFrame:+(a.pipes/n).toFixed(1),
      uniquePipes:a.uniquePipesMax,
      directKTrisPerFrame:+(a.verts/n/3000).toFixed(1),
      dispatchesPerFrame:+(a.dispatches/n).toFixed(1)
    })).sort((a,b)=>b.avgMsPerFrame-a.avgMsPerFrame)

    const totalPassMsAvg=+mean(data.collected.map(f=>f.sumPassesMs||0)).toFixed(2)
    const bubbleMsAvg=+mean(data.collected.map(f=>f.bubbleMs||0)).toFixed(2)
    const mainGeom=data.geomSnapshot?.find(g=>g.view==='main')
    let mainOpaqueTris=0,mainAlphaTris=0,mainBlendTris=0,mainTotalInst=0,mainIndDraws=0,mainDirDraws=0
    if(mainGeom){
      for(const d of Object.values(mainGeom.direct||{})){
        mainDirDraws+=d.draws
        if(d.blend)mainBlendTris+=d.tris
        else if(d.alpha)mainAlphaTris+=d.tris
        else mainOpaqueTris+=d.tris
      }
      for(const ind of mainGeom.indirect||[]){
        if(ind.tris>0||ind.instanceCount>0)mainIndDraws++
        mainTotalInst+=ind.instanceCount
        if(ind.blend)mainBlendTris+=ind.tris
        else if(ind.alpha)mainAlphaTris+=ind.tris
        else mainOpaqueTris+=ind.tris
      }
    }
    const isoCats=Object.values(data.isolation?.categories||{})
    const positiveDeltaSum=isoCats.reduce((s,c)=>s+Math.max(0,c.deltaMs),0)
    const negativeDeltaSum=isoCats.reduce((s,c)=>s+Math.min(0,c.deltaMs),0)
    const summary={
      id:sc.id,name:sc.name,query:sc.query,errors,
      span:{startS:data.startS,endS:data.endS,startU:data.startU,endU:data.endU},
      clean:{
        gpuAvg:+mean(data.cleanGpu).toFixed(2),
        gpuP50:+quantile(data.cleanGpu,0.5).toFixed(2),
        gpuP95:+quantile(data.cleanGpu,0.95).toFixed(2),
        gpuMax:+Math.max(...data.cleanGpu).toFixed(2),
        passSumAvg:totalPassMsAvg,
        gpuBubbleAvg:bubbleMsAvg,
        cpuAvg:+mean(data.cleanCpu).toFixed(2),
        cpuP50:+quantile(data.cleanCpu,0.5).toFixed(2),
        cpuP95:+quantile(data.cleanCpu,0.95).toFixed(2),
        drawsAvg:+mean(data.cleanDraws).toFixed(1),
        estFpsFromGpuP95:+(1000/Math.max(1,quantile(data.cleanGpu,0.95))).toFixed(1)
      },
      mainGeometryStats:{
        directDraws:mainDirDraws,
        activeIndirectDraws:mainIndDraws,
        totalInstances:mainTotalInst,
        opaqueKTris:+(mainOpaqueTris/1000).toFixed(1),
        alphaDiscardKTris:+(mainAlphaTris/1000).toFixed(1),
        blendedKTris:+(mainBlendTris/1000).toFixed(1),
        totalKTris:+((mainOpaqueTris+mainAlphaTris+mainBlendTris)/1000).toFixed(1),
        alphaTriSharePct:+((mainAlphaTris*100)/Math.max(1,mainOpaqueTris+mainAlphaTris+mainBlendTris)).toFixed(1),
        hsrOcclusionSavingsMs:+(-negativeDeltaSum).toFixed(2),
        isolatedPositiveSumMs:+positiveDeltaSum.toFixed(2),
        allFoliageAlphaDeltaMs:data.isolation?.allFoliageAlphaDeltaMs||0
      },
      pipelines:{
        totalUniqueRender:data.totalUniqueRenderPipes,
        totalUniqueCompute:data.totalUniqueComputePipes,
        createdDuringDrive:data.pipesDuringCleanDrive.length,
        syncDuringDrive:data.pipesDuringCleanDrive.filter(p=>!p.isAsync).length,
        syncEvents:data.pipesDuringCleanDrive.filter(p=>!p.isAsync)
      },
      vramMB:Math.round((data.vram?.total||0)/1048576),
      passes:passesSummary,
      geometry:data.geomSnapshot,
      mainPassIsolation:data.isolation
    }
    report.scenarios[sc.id]=summary
    console.log(`  Clean GPU: avg=${summary.clean.gpuAvg}ms p50=${summary.clean.gpuP50}ms p95=${summary.clean.gpuP95}ms max=${summary.clean.gpuMax}ms | CPU p95=${summary.clean.cpuP95}ms | syncPipes=${summary.pipelines.syncDuringDrive}`)
    console.log('  Top passes (avg ms/frame):')
    for(const p of passesSummary.slice(0,12)){
      console.log(`    ${p.avgMsPerFrame.toFixed(2).padStart(6)} ms (max ${p.maxMs.toFixed(2).padStart(5)}, ${p.callsPerFrame.toFixed(2)}/f, draws ${p.drawsPerFrame.toFixed(1)}/${p.indDrawsPerFrame.toFixed(1)}ind)  ${p.pass}`)
    }
    console.log(`  Main 1920x1080 isolation (base ${summary.mainPassIsolation.baseMain.median.toFixed(2)} ms):`)
    const isoSorted=Object.entries(summary.mainPassIsolation.categories).sort((a,b)=>b[1].deltaMs-a[1].deltaMs)
    for(const [cat,v] of isoSorted){
      if(Math.abs(v.deltaMs)>=0.05)console.log(`    ${v.deltaMs.toFixed(2).padStart(6)} ms  ${cat} (${v.meshCount} meshes)`)
    }
    await page.close()
  }
}finally{await browser.close()}

fs.mkdirSync(path.dirname(OUT_JSON),{recursive:true})
fs.writeFileSync(OUT_JSON,JSON.stringify(report,null,2)+'\n')
console.log('\nWrote profile JSON:',OUT_JSON)
