import {terrainRows} from './terrain-sight.js'
import {fieldProps} from './field-props.js'
import {outskirts} from './hinterland.js'
import {stonework} from './bridge-stone.js'
import {allocationFailure} from './gpu-allocation.js'
import {gridView} from './grid-view.js'
import {createHiZ} from './hiz.js'
import {compactGraphics,picture} from './picture.js'
import {secondaryViews} from './develop.js'
import {coachLight} from './coach-light.js'
import {GraphicsError,graphicsDetail,watchGraphics,requestGraphicsDevice,fullTextureSlots} from './graphics.js'
import {compactUniformWrites,reserveDetail,transientPrograms,staticVertices,releaseUploads} from './gpu.js'
import {retireMesh,prepareRiverbanks,warmCar} from './warmup.js'
import {deltaBlocks} from './floodplain.js'
import {BLOCK} from './mountain-grid.js'
import {neighborhood,requests,tileRequest} from './requests.js'
import {terrainLayer,groundView,stageTerrain} from './relief.js'
import {shade} from './shade.js'
import {probes} from './probes.js'
import {portals} from './portals.js'
import {grass} from './grass.js'
import {populations} from './instances.js'
import {pavement} from './pavement.js'
import {radiance} from './irradiance.js'
import {cubeMipmaps} from './cube-mips.js'
import {sunMaps} from './sun.js'
import * as T from 'three/webgpu'
import {assets,releaseMaps} from './assets.js'
import {regional,regionsAt,sharedLoad,surveyLayers,nearFalls,waterReach,terrainReach,imminent,streamLead} from './route-assets.js'
import { lighting } from './light.js'
import {pinnacles} from './limestone.js'
import { massif } from './massif.js'
import { outcrops,simplifierReady } from './outcrops.js'
import { nature,woodland } from './nature.js'
import {vehicleFrame,turnById,turnForTile} from './turnoffs.js'
import {groundMesh,terrainContact} from './terrain-contact.js'
import { automobile } from './automobile.js'
import { probeHeight } from './finish.js'
import { surface,surfaceMaterials,groundVariant,groundSamples } from './materials.js'
import { water } from './water.js'
import { roadside } from './highway.js'
import { TILE,originAt,mod,LENGTH } from './route.js'

