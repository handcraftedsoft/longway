import {path,lanePosition} from './turnoffs.js'
import {band,clamp,mix,relax,frame,route,section,smooth,TAU,tunnels} from './route.js'
import {fovFromFocal} from './camera-pipeline.js'

const {sin,cos,abs,max,min,hypot,atan2,PI}=Math
// Physical 24 mm full-frame wide drone lens baseline (45.75° on 16:9).
const drone24=fovFromFocal(24,16/9)

// Drop below portal beams before the car reaches the tunnel. The camera
// travels behind it, so delay the climb until the whole rig has cleared.
function shelter(d){
  let low=0
  for(const [a,b] of tunnels)low=max(low,band(a-234,a-40,b+35,b+229,d))
  return low
}

// Follow a second point on the road instead of fixing a long boom to the
// rotating car. The wide orbit then glides across bends without whipping
// back and forth with each correction at the front wheels.
export function flight(v,r,aspect){
  if(r.ground){
    return {drone:true,side:15,back:42,height:27,aim:0,focusY:2.4,
      fov:drone24+18*smooth(1.53,.49,aspect),aperture:0}
  }
  if(v.branch){
    const line=path(v.branch,v.s),pass=v.branch==='pass'
    // Out over the lake the view should include the complete shore
    // and bell tower. Ease out and back before the forested exit.
    const cove=pass?0:band(344,506,691,843,v.u)
    // Float out over the valley on the exposed traverse. Its long
    // tangent gives room for the whole tower, the refuge and the car.
    const saddle=pass?band(964,1176,1442,1783,v.u):0
    // When driving on the quay, look down the open lane. From the
    // lake, roofs and foreground trees can hide the next input.
    const manual=v.player&&!v.assistance
    const quay=manual&&!pass
    const dist=quay?18:pass?53+34*saddle:34+4*cove
    const a=lanePosition(r,v.offset),p=line.at(max(0,v.u-dist))
    const shift=quay?-1.5:(pass?-6:15)+6*sin(v.u*.009)+cove*(39+6*cos(.039*v.u))+(manual?6:-32)*saddle
    const from=lanePosition(p,shift)
    const carry=max(0,dist-v.u)
    const dx=from.x-a.x+carry*sin(p.yaw),dz=a.s-from.s+carry*cos(p.yaw)
    const shot={drone:true,side:dx*cos(r.yaw)-dz*sin(r.yaw),back:dx*sin(r.yaw)+dz*cos(r.yaw),
      height:(pass?39:quay?29:21-1.91*cove)+4*cos(v.u*.013)+p.h-r.h-11.5*saddle,
      aim:0,focusY:5+(quay?0:cove*4.1)+(manual?21.4:24)*saddle,fov:(drone24-1.75)+3*cove+5*saddle+17*smooth(1.53,.49,aspect),aperture:0}
    // The physical fork can be crossed anywhere along the taper, in
    // either direction. Match the through-road shot at both ends and
    // interpolate in the branch frame so a lane change never cuts.
    const w=band(55,188,line.length-193,line.length-65,v.u)
    if(manual&&w<1){
      const q=frame(a.s)
      const main=flight({...v,branch:null,s:a.s,offset:a.x-q.x},q,aspect)
      const t=q.yaw-r.yaw
      const lateral=band(55,105,line.length-193,line.length-65,v.u)
      shot.side=mix(main.side*cos(t)+main.back*sin(t),shot.side,lateral)
      shot.back=mix(main.back*cos(t)-main.side*sin(t),shot.back,w)
      shot.height=mix(main.height+q.h-r.h,shot.height,w)
      shot.focusY=mix(main.focusY+q.h-r.h,shot.focusY,w)
      shot.fov=mix(main.fov,shot.fov,w)
    }
    return shot
  }
  const phase=TAU*v.s/1800
  const woods=band(14200,15100,21700,22400,r.d)
  const tunnel=shelter(r.d)
  const glide=(high,forest,low)=>mix(mix(high,forest,woods),low,tunnel)
  const trail=glide(61+10*cos(phase),18,9)*cos(r.yaw)
  const road=route(v.s-trail)
  const sweep=35*sin(phase+.32*sin(.5*phase))
  // Give the boom more room over water than over the cut into the hill.
  const side=sweep*(1-.68*r.alpine-.6*r.coast-.57*r.lake)+2.3*(r.lake-r.coast)
  const lateral=glide(mix(side,3,r.falls),.33,.33)
  const dx=road.x+lateral-r.x-v.offset
  const height=road.h-r.h+glide(30+11*sin(.5*phase-.86),3.72,2.42)
  const port=smooth(1.53,.49,aspect)
  return {
    drone:true,side:dx*cos(r.yaw)-trail*sin(r.yaw),back:dx*sin(r.yaw)+trail*cos(r.yaw),
    height,aim:0,focusY:.84+glide(10.5,1.26,.63),fov:glide(drone24,drone24-4.75,drone24-7.75)+18*port,aperture:0
  }
}

