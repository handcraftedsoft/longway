import {parapet,bridgeCentre,bridgePlan,channelEdge} from './bridge-profile.js'
import {route} from './route.js'
import * as T from 'three/webgpu'
import {vehicleFrame,lanePosition} from './turnoffs.js'
import {stance} from './stance.js'
import {optics} from './optics.js'
import {mix,smooth} from './math.js'
const axis=new T.Vector3(0,1,0)
const focus=new T.Vector3(),relative=new T.Quaternion()
const perch=new T.Vector3(),grade=new T.Euler()
const arm=new T.Vector3()
const rigs=new WeakMap()

// At the verge the navigation frame changes from a surveyed tangent to
// a freely rotating chassis. Ease the eye around the car in world space.
// Interpolating the arm as a chord can send Drone right through the car.
function followAcrossVerge(camera,state,shot,x,z,r){
  const field=!!r.ground
  const now=state.time
  // Preflight may draw the highway at the same instant as a stored
  // off-road pose. A discontinuous move is a fresh rig, including while
  // paused. Measure station before render-origin rebasing.
  const s=(state.origin||0)-z
  const prior=rigs.get(camera)
  const dt=now-prior?.time
  const last=prior&&prior.view===shot.view&&prior.reset===state.recoveries&&
    dt>=0&&dt<.4&&Math.hypot(x-prior.x,s-prior.s)<=.01+125*dt?prior:null
  let transition,elapsed=0
  if(last){
    if(last.field!==field||last.branch!==state.branch){
      transition={from:last.pose,start:now,span:shot.drone?1.58:.51}
    }else transition=last.transition
  }
  const p=camera.position
  if(transition){
    const {from,start,span}=transition
    elapsed=now-start
    if(elapsed<span){
      const t=smooth(0,span,elapsed)
      // Unwrap the moving target relative to its previous bearing. A
      // car still turning across the verge can pass the antipode of
      // the original eye before the drone has finished its orbit.
      const prior=transition.bearing??from.angle
      const delta=Math.atan2(p.x-x,p.z-z)-prior
      transition.bearing=prior+Math.atan2(Math.sin(delta),Math.cos(delta))
      const angle=mix(from.angle,transition.bearing,t)
      const length=mix(from.length,Math.hypot(p.x-x,p.z-z),t)
      p.set(x+length*Math.sin(angle),mix(from.y,p.y,t),z+length*Math.cos(angle))
      focus.set(mix(from.fx+x,focus.x,t),mix(from.fy,focus.y,t),mix(from.fz+z,focus.z,t))
      camera.fov=mix(from.fov,camera.fov,t)
    }else transition=null
  }
  const pose={angle:Math.atan2(p.x-x,p.z-z),length:Math.hypot(p.x-x,p.z-z),y:p.y,
    fx:focus.x-x,fy:focus.y,fz:focus.z-z,fov:camera.fov}
  if(field&&r.crossing){
    belowDeck(camera,r,z,pose,now,last,shot.drone)
    bankView(camera,r,z,pose,last)
    pose.angle=Math.atan2(p.x-x,p.z-z)
    pose.length=Math.hypot(p.x-x,p.z-z)
    pose.fx=focus.x-x;pose.fy=focus.y;pose.fz=focus.z-z
    pose.fov=camera.fov
  }
  rigs.set(camera,{x,s,time:now,view:shot.view,reset:state.recoveries,branch:state.branch,field,pose,transition})
  return pose
}
// Keep a ray from the final eye to the belt line clear of the coping.
// Blend before reaching the abutment, so individual posts never pump the
// lens vertically. The eye can still orbit on either side of the bridge.
function overParapet(p,r,offset,origin){
  const c=r.crossing
  if(!c||r.branch||r.ground)return
  const distance=Math.max(c.from-r.d,r.d-c.to)
  const weight=smooth(62,14,distance)
  if(!weight||p.y-r.h>7)return
  const drift=p.x-route(origin-p.z).x-offset
  const room=Math.max(.66,parapet-.083-(offset-bridgeCentre)*Math.sign(drift))
  const rise=c.arches?.411:.18
  const floor=r.h+.84+rise*Math.max(1.7,(Math.abs(drift)+.16)/room)
  p.y+=Math.max(0,floor-p.y)*weight
}

