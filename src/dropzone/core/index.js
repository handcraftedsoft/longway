import * as T from 'three/webgpu'
import {createDropZoneSimulation,SIM_DT} from './simulation.js'
import {parseDropZoneParams,challengeSeed} from './params.js'
import {createPlanetCamera,rebaseGroup,configureChapterCamera,terrainFov,DRIVE_FOV} from './camera.js'
import {TIMELINE} from './physics.js'
import {createAtmosphere} from './atmosphere.js'
import {createGlobe} from './globe.js'
import {createCapsule} from './capsule.js'
import {createCloudDeck} from './clouds.js'
import {createPlaceholderChute} from './parachute.js'
import {createParkingLot} from './parking.js'
import {createFallbackOverlay} from './overlay.js'
import {createDropZoneAudio} from './audio.js'
import {loadOptionalModules} from './modules.js'
import {
  prepareWorldForDropZone,placeDriveAtLot,swapDrivingCar,
  worldRenderPosition,placeParkedCars,hideDrivingCar
} from './handoff.js'
import {bootRenderer,prepare} from '../../world.js'
import {attachRealtime,dimensions} from '../../realtime.js'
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
  let atmosphere=null,globe=null,capsule=null,clouds=null,chute=null,parking=null
  let modules={fx:null,hud:null}
  let swapped=false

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
    capsule?.setHatch(state.phase==='hatch'?Math.min(1,state.time/2.4):state.phase==='capsule'||state.phase==='loading'?0:1)
    capsule?.setVisible(state.phase==='loading'||state.phase==='capsule'||state.phase==='hatch')
    capsule?.setExterior(false)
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
      placeParkedCars(world,state.destination||'nz',state.phase==='driving'?state.chosenCar:null)
      // light.update indexes jitter as [azimuth, elevation]. A bare 0
      // makes the sun direction NaN and the valley floor draw black.
      try{world.update(drive.state,state.time,[0,0],false)}catch(error){
        console.warn('Drop Zone terrain update failed',error)
      }
      placeTerrainCamera(state)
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
      renderer.render(world.scene,world.camera)
      return
    }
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
    atmosphere=await createAtmosphere({renderer,scene,camera:planet.camera})
    clouds=createCloudDeck(chapter)
    chute=createPlaceholderChute(chapter)
    parking=await createParkingLot(chapter)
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
      if(pendingSeek>=TIMELINE.cloudExit&&!world)return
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
    world.camera.fov=DRIVE_FOV
    configureChapterCamera(world.camera,renderer)
    renderer.outputColorSpace=T.LinearSRGBColorSpace
    renderer.toneMapping=T.NoToneMapping
    atmosphere?.dispose()
    globe?.dispose()
    capsule?.dispose()
    clouds?.dispose()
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
