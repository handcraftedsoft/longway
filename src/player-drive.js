import {TILE} from './route.js'
import {bridgeCentre} from './bridge-profile.js'
// Live driving. The original Drive remains the opt-in scenic controller
// and the fixed-timeline rig used by the opener and the photographic lab.
import {Drive,STEP,damp,handsOff} from './drive.js'
import {clamp,noise} from './math.js'
import {path} from './turnoffs.js'
import {drivetrain,mounts,speedLimit} from './gearbox.js'
import {controls,integrate} from './handling.js'
import {advanceRoad,collide,obstructed,readContacts,roadLip} from './road-contact.js'
import {contactLimit,groundContact} from './offroad.js'
import {headStrike} from './obstacle-contact.js'
import {stance} from './stance.js'
import {classifyTyreSurface,createSuspensionState,integrateRealism,PHYSICS_HZ} from './realism-physics.js'

const {abs,sin,cos,hypot,min}=Math
const tyre=()=>({offset:0,bump:0,grip:0,muEff:0,soil:0,surface:'asphalt',surfaceId:0,wetness:0,snowAmt:0,load:0,slipLat:0,slipLong:0,compression:0,spin:0,skidEnergy:0})

function atPassage(r){
  const c=!r.branch&&r.crossing
  return c&&r.d>=c.from-100&&r.d<c.to+34
}
function aligned(v){
  return abs(v.offset-bridgeCentre)<.49&&abs(sin(v.steer))<.07
}

