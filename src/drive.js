import {jointHeight,bridgeCentre} from './bridge-profile.js'
// The road is parametrised by station towards -Z, not arc length. The four
// tyres travel further across a traverse. Keep the odometer and gauges in
// metres along the actual driven path, independently of the chapter clock.
import {CRUISE,LANE,clamp,mix,relax,frame,noise,gravelBay} from './route.js'
import {junctionAhead,path,roadFrame,layby} from './turnoffs.js'
import {curvature,gripLimit,steeringRatio,wheelbase} from './steering.js'
import {Screen} from './weather.js'
import {Gestures} from './gestures.js'
import {drivetrain,ignition,select,nextGear,transmission,mounts,speedLimit} from './gearbox.js'

export const STEP=1/240, IDLE_RETURN=2.75
export const handsOff=Object.freeze({steering:0,throttle:0,brake:0})
const {abs,sin,cos,max,min,sqrt,atan2}=Math

export function initial(s=0,chassis) {
  const road=frame(s)
  const speed=CRUISE/cos(road.yaw)
  return {s,travel:s,time:s/CRUISE,speed,chassis,branch:null,u:0,choice:null,...drivetrain(speed,4,chassis),
    offset:LANE,steer:0,steering:0,wheel:0,brake:0,throttle:0,
    roll:0,bob:0,nod:0,accel:0,cruise:true,assistance:true,handsFree:IDLE_RETURN,
    open:!!chassis,color:0,wishes:false,wishTime:0,straightTime:0,cockpit:false}
}

export function damp(spring,target,freq,decay,dt) {
  spring.v+=(freq*freq*(target-spring.x)-2*freq*decay*spring.v)*dt
  spring.x+=spring.v*dt
  return spring.x
}
const suspension=()=>({x:0,v:0})

