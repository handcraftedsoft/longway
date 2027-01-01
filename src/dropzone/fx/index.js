import {createFxAudio} from './audio.js'
import {chapterRenderPosition,isChapterContext} from './chapter.js'
import {createParticlePool,chooseParticleBackend,plumeRadius} from './particles.js'
import {createParachute} from './parachute.js'
import {createSuitFlap,makeDemoSuit} from './suit-flap.js'
import {createTrafficDirector,trafficActive} from './traffic.js'

function defaultToRender(position){
  return {x:position[0],y:position[1],z:position[2]}
}

async function coreSampler(bus){
  try{
    const {createDropZoneSimulation,SIM_DT}=await import('../core/simulation.js')
    let sim=null
    let last=-1
    return time=>{
      const live=bus.getState()
      if(!sim||time+1e-6<last){
        sim=createDropZoneSimulation({
          destination:live.destination||'nz',
          seed:live.seed||1,
          worldReady:true,
          reducedMotion:!!live.reducedMotion,
          timeOfDay:live.timeOfDay,
          weather:live.weather
        })
        sim.markReady('capsule')
        sim.setWorldReady(true)
        last=0
      }
      while(sim.getState().time<time-1e-9&&sim.getState().phase!=='driving')sim.step(SIM_DT)
      last=time
      return sim.getState()
    }
  }catch{
    return null
  }
}