export class PlayerDrive extends Drive {
  constructor(s=0,chassis,{automatic=false,cruise=false,rolling=false,realism=null,workerBridge=null}={}){
    super(s,chassis)
    this.rollingStart=rolling&&!cruise
    this.realism=realism
    this.workerBridge=workerBridge
    this.fallbackSubsteps=0
    const v=this.state
    Object.assign(v,{player:true,automatic,tyres:Array.from({length:4},tyre),recoveries:0,susp:createSuspensionState()})
    super.pilot(cruise)
    this.resetMotion(cruise||rolling?v.speed:0)
  }
  get realismStats(){
    const s=this.workerBridge?.stats
    return {
      enabled:!!this.realism?.physics,
      wet:!!this.realism?.wet,
      physicsHz:this.realism?.physics?PHYSICS_HZ:240,
      workerActive:!!s?.workerActive,
      workerBatches:s?.workerBatches||0,
      workerSubsteps:s?.workerSubsteps||0,
      fallbackSubsteps:this.fallbackSubsteps,
      workerPhysicsAvgMs:+(s?.workerPhysicsAvgMs||0).toFixed(3)
    }
  }
  prefetchWorker(input){
    if(!this.realism?.physics||!this.workerBridge||this.state.assistance||this.state.ground)return
    if(!this.state.ground)readContacts(this.state,this.road)
    this.workerBridge.schedulePhysics(this.state,this.road,input,10,STEP,this.realism.wet)
  }
  resetMotion(speed){
    const v=this.state
    this.lastPavement=null
    this.workerBridge?.invalidatePhysics()
    const gear=speed>16?4:speed>11?3:speed>6?2:1
    Object.assign(v,drivetrain(speed,gear,v.chassis),{shake:v.shake,shiftId:v.shiftId,
      parked:!speed,speed,longitudinal:speed,lateral:0,yawRate:0,lateralG:0,
      handbrake:0,rack:0,frontSlip:0,rearSlip:0,frontLoad:0,rearLoad:0,rightLoad:.5,
      ground:null,loose:0,kerb:0,impact:0,wheelspin:0,rearSpeed:speed,rolling:v.travel,rearTravel:v.travel,
      awaitRelease:false,susp:createSuspensionState()})
    for(const contact of v.tyres)Object.assign(contact,tyre())
  }
  seek(s){
    super.seek(s)
    const v=this.state
    if(v.player)this.resetMotion(v.assistance||this.rollingStart?v.speed:0)
  }
  place(id,u){
    if(!super.place(id,u))return false
    this.resetMotion(this.state.assistance||this.rollingStart?this.road.limit:0)
    return true
  }
  parkHere(pose){
    const {offset,steer,home}=pose
    const v=this.state
    if(v.assistance)return
    this.resetMotion(0)
    v.offset=offset
    v.steer=steer
    // Re-sample the resident triangles with the new wheelbase. The old
    // level distinguishes the riverbed from a deck directly overhead.
    const fitted=groundContact(v,this.road,STEP,this.terrain,undefined,pose)
    if(v.ground||!fitted)this.lastPavement=home
    else readContacts(v,this.road)
  }
  // A car change preserves the actual parking spot. Check the replacement
  // body, roof and luggage using its own wheelbase and contact plane.
  roomFor(chassis,open=false){
    const {s,branch,u,offset,steer,ground,assistance}=this.state
    if(assistance)return true
    const next=new PlayerDrive(s,chassis)
    if(branch)next.place(branch,u)
    next.terrain=this.terrain
    next.state.open=!!chassis||open
    next.parkHere({offset,steer,level:ground?.base,pitch:ground?.pitch,bank:ground?.bank})
    if(ground?.below&&!next.state.ground?.below)return false
    return !obstructed(next.state,next.road,this.terrain)
  }
  canFitRoof(open){
    const v=this.state
    return open||!v.ground?.below||!headStrike({...v,open},this.road,v.ground)
  }
  ignite(){
    super.ignite()
    const v=this.state
    if(!v.assistance){
      v.throttle=v.brake=v.handbrake=0
      v.gear=v.shiftFrom=v.shiftTo=1
      v.longitudinal=v.lateral=v.yawRate=0
      v.parked=true
    }
  }
  select(gear){
    if(!super.select(gear))return false
    this.state.automatic=false
    this.workerBridge?.invalidatePhysics()
    return true
  }
  shift(step){
    if(step!==1&&step!==-1)return false
    return super.shift(step)
  }
  setAutomatic(on){
    const v=this.state
    if(on&&(v.longitudinal<-.45||v.shift<1&&v.shiftTo<0))return false
    // Cruise always chooses its own ratios. This switch sets the
    // transmission to use once the player takes the wheel again.
    v.automatic=on
    if(on)v.firstPending=v.reversePending=false
    if(on&&v.gear===-1)super.select(1)
    return true
  }
  pilot(on=!this.state.assistance){
    const v=this.state
    if(on&&!v.assistance){
      if(v.awaitRelease)return false
      // Only hand over on the carriageway. Do not snap a sideways car
      // onto an unrelated lane or engage a forward gear in reverse.
      if(atPassage(this.road)&&!aligned(v))return false
      if(v.ground||abs(v.offset)+.96>roadLip(this.road,v.offset)||v.gear<0||v.shiftTo<0||v.longitudinal<-.45||v.speed>speedLimit||cos(v.steer)<cos(.38)||abs(v.offset)>2.4)return false
      v.steer=Math.atan2(sin(v.steer),cos(v.steer))
      v.firstPending=v.reversePending=false
      v.loose=v.kerb=v.frontSlip=v.rearSlip=v.wheelspin=0
      v.parked=false
      v.handbrake=0
      for(const contact of v.tyres)contact.bump=0
    }
    if(!on&&v.assistance){
      v.longitudinal=v.speed
      v.lateral=0
      v.yawRate=this.rate
      v.rolling=v.rearTravel=v.travel
      v.rack=v.wheel
    }
    super.pilot(on)
    this.workerBridge?.invalidatePhysics()
    return true
  }
  // Both renderers keep at least the neighbouring tiles around a
  // stationary car. Beyond that, a long detached trip may have evicted
  // the recovery leg. Load it under cover before moving the player.
  recoveryStream(){
    const home=this.lastPavement
    if(home&&abs(home.s-this.state.s)>TILE)return home.s
  }
  recover(waitForRelease=false){
    const v=this.state,{time,travel}=v
    const {s,branch,u}=this.lastPavement??v
    const residual=this.residual
    this.pilot(false)
    this.rollingStart=false
    // A mountain turnout can be hundreds of metres above the main
    // road at this station. Recover on the leg the player left.
    if(branch){
      v.s=s
      super.place(branch,u)
    }else super.seek(s)
    Object.assign(v,{time,travel})
    this.resetMotion(0)
    this.residual=residual
    v.awaitRelease=waitForRelease
    v.recoveries++
  }
  tick(dt,input=handsOff){
    if(this.state.assistance){
      const out=super.tick(dt,input)
      if(this.realism?.particles||this.realism?.wet){
        readContacts(out,this.road)
        const forcedWet=!!this.realism.wet
        for(let i=0;i<4;i++){
          const t=out.tyres[i]
          const s=classifyTyreSurface(out,this.road,t,forcedWet)
          t.surface=s.name;t.surfaceId=s.id;t.wetness=s.wetness;t.snowAmt=s.snowAmt
          t.load=2.45;t.slipLat=0;t.slipLong=0;t.spin=0;t.skidEnergy=0
        }
      }
      return out
    }
    if(!this.realism?.physics||!this.workerBridge||this.state.ground){
      return super.tick(dt,input)
    }
    this.residual+=min(.25,Math.max(0,dt))
    const count=Math.floor((this.residual+1e-10)/STEP)
    if(count<=0)return this.state
    const slice=this.workerBridge.takePhysicsSlice(this.state,input,count,this.realism.wet)
    if(!slice){
      while(this.residual+1e-10>=STEP){
        this.step(input)
        this.residual-=STEP
      }
      return this.state
    }
    // Apply the worker-solved 480 Hz trajectory slice across road projection & collision steps.
    // If a wall hit or off-road transition occurs mid-slice, bail out cleanly to sync fallback.
    const v=this.state,{res:batch,start,take,finished}=slice,traj=batch.traj
    let completed=0
    for(let i=0;i<take;i++){
      if(v.awaitRelease||v.assistance||v.ground){break}
      const road=this.road,heading=road.yaw+v.steer
      const k=(start+i)*10
      const ux=traj[k],uy=traj[k+1],spin=traj[k+2],turn=traj[k+3]
      const mid=heading+.5*turn
      const forward=ux*STEP*cos(road.pitch),left=uy*STEP
      const dx=-forward*sin(mid)-left*cos(mid),ds=forward*cos(mid)-left*sin(mid)
      let next=dx||ds?advanceRoad(v,road,dx,ds,heading+turn):road
      const preImpact=v.impact
      next=collide(v,next,this.terrain,{dx,ds,turn})??next
      const lip=contactLimit(v,next,this.terrain?.compact)
      if(v.impact>0||abs(v.offset)>=lip){
        v.impact=preImpact
        this.workerBridge.invalidatePhysics()
        break
      }
      this.road=next
      this.advanceClock(STEP,input.throttle||0)
      v.longitudinal=ux;v.lateral=uy;v.yawRate=spin;v.accel=traj[k+4]
      v.roll=traj[k+5];v.nod=traj[k+6];v.bob=traj[k+7];v.rpm=traj[k+8];v.wheelspin=traj[k+9]
      v.speed=hypot(ux,uy)
      v.travel+=v.speed*STEP
      v.rolling+=ux*STEP
      v.rearSpeed=(ux+v.wheelspin)*(1-(v.handbrake||0))
      v.rearTravel+=v.rearSpeed*STEP
      v.screen.step(next,STEP)
      v.hands.step(v,STEP,v.branch?path(v.branch,v.s).length-v.u:Infinity)
      mounts(v,STEP)
      completed++
    }
    this.residual-=completed*STEP
    if(completed===take&&finished){
      readContacts(v,this.road)
      this.workerBridge.applyBatchEnd(v,batch)
      this.inputsHeld=!!(input.steering||input.throttle||input.brake||input.clutch||input.handbrake)
    }else if(completed>0){
      readContacts(v,this.road)
      this.inputsHeld=!!(input.steering||input.throttle||input.brake||input.clutch||input.handbrake)
    }
    // Finish any remaining steps synchronously (e.g. if slice was shorter than count or bailed on collision).
    while(this.residual+1e-10>=STEP){
      this.step(input)
      this.residual-=STEP
    }
    return this.state
  }
  step(input){
    const v=this.state,dt=STEP
    if(v.awaitRelease){
      if(input.throttle>.035)input={...input,throttle:0}
      else v.awaitRelease=false
    }
    if(v.assistance){
      // The photographic controller has no shoulder physics. A driver
      // steering into the narrowing takes real control immediately.
      const crossing=atPassage(this.road)
      if(!input.handbrake&&!(crossing&&(abs(input.steering||0)>.002||!aligned(v))))return super.step(input)
      this.pilot(false)
    }
    const road=this.road,heading=road.yaw+v.steer
    const prior=v.ground,offset=v.offset,steer=v.steer
    if(prior&&!this.lastPavement)this.lastPavement={s:v.s,u:v.u,branch:v.branch}
    const previous=prior&&{s:v.s,u:v.u,branch:v.branch,offset:v.offset,steer:v.steer}
    this.inputsHeld=!!(input.steering||input.throttle||input.brake||input.clutch||input.handbrake)
    this.advanceClock(dt,input.throttle||0)
    controls(v,input,dt)
    const useRealism=!!this.realism?.physics
    if(useRealism&&!v.ground)readContacts(v,road)
    const turn=useRealism
      ?(this.fallbackSubsteps+=Math.max(1,Math.round(dt*PHYSICS_HZ)),integrateRealism(v,road,dt,input.clutch||0,{wet:this.realism.wet}))
      :integrate(v,road,dt,input.clutch||0)
    const mid=heading+.5*turn
    const forward=v.longitudinal*dt*cos(prior?.pitch??road.pitch),left=v.lateral*dt*cos(prior?.bank||0)
    const dx=-forward*sin(mid)-left*cos(mid),ds=forward*cos(mid)-left*sin(mid)
    let next=dx||ds?advanceRoad(v,road,dx,ds,heading+turn):road
    next=collide(v,next,this.terrain,{dx,ds,turn})??next
    const lip=contactLimit(v,next,this.terrain?.compact)
    if(prior||abs(v.offset)>=lip){
      let departure
      if(!prior&&abs(offset)<roadLip(road,offset,this.terrain?.compact)){
        departure=stance(road,offset,steer,v.chassis)
        departure.vertical=v.longitudinal*sin(departure.pitch)-v.lateral*sin(departure.bank)
      }
      if(!groundContact(v,next,dt,this.terrain,departure)&&prior){
        // The next tyre would penetrate a vertical face. Retain the
        // last physical point, never a station on the road centreline.
        Object.assign(v,previous)
        v.impact=hypot(v.longitudinal,v.lateral)
        v.longitudinal=v.lateral=v.yawRate=0
        next=road
        groundContact(v,next,dt,this.terrain)
      }
      if(!v.ground){
        this.lastPavement=null
        readContacts(v,next)
      }
    }else if(next.crossing||next.branch==='harbour')readContacts(v,next)
    this.road=next
    v.speed=hypot(v.longitudinal,v.lateral)
    v.travel+=v.speed*dt
    v.rolling+=v.longitudinal*dt
    v.rearSpeed=(v.longitudinal+v.wheelspin)*(1-v.handbrake)
    v.rearTravel+=v.rearSpeed*dt
    v.screen.step(next,dt)
    v.hands.step(v,dt,v.branch?path(v.branch,v.s).length-v.u:Infinity)
    mounts(v,dt)
    if(!useRealism){
      const [lf,lr,rf,rr]=v.tyres
      const heave=(lf.bump+lr.bump+rf.bump+rr.bump)*.25
      const cross=(rf.bump+rr.bump-lf.bump-lr.bump)*.5
      const pitch=(lf.bump+rf.bump-lr.bump-rr.bump)*.5
      const bump=(noise(v.rolling*.44,1.61)-.5)*(.008+.044*v.loose)*min(v.speed/3,1)
      const grade=v.ground?.pitch??next.pitch
      const rise=clamp((grade-(prior?.pitch??road.pitch))/dt,-2.7,2.7)
      const roll=clamp(-v.lateralG*.061+cross*.57,-.116,.116)
      const nod=clamp(v.accel*.0045+pitch*.37-rise*.04,-.082,.082)
      v.roll=damp(this.bank,roll,9.8,.74,dt)
      v.nod=damp(this.dive,nod,10.4,.65,dt)+v.kick*.005+v.tremor*.00043
      v.bob=damp(this.heave,heave+bump-clamp(.006*rise*v.speed,-.046,.046)-.102*(v.ground?.landing||0),14,.64,dt)+v.tremor*.00067
    }
  }
}