// Below a crossing the girders are a ceiling. Bring the selected
// exterior lens down between the same bearings used for collision.
// Keep the arm in the opening as the driver turns or looks back.
function belowDeck(camera,{ground:g,crossing:c,d},z,pose,now,last,aerial){
  // The drone has a much longer arm. Begin the descent on the
  // shelf, before a few centimetres of ground rise can whip it back.
  const lip=aerial?-3.2:.47
  if(g.base>c.grade[0]-lip)return
  const x=g.x-route(g.s).x-bridgeCentre
  const distance=Math.max(c.from-d,d-c.to,x-channelEdge(c,1),channelEdge(c,-1)-x)
  const amount=smooth(34,9,distance)*smooth(lip,1.68,c.grade[0]-g.base)
  if(!amount)return
  const p=camera.position,dx=p.x-g.x,dz=p.z-z
  const span=Math.hypot(dx,dz)
  if(span<.01)return
  const scale=Math.min(1,7.8/span)
  let back=dz*scale
  const margin=c.arches?c.pier+1.02:1.14
  for(const bearing of bridgePlan(c).bearings){
    const gap=d-bearing
    // Ease back out when travelling alongside a row of columns.
    const room=gap*dz>0?Math.max(0,Math.abs(gap)-margin):7.8*smooth(0,6,Math.abs(gap))
    back=Math.sign(dz)*Math.min(Math.abs(back),room)
  }
  // Retain a three-quarter view if a column would push the lens
  // through the luggage. The edge of the span is open on both sides.
  const side=Math.sign(dx||1)*Math.sqrt(Math.max((dx*scale)**2,Math.min(5.1,span)**2-back*back))
  const height=Math.min(p.y,g.base+1.89,c.grade[0]-(c.arches?2.28:1.41))
  let angle=Math.atan2(side,back)
  const dt=now-last?.time
  if(last?.pose.bearing!==undefined&&dt>=0&&dt<.4){
    // Orbit around the belt line if the preferable side changes on
    // a tight turn. Never cut across the car to get to the other side.
    const prior=last.pose.bearing,turn=angle-prior
    angle=prior+Math.max(-3.8*dt,Math.min(3.8*dt,Math.atan2(Math.sin(turn),Math.cos(turn))))
  }
  pose.bearing=angle
  const length=Math.hypot(side,back)
  p.lerp(arm.set(g.x+Math.sin(angle)*length,Math.max(g.base+1.03,height),z+Math.cos(angle)*length),amount)
  focus.lerp(arm.set(g.x,g.base+.9,z),amount)
  const wide=Math.min(1.69,span/length)
  camera.fov=mix(camera.fov,Math.min(78,2*Math.atan(Math.tan(camera.fov*Math.PI/360)*wide)*180/Math.PI),amount)
}

// On a raised bank even an eye at window height can be inside
// the flange or arch. Look along the near bank until there is room
// under the span. Keep both the eye and the car on that side.
function bankView(camera,{ground:g,crossing:c,d},z,pose,last){
  const p=camera.position
  const deck=c.grade[0]
  const approach=Math.max(c.from-d,d-c.to)
  if(g.base>deck+3||approach>14)return
  const across=g.x-route(g.s).x-bridgeCentre
  const side=across<0?-1:1
  const gap=side*(across-channelEdge(c,side))
  if(gap<0||gap>18)return
  const dx=p.x-g.x,dz=p.z-z
  const span=Math.hypot(dx,dz)
  if(span<3.2)return
  // Include curvature along the sightline. Stay low enough to see
  // through an open bay without correcting the player's chosen orbit.
  const edge=gap+side*(dx+route(g.s).x-route(g.s-dz).x)
  if(edge>4.8)return
  const room=deck-Math.max(p.y,g.base+1.1)
  const amount=smooth(4.8,.6,edge)*smooth(0,.74,gap)*smooth(18,12,gap)*
    smooth(14,4,approach)*smooth(3,.4,g.base-deck)*
    (c.arches?smooth(5.4,2.3,room):smooth(1.354,.891,room))
  if(!amount)return
  const inward=Math.min(gap*.52,3.8,span*.7)
  const reach=Math.min(span,6.8)
  // Stay on the same side of a pier during a turn. Pick the nearer
  // tangent for a new shot, looking along the riverbank at each end.
  const turn=last?.pose.bankTurn??(d<c.from+10?-1:d>c.to-10?1:Math.sign(dz||1))
  pose.bankTurn=turn
  const back=turn*Math.sqrt(reach*reach-inward*inward)
  const x=route(g.s-back).x+bridgeCentre+across-side*inward
  p.lerp(arm.set(x,Math.min(p.y,g.base+1.68),z+back),amount)
  focus.lerp(arm.set(g.x,g.base+.84,z),amount)
  const ratio=span/Math.max(2.6,Math.hypot(p.x-g.x,p.z-z))
  camera.fov=Math.min(78,2*Math.atan(Math.tan(camera.fov*Math.PI/360)*ratio)*180/Math.PI)
}

