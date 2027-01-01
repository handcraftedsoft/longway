import * as T from 'three/webgpu'
import {createDropZoneSimulation,SIM_DT} from './simulation.js'
import {parseDropZoneParams,challengeSeed} from './params.js'
import {createPlanetCamera,rebaseGroup} from './camera.js'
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
  let world=null,worldJob=null,rt=null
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
    // Drop Zone integration stub: fx
    seek:async time=>{
      sim.seek(time)
      modules.fx?.seek?.(time,sim.getState())
      await draw()
    },
    step:async dt=>{
      sim.step(dt)
      modules.fx?.update?.(dt,sim.getState())
      await draw()
    },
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
    world.camera.updateProjectionMatrix()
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
    capsule?.setHatch(state.phase==='hatch'?Math.min(1,state.time/2.4):state.phase==='capsule'||state.phase==='loading'?0:1)
    capsule?.setVisible(state.phase==='loading'||state.phase==='capsule'||state.phase==='hatch')
    capsule?.setExterior(state.phase==='hatch')
    if(globe)globe.group.visible=state.sceneMode==='planet'
    overlay.update(state)
    // Drop Zone integration stub: fx — FX update runs after each sim step.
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
      hideDrivingCar(world,state.phase!=='driving')
      placeParkedCars(world,state.destination||'nz',state.phase==='driving'?state.chosenCar:null)
      try{world.update(drive.state,state.time,0,false)}catch(error){
        console.warn('Drop Zone terrain update failed',error)
      }
      placeTerrainCamera(state)
      clouds?.update(state,world.camera)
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
      drive.terrain=world.floor
      placeDriveAtLot(drive,destination)
      await world.requireRegion(loading.start)
      await world.stream?.(loading.start,true)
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
    globe=await createGlobe({scene:chapter,destination:parsed.destination||'nz'})
    capsule=await createCapsule({scene:chapter,globeScreen:globe.screen})
    atmosphere=await createAtmosphere({renderer,scene,camera:planet.camera})
    clouds=createCloudDeck(chapter)
    chute=createPlaceholderChute(chapter)
    parking=await createParkingLot(chapter)
    context.globeScreen=globe.globeScreen
    context.parachuteAnchor=chute.group
    modules=await loadOptionalModules(context)
    // Drop Zone integration stub: fx — expose the live FX handle for chapter capture.
    canvas.dropzone=sim
    canvas.dropzoneFx=modules.fx
    if(modules.hud)overlay.setHudAttached(true)
    // Drop Zone integration stub: fx — placeholder update must stay hidden.
    if(modules.fx){
      chute.group.userData.replacedByFx=true
      chute.group.visible=false
    }
    audioWrap.ensure()
    // Drop Zone integration stub: fx — bind wind/flyby audio once the context exists.
    sim.bus.emit('audio-ready',{audio:audioWrap.audio})
    const reload=()=>location.reload()
    sim.bus.on('retry',reload)
    sim.bus.on('replay',reload)
    sim.markReady('capsule')

    if(parsed.seek!=null){
      if(parsed.destination)sim.selectDestination(parsed.destination)
      sim.setWorldReady(true)
      sim.seek(parsed.seek)
      // Drop Zone integration stub: fx
      modules.fx?.seek?.(parsed.seek,sim.getState())
    }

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
          // Drop Zone integration stub: fx
          modules.fx?.update?.(SIM_DT,sim.getState())
          accum-=SIM_DT
        }
      }else{
        // Drop Zone integration stub: fx
        modules.fx?.update?.(0,sim.getState())
      }
      const state=sim.getState()
      if(state.destination&&!worldJob)startWorld(state.destination).catch(error=>console.warn('Drop Zone world stream failed',error))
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
    atmosphere?.dispose()
    globe?.dispose()
    capsule?.dispose()
    clouds?.dispose()
    if(!modules.fx)chute?.dispose()
    parking?.dispose()
    overlay.dispose()
    // Drop Zone integration stub: fx — keep the released chute in the driving world.
    if(modules.fx?.releaseToWorld&&world?.scene){
      modules.fx.releaseToWorld({
        scene:world.scene,
        toRender:position=>{
          const render=worldRenderPosition(position,drive.state.s||0)
          return new T.Vector3(render[0],render[1],render[2])
        }
      })
    }else modules.fx?.dispose()
    modules.hud?.dispose()
    chapter.removeFromParent()
    rt=attachRealtime(world,size.width,size.height,quality||'high')
    rt.temporal?.discard?.()
    sim.bus.emit('drive-away',{car,time:final.time})
    canvas.dropzone=sim
    return rt
  }catch(error){
    overlay.dispose()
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
