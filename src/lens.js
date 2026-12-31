import {parapet,bridgeCentre} from './bridge-profile.js'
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
function followAcrossVerge(camera,state,shot,x,z,field){
  const now=state.time
  const last=rigs.get(camera)
  let transition,elapsed=0
  if(last&&last.view===shot.view&&last.reset===state.recoveries&&now>=last.time&&now-last.time<.4){
    if(last.field!==field){
      transition={from:last.pose,start:now,span:shot.drone?1.58:.51}
    }else transition=last.transition
  }
  const p=camera.position
  if(transition){
    const {from,start,span}=transition
    elapsed=now-start
    if(elapsed<span){
      const t=smooth(0,span,elapsed)
      const next=Math.atan2(p.x-x,p.z-z),delta=next-from.angle
      const angle=from.angle+t*Math.atan2(Math.sin(delta),Math.cos(delta))
      const length=mix(from.length,Math.hypot(p.x-x,p.z-z),t)
      p.set(x+length*Math.sin(angle),mix(from.y,p.y,t),z+length*Math.cos(angle))
      focus.set(mix(from.fx+x,focus.x,t),mix(from.fy,focus.y,t),mix(from.fz+z,focus.z,t))
      camera.fov=mix(from.fov,camera.fov,t)
    }else transition=null
  }
  const pose={angle:Math.atan2(p.x-x,p.z-z),length:Math.hypot(p.x-x,p.z-z),y:p.y,
    fx:focus.x-x,fy:focus.y,fz:focus.z-z,fov:camera.fov}
  rigs.set(camera,{time:now,view:shot.view,reset:state.recoveries,field,pose,transition})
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
    const target=tip(.284,.9304,2.0166)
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
    const close=Math.max(19.5,Math.atan(Math.tan(10*Math.PI/180)/camera.aspect)*360/Math.PI)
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
  const pose=follow&&followAcrossVerge(camera,state,shot,x,(state.origin||0)-s,!!r.ground)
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
