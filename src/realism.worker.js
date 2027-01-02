// Unified background simulation Web Worker for Endless Road realism experiment.
// Runs:
//  1) 480 Hz 4-corner car tire + suspension physics batches (Feature 1)
//  2) CPU dust, wet-road spray, and bouncing gravel particle simulation (Feature 3)
// Exact same pure-JS solver modules are also used by the main-thread synchronous fallback.

import {controls as applyControls} from './handling.js'
import {integrateRealism,PHYSICS_HZ} from './realism-physics.js'
import {RealismParticleSim} from './realism-particles.js'

let particleSim=null

self.onmessage=({data})=>{
  if(!data||typeof data!=='object')return

  if(data.type==='physicsBatch'){
    const t0=performance.now()
    const {epoch,steps,stepDt,input,req}=data
    const v=req.v
    v.chassis=req.chassis
    const r=req.r
    const clutch=input?.clutch||req.clutch||0
    const wet=!!req.wet
    const stepCount=Math.max(1,Math.min(32,steps|0))
    // Capture per-step motion + sprung pose trajectory (1/240s intervals, 10 floats/step) plus final 480 Hz state.
    const traj=new Float64Array(stepCount*10)
    for(let i=0;i<stepCount;i++){
      if(input)applyControls(v,input,stepDt)
      const angle=integrateRealism(v,r,stepDt,clutch,{wet})
      const k=i*10
      traj[k]=v.longitudinal
      traj[k+1]=v.lateral
      traj[k+2]=v.yawRate
      traj[k+3]=angle
      traj[k+4]=v.accel
      traj[k+5]=v.roll
      traj[k+6]=v.nod
      traj[k+7]=v.bob
      traj[k+8]=v.rpm
      traj[k+9]=v.wheelspin||0
      v.speed=Math.hypot(v.longitudinal,v.lateral)
      v.rolling+=v.longitudinal*stepDt
      v.time+=stepDt
    }
    const ms=performance.now()-t0
    const substeps=stepCount*Math.max(1,Math.round(stepDt*PHYSICS_HZ))
    delete v.chassis
    self.postMessage({
      type:'physicsResult',
      epoch,steps:stepCount,substeps,ms,
      traj,v
    },[traj.buffer])
    return
  }

  if(data.type==='particlesInit'){
    particleSim=new RealismParticleSim(data.maxCount||256)
    return
  }

  if(data.type==='particlesReset'){
    particleSim?.reset()
    return
  }

  if(data.type==='particlesStep'){
    const t0=performance.now()
    if(!particleSim||particleSim.maxCount!==(data.maxCount||256)){
      particleSim=new RealismParticleSim(data.maxCount||256)
    }
    const packed=particleSim.stepAndPack(data.frame)
    const ms=performance.now()-t0
    self.postMessage({
      type:'particlesResult',
      seq:data.seq,
      count:packed.count,
      carHits:packed.carHits,
      ms,
      posSize:packed.posSize,
      velMeta:packed.velMeta,
      colorAlpha:packed.colorAlpha
    },[packed.posSize.buffer,packed.velMeta.buffer,packed.colorAlpha.buffer])
  }
}