// Pointer travel is normalised by the viewport. Capture the current angle
// on re-grab so a second drag continues from the moving camera.
export class Look {
  constructor(){this.reset()}
  reset(){
    this.held=false
    this.yaw=this.pitch=this.fromX=this.fromY=this.x=this.y=0
    this.dx=this.dy=0
    this.elapsed=0
  }
  begin(){
    this.held=true
    this.x=this.yaw;this.y=this.pitch
  }
  drag(dx,dy){
    if(!this.held)return
    this.x=clamp(this.x+dx*TAU,-PI,PI)
    this.y=clamp(this.y-dy*2.1,-1,1)
  }
  release(){
    this.held=false
    this.elapsed=0
    this.fromX=this.yaw;this.fromY=this.pitch
    // A flick can begin and end between two 24 fps exposures. Keep
    // a little momentum from any unrendered movement in the spring.
    this.dx=this.x-this.yaw;this.dy=this.y-this.pitch
  }
  apply(shot,v,r,dt,aspect){
    if(this.held){
      this.yaw=dt?relax(this.yaw,this.x,15,dt):this.x
      this.pitch=dt?relax(this.pitch,this.y,15,dt):this.y
    }else if(this.yaw||this.pitch||this.dx||this.dy){
      // An entire drag can finish between two paused exposures. Hold
      // its endpoint for the still and start the return there on resume.
      if(!dt&&!this.elapsed){
        this.fromX=this.x;this.fromY=this.y
        this.dx=this.dy=0
      }
      // Critically damped return, evaluated from the release pose so
      // the timing is identical at 24 Hz, 60 Hz and after dropped frames.
      this.elapsed+=dt
      const t=this.elapsed*6.9
      if(t>13){this.reset();return}
      const spring=Math.exp(-t)
      this.yaw=(this.fromX*(1+t)+this.dx*t)*spring
      this.pitch=(this.fromY*(1+t)+this.dy*t)*spring
    }
    if(!this.yaw&&!this.pitch)return
    if(shot.cockpit||shot.forward){
      const yaw=clamp(this.yaw*.71,-1.59,1.59)
      shot.turn-=yaw
      shot.tilt=(shot.tilt||0)+clamp(this.pitch,-.51,.57)
      if(shot.cockpit){
        shot.side=(shot.side??-.322)+.064*sin(yaw)
        shot.back=(shot.back??.257)+.043*(1-cos(yaw))
        // Lean forward a little when looking across the seat. From
        // the headrest the two faces line up with the window divider.
        if(v.wishes){
          const across=smooth(.58,1.54,yaw)
          const tall=smooth(1.36,.47,aspect)
          shot.side=mix(shot.side,-.244-.085*tall,across)
          shot.back=mix(shot.back,-.049,across)
          shot.turn-=(.163-.05*tall)*across
          shot.tilt-=.087*across
          shot.fov=mix(shot.fov,61+25*tall,across)
        }
      }
      return
    }
    orbit(shot,v,r,this.yaw,this.pitch,aspect)
  }
}

