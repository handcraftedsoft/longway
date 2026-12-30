import {Matrix4,Quaternion,Vector3} from 'three/webgpu'
import {arm,knucklePose} from './grip.js'
import {axes} from './intro/grasp.js'
import {reachTime,tunerContact} from './gestures.js'
import {band,smooth} from './math.js'

const V=(...p)=>new Vector3(...p)
const turn=V(1,0,0)
const tuner=new Quaternion(-.5044353,.48812094,.16276496,.69339063).normalize()
// Spyder tuner approach stays strictly left of BOTH shift gaiter (+6.0 cm) and chrome shaft (+7.9 cm)
// across all 5 gears while presenting the sculpted dorsal glove vent cleanly unobstructed to cockpit view
const spyderTuner=new Quaternion(-.297224,-.00068,-.099282,.949632).normalize()
const stalkDown=axes([.79,-.35,-1],[0,1,0]).multiply(new Quaternion().setFromAxisAngle(turn,.15))
const stalkUp=axes([.79,.05,-1],[0,1,0])
const {sin,PI,abs}=Math

// In car space X points toward the passenger, -Z through the glass.
// Rotation is about the wrist, not the mesh origin. First draw the
// fingers off the wood, then lead with the elbow, then settle on target.
function chain(mesh,index){
  const scale=mesh.scale.x,offset=mesh.position
  const joints=mesh.userData.arms[index].map(p=>V(...p).sub(offset).divideScalar(scale))
  const inverse=new Quaternion(...(index?mesh.userData.rightPalm:mesh.userData.leftPalm)).invert()
  const solve=arm(joints,index*2-1)
  const wrist=joints[2],origin=new Matrix4().makeTranslation(wrist.clone().negate())
  const rotation=new Quaternion(),unit=V(),p=V(),goal=V()
  const q=new Quaternion()
  return (pose,angle,f,weight,axes,target,lift,swing,rotate)=>{
    const hand=pose[index+4]
    hand.decompose(p,rotation,unit)
    p.copy(wrist).applyMatrix4(hand)
    goal.copy(target).sub(offset).divideScalar(scale)
    p.lerp(goal,f).addScaledVector(lift,weight*(1-f)/scale)
      .addScaledVector(swing,sin(PI*f)/scale)
    rotation.slerp(q.multiplyQuaternions(axes,inverse),rotate)
    unit.setScalar(unit.x+(1-unit.x)*f)
    hand.compose(p,rotation,unit).multiply(origin)
    solve(pose[index*2],pose[index*2+1],hand,rotation,angle*(1-f))
  }
}

export function gestures(mesh){
  const fold=knucklePose(mesh)
  const left=chain(mesh,0),right=chain(mesh,1)
  const target=V(),lift=V(),arc=V(),look=new Quaternion()
  const x=V(-.056,.048,.084)
  const t=V(.011,.038,.078)
  const axle=V(0,sin(.374),Math.cos(.374))
  const pivot=V(-.028,.656,-.2705)
  const tip=V(.148,.019,.001)
  const spin=new Quaternion()
  return (pose,v,L,R)=>{
    const actions=v.hands
    const shift=v.shift??1
    const engaged=band(.012,.117,.888,.99,shift)
    R.set(0,0,band(.258,.323,.671,.733,shift))
    L.setScalar(0)
    if(!actions||v.intro)return false
    const {point,tune,stalk,wave}=actions
    const angle=v.wheel||0
    // A lever change takes precedence. Always keep a hand on the rim.
    const room=smooth(1.02,.38,abs(angle))*(1-engaged)
    if(stalk||wave){
      const h=stalk||wave
      const progress=reachTime(stalk?'stalk':'wave',h.t)*room
      const f=smooth(.245,1,progress),w=smooth(.124,.41,progress)
      const swing=sin(PI*f)
      lift.copy(x).applyAxisAngle(axle,angle)
      if(stalk){
        const up=stalk.press>0
        const press=smooth(.298,.377,h.t)
        if(up){
          target.set(-.5923+.001*press,.7315+.0194*press,-.1099-.0076*press)
          look.copy(stalkUp)
        }else{
          target.set(-.596-.0014*press,.8065-.0197*press,-.1146+.0078*press)
          look.copy(stalkDown)
        }
        target.y+=.019*stalk.from
        arc.set(-.032,.003,-.014)
      }else{
        const rock=sin(13.6*h.t)*band(.335,.59,.99,1.29,h.t)
        target.set(-.417+.023*rock,1.008+.007*sin(11*h.t),-.058+.014*rock)
        look.copy(axes([.095+.257*rock,1,-.185],[1,-.13,-.304]))
        arc.set(-.033,.013,.041)
      }
      left(pose,angle,f,w,look,target,lift,arc,f-.121*swing)
      L.y=smooth(.012,.292,progress)
      return progress>0
    }
    if(!tune&&!point)return engaged>0
    const h=tune||point
    const progress=reachTime(tune?'tune':'point',h.t)*(tune?1-engaged:room)
    if(!progress)return engaged>0
    const f=smooth(.228,1,progress),hump=sin(PI*f)
    const w=smooth(.048,.326,progress)
    lift.copy(t).applyAxisAngle(axle,angle)
    if(tune){
      const tick=band(.431,tunerContact,.519,.598,h.t)
      const twist=tune.direction*.104*smooth(.375,.583,h.t)
      look.copy(v.chassis?spyderTuner:tuner).premultiply(spin.setFromAxisAngle(V(0,0,1),twist))
      target.copy(v.chassis?.tunerKnob??pivot).sub(arc.copy(tip).applyQuaternion(look))
      target.z+=.0043*(1-tick)+.0022
      const pull=1-2*f
      if(v.chassis)arc.set(-.075+.035*pull+.05*smooth(.22,1.13,angle),.028+.030*pull,.040-.030*pull)
      else arc.set(-.053+.066*pull+.1*smooth(.22,1.13,angle),-.069+.087*pull,.118-.055*pull)
      R.y=smooth(.343,.702,progress)
    }else{
      const side=h.side??1
      const nod=sin(7.5*h.t)*sin(3.39*h.t)
      target.set(-.084+.048*side,1.024+.005*nod,-.125)
      look.copy(axes([.54*side,.261+.054*nod,-1],[-1,.273,-.12]))
      arc.set(.026,.023,.024)
      R.x=smooth(.342,.701,progress)
    }
    right(pose,angle,f,w,look,target,lift,arc,f-.136*hump)
    fold(pose[6],pose[5],band(0,.168,.385,.662,progress))
    return true
  }
}