export function frameCar(camera,state,shot={}){
  const {offset=0}=state,r=vehicleFrame(state),{x,s}=lanePosition(r,offset)
  const follow=state.player&&!state.assistance&&!shot.override&&!shot.rack&&!state.cockpit&&!shot.forward
  if(!follow)rigs.delete(camera)
  camera.near=state.cockpit?.026:.059
  if(shot.forward){
    camera.fov=shot.fov
    camera.position.set(shot.side,shot.height+(state.bob||0)*.69+(state.chassis?.cell[1]??0),shot.back)
    const plane=stance(r,offset,state.steer,state.chassis)
    camera.rotation.set(plane.pitch+(state.nod||0)*.73,plane.yaw,plane.bank+.48*(state.roll||0),'YXZ')
    camera.position.applyEuler(camera.rotation)
    camera.position.x+=x;camera.position.y+=plane.base;camera.position.z+=(state.origin||0)-s
    camera.rotation.x+=shot.tilt
    camera.rotation.y+=shot.turn||0
    if(shot.roll)camera.rotation.z+=shot.roll
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    return
  }
  if(state.cockpit){
    const {side=-.322,height=1.126,back=.257,tilt=-.143,fov=58.5,turn=0}=shot
    const bob=state.bob||0,roll=state.roll||0,nod=state.nod||0
    camera.fov=fov
    camera.position.set(side,height+bob,back)
    if(state.chassis)camera.position.add(arm.fromArray(state.chassis.cell))
    const plane=stance(r,offset,state.steer,state.chassis)
    camera.rotation.set(plane.pitch+nod,plane.yaw,plane.bank+roll,'YXZ')
    camera.position.applyEuler(camera.rotation)
    camera.position.x+=x;camera.position.y+=plane.base;camera.position.z+=(state.origin||0)-s
    if(shot.gaze)relative.copy(camera.quaternion).multiply(shot.gaze)
    camera.rotation.x+=tilt
    camera.rotation.y+=turn
    if(shot.gaze)camera.quaternion.slerp(relative,1-shot.settle)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    return
  }
  const {back=9.58,height=1.78,side=1.88,aim=.63,tilt=-.012,fov=36}=shot
  camera.fov=fov
  camera.position.set(side,height,back)
  if(shot.target)focus.fromArray(shot.target)
  else focus.set(aim,shot.focusY??height-tilt*back,0)
  if(shot.rack){
    const plane=stance(r,offset,state.steer,state.chassis)
    grade.set(plane.pitch,state.steer,plane.bank,'YXZ')
    const tip=(x,y,z)=>{
      perch.set(x,y,z).applyEuler(grade)
      perch.y+=plane.base-r.h
      return perch
    }
    // Interpolating the two eye positions directly swings the lens
    // fastest beside the rack. Turn the arm and extend it separately.
    const w=1-shot.rack
    arm.copy(tip(-.826,1.2284,3.0996))
    const settled=shot.perched??0
    const target=tip(.284,.9304-.023*settled,2.0166)
    arm.sub(target)
    const near=arm.length(),far=camera.position.sub(focus).length()
    arm.normalize().lerp(camera.position.normalize(),w)
    arm.setLength(near+(far-near)*w/(1+.22*shot.rack))
    focus.lerp(target,shot.rack*(2-shot.rack))
    camera.position.copy(focus).add(arm)
    if(shot.follow){
      perch.copy(shot.bird).applyEuler(grade)
      camera.position.addScaledVector(perch,.86*shot.follow)
      focus.addScaledVector(perch,shot.follow)
      focus.y+=.16*shot.bird.y*shot.follow
    }
    // Leave clearance when parked right beside a cutting.
    const over=-3.89-offset-camera.position.x
    if(over>0)camera.position.x+=over*over/(over+.61)
    const close=Math.max(19.5-6*settled,Math.atan(Math.tan(10*Math.PI/180)/camera.aspect)*360/Math.PI)
    camera.fov+=(close-camera.fov)*shot.rack
    shot.depth=optics({fov:camera.fov,focus:camera.position.distanceTo(focus),aperture:5.6/shot.rack},camera.aspect)
  }
  const yaw=r.yaw+(!r.ground&&state.player&&!state.assistance&&!shot.override&&!shot.drone&&!shot.rack?state.steer:0)
  camera.position.applyAxisAngle(axis,yaw)
  camera.position.x+=x
  camera.position.y+=r.h
  camera.position.z+=(state.origin||0)-s
  focus.applyAxisAngle(axis,yaw)
  focus.x+=x
  focus.y+=r.h
  focus.z+=(state.origin||0)-s
  if(r.ground&&!shot.target)focus.y=Math.max(r.h+.51,Math.min(r.h+2.07,focus.y))
  if(state.player&&!shot.override&&!shot.rack)overParapet(camera.position,r,offset,state.origin||0)
  const pose=follow&&followAcrossVerge(camera,state,shot,x,(state.origin||0)-s,r)
  if(r.ground?.terrain){
    // Follow the terrain along the arm too, so reversing below a ridge
    // or looking back across it never puts the lens below the surface.
    const dx=camera.position.x-x,dz=camera.position.z-((state.origin||0)-s)
    const n=shot.drone?14:6
    for(let j=1;j<=n;j++){
      const t=j/n,h=r.ground.terrain(x+t*dx,s-t*dz)
      camera.position.y=Math.max(camera.position.y,r.h+.84+(h-r.h-.47)/t)
    }
    if(pose)pose.y=camera.position.y
  }
  camera.lookAt(focus)
  if(shot.roll)camera.rotateZ(shot.roll)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}