function orbit(shot,v,r,yaw,pitch,aspect){
  const {side,back,height,drone}=shot
  const weight=smooth(0,.53,hypot(yaw,pitch))
  const reach=hypot(side,back)
  const range=hypot(reach,height-.84)
  const tunnel=shelter(r.d),trees=band(14200,15100,21700,22400,r.d)
  const clear=r.ground?0:max(tunnel,trees,r.falls,r.notch)
  // Under a roof, pan along the bore. Limit the angle rather than
  // compressing the arm against the car when looking out of the lane.
  const sign=Math.sign(back)
  const turn=atan2(side,abs(back))+sign*yaw
  const limit=x=>Math.asin(clamp(x/reach,-1,1))
  const confined=clamp(turn,limit(-3.34-v.offset),limit(3.34-v.offset))
  const azimuth=mix(turn,confined,clear)
  const angle=atan2(height-.84,reach)
  const elevation=clamp(angle+pitch*(1-clear),min(.039,angle),1.32)
  const horizontal=range*cos(elevation)
  const across=horizontal*sin(azimuth),behind=sign*horizontal*cos(azimuth)
  const span=drone?max(16,42-26*max(r.coast,r.lake,r.alpine)):9.2
  const arm=mix(1,min(1,(span-Math.sign(across)*v.offset)/max(.01,abs(across))),weight)
  shot.side=across*arm
  shot.back=behind*arm
  const high=.84+range*sin(elevation)
  shot.height=high
  // Keep the sightline above the bank when looking back across a bend.
  let dx=shot.side*cos(r.yaw)+shot.back*sin(r.yaw)
  const dz=shot.back*cos(r.yaw)-shot.side*sin(r.yaw)
  const end=route(v.s-dz)
  if(clear){
    const off=r.x+v.offset+dx-end.x
    // Correct the curve only once the orbit is pointing along the
    // road. Pulling a broadside shot towards the lane crops the axles.
    const shift=(clamp(off,-3.36,3.36)-off)*smooth(.78,.98,clear)
    dx+=shift
    shot.side+=shift*cos(r.yaw)
    shot.back+=shift*sin(r.yaw)
    const headroom=end.h-r.h+3.28
    shot.height=mix(high,min(headroom,high+pitch*2.8),tunnel)
  }
  const samples=r.ground?0:drone?12:4
  for(let j=1;j<=samples;j++){
    const t=j/samples,road=j===samples?end:route(v.s-dz*t)
    const off=r.x+v.offset+dx*t-road.x
    const floor=abs(off)<3.6?road.h:max(road.h,section(road,off).y)
    const pad=mix(.61,2.3,smooth(4,8,abs(off)))
    shot.height=max(shot.height,.84+(floor-r.h+pad-.84)/t)
  }
  shot.aim*=1-weight
  shot.focusY=mix(shot.focusY??height-shot.tilt*back,.84,weight)
  const distance=hypot(shot.side,shot.back,shot.height-.84)
  const frame=360/PI*Math.atan(2.69/(distance*min(1,aspect)))
  shot.fov=mix(shot.fov,min(86,max(shot.fov,frame)),weight)
  shot.aperture=0
}

// Portrait normally stops lowering the boom at road level. Keep that
// horizontal orbit, and use a further pull down on the passenger side
// to dolly in to the open window. Release uses the same look spring.
export function windowSeat(shot,look,v,r,aspect){
  const turn=-look.yaw
  const close=band(.09,.55,1.33,2.12,turn)*smooth(.08,.5,-look.pitch)
  if(!close)return
  const sideOn=smooth(.56,1.01,turn)
  const tall=smooth(1.36,.46,aspect)
  const angle=.31+turn-v.steer
  const reach=mix(2.16,1.92,sideOn)
  const back=-reach*cos(angle)
  // Stay on the near side of a tunnel wall, even when steering.
  const side=min(reach*sin(angle),3.34-v.offset)
  shot.side=mix(shot.side,side,close)
  shot.back=mix(shot.back,back,close)
  shot.height=mix(shot.height,1.16-.07*sideOn-r.pitch*back,close)
  // Leave room for both ear tips even on a very narrow display.
  const fov=max(23+4*sideOn+32*tall,360/PI*Math.atan(.266/aspect))
  shot.fov=mix(shot.fov,fov,close)
  shot.target=[mix(shot.aim,.665-.115*sideOn+.13*tall,close),
    mix(shot.focusY,1,close),(.099+.017*sideOn+.071*tall)*close]
}
