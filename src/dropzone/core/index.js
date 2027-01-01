import * as T from 'three/webgpu'
import {createDropZoneSimulation,SIM_DT} from './simulation.js'
import {parseDropZoneParams,challengeSeed} from './params.js'
import {createPlanetCamera,rebaseGroup,configureChapterCamera,terrainFov,DRIVE_FOV} from './camera.js'
import {TIMELINE} from './physics.js'
import {createAtmosphere} from './atmosphere.js'
import {createGlobe} from './globe.js'
import {createCapsule} from './capsule.js'
import {createSuit} from './suit.js'
import {createCloudDeck} from './clouds.js'
import {createPlaceholderChute} from './parachute.js'
import {createParkingLot,LOT_LIFT} from './parking.js'
import {parkingPose} from './destinations.js'
import {createFallbackOverlay} from './overlay.js'
import {createDropZoneAudio} from './audio.js'
import {loadOptionalModules} from './modules.js'
import {
  prepareWorldForDropZone,placeDriveAtLot,swapDrivingCar,
  worldRenderPosition,placeParkedCars,hideDrivingCar
} from './handoff.js'
import {bootRenderer,prepare} from '../../world.js'
import {attachRealtime,dimensions} from '../../realtime.js'
import {develop,target} from '../../develop.js'
import {originAt} from '../../route.js'

function nextFrame(){
  return new Promise(resolve=>requestAnimationFrame(resolve))
}

