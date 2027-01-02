// Main-thread bridge for the unified realism Web Worker (480 Hz physics + CPU particles),
// with seamless, bit-identical synchronous fallback whenever Worker is disabled,
// unavailable (e.g. Node unit tests / restricted WebViews), or invalidated by a
// sudden input/collision discontinuity.

import {applyPhysicsResult,packPhysicsRequest,PHYSICS_HZ} from './realism-physics.js'

const {abs}=Math

export class RealismWorkerBridge {
  constructor(enabled=true,lazy=false){
    this.enabled=!!enabled&&typeof Worker==='function'
    this.worker=null
    this.epoch=0
    this.pendingMeta=null
    this.readyPhysics=null
    this.particleSeq=0
    this.readyParticles=null
    this.stats={
      workerActive:false,
      physicsHz:PHYSICS_HZ,
      workerBatches:0,
      workerSubsteps:0,
      fallbackSubsteps:0,
      workerPhysicsAvgMs:0,
      particleWorkerSteps:0,
      particleFallbackSteps:0,
      workerParticlesAvgMs:0
    }
    if(this.enabled&&!lazy)this.start()
  }

  start(){
    if(this.worker||!this.enabled)return
    try{
      this.worker=new Worker(new URL('./realism.worker.js',import.meta.url),{type:'module'})
      this.worker.onmessage=({data})=>this.onMessage(data)
      this.worker.onerror=()=>{
        this.stats.workerActive=false
        this.dispose()
      }
      this.stats.workerActive=true
    }catch{
      this.worker=null
      this.enabled=false
      this.stats.workerActive=false
    }
  }

  onMessage(data){
    if(!data)return
    if(data.type==='physicsResult'){
      const meta=this.pendingMeta
      this.pendingMeta=null
      if(data.epoch===this.epoch&&meta&&meta.epoch===data.epoch){
        this.readyPhysics={res:data,meta,cursor:0}
      }
      const n=++this.stats.workerBatches
      this.stats.workerPhysicsAvgMs+=(data.ms-this.stats.workerPhysicsAvgMs)/Math.min(n,60)
      return
    }
    if(data.type==='particlesResult'){
      this.readyParticles=data
      const n=++this.stats.particleWorkerSteps
      this.stats.workerParticlesAvgMs+=(data.ms-this.stats.workerParticlesAvgMs)/Math.min(n,60)
    }
  }

  invalidatePhysics(){
    this.epoch++
    this.readyPhysics=null
    this.pendingMeta=null
  }

  // Schedule a predictive 1-frame (10 x 1/240s = 20 x 480 Hz substeps) physics batch
  // immediately after frame N submits so the worker finishes during the ~30ms GPU window.
  schedulePhysics(v,r,controls,steps,stepDt,wet){
    if(!v.player||v.assistance||v.ground)return
    if(!this.worker&&this.enabled)this.start()
    if(!this.worker)return
    if(this.pendingMeta)return
    const epoch=++this.epoch
    this.readyPhysics=null
    const inputSnap={
      steering:controls?.steering||0,
      throttle:controls?.throttle||0,
      brake:controls?.brake||0,
      handbrake:controls?.handbrake||0,
      clutch:controls?.clutch||0
    }
    this.pendingMeta={
      epoch,input:inputSnap,s:v.s,u:v.u,branch:v.branch,offset:v.offset,
      gear:v.gear,shiftId:v.shiftId,wet:!!wet
    }
    const req=packPhysicsRequest(v,r,stepDt,inputSnap.clutch,wet)
    this.worker.postMessage({type:'physicsBatch',epoch,steps,stepDt,input:inputSnap,req})
  }

  // Consume a slice [cursor .. cursor + sliceCount) from a completed worker trajectory
  // so intermediate cadence ticks (2-4 steps) seamlessly share one 10-step (20 x 480 Hz) batch.
  takePhysicsSlice(v,controls,count,wet){
    const entry=this.readyPhysics
    if(!entry||count<=0)return null
    const {res,meta,cursor}=entry
    const remaining=res.steps-cursor
    if(remaining<=0||v.ground||v.assistance){
      this.readyPhysics=null
      return null
    }
    const inp=meta.input
    const tol=cursor===0?0.05:1.5
    if(
      abs((controls?.steering||0)-inp.steering)>0.02||
      abs((controls?.throttle||0)-inp.throttle)>0.02||
      abs((controls?.brake||0)-inp.brake)>0.02||
      abs((controls?.handbrake||0)-inp.handbrake)>0.02||
      abs((controls?.clutch||0)-inp.clutch)>0.02||
      (cursor===0&&(abs(v.s-meta.s)>tol||abs(v.offset-meta.offset)>0.03))||
      meta.branch!==v.branch||
      meta.gear!==v.gear||
      meta.shiftId!==v.shiftId||
      meta.wet!==!!wet
    ){
      this.readyPhysics=null
      return null
    }
    const take=Math.min(count,remaining)
    const start=cursor
    entry.cursor+=take
    const finished=entry.cursor>=res.steps
    if(finished)this.readyPhysics=null
    const subPerStep=Math.max(1,Math.round(res.substeps/Math.max(1,res.steps)))
    this.stats.workerSubsteps+=take*subPerStep
    return {res,start,take,finished}
  }
  // Backwards-compatible alias for unit tests requesting an exact full batch
  takePhysicsBatch(v,controls,steps,wet){
    const entry=this.readyPhysics
    if(!entry||entry.res.steps!==steps||entry.cursor!==0)return null
    const slice=this.takePhysicsSlice(v,controls,steps,wet)
    return slice?slice.res:null
  }

  applyBatchEnd(v,res){
    v.steering=res.v.steering
    v.throttle=res.v.throttle
    v.brake=res.v.brake
    v.handbrake=res.v.handbrake
    v.rack=res.v.rack
    v.wheel=res.v.wheel
    return applyPhysicsResult(v,{v:res.v,angle:0})
  }

  // Feature 3 particle worker messaging (non-blocking 1-frame overlap).
  initParticles(maxCount){
    this.worker?.postMessage({type:'particlesInit',maxCount})
  }

  resetParticles(){
    this.readyParticles=null
    this.worker?.postMessage({type:'particlesReset'})
  }

  submitParticles(frame,maxCount){
    if(!this.worker&&this.enabled){
      this.start()
      if(this.worker&&maxCount)this.initParticles(maxCount)
    }
    if(!this.worker)return false
    this.worker.postMessage({type:'particlesStep',seq:++this.particleSeq,maxCount,frame})
    return true
  }

  consumeParticles(){
    const res=this.readyParticles
    this.readyParticles=null
    return res
  }

  dispose(){
    if(this.worker){
      this.worker.terminate()
      this.worker=null
    }
    this.stats.workerActive=false
    this.readyPhysics=null
    this.pendingMeta=null
    this.readyParticles=null
  }
}