export async function createFx(context){
  const bus=context.bus
  const chapter=isChapterContext(context)
  const toRender=position=>chapter
    ?chapterRenderPosition(position,bus.getState(),context)
    :(context.toRender||defaultToRender)(position)
  const scene=chapter?(context.scene||context.getScene?.()):(context.getScene?.()||context.scene)
  const camera=context.getCamera?.()||context.camera
  const director=createTrafficDirector({
    seed:bus.getState().seed||1,
    bus,
    profile:chapter?'chapter':'mock'
  })
  const pool=createParticlePool({capacity:context.renderer?2048:256,seed:bus.getState().seed||1})
  const chute=createParachute({cols:8,rows:6,seed:bus.getState().seed||1})
  const audio=createFxAudio(context.audio||{})
  const compute=!!(context.renderer?.backend?.device?.createComputePipeline||context.renderer?.compute)
  const webgpu=!!context.renderer?.isWebGPURenderer
  const backend=chooseParticleBackend({compute,webgpu})
  let gpu=null
  if(backend==='compute'){
    const {createGpuParticleDriver}=await import('./gpu-particles.js')
    gpu=createGpuParticleDriver(context.renderer,pool.capacity)
  }
  let view=null
  if(context.renderer&&scene){
    const {createFxView}=await import('./render.js')
    view=await createFxView({
      scene,camera,toRender,capacity:pool.capacity,
      demoSuit:!chapter&&!context.suit
    })
  }
  const suitObject=context.suit||view?.suit||(!chapter?makeDemoSuit():null)
  const flaps=createSuitFlap(suitObject)
  let clock=0
  let lastPlayer=null
  let audioBound=!!context.audio?.context
  let sampleState=typeof context.sampleState==='function'?context.sampleState:null
  if(!sampleState&&chapter)sampleState=await coreSampler(bus)
  const offs=[]
  if(bus?.on){
    offs.push(bus.on('voice',payload=>audio.onEvent('voice',payload)))
    offs.push(bus.on('mach-peak',payload=>audio.onEvent('mach-peak',payload)))
    offs.push(bus.on('chute',payload=>audio.onEvent('chute',payload)))
    offs.push(bus.on('audio-ready',payload=>{
      if(payload?.audio){
        context.audio=payload.audio
        audio.onEvent('audio-ready',payload)
      }
    }))
    offs.push(bus.on('seek',payload=>{
      const state=bus.getState()
      const time=payload?.time??state.time
      if(Math.abs((state.time||0)-time)<0.08)seek(time,state)
    }))
  }
  await audio.start()

  function bindAudio(){
    if(audioBound)return
    const live=context.audio
    if(!live?.context)return
    audioBound=true
    audio.onEvent('audio-ready',{audio:live})
  }

  function emitPlumes(actors,state){
    for(const actor of actors){
      if(actor.plume){
        const radius=plumeRadius(actor.position[1],state.dynamicPressure)
        pool.burst('plume',
          [actor.position[0],actor.position[1]-10,actor.position[2]],
          [actor.velocity[0],actor.velocity[1]-36,actor.velocity[2]],
          {count:16,altitude:actor.position[1],pressure:Math.max(80,101325*Math.exp(-actor.position[1]/8500)),life:1.15,size:Math.min(3.4,radius*0.72)})
      }
      if(actor.contrail){
        const speed=Math.hypot(actor.velocity[0],actor.velocity[1],actor.velocity[2])||1
        const back=[-actor.velocity[0]/speed,-actor.velocity[1]/speed,-actor.velocity[2]/speed]
        for(let step=1;step<=7;step++){
          pool.burst('contrail',[
            actor.position[0]+back[0]*step*14,
            actor.position[1]+back[1]*step*14,
            actor.position[2]+back[2]*step*14
          ],[-actor.velocity[0]*0.15,0,-actor.velocity[2]*0.15],
          {count:2,altitude:actor.position[1],pressure:22000,life:3.6,size:2.2})
        }
      }
      if(actor.vapor&&state.mach>0.4){
        pool.burst('vapor',actor.position,actor.velocity,{count:3,altitude:actor.position[1],pressure:35000,life:0.7,size:4.2})
      }
    }
    if(state.phase==='freefall'&&state.airDensity>0.25){
      pool.burst('smoke',state.playerPosition,[0,0.4,0],{count:1,altitude:state.altitude,pressure:70000,life:0.8,size:0.7})
    }
    if(state.chute.state==='landed'||state.phase==='driving'){
      pool.burst('dust',state.playerPosition,[0,1,0],{count:2,altitude:state.altitude,pressure:90000,life:1.2})
    }
  }

  function followPlayer(state){
    const next=state?.playerPosition
    if(lastPlayer&&next){
      pool.shift(next[0]-lastPlayer[0],next[1]-lastPlayer[1],next[2]-lastPlayer[2])
    }
    if(next)lastPlayer=next.slice()
  }

  function integrate(step,state){
    const env={airDensity:state.airDensity,wind:[2,0,0]}
    if(gpu?.ready())pool.writeBack(gpu.snapshot(pool))
    followPlayer(state)
    emitPlumes(director.actors(),state)
    if(gpu){
      gpu.step(pool,step,env)
      if(!gpu.ready())pool.step(step,env)
    }else pool.step(step,env)
  }

  function update(dt,state){
    bindAudio()
    const now=state.time??clock
    if(now+0.2<clock||now>clock+0.35){
      seek(now,state)
      return
    }
    const step=state.paused?0:dt
    clock=now
    director.update(step,state)
    const actors=director.actors()
    if(step>0)integrate(step,state)
    else followPlayer(state)
    chute.update(step||1/24,state,{anchor:state.playerPosition})
    flaps.update(step,state)
    audio.update(step,state,actors)
    if(view){
      view.syncTraffic(actors,clock,state)
      view.syncParticles(pool,context.getCamera?.()||camera)
      view.syncChute(chute,state,state.playerPosition)
      view.syncSuit(state)
    }
  }

  function render(){
    if(!view)return
    const state=bus.getState()
    view.syncParticles(pool,context.getCamera?.()||camera)
    view.syncChute(chute,state,state.playerPosition)
  }

  function seek(time,state){
    clock=time
    pool.reset()
    lastPlayer=null
    const sample=sampleState
    if(typeof sample==='function'){
      director.reset()
      const dt=1/24
      const particleFrom=Math.max(0,time-1.8)
      for(let t=0;t<time-1e-9;t+=dt){
        const snap=sample(t)
        director.update(dt,snap)
        if(t>=particleFrom){
          followPlayer(snap)
          emitPlumes(director.actors(),snap)
          pool.step(dt,{airDensity:snap.airDensity,wind:[2,0,0]})
        }
      }
      director.update(0,state)
    }else{
      director.seek(time,state)
      followPlayer(state)
      emitPlumes(director.actors(),state)
      for(let i=0;i<18;i++)pool.step(1/24,{airDensity:state.airDensity,wind:[2,0,0]})
    }
    chute.seek(time,state,{anchor:state.playerPosition})
    flaps.seek(time,state)
    update(0,state)
  }

  function snapshot(){
    return {
      trafficIds:director.actors().map(actor=>actor.id),
      trafficHistory:director.history(),
      particles:pool.liveCount(),
      backend:gpu?'compute':backend==='compute'?'cpu':backend,
      chuteSpan:chute.span(),
      trafficActive:trafficActive(bus.getState())
    }
  }

  function releaseToWorld({scene:worldScene,toRender:worldToRender}={}){
    if(!view||!worldScene)return
    if(typeof worldToRender==='function')view.setToRender(worldToRender)
    view.reparent(worldScene)
    const state=bus.getState()
    view.syncChute(chute,state,state.chute?.position||state.playerPosition)
  }

  function dispose(){
    offs.forEach(off=>off?.())
    audio.dispose()
    flaps.dispose()
    gpu?.dispose()
    view?.dispose()
  }

  return {
    update,render,seek,dispose,snapshot,releaseToWorld,
    director,pool,chute,audio,view,
    backend:gpu?'compute':(backend==='compute'?'cpu':backend)
  }
}

export {createFx as default}
