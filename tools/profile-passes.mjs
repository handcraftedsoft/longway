// Detailed GPU pass + pipeline breakdown profiler.
// Reports: (A) clean un-instrumented GPU ms via engine's own stopwatch at 1920x1080,
// (B) per-pass timestamp breakdown with attachment size + top pipeline labels/draws/verts.
import {chromium} from 'playwright'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4196/'
const QUERY=process.env.QUERY||'quality=high&s=16600&intro=0&rolling'
const FRAMES=+(process.env.FRAMES||18)

const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  await page.addInitScript(()=>{
    const texSize=new WeakMap()
    const origCreateTex=GPUDevice.prototype.createTexture
    GPUDevice.prototype.createTexture=function(d){
      const t=origCreateTex.call(this,d)
      const s=Array.isArray(d.size)?`${d.size[0]}x${d.size[1]}`:`${d.size.width}x${d.size.height}`
      texSize.set(t,{size:s,label:d.label||'',fmt:d.format})
      const origView=t.createView.bind(t)
      t.createView=function(vd){
        const v=origView(vd)
        texSize.set(v,{size:s,label:vd?.label||d.label||'',fmt:d.format,mip:vd?.baseMipLevel||0})
        return v
      }
      return t
    }
    window.__gpuProf={active:false,tsOn:false,current:null,device:null,querySet:null,resolveBuf:null,readBuf:null,maxPasses:256,texSize}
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
      const origBeginRender=GPUCommandEncoder.prototype.beginRenderPass
      const origBeginCompute=GPUCommandEncoder.prototype.beginComputePass
      function wrapRender(pass,rec){
        let lastPipe=''
        const wrap=(name,fn)=>{const o=pass[name];if(!o)return;pass[name]=function(...args){fn(...args);return o.apply(this,args)}}
        wrap('setPipeline',p=>{const l=p?.label||'unnamed';if(l!==lastPipe){rec.pipeSwitches++;lastPipe=l}})
        const add=(vc,ic,ind)=>{
          rec.draws++;rec.verts+=vc*ic;if(ind)rec.indirect++
          let st=rec.byPipe[lastPipe];if(!st)st=rec.byPipe[lastPipe]={draws:0,ind:0,verts:0}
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
        let lastPipe=''
        const oPipe=pass.setPipeline
        pass.setPipeline=function(p){const l=p?.label||'unnamed';if(l!==lastPipe){rec.pipeSwitches++;lastPipe=l}return oPipe.call(this,p)}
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
        const info=texSize.get(c0)||texSize.get(d0)||{size:'?',label:'',fmt:''}
        const att=desc.colorAttachments?.length||0
        const hasDepth=!!desc.depthStencilAttachment
        const label=desc.label||`render(${info.size} c=${att} d=${hasDepth?1:0} mip=${info.mip??0} ${info.label})`
        const rec={kind:'render',label,idx,draws:0,indirect:0,bundles:0,verts:0,pipeSwitches:0,byPipe:{},dispatches:0,groups:0}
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
        const label=desc?.label||'compute'
        const rec={kind:'compute',label,idx,draws:0,indirect:0,bundles:0,verts:0,pipeSwitches:0,byPipe:{},dispatches:0,groups:0}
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
  await page.goto(URL_BASE+'?'+QUERY+'&paused',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.endlessRoad?.started&&!document.querySelector('#loader')&&window.endlessRoad.settled,null,{timeout:90000})

  const out=await page.evaluate(async({frames})=>{
    const prof=window.__gpuProf
    const {rt,drive,director}=window.longway
    const dev=prof.device
    rt.scale(1)
    // 1. Clean un-instrumented GPU timing at native 1920x1080
    const cleanGpu=[]
    for(let f=0;f<frames+6;f++){
      drive.tick(1/24,{})
      const v=drive.state
      const {shot}=director.frame(v,1/24,1920/1080)
      const res=await rt.render(v,shot,1/24,false,false,1,0)
      if(f>=6)cleanGpu.push(res.gpu)
    }
    // 2. Per-pass instrumented timing
    const collected=[]
    for(let f=0;f<frames;f++){
      drive.tick(1/24,{})
      const v=drive.state
      const {shot}=director.frame(v,1/24,1920/1080)
      const rec={passes:[]}
      prof.current=rec;prof.active=true;prof.tsOn=true
      const res=await rt.render(v,shot,1/24,false,false,1,0)
      prof.active=false;prof.tsOn=false;prof.current=null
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
        }
        prof.readBuf.unmap()
      }
      collected.push({totalGpu:res.gpu,passes:rec.passes})
    }
    // 3. Also inspect exact scene draw breakdown for main vs probe (using active scene meshes)
    return {cleanGpu,collected}
  },{frames:FRAMES})

  const sClean=[...out.cleanGpu].sort((a,b)=>a-b)
  console.log(`\n=== ${QUERY} (1920x1080 Native High: cube 512 / sun 4096 / sky 5120) ===`)
  console.log(`Clean GPU ms: avg=${(sClean.reduce((a,b)=>a+b,0)/sClean.length).toFixed(2)} p50=${sClean[Math.floor(sClean.length*.5)].toFixed(2)} p95=${sClean[Math.floor(sClean.length*.95)].toFixed(2)} max=${sClean.at(-1).toFixed(2)}`)
  const agg=new Map()
  const pipeAgg=new Map()
  for(const f of out.collected){
    for(const p of f.passes){
      const key=`${p.kind}:${p.label}`
      let a=agg.get(key)
      if(!a){a={key,calls:0,gpuMs:0,maxMs:0,draws:0,ind:0,bundles:0,pipes:0,verts:0,disp:0};agg.set(key,a)}
      a.calls++;a.gpuMs+=p.gpuMs||0;if((p.gpuMs||0)>a.maxMs)a.maxMs=p.gpuMs
      a.draws+=p.draws;a.ind+=p.indirect;a.bundles+=p.bundles;a.pipes+=p.pipeSwitches;a.verts+=p.verts;a.disp+=p.dispatches
      for(const [pl,st] of Object.entries(p.byPipe||{})){
        const pk=`${p.label} :: ${pl}`
        let b=pipeAgg.get(pk);if(!b){b={pk,draws:0,ind:0,verts:0};pipeAgg.set(pk,b)}
        b.draws+=st.draws;b.ind+=st.ind;b.verts+=st.verts
      }
    }
  }
  const n=out.collected.length
  console.table([...agg.values()].map(a=>({
    pass:a.key.slice(0,56),'calls/f':+(a.calls/n).toFixed(2),'gpuMs/f':+(a.gpuMs/n).toFixed(2),'maxMs':+a.maxMs.toFixed(2),
    'draws/f':+(a.draws/n).toFixed(1),'ind/f':+(a.ind/n).toFixed(1),'bndl/f':+(a.bundles/n).toFixed(1),'pipes/f':+(a.pipes/n).toFixed(1),'kVert/f':+(a.verts/n/1000).toFixed(1)
  })).sort((a,b)=>b['gpuMs/f']-a['gpuMs/f']).slice(0,22))
  console.log('Top pipelines by draws/verts:')
  console.table([...pipeAgg.values()].map(b=>({
    pipeline:b.pk.slice(0,72),'draws/f':+(b.draws/n).toFixed(1),'ind/f':+(b.ind/n).toFixed(1),'kVert/f':+(b.verts/n/1000).toFixed(1)
  })).sort((a,b)=>b['kVert/f']-a['kVert/f']||b['draws/f']-a['draws/f']).slice(0,16))
}finally{await browser.close()}