export class Drive {
  constructor(s=0,chassis) {
    this.state=initial(s,chassis)
    this.seek(s)
  }
  seek(s) {
    const {color,open,wishes,wishTime,cockpit,assistance,speed,rpm,shift,shiftTo,shake,shiftId}=this.state
    // A cut can land during the neutral traverse. Complete the requested
    // change so the car won't be stranded between two slots.
    const gear=shift<1?shiftTo:this.state.gear
    Object.assign(this.state,initial(s,this.state.chassis),{color,open,wishes,wishTime,cockpit,shake,shiftId})
    if(!assistance){
      this.pilot(false)
      Object.assign(this.state,drivetrain(speed,gear,this.state.chassis),{speed,rpm,shake,shiftId})
    }
    this.heave=suspension()
    this.bank=suspension()
    this.dive=suspension()
    this.lat=0
    this.residual=0
    this.road=frame(s)
    this.state.hands?.release()
    this.state.hands=new Gestures()
    this.state.screen=new Screen()
    this.state.screen.step(this.road,0)
    this.state.visits?.reset(s)
    this.rate=0
    this.inputsHeld=false
  }
  // Both navigation controls and the right indicator arm this turnout.
  // Continue driving the main road until the front of the taper.
  choose(id,on){
    const v=this.state,turn=junctionAhead(v)
    if(!turn||id&&id!==turn.id)return false
    v.choice=(on??!v.choice)?turn.id:null
    v.hands.split=!!v.choice
    v.hands.indicate(v.choice?1:0)
    if(v.choice)path(v.choice,v.s)
    return true
  }
  signal(side){
    const v=this.state,dir=v.hands.want===side?0:side
    if(junctionAhead(v)&&(dir===1||v.choice)){
      this.choose(null,dir===1)
      if(dir!==-1)return
    }
    v.hands.indicate(dir)
  }
  // Direct cuts and returning from the garage share the exact station
  // mapping with an ordinary drive. Never infer a point on a serpentine
  // from its highway station, which can occur three times.
  place(id,u){
    const v=this.state,line=path(id,v.s)
    if(!line||!Number.isFinite(u))return false
    const p=line.at(u)
    this.seek(p.s)
    v.u=p.u
    v.branch=id
    this.road=roadFrame(v)
    v.screen.step(this.road,0)
    if(v.assistance){
      v.speed=p.limit
      const gear=v.speed>13?3:v.speed>7?2:1
      Object.assign(v,drivetrain(v.speed,gear,v.chassis),{shake:v.shake,shiftId:v.shiftId})
    }
    return true
  }
  get gear(){return this.state.gear}
  ignite(){ignition(this.state)}
  shift(step){return this.select(nextGear(this.state,step))}
  select(gear){
    if(!select(this.state,gear))return false
    this.pilot(false)
    return true
  }
  // Explicit manual mode stays manual. A nudge while cruising temporarily
  // takes the wheel and resumes the original pace after both hands lift.
  pilot(on=!this.state.assistance) {
    this.state.cruise=this.state.assistance=on
    this.state.handsFree=on?IDLE_RETURN:0
  }
  tick(dt,controls=handsOff){
    this.residual+=min(.25,max(0,dt))
    while(this.residual+1e-10>=STEP){
      this.step(controls)
      this.residual-=STEP
    }
    return this.state
  }
  advanceClock(dt,throttle){
    const v=this.state,road=this.road
    v.time+=dt
    if(v.wishes&&!v.boarding){
      v.wishTime+=dt
      const quiet=v.speed>6&&abs(v.wheel)<.087&&abs(v.accel)<1.48&&!v.branch
      v.straightTime=quiet?v.straightTime+dt:max(0,min(29,v.straightTime)-dt*14)
    }else v.straightTime=0
    // Read the actual pedals first. Yielding must not disengage cruise
    // or hide a throttle blip from a bird sitting on the rack.
    return v.visits?.advance(v,road,throttle,dt)??Infinity
  }
  step({steering=0,brake=0,throttle=0,clutch=0}){
    const dt=STEP,v=this.state,road=this.road
    const base=v.chassis?.wheelbase??wheelbase,ratio=v.chassis?.steeringRatio??steeringRatio
    const held=abs(steering)>.002||throttle>.002||brake>.002||clutch>.002
    if(held){
      v.cruise=false
      v.handsFree=0
    }else{
      v.handsFree+=dt
      if(v.assistance&&v.handsFree>=IDLE_RETURN)v.cruise=true
    }
    this.inputsHeld=held
    const limit=this.advanceClock(dt,throttle)
    if(limit<2.18){
      throttle=0
      if(!v.cruise)brake=max(brake,-limit/5.7)
    }
    const branch=v.branch&&path(v.branch,v.s)
    const width=branch?1:cos(road.yaw),wheels=clamp(v.speed/5)
    // The touring driver slows and lines up before the priority board.
    // This controller is never run while the player is driving manually.
    const crossing=v.player&&!branch&&road.crossing
    const distance=crossing?max(crossing.from-road.d,road.d-crossing.to):Infinity
    const approach=clamp((135-distance)/108)
    const passage=approach*approach*(3-2*approach)
    const cruiseSpeed=branch?road.limit:v.choice?min(CRUISE/width,
      sqrt(13.5**2+2.5*max(0,path(v.choice,v.s).from-v.s))):mix(CRUISE/width,11.25,passage)
    const steeringLock=2.28
    v.steering=relax(v.steering,clamp(steering,-1,1),10,dt)
    v.throttle=relax(v.throttle,clamp(throttle),8,dt)
    const trust=clamp((v.handsFree-IDLE_RETURN)*1.2)
    const request=v.cruise?min(limit,clamp((cruiseSpeed-v.speed)*1.17,-2.25,2.18)):0
    const braking=max(clamp(brake),clamp(-request*.21-.11))
    v.brake=relax(v.brake,braking,17,dt)
    const drag=(.067+.00064*v.speed*v.speed+road.pitch*5.8)*wheels
    const force=transmission(v,dt,request,drag,road.pitch,clutch)
    v.accel=relax(v.accel,force,v.shift<1?22:v.brake>.1?12:7.5,dt)
    v.speed=clamp(v.speed+v.accel*dt,0,speedLimit)
    if(v.speed===0&&v.accel<0||v.speed===speedLimit&&v.accel>0)v.accel=0

    // Low-speed bicycle response. Blend to a bounded lateral velocity above
    // walking pace. The verge gently pushes back before a tyre leaves the road.
    const lane=mix(LANE+.059*sin(v.s*.0137)+.046*cos(v.s*.0263),bridgeCentre,passage)
    const laneRate=clamp((lane-v.offset)*1.14,-1.53,1.53)
    const bay=v.branch==='pass'?layby(v.u):0
    const terrace=v.branch?0:gravelBay(road.d)
    const right=2.4+bay+terrace
    const shrink=bay?max(0,bay-layby(v.u+v.speed*.83)):
      terrace?max(0,terrace-gravelBay(road.d+v.speed*.83)):0
    const rate=min(v.cruise?laneRate*mix(.55,1,trust):v.steering*steeringLock,
      shrink?max(-v.speed*.156,(right-shrink-v.offset-.195)*1.46):Infinity)
    // At crawling speed it can take several metres of forward travel
    // to straighten up. Reserve the transverse distance of that arc,
    // including the time the steering wheel takes to cross centre.
    const toward=Math.sign(rate)
    const outward=max(0,-v.steer*toward)
    const recovery=((1-cos(outward))/curvature(gripLimit,v.chassis)+
      sin(outward)*(v.speed*.125-base*.44))/width
    const lead=max(0,recovery,.146*this.lat*toward)
    const left=v.visits?.left??-2.4
    const boundary=toward<0?-left-.058:right-.058
    const margin=clamp((boundary-v.offset*toward-lead)/.47)
    const verge=clamp((abs(v.offset)-(v.offset<0?2.29:right-.11))/.11)*Math.sign(v.offset)
    const need=(rate*margin-verge*.74)*wheels
    // The lane controller asks for a direction of travel. The rack
    // drives the front axle and yaw together, with a little lead for
    // the bend. At rest the driver can turn the wheel in place.
    // Follow the offset lane's radius. The body centre leads the
    // rear contact by half a wheelbase. Feed the geometric curvature
    // forward even with manual gears, leaving the wheel free to steer.
    const ahead=branch?branch.at(v.u+.053*v.speed).k:0
    const k=ahead/(1+ahead*v.offset)
    const target=-atan2(need*width,max(7.6,v.speed))-Math.atan(base*k*.5)
    const rateWanted=(branch?k*v.speed:this.rate)+(target-v.steer)*(v.cruise?4.6:8.4)
    const shaft=Math.atan2(rateWanted*base,max(.5,v.speed))*ratio
    const parked=-v.steering*gripLimit*mix(1,margin,clamp(v.speed/.091))
    const angle=mix(parked,clamp(shaft,-gripLimit,gripLimit),clamp(v.speed/.38))
    v.wheel=relax(v.wheel,angle,19,dt)
    // Integrate a rear-axle arc. The body centre is half a wheelbase
    // ahead of it. Recover the road-relative heading from the actual
    // change in the road tangent, not the controller's smoothed estimate.
    const arc=v.speed*dt
    const turn=arc*curvature(v.wheel,v.chassis)
    const heading=road.yaw+v.steer+turn*.5
    const lateral=base*sin(turn*.5)
    const forward=arc*cos(road.pitch)
    v.travel+=arc
    let then,shift
    if(branch){
      const angle=v.steer+turn*.5
      v.u+=(forward*cos(angle)-lateral*sin(angle))/(1+v.offset*road.k)
      if(v.u>=branch.length){
        v.s=branch.to+max(0,v.u-branch.length)*cos(road.yaw)
        v.branch=null
        v.u=0
        then=frame(v.s)
      }else{
        then=roadFrame(v)
        v.s=then.s
      }
      const mid=angle-(then.yaw-road.yaw)*.5
      shift=-forward*sin(mid)-lateral*cos(mid)
    }else{
      v.s+=forward*cos(heading)-lateral*sin(heading)
      then=frame(v.s)
      shift=-forward*sin(heading)-lateral*cos(heading)-(then.x-road.x)
      if(v.choice){
        const line=path(v.choice,v.s)
        if(v.s>=line.from){
          v.u=max(0,(v.s-line.from)/cos(then.yaw))
          v.branch=v.choice
          v.choice=null
          then=roadFrame(v)
          v.s=then.s
        }
      }
    }
    v.steer+=turn-(then.yaw-road.yaw)
    const previous=this.lat
    this.lat=shift/dt
    v.offset=clamp(v.offset+shift,left,right)
    const yawRate=(then.yaw-road.yaw)/dt
    this.rate=relax(this.rate,yawRate,8,dt)
    this.road=then

    v.screen.step(then,dt)
    v.hands.step(v,dt,branch?branch.length-v.u:Infinity)
    const shoulder=clamp((abs(v.offset)-1.95-(v.offset>0?bay:0))*2.5)
    const pressure=(this.lat-previous)/dt
    const bank=clamp((pressure*.33-this.rate*v.speed)*.0067,-.032,.032)
    // Static crossfall is in the wheel plane. Only the spring response
    // acts between that plane and the sprung body.
    v.roll=damp(this.bank,bank,9.1,.79,dt)
    mounts(v,dt)
    const pitch=clamp(v.accel*.004,-.023,.014)
    const undulation=(then.pitch-road.pitch)/dt
    const axle=(v.chassis?.wheelbase??wheelbase)*.5*cos(then.yaw+v.steer)
    const front=jointHeight(then.crossing,then.d+axle),rear=jointHeight(then.crossing,then.d-axle)
    v.nod=damp(this.dive,pitch+(front-rear)*.37-undulation*.047,9.8,.64,dt)+v.kick*.005+v.tremor*.00043
    const ripple=noise(v.s*.264,10.14)-.5+.311*(noise(v.s*1.43,25.67)-.5)
    const bump=(front+rear)*.5+ripple*(.011+.036*shoulder)-.008*undulation*v.speed
    v.bob=damp(this.heave,bump,13.8,.63,dt)+v.tremor*.00067
  }
}