export async function playDropZone({canvas,params,loading,sound,drive,director,quality}){
  const parsed=parseDropZoneParams(params)
  const size=dimensions(quality||loading.quality||'high')
  const boot=await bootRenderer(canvas,size.width,size.height,loading)
  const {renderer}=boot
  // Driving tone-maps later in develop.js and expects linear output.
  // The chapter draws straight to the canvas, so encode sRGB until handoff.
  renderer.outputColorSpace=T.SRGBColorSpace
  const scene=new T.Scene()
  scene.name='dz-core-chapter'
  const chapter=new T.Group()
  chapter.name='dz-core-persistent'
  scene.add(chapter)
  const planet=createPlanetCamera(size.width/size.height)
  const sim=createDropZoneSimulation({
    destination:parsed.destination,
    car:parsed.car,
    timeOfDay:parsed.timeOfDay,
    weather:parsed.weather,
    seed:parsed.challenge?challengeSeed(parsed.challenge):1,
    reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  if(parsed.destination||parsed.car||parsed.timeOfDay||parsed.weather||parsed.challenge){
    sim.input({
      type:'configure',
      destination:parsed.destination,
      car:parsed.car,
      timeOfDay:parsed.timeOfDay,
      weather:parsed.weather,
      seed:parsed.challenge||undefined
    })
  }

  const audioWrap=createDropZoneAudio(sound)
  const overlay=createFallbackOverlay(loading?document.body:canvas.parentElement,command=>sim.input(command))
  let world=null,worldJob=null,rt=null,probeFrame=-99
  let atmosphere=null,globe=null,capsule=null,clouds=null,chute=null,parking=null,suit=null
  let modules={fx:null,hud:null}
  let swapped=false
  let terrainFilm=null
  let terrainFill=null
  let worldReady=false

  const context={
    bus:sim.bus,
    renderer,
    scene:chapter,
    camera:planet.camera,
    container:canvas.parentElement||document.body,
    input:command=>sim.input(command),
    toRender:position=>{
      const state=sim.getState()
      if(world&&state.sceneMode==='terrain'){
        const station=drive.state.s||0
        const render=worldRenderPosition(position,station)
        return new T.Vector3(render[0],render[1],render[2])
      }
      return planet.toRender(position)
    },
    getScene:()=>world&&sim.getState().sceneMode==='terrain'?world.scene:scene,
    getCamera:()=>world&&sim.getState().sceneMode==='terrain'?world.camera:planet.camera,
    seek:async time=>{sim.seek(time);await draw()},
    step:async dt=>{sim.step(dt);await draw()},
    audio:audioWrap.audio,
    parachuteAnchor:null,
    suit:null,
    globeScreen:null
  }

  function placeTerrainCamera(state){
    const station=drive.state.s||0
    const origin=originAt(station)
    const p=state.playerPosition
    // Cutaway stands beside the lot so both cars and the asphalt read,
    // instead of looking straight down into the grass beside a body.
    if(state.phase==='cutaway'||state.phase==='handoff'){
      const pose=parkingPose(state.destination||'nz')
      const yaw=pose?.lot.yaw||0
      // Cars sit along the road, so a camera straight behind the lot
      // stacks them. Stand off to the shoulder and look across both.
      const back=6.8,side=-6.4
      world.camera.position.set(
        (pose?.lot.x??p[0])-Math.sin(yaw)*back+Math.cos(yaw)*side,
        (pose?.lot.y??p[1])+3.4,
        origin+(pose?.lot.z??p[2])-Math.cos(yaw)*back+Math.sin(yaw)*side
      )
      world.camera.up.set(0,1,0)
      world.camera.lookAt(pose?.lot.x??p[0],(pose?.lot.y??p[1])+1.05,origin+(pose?.lot.z??p[2]))
    }else{
      world.camera.position.set(p[0],p[1]+1.6,origin+p[2])
      world.camera.up.set(0,1,0)
      const yaw=state.look[0]||0,pitch=state.look[1]||-.35
      const cy=Math.cos(yaw),sy=Math.sin(yaw)
      const cp=Math.cos(pitch),sp=Math.sin(pitch)
      world.camera.lookAt(
        world.camera.position.x-sy*cp,
        world.camera.position.y+sp,
        world.camera.position.z-cy*cp
      )
    }
    world.camera.near=.08
    world.camera.far=41000
    world.camera.aspect=size.width/size.height
    // Widen the canopy lens so the parking lot under the player stays
    // in frame. Driving restores the locked 36° field before realtime.
    world.camera.fov=terrainFov(state.phase)
    configureChapterCamera(world.camera,renderer)
    world.camera.updateMatrixWorld()
  }

  async function draw(){
    const state=sim.getState()
    planet.follow(state,state.look)
    if(!(world&&state.sceneMode==='terrain'))rebaseGroup(chapter,planet.origin)
    atmosphere?.update(state)
    clouds?.update(state,planet.camera)
    chute?.update(state,context.toRender)
    parking?.update(state,context.toRender)
    capsule?.setPosition(state.playerPosition)
    capsule?.setFacing(state.phase==='capsule'||state.phase==='loading'||state.phase==='hatch'?state.look[0]:0)
    // The cabin hatch stays open so the pick view can see Earth, the
    // Moon and the Sun through the opening.
    capsule?.setHatch(state.phase==='hatch'?Math.min(1,.55+state.time/2.4):state.phase==='capsule'||state.phase==='loading'?1:1)
    capsule?.setVisible(state.phase==='loading'||state.phase==='capsule'||state.phase==='hatch')
    capsule?.setScreenVisible(state.phase==='loading'||state.phase==='capsule')
    capsule?.setExterior(false)
    if(!(world&&state.sceneMode==='terrain'))suit?.update(state,planet.camera)
    if(globe){
      globe.group.visible=state.sceneMode==='planet'
      if(globe.screen)globe.screen.visible=state.phase==='capsule'||state.phase==='loading'
      globe.update(planet.camera,{altitude:state.altitudeAGL||state.altitude,nightSide:state.timeOfDay==='night'})
    }
    overlay.update(state)
    modules.fx?.update(state.paused?0:SIM_DT,state)
    modules.hud?.update(state.paused?0:SIM_DT,state)
    modules.fx?.render?.({state})
    modules.hud?.render?.({state})
    if(world&&state.sceneMode==='terrain'){
      if(!swapped){
        scene.remove(chapter)
        world.scene.add(chapter)
        swapped=true
        atmosphere?.dispose()
        atmosphere=null
      }
      // Terrain objects already include the road origin in toRender().
      // Keep the chapter group unshifted so parked cars, rings and the
      // chute share the same Z as the driving world.
      chapter.position.set(0,0,0)
      placeParkedCars(world,state.destination||'nz',state.phase==='driving'?state.chosenCar:null,state.phase==='driving'?0:LOT_LIFT)
      // light.update indexes jitter as [azimuth, elevation]. A bare 0
      // makes the sun direction NaN and the valley floor draw black.
      drive.state.cockpit=false
      drive.state.open=true
      // The sun sits on +X, so the left valley wall falls into cascade
      // shadow and reads as a dark strip from the canopy lens.
      if(world.light?.shadows)world.light.shadows.value=state.phase==='driving'?1:.32
      if(!terrainFill){
        terrainFill=new T.Group()
        terrainFill.name='dz-core-terrain-fill'
        // Terrain shading comes from the driving world's own sun.
        // These fills only keep parked cars and the lot from going black.
        const hemi=new T.HemisphereLight(0xe7eef6,0x8a7a58,.55)
        const key=new T.DirectionalLight(0xfff2dc,.25)
        key.name='dz-core-terrain-key'
        const fill=new T.DirectionalLight(0xd5e4f5,.35)
        fill.name='dz-core-terrain-bounce'
        terrainFill.add(hemi,key,fill)
        world.scene.add(terrainFill)
      }
      const key=terrainFill.getObjectByName('dz-core-terrain-key')
      const bounce=terrainFill.getObjectByName('dz-core-terrain-bounce')
      if(key&&state.sunDirection){
        key.position.set(state.sunDirection[0],Math.max(.25,state.sunDirection[1]),state.sunDirection[2]).multiplyScalar(80)
        bounce?.position.set(-state.sunDirection[0],.55,-state.sunDirection[2]).multiplyScalar(80)
      }
      try{world.update(drive.state,state.time,[0,0],false)}catch(error){
        console.warn('Drop Zone terrain update failed',error)
      }
      placeTerrainCamera(state)
      suit?.update(state,world.camera)
      clouds?.update(state,world.camera)
      // Driving fills the roadside probe from realtime. The canopy
      // camera never enters that loop, so shadowed valley floor stays
      // black until the cube and bounce are captured here.
      if(state.frame-probeFrame>=24){
        const space=renderer.outputColorSpace
        const chapterShown=chapter.visible
        const parked=[]
        // Parked clones share the driving paint, which samples the cube.
        // Leaving them visible writes and samples the same probe texture.
        for(const car of ['targa','spyder']){
          const node=world.scene.getObjectByName('dz-core-parked-'+car)
          if(!node)continue
          parked.push([node,node.visible])
          node.visible=false
        }
        try{
          renderer.outputColorSpace=T.LinearSRGBColorSpace
          chapter.visible=false
          for(const lens of world.probe?.children||[]){
            lens.coordinateSystem=renderer.coordinateSystem
            lens._reversedDepth=true
          }
          world.reflect()
        }catch(error){
          console.warn('Drop Zone terrain probe failed',error)
        }finally{
          for(const [node,visible] of parked)node.visible=visible
          chapter.visible=chapterShown
          renderer.outputColorSpace=space
        }
        probeFrame=state.frame
      }
      // Probe capture shows the driving body again.
      hideDrivingCar(world,state.phase!=='driving')
      // The driving world is authored for linear HDR plus the develop
      // pass. Drawing it straight to the canvas crushed the valley
      // walls and left the floor as a yellow strip.
      try{
        if(!terrainFilm){
          const hdr=target(size.width,size.height,true)
          terrainFilm={hdr,pass:develop(hdr.texture,size.width,size.height)}
        }
        renderer.toneMapping=T.NoToneMapping
        renderer.outputColorSpace=T.LinearSRGBColorSpace
        renderer.setRenderTarget(terrainFilm.hdr)
        renderer.render(world.scene,world.camera)
        renderer.setRenderTarget(null)
        terrainFilm.pass.show(renderer,state.frame,SIM_DT,state.frame<2,.14)
      }catch(error){
        console.warn('Drop Zone terrain develop failed',error)
        renderer.setRenderTarget(null)
        renderer.toneMapping=T.AgXToneMapping
        renderer.toneMappingExposure=1.62
        renderer.outputColorSpace=T.SRGBColorSpace
        renderer.render(world.scene,world.camera)
      }
      return
    }
    // AgX keeps the bright hatch rim from clipping to a white ring
    // while the planet path still draws straight to the canvas.
    renderer.toneMapping=T.AgXToneMapping
    renderer.toneMappingExposure=state.phase==='capsule'||state.phase==='loading'||state.phase==='hatch'?.94:1.02
    renderer.outputColorSpace=T.SRGBColorSpace
    renderer.render(scene,planet.camera)
  }

  async function startWorld(destination){
    if(worldJob)return worldJob
    worldJob=(async()=>{
      await prepareWorldForDropZone({loading,destination,car:'targa'})
      world=await prepare(canvas,size.width,size.height,loading,quality||'high',boot)
      configureChapterCamera(world.camera,renderer)
      drive.terrain=world.floor
      await world.requireRegion(loading.start)
      await world.stream?.(loading.start,true)
      // Park only after the resident triangles exist. An earlier sample
      // can land on the coarse mountain floor tens of metres below the lot.
      placeDriveAtLot(drive,destination)
      sim.setWorldReady(true)
      worldReady=true
      sim.bus.emit('ready',{what:'world'})
      return world
    })().catch(error=>{
      sim.fail(error.message||String(error))
      throw error
    })
    return worldJob
  }

  sim.bus.on('destination',({destination})=>{
    globe?.setDestination(destination)
    globe?.faceScreen(destination,new T.Vector3(0,.1,-.96))
    startWorld(destination).catch(error=>console.warn('Drop Zone world stream failed',error))
  })

  try{
    loading?.stage?.('webgpu')
    // Hide the driving loader immediately so the capsule can appear
    // before the destination world is assembled. Do not dismiss():
    // game.js still needs the loader signal for post-handoff preflight.
    const loaderRoot=document.querySelector('#loader')
    if(loaderRoot){
      loaderRoot.hidden=true
      loaderRoot.classList.add('dismissed')
    }
    globe=await createGlobe({scene:chapter,root:scene,destination:parsed.destination||'nz'})
    capsule=await createCapsule({scene:chapter,globeScreen:globe.screen})
    globe.faceScreen(parsed.destination||'nz',new T.Vector3(0,.1,-.96))
    atmosphere=await createAtmosphere({renderer,scene,camera:planet.camera})
    clouds=createCloudDeck(chapter)
    chute=createPlaceholderChute(chapter)
    parking=await createParkingLot(chapter)
    suit=await createSuit({scene:chapter})
    context.suit=suit.group
    context.globeScreen=globe.globeScreen
    context.parachuteAnchor=chute.group
    modules=await loadOptionalModules(context)
    if(modules.hud)overlay.setHudAttached(true)
    if(modules.fx)chute.group.visible=false
    audioWrap.ensure()
    if(!audioWrap.audio.context)sim.bus.emit('audio-ready',{audio:audioWrap.audio})
    const reload=()=>location.reload()
    sim.bus.on('retry',reload)
    sim.bus.on('replay',reload)
    sim.markReady('capsule')

    // A seek past the cloud deck needs the streamed world. Do not mark
    // the world ready early, or the swap can reveal an unfinished scene.
    let pendingSeek=parsed.seek
    const applySeek=()=>{
      if(pendingSeek==null)return
      // world is assigned before the resident terrain finishes. Seeking
      // in that gap leaves the chapter in the cloud deck past touchdown.
      if(pendingSeek>=TIMELINE.cloudExit&&!worldReady)return
      sim.seek(pendingSeek)
      pendingSeek=null
    }
    applySeek()

    let last=performance.now(),accum=0,running=true,hiddenPause=false
    while(running){
      await nextFrame()
      const now=performance.now()
      const dt=Math.min(.1,(now-last)/1000)
      last=now
      if(document.hidden){
        if(!sim.getState().paused){
          hiddenPause=true
          sim.input({type:'pause',paused:true})
        }
      }else if(hiddenPause){
        hiddenPause=false
        sim.input({type:'pause',paused:false})
      }
      overlay.pollGamepad?.()
      if(!sim.getState().paused){
        accum+=dt
        while(accum>=SIM_DT){
          sim.step(SIM_DT)
          accum-=SIM_DT
        }
      }
      const state=sim.getState()
      if(state.destination&&!worldJob)startWorld(state.destination).catch(error=>console.warn('Drop Zone world stream failed',error))
      applySeek()
      if(state.phase==='clouds'&&worldJob){
        try{await Promise.race([worldJob,nextFrame()])}catch(error){
          sim.fail(error.message||String(error))
        }
      }
      await draw()
      if(state.phase==='driving'||state.phase==='error')running=false
    }

    const final=sim.getState()
    if(final.phase==='error')throw new Error(final.loading.error||'Drop Zone failed')
    if(!world)await startWorld(final.destination||'nz')
    await worldJob
    const car=final.chosenCar||'targa'
    if(car==='spyder'){
      await swapDrivingCar({world,car,loading})
      placeDriveAtLot(drive,final.destination||'nz',loading.coach?.spec)
    }else{
      placeDriveAtLot(drive,final.destination||'nz')
    }
    hideDrivingCar(world,false)
    placeParkedCars(world,final.destination||'nz',car)
    director.set(2)
    // Canopy keeps the cabin hidden so the lot stays visible. Driving
    // has to restore the cockpit or the handoff camera sits on the body.
    drive.state.cockpit=true
    world.camera.fov=DRIVE_FOV
    configureChapterCamera(world.camera,renderer)
    renderer.outputColorSpace=T.LinearSRGBColorSpace
    renderer.toneMapping=T.NoToneMapping
    if(world.light?.shadows)world.light.shadows.value=1
    atmosphere?.dispose()
    globe?.dispose()
    capsule?.dispose()
    suit?.dispose()
    clouds?.dispose()
    terrainFilm?.pass.dispose()
    terrainFilm?.hdr.dispose()
    terrainFilm=null
    terrainFill?.removeFromParent()
    terrainFill=null
    if(!modules.fx)chute?.dispose()
    parking?.dispose()
    overlay.dispose()
    modules.fx?.dispose()
    // Drop Zone integration stub: hud
    // Keep the HUD through driving so the end card, share link and replay
    // stay available after CORE hands the canvas to the driving loop.
    chapter.removeFromParent()
    rt=attachRealtime(world,size.width,size.height,quality||'high')
    rt.temporal?.discard?.()
    sim.bus.emit('drive-away',{car,time:final.time})
    if(modules.hud){
      let hudAlive=true
      const tickHud=()=>{
        if(!hudAlive||!modules.hud)return
        const state=sim.getState()
        modules.hud.update(0,state)
        modules.hud.render?.({state})
        requestAnimationFrame(tickHud)
      }
      tickHud()
      const disposeHud=modules.hud.dispose.bind(modules.hud)
      modules.hud.dispose=()=>{
        hudAlive=false
        disposeHud()
      }
    }
    canvas.dropzone=sim
    return rt
  }catch(error){
    overlay.dispose()
    modules.hud?.dispose()
    atmosphere?.dispose()
    if(world)world.dispose()
    else boot.dispose()
    const loaderRoot=document.querySelector('#loader')
    if(loaderRoot){
      loaderRoot.hidden=false
      loaderRoot.classList.remove('dismissed')
    }
    throw error
  }
}

export {createDropZoneSimulation} from './simulation.js'
export {parseDropZoneParams,wantsDropZone} from './params.js'