export async function prepare(canvas,width,height,loading,quality='film'){
  loading?.stage('webgpu')
  let gpu
  try{gpu=navigator.gpu}
  catch(error){throw new GraphicsError('WebGPU access failed. '+graphicsDetail(error),{cause:error})}
  const device=await requestGraphicsDevice(gpu,loading?.recovering,loading?.onAdapter)
  const manager=new T.LoadingManager()
  const {signal}=manager.abortController
  let renderer,worker,configured=false,disposed=false
  function dispose(){
    if(disposed)return
    disposed=true
    manager.abort()
    worker?.terminate()
    // Three leaves externally supplied devices alive. Abort first so our
    // own destruction cannot turn an unrelated failure into a restart.
    if(!renderer)return device.destroy()
    renderer.dispose().finally(()=>device.destroy()).catch(error=>console.warn('Renderer cleanup failed',error))
  }
  try{
    const context=canvas.getContext('webgpu')
    if(!context)throw new Error('The browser did not provide a WebGPU canvas context.')
    renderer=new T.WebGPURenderer({canvas,context,device,reversedDepthBuffer:true,antialias:false,alpha:false})
    // We need compute pipelines. Keep the original initialization error
    // instead of allowing r188 to silently switch this canvas to WebGL.
    renderer._getFallback=null
    if(loading?.onDeviceLost)watchGraphics(renderer,info=>{
      if(signal.aborted)return
      manager.abort()
      // Firefox can stop painting and dispatching clicks while the
      // canvas waits for a frame from the lost device. Release that
      // surface before showing Resume, even if the driver has reset.
      try{context.unconfigure()}catch{}
      loading.onDeviceLost(info)
    },device,loading.signal)
    renderer.setSize(width,height,false)
    // Alpha stores scene coverage up to the sky draw in light.js.
    renderer.setClearAlpha(0)
    renderer.outputColorSpace=T.LinearSRGBColorSpace
    renderer.toneMapping=T.NoToneMapping
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    await renderer.init()
    signal.throwIfAborted()
    // Three configures the surface lazily on first use. Fail before the
    // terrain worker and model downloads if this driver rejects it.
    let invalid
    device.pushErrorScope('validation')
    try{renderer.getContext()}finally{invalid=await device.popErrorScope()}
    signal.throwIfAborted()
    if(invalid)throw invalid
    configured=true
    worker=new Worker(new URL('./tiles.worker.js',import.meta.url),{type:'module'})
    const world=await assemble(renderer,worker,manager,width,height,loading,quality)
    world.dispose=dispose
    return world
  }catch(error){
    dispose()
    if(!configured)throw new GraphicsError('WebGPU couldn’t initialize the display. '+graphicsDetail(error),{cause:error})
    throw error
  }
}
async function assemble(renderer,worker,manager,width,height,loading,quality){
  const {device}=renderer.backend
  let torri,cascadeGrids
  const request=requests(worker,buf=>{
    if(buf.grids){cascadeGrids=buf.grids;return}
    if(buf.torri){
      const install=material=>{
        signal.throwIfAborted()
        torri=pinnacles(buf.mesh,material)
        staticVertices(torri.geometry,true)
        scene.add(torri)
      }
      return import('./italy/dolomite.js').then(({dolomite})=>install(dolomite(a,light)))
    }
    if(buf.bore!==undefined){
      if(!a['powder-n'])return regions.pass().then(()=>cuttings.install(buf))
      return cuttings.install(buf)
    }
    if(buf.key!==undefined)return reflection.install(buf)
    // At a lap seam a trailing tile can straddle the last stand.
    if(!shapes.pine0&&(buf.snowy||Object.keys(buf.placements).some(k=>k.startsWith('pine')||k==='windfall')))
      return regions.pass().then(()=>addTile(buf))
    return addTile(buf)
  })
  const {signal}=manager.abortController
  const stop=()=>request.stop('The graphics device disconnected.')
  if(loading?.onDeviceLost)signal.addEventListener('abort',stop,{once:true})
  else renderer.backend.device.lost.then(stop)
  // Generate just the opening corridor while its media are in flight.
  const compact=compactGraphics&&quality!=='film'
  const views=secondaryViews(renderer,compact)
  const hiz=createHiZ(renderer,!compact)
  signal.addEventListener('abort',()=>hiz.dispose(),{once:true})
  // Immutable survey channels can shed their host arrays on High too.
  // Ground strips fit 16-bit indices on every tier. The large
  // water grids and the mountain atlas retain 32-bit indices.
  releaseUploads(renderer.backend)
  if(compact){
    transientPrograms(renderer.backend,signal)
    worker.postMessage({compact:true})
  }
  if(loading)for(const job of neighborhood(loading.start,true))request.prefetch(job)
  const compression=!new URLSearchParams(location.search).has('rawRoad')
  function onSurvey(data){
    if(!data.length||data.length%BLOCK)throw new Error('Incomplete terrain survey.')
    const delta=deltaBlocks(data)
    worker.postMessage({delta},[delta.buffer])
  }
  const coach=loading?.coach??(!loading&&new URLSearchParams(location.search).get('car')==='spyder'?await import('./spyder.js'):null)
  const ready=assets({spyder:!!coach,progress:loading?.download,film:quality==='film',compact,start:loading?.start,
    renderer,compression,manager,onSurvey})
  const [library]=await Promise.all([ready,simplifierReady]).catch(error=>{
    request.stop(error.message)
    throw error
  })
  const a=library.maps
  compactUniformWrites(renderer.backend)
  await loading?.stage('landscape')
  quality=loading?.quality||quality
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,width/height,.06,41000)
  const light=lighting(scene,a,renderer,quality),sun=sunMaps(renderer,light,quality),peaks=massif(scene,a,light,renderer,compact,hiz)
  views.onDraw=active=>{if(light.fastShadow)light.fastShadow.value=active?1:0}
  await loading?.stage('lighting')
  const cubeSize=q=>picture(q).cube
  const edge=cubeSize(quality)
  const cube=new T.CubeRenderTarget(edge,{depthTexture:new T.CubeDepthTexture(edge,T.FloatType),type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  if(compact){
    const path=cube.texture.clone()
    path.name='path'
    path.generateMipmaps=false
    path.minFilter=T.LinearFilter
    path.renderTarget=cube
    cube.texture.name='output'
    cube.textures.push(path)
  }
  const cubeMips=cubeMipmaps(renderer,cube)
  const probe=new T.CubeCamera(.45,41000,cube)
  const bounce=radiance(renderer,scene,light,cube)
  const crowns=shade(renderer,light,compact)
  const volume=probes(renderer,light,sun)
  const pavementCache=pavement(renderer,compression,compact)
  a.wear=pavementCache.pages
  a.bead=pavementCache.normal
  a.roughness=pavementCache.roughness
  await loading?.stage('road')
  const limited=renderer.backend.device.limits.maxSampledTexturesPerShaderStage<fullTextureSlots
  const mats=surfaceMaterials(a,light,cube.texture,limited)
  const shapes=nature(a,light)
  if(a.sprays)Object.assign(shapes,Object.fromEntries(woodland(a,light)))
  const regions={}
  // Keep the packed elevation survey for off-road contacts. Its spatial
  // index is only built if the player drives away from the seal.
  const corridor=new Map()
  const outside=outskirts(scene,buf=>surface(buf,mats.coast))
  signal.addEventListener('abort',outside.release,{once:true})
  const floor=terrainContact(corridor,a.massif,compact?2:1)
  const installed=new Set()
  delete a.massif
  delete a.sight
  for(const [key,files] of Object.entries(regional)){
    if(a[files[0]])installed.add(key)
    regions[key]=sharedLoad(async report=>{
      if(installed.has(key))return
      const maps=await library.load(files,report)
      try{
        signal.throwIfAborted()
        if(key==='pass'){
          const trees={}
          for(const [name,tree] of woodland(maps,light)){
            trees[name]=tree
            await new Promise(resolve=>setTimeout(resolve,32))
            signal.throwIfAborted()
          }
          Object.assign(shapes,trees)
        }
        if(key==='cirque')peaks.install({...a,...maps})
        delete maps.needles
        Object.assign(a,maps)
        installed.add(key)
      }catch(error){
        releaseMaps(maps)
        throw error
      }
    })
  }
  delete a.needles
  let cascade
  const falls=sharedLoad(async()=>{
    const [{waterfalls}]=await Promise.all([
      import('./cascades.js'),request({key:'waterfalls',cascades:true})
    ])
    signal.throwIfAborted()
    cascade=await waterfalls(scene,a,light,renderer,quality==='film',cascadeGrids)
    cascadeGrids=null
  })
  function prerequisites(s,lead=0,report){
    const work=[]
    for(const key of regionsAt(s,lead))if(!installed.has(key))work.push(regions[key](report))
    if(!cascade&&nearFalls(s,lead))work.push(falls())
    return work
  }
  const requireRegion=s=>Promise.all(prerequisites(s))
  function prefetch(s,lead,report){
    // A speculative failure will retry at the next tile. Only required
    // regions can surface a connection error to the driver.
    return Promise.all(prerequisites(s,lead,report)).catch(()=>{})
  }
  async function refine(priority){
    await new Promise(resolve=>setTimeout(resolve,2750))
    // A full-size slopes layer alone can be larger than the entire lake
    // survey. Give an active title transfer first use of a slow link.
    await priority?.()
    for(const layer of surveyLayers){
      await new Promise(resolve=>setTimeout(resolve,420))
      if(signal.aborted)return
      let maps
      try{
        maps=await library.upgrade(layer)
        signal.throwIfAborted()
        await reserveDetail(renderer.backend.device,()=>{
          for(const map of Object.values(maps))renderer.initTexture(map)
        })
        await renderer.backend.device.queue.onSubmittedWorkDone()
        signal.throwIfAborted()
        peaks.upgrade(maps)
      }catch(error){
        if(maps)releaseMaps(maps)
        if(signal.aborted)return
        console.warn('Keeping reduced terrain detail for '+layer.join(', '),error)
        if(allocationFailure(error))return
      }
    }
  }
  await loading?.yieldForInput()
  Object.assign(shapes,outcrops(a,light,compact))
  await loading?.yieldForInput()
  Object.assign(shapes,roadside(a,light))
  const cuttings=portals(scene,a,light,mats)
  const reflection=water(scene,a,light,cube.texture,renderer,quality==='film'||quality==='high',views)
  await loading?.stage('car')
  const auto=automobile(scene,a,cube.texture,light,views,coach)
  if(compact){
    coachLight(auto.car,light,renderer.library)
    // The cockpit, exterior and mirrors have finished partitioning
    // the original triangles. The animated strap and arms remain live.
    auto.car.traverse(o=>{if(o.isMesh)staticVertices(o.geometry,true)})
  }
  await loading?.stage('plants')
  const meadow=grass(renderer,scene,light,a,hiz)
  const props=populations(renderer,scene,sun,shapes,meadow.cards,hiz)
  const grids=gridView(renderer)
  const stage=stageTerrain(renderer,grids)
  const terrain=groundView(corridor)
  const torriVP=new T.Matrix4(),torriFrustum=new T.Frustum(),torriBox=new T.Box3()
  const primary=camera
  scene.onBeforeRender=(_,root,camera,target)=>{
    // A detached visitor borrows the scene lights for compilation.
    // Only a world view should rebuild the terrain visibility lists.
    if(root!==scene)return
    if(torri&&torriVisible&&torri.geometry.boundingBox){
      const helper=target?.isCubeRenderTarget
      if(helper&&!torriNear)torri.visible=false
      else{
        torriVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
        torriFrustum.setFromProjectionMatrix(torriVP,T.WebGPUCoordinateSystem,true)
        torriBox.copy(torri.geometry.boundingBox).translate(torri.position)
        torri.visible=torriFrustum.intersectsBox(torriBox)
      }
    }
    const isPrimary=!compact&&camera===primary&&!target?.isCubeRenderTarget&&!target?.isPlanar
    hiz.beginView(camera,isPrimary,light.origin.value,auto.cockpit&&!auto.occupant.reaching,auto.car.quaternion)
    const encoder=device.createCommandEncoder({label:'View / visibility'})
    grids.begin(camera,!compact&&!target?.isCubeRenderTarget?target:null)
    const land=terrain(camera,target,grids,light.detail)
    if(reflection.group.visible){
      for(const w of reflection.group.children)if(w.visible)grids.submit(w,w.position.z,0,land)
    }
    grids.finish(encoder)
    peaks.cull(camera,target,encoder)
    // Far trees append to the meadow silhouettes for this view.
    meadow.cull(camera,target,encoder)
    props.camera(camera,target,encoder,light.detail,!compact&&camera===primary)
    device.queue.submit([encoder.finish()])
  }
  const fittings=sharedLoad(()=>library.load(compact?['borghi']:['borghi','intonaco','intonaco-n','saloni']))
  // The harbour needs printed linens, leafy crowns, and lazy-loaded desktop
  // Lake Como impostor atlases (0 bytes added to initial startup download).
  const towns=sharedLoad(async()=>{
    const [{district},base,port]=await Promise.all([import('./italy/district.js'),fittings(),
      compact?null:library.load(['fronde','fronde-n','botteghe','ormeggi','lario-impostor-albedo','lario-impostor-surface'])])
    signal.throwIfAborted()
    if(port){
      reflection.moor(port.ormeggi)
      meadow.installLario(port)
    }
    return district({...base,...port,compact},light,cube.texture)
  })
  const highlands=compact?towns:sharedLoad(async()=>{
    const [{district},base,signs]=await Promise.all([import('./italy/district.js'),fittings(),
      library.load(['albergo']),regions.pass()])
    signal.throwIfAborted()
    return district({...base,...signs,powder:a.powder,drift:a['powder-n'],shale:a.shale,beds:a.beds},light,cube.texture)
  })
  const crossing=stonework(a,light)
  async function addTile(buf){
    const district=buf.italy?.length?buf.italy.map(await (buf.snowy?highlands:towns)()):[]
    for(const part of buf.bridges)district.push(crossing(part))
    const group=new T.Group()
    // The next world update places the tile relative to the car and
    // opens it only when it has entered the visible corridor.
    group.visible=false
    const material=mats[groundVariant(buf)]
    const ground=terrainLayer(surface(buf.ground,material),buf.ground)
    ground.userData.groundSamples=groundSamples(buf.id,buf.ground.state)
    staticVertices(ground.geometry,true)
    const road=surface(buf.road,mats.road)
    staticVertices(road.geometry,road.castShadow)
    road.userData.damp=buf.road.state.some((v,i)=>i%4===0&&v>0)
    if(road.userData.damp)road.material=mats.damp
    group.add(road,ground)
    const slip=buf.slip&&surface(buf.slip,mats.road)
    if(slip){
      staticVertices(slip.geometry,slip.castShadow)
      slip.userData.surveyWear=turnForTile(buf.id)?.id==='harbour'
      slip.userData.damp=buf.slip.state.some((v,i)=>i%4===0&&v>0)
      if(slip.userData.damp)slip.material=mats.damp
      group.add(slip)
    }
    for(const mesh of district){
      // Only alpha casters need their UV source for the separate sun
      // pipeline. Opaque walls can release even their packed arrays.
      staticVertices(mesh.geometry,mesh.castShadow&&mesh.material.alphaTest>.1&&!!mesh.material.map)
      group.add(mesh)
    }
    scene.add(group)
    const items=props.collect(buf)
    corridor.set(buf.id,{field:groundMesh(buf.id,buf.ground),obstacles:fieldProps(buf),sight:!compact&&terrainRows(buf.ground),group,ground,road,items,slip,district,backdrop:buf.backdrop,grass:buf.grass,tussocks:buf.tussocks,sward:buf.sward,
      shrubs:buf.shrubs,highCrowns:buf.highCrowns,conifers:buf.conifers,points:buf.points,sod:buf.sod})
  }
  function missing(job){
    if(typeof job==='number')return !corridor.has(job)
    if(job.torri)return !torri
    if(job.bore!==undefined)return !cuttings.has(job.bore)
    return !reflection.has(job.water,job.lap)
  }
  function stream(s,arrival=true,progress,title=false) {
    const id=Math.floor(s/TILE)
    if(compact)reflection.trim(s)
    const pending=prerequisites(s)
    // Reversing past the film set must restore the driveable harbour too.
    const revisit=!title&&mod(s,LENGTH)<=turnById('harbour').to+TILE
    for(const [key,{group,backdrop}] of corridor){
      if(key<id-5||key>id+12||backdrop&&revisit){
        group.removeFromParent()
        group.traverse(m=>{
          // r188 caches each mesh in RenderObjects, even after removal
          // from the scene. Release those references and the separate
          // geometry buffers. Ground and road materials stay shared.
          if(!m.isMesh)return m.dispose()
          retireMesh(m,()=>{
            m.dispose()
            if(!m.userData.shared)m.geometry.dispose()
          })
        })
        corridor.delete(key)
      }
    }
    for(const job of neighborhood(s,arrival)){
      if(missing(job))pending.push(request(tileRequest(job,title)))
    }
    if(!progress)return Promise.all(pending)
    let done=0
    progress(0,pending.length)
    return Promise.all(pending.map(job=>job.then(()=>progress(++done,pending.length))))
  }
  function landmarks(s,visit){
    const station=mod(s,LENGTH)
    peaks.prepare(station,visit)
    if(torri)visit(torri,14700-station-4750)
    cuttings.prepare(station,visit)
    cascade?.prepare(station,visit)
    for(const w of reflection.group.children){
      const {middle,half,lap}=w.userData
      visit(w,middle+lap*LENGTH-half-waterReach-s)
    }
  }
  function approach(s,enqueue,cold){
    meadow.prepare(enqueue)
    if(!compact){
      // Manual camera changes cannot wait for a quiet stretch of road
      // between GPU submissions. Prepare the parked vehicle under cover.
      warmCar(auto,enqueue)
      const water=reflection.group.children
      if(water.length){
        // A basin can arrive before any of it is in the camera. Prepare
        // both variants on the smallest resident grid during the cut.
        enqueue(water.reduce((a,b)=>a.geometry.attributes.position.count<b.geometry.attributes.position.count?a:b))
        prepareRiverbanks(props.active,enqueue)
      }
    }
    // A first jump to the port also brings the first waterfall into
    // range. The mist and plunge-pool shaders can take hundreds of
    // milliseconds on a cold Metal cache. Finish that *resident* group
    // while the cut is covered. Do not fetch a waterfall to warm it.
    if(cascade&&(!compact||nearFalls(s)))cascade.prepare(mod(s,LENGTH),(mesh,d)=>{
      if(!compact||d>=0)enqueue(mesh)
    })
    // A folded lamp is invisible during preflight, but a player can
    // flash it on the very first driving frame. Warm both lenses as
    // part of the covered arrival without raising the lids.
    auto.popups?.traverse(o=>{if(o.isMesh)enqueue(o)})
    if(compact){
      // Borrow the resident grid for the incoming terrain strips.
      const tile=Math.floor(s/TILE)
      const ground=corridor.get(tile)?.ground
      if(ground)for(const ahead of [11,12,13]){
        const variant=groundVariant({id:tile+ahead})
        if(variant==='ground'&&!installed.has('pass'))continue
        const material=mats[variant]
        if(material!==ground.material)enqueue(ground,true,true,material)
      }
    }else{
      // On Desktop High, precompile all resident road/ground material variants
      // under the loading cover so crossing into a damp road or new biome never
      // stalls on a synchronous pipeline compile mid-drive.
      const sampleTile=corridor.get(Math.floor(s/TILE))||corridor.values().next().value
      if(sampleTile){
        enqueue(sampleTile.road,true,true,mats.road)
        enqueue(sampleTile.road,true,true,mats.damp)
        for(const variant of ['open','coast','wood','ground']){
          if(variant==='ground'&&!installed.has('pass'))continue
          enqueue(sampleTile.ground,true,true,mats[variant])
        }
      }
    }
    landmarks(s,(mesh,distance)=>{
      // The first sight of a river shrub can be less than a tile away,
      // even on a desktop with an otherwise warm terrain cache.
      if(!compact||imminent(distance,cold||compact||mesh.userData.bakedOrigin))enqueue(mesh)
    })
    const warmedDistrict=new Set()
    for(const [id,{ground,road,items,district,slip}] of corridor){
      // A distant abutment is already resident when its first tile
      // enters the draw range. Prepare it for both the eye and probe.
      const deck=district.find(o=>o.userData.layer==='bridge')
      if(deck)enqueue(deck)
      if(compact&&!imminent((id+.5)*TILE-s-terrainReach))continue
      enqueue(ground)
      enqueue(road)
      if(district.length){
        for(const mesh of district){
          const layout=districtLayout(mesh)
          if(warmedDistrict.has(layout))continue
          warmedDistrict.add(layout)
          enqueue(mesh)
        }
      }
      if(road.userData.damp)enqueue(road,false,true,mats.road)
      if(slip?.userData.damp)enqueue(slip)
      props.prepare(items,enqueue,compact)
    }
  }
  const representatives=new Map()
  // Packed and floating-point UV streams need different vertex layouts
  // even when they use the same harbour material. Numeric material
  // IDs never alias the material objects used for the other layouts.
  function districtLayout(mesh){
    return mesh.geometry.attributes.uv.normalized?mesh.material.id:mesh.material
  }
  const rearReach=630
  function prepareAhead(s,{enqueue,leading,vehicle},departure){
    prefetch(s,streamLead)
    meadow.prepare(leading)
    landmarks(s,(mesh,distance)=>distance>=0?leading(mesh):enqueue(mesh))
    // The first rear-view mirror can see the inlet behind the car.
    // Include these passes in the camera-change barrier before queuing
    // the rest of the corridor, which need not delay a camera cut.
    if(departure)vehicle(auto,departure.cold)
    // Three uploads every vertex attribute of a compile target, even
    // with a cached pipeline. Keep one resident tile per material and
    // leave the other leading tiles to stageTerrain's paced uploads.
    for(const [material,mesh] of representatives)if(!mesh.parent?.parent)representatives.delete(material)
    for(const [id,{ground,road,items,district,slip}] of corridor){
      // The trailing tile at station zero belongs to the previous
      // coastline. Its shaders can never enter the travelling view.
      const distance=(id+.5)*TILE-s
      if(distance<=-rearReach)continue
      if(distance>=terrainReach)props.prepare(items,leading,true)
      props.prepare(items,enqueue)
      for(const mesh of district){
        const key=districtLayout(mesh)
        if(!representatives.has(key))representatives.set(key,mesh)
      }
      if(!representatives.has(ground.material))representatives.set(ground.material,ground)
      if(!representatives.has(mats.road))representatives.set(mats.road,road)
      if(road.userData.damp&&!representatives.has(mats.damp))representatives.set(mats.damp,road)
      if(slip?.userData.damp&&!representatives.has(mats.damp))representatives.set(mats.damp,slip)
    }
    for(const [material,mesh] of representatives){
      const queue=mesh.parent.visible?enqueue:leading
      queue(mesh,true,true,typeof material==='number'?mesh.material:material)
    }
  }
  // On fast compilers this runs after the handoff. Always prepare
  // its one material in isolation before attaching it to a live scene.
  let effects
  function prepareTraces(warm){
    return effects??=import('./traces.js').then(async ({traces})=>{
      const fx=traces({assets:a,auto,light,realism:worldRef.realism,realismWorker:worldRef.realismWorker},quality)
      await warm?.(fx.group)
      if(signal?.aborted)return
      fx.group.visible=false
      auto.traces=fx
      scene.add(fx.group)
    })
  }
  function update(state,time,jitter,arrival,deferCascades=false,exposures=1){
    const preflight=arrival==='preflight'
    const s=state.s,r=vehicleFrame(state),origin=originAt(s)
    if(coach){state.chassis=coach.spec;state.open=true}
    state.origin=origin
    light.origin.value=origin
    if(!preflight)pavementCache.update(s)
    // Start the full cloud atlas before the native compiler fills up.
    // The first visible view can then advance a single strip at a time.
    light.update(r,s,time,jitter,preflight&&!compact)
    light.cabinFill.value=state.cockpit?(state.open?.28:1):0
    outside.update(state.ground,origin)
    auto.update(state,r)
    auto.traces?.update(state,r,time,quality)
    if(auto.traces)auto.traces.group.visible=!!auto.traces.count
    auto.visitors?.update(state)
    // A late worker or a seek can land anywhere in a tile. Keep
    // staging plants until ready, even in the second half. On arrival
    // close to a boundary, do the remaining uploads behind the cover.
    const centre=Math.floor(s/TILE)
    const live=quality!=='film'&&!preflight
    const offset=s-centre*TILE
    // Even a full planting buffer takes at most 30 upload frames
    // (35 m at maximum speed). Leave some headroom for a missed frame.
    const complete=arrival==='start'&&TILE-offset<40
    meadow.roots(s,corridor,live&&(complete?'complete':true))
    crowns(s,corridor)
    if(torri){
      torriVisible=Math.abs(r.d-14700)<4750
      torriNear=Math.abs(r.d-14700)<1800
      torri.visible=torriVisible
      torri.position.z=origin-s+r.d
    }
    reflection.update(s,origin)
    cuttings.update(s,origin)
    cascade?.update(s,time,origin)
    for(const [id,{group,ground,district}] of corridor){
      ground.visible=true
      const dist=(id+.5)*TILE-s
      group.position.z=origin-id*TILE
      group.visible=dist> -rearReach&&dist<terrainReach
      if(group.visible)for(const mesh of district){
        const kind=mesh.userData.layer
        const reach=kind==='detail'?(quality==='low'?133:quality==='medium'?205:260):
          kind==='trim'?(quality==='low'?234:quality==='medium'?320:380):terrainReach
        mesh.visible=Math.abs(dist)<reach+TILE*.5
        if(kind==='watercraft')mesh.position.y=.052*Math.sin(1.63*time+id*17)+.016*Math.sin(time*3.71)
      }
    }
    props.update(corridor,origin,s)
    if(live&&offset>=82){
      const future=corridor.get(centre+11)
      stage(future?.group.visible?null:future,complete)
    }
    // The light grid reads these cascades. Record them together and
    // submit before any lens reuses instance transforms or cull lists.
    const lighting=device.createCommandEncoder({label:'Sun and roadside light'})
    sun.stats=sun.render(scene,auto,!!jitter,props,meadow,peaks,deferCascades,lighting,exposures>1)
    volume.update(s,corridor,!!jitter,lighting)
    device.queue.submit([lighting.finish()])
    return r
  }
  let refreshCube=false,torriVisible=false,torriNear=false
  function preset(q){
    if(q===quality)return
    quality=q
    // Standard materials do not observe the raw texture bindings in the
    // custom shadow node. Evict only their compiled object records so the
    // first newly sized exposure cannot bind a previous shadow view.
    const changed=new Set()
    scene.traverse(m=>{
      if(m.isMesh&&m.material.isMeshStandardMaterial&&!m.material.isNodeMaterial)changed.add(m.material)
    })
    for(const finish of changed)finish.dispose()
    sun.preset(q)
    light.preset(q)
    const edge=cubeSize(q)
    cube.setSize(edge,edge)
    refreshCube=true
    return changed
  }
  function positionProbe(){
    probe.position.copy(auto.car.position)
    probe.position.y+=probeHeight
    probe.updateMatrixWorld()
    if(probe.coordinateSystem!==renderer.coordinateSystem){
      probe.coordinateSystem=renderer.coordinateSystem
      probe.updateCoordinateSystem()
    }
  }
  function probing(active){
    if(auto.traces)auto.traces.group.visible=!active&&!!auto.traces.count
    if(auto.visitors)auto.visitors.roadside.visible=!active&&auto.visitors.roadside.children.some(o=>o.visible)
    auto.car.visible=reflection.group.visible=!active
    if(torri)torri.visible=active?torriNear:torriVisible
    // The road can reflect this probe, so it must use its uncoated
    // chip seal while the sky and the waterfall are being captured.
    const carZ=auto.car.position.z
    for(const {group,road,district,slip} of corridor.values()){
      if(slip?.userData.damp)slip.material=active?mats.road:mats.damp
      if(road.userData.damp)road.material=active?mats.road:mats.damp
      const tileDist=Math.abs(group.position.z-TILE*.5-carZ)
      // Keep the embedded sash and the dark opening in the probe. Its
      // own glazing reads this cube and cannot render into it as well.
      // Omit sub-pixel detail/trim and distant canopy/shrubs/boats (> 210 m)
      // from the 512px car-paint probe while keeping all building structure.
      for(const o of district){
        const k=o.userData.layer
        if(k==='glazing')o.visible=!active
        else if(k==='detail'||k==='trim'||k==='shrubs'||((k==='canopy'||k==='watercraft')&&tileDist>210)||(k==='structure'&&tileDist>420)){
          if(active){o.userData._vis=o.visible;o.visible=false}
          else if(o.userData._vis!==undefined)o.visible=o.userData._vis
        }
      }
    }
  }
  // Rippled planar water reflections sample blurred mips (mip 1..4). Skip
  // sub-pixel trim, detail, glazing, shrubs, and distant 3D canopy (> 190 m)
  // while retaining all building structures, headlands, boats, near canopy,
  // terrain, mountains, and 2048px TreeGen impostors.
  function mirroring(active){
    if(auto.traces?.realismMesh){
      if(active){auto.traces.realismMesh.userData._mvis=auto.traces.realismMesh.visible;auto.traces.realismMesh.visible=false}
      else if(auto.traces.realismMesh.userData._mvis!==undefined)auto.traces.realismMesh.visible=auto.traces.realismMesh.userData._mvis
    }
    if(torri)torri.visible=active?torriNear:torriVisible
    const carZ=auto.car.position.z
    for(const {group,district} of corridor.values()){
      const tileDist=Math.abs(group.position.z-TILE*.5-carZ)
      for(const o of district){
        const k=o.userData.layer
        if(k==='detail'||k==='trim'||k==='shrubs'||k==='glazing'||(k==='canopy'&&tileDist>190)){
          if(active){o.userData._mvis=o.visible;o.visible=false}
          else if(o.userData._mvis!==undefined)o.visible=o.userData._mvis
        }
      }
    }
  }
  // Cabin rear (619x170) and wing (220x220) mirrors occupy ~65-75 px on the
  // 1920x1080 display. Skip distant sub-pixel trim/detail/shrubs/glazing/canopy,
  // far Le Torri peaks (> 1800 m), and closed-roof rack/luggage outside the
  // mirror sightlines while preserving close-range architectural reflections.
  function cabinMirroring(active,index=0){
    if(auto.traces?.realismMesh){
      if(active){auto.traces.realismMesh.userData._cmvis=auto.traces.realismMesh.visible;auto.traces.realismMesh.visible=false}
      else if(auto.traces.realismMesh.userData._cmvis!==undefined)auto.traces.realismMesh.visible=auto.traces.realismMesh.userData._cmvis
    }
    if(torri)torri.visible=active?torriNear:torriVisible
    if(auto.rack){
      if(active){auto.rack.userData._cmvis=auto.rack.visible;auto.rack.visible=false}
      else if(auto.rack.userData._cmvis!==undefined)auto.rack.visible=auto.rack.userData._cmvis
    }
    if(auto.bags){
      if(active){auto.bags.userData._cmvis=auto.bags.visible;auto.bags.visible=false}
      else if(auto.bags.userData._cmvis!==undefined)auto.bags.visible=auto.bags.userData._cmvis
    }
    const wing=index===1
    const carZ=auto.car.position.z
    for(const {group,district} of corridor.values()){
      const tileDist=Math.abs(group.position.z-TILE*.5-carZ)
      for(const o of district){
        const k=o.userData.layer
        const hide=k==='detail'||k==='shrubs'||k==='glazing'||(wing
          ?((k==='trim'&&tileDist>50)||
            (k==='watercraft'&&tileDist>80)||
            (k==='canopy'&&tileDist>85)||
            (k==='structure'&&tileDist>320))
          :((k==='trim'&&tileDist>65)||
            (k==='watercraft'&&tileDist>105)||
            (k==='canopy'&&tileDist>120)||
            (k==='structure'&&tileDist>400)))
        if(hide){
          if(active){o.userData._cmvis=o.visible;o.visible=false}
          else if(o.userData._cmvis!==undefined)o.visible=o.userData._cmvis
        }
      }
    }
  }
  function reflect(face=-1){
    if(refreshCube){face=-1;refreshCube=false}
    positionProbe()
    probing(true)
    try{
      views.draw(()=>{
        if(face<0)return probe.update(renderer,scene)
        renderer.setRenderTarget(cube,face)
        renderer.render(scene,probe.children[face])
      })
    }finally{
      probing(false)
    }
    // The projection samples the downsampled faces. Keep it after
    // all copies and flush before reusing this probe's uniforms.
    const update=device.createCommandEncoder({label:'Probe / filtered radiance'})
    cubeMips.update(face,update)
    bounce.project(face<0,update)
    device.queue.submit([update.finish()])
  }
  const worldRef={preset,scene,floor,props,camera,renderer,views,light,sun,auto,pavementCache,volume,cube,probe,bounce,reflection,reflect,mirroring,cabinMirroring,stream,update,peaks,corridor,assets:a,prepareAhead,prepareTraces,signal,hiz,
    realism:loading?.realism??null,realismWorker:loading?.realismWorker??null,
    refine:library.upgrade&&refine,requireRegion,prefetch,approach,get mist(){return cascade?.mist},get needsProbe(){return refreshCube}}
  return worldRef
}
