// The seal has a measured underbody bake. Soil can slope under the
// tyres, fall away below the chassis, or sit underneath a second road.
// Fit a short-range approximation in the sprung axle frame, separate
// from the sun map. It also works with the phone's sampler budget.
import {Matrix3,Matrix4,Vector4} from 'three/webgpu'
import {float,Fn,If,mix,positionWorld,uniform,vec2} from 'three/tsl'
import dimensions from './coachwork.json' with {type:'json'}

export function groundShade(axle){
  const inverse=uniform(new Matrix3())
  const wheels=uniform(new Vector4(0,0,0,0))
  const rotation=new Matrix4()
  function update(car,state){
    if(!state.ground){
      wheels.value.w=0
      return
    }
    const {frontTrack,rearTrack,wheelbase}=state.chassis??dimensions
    wheels.value.set(frontTrack*.5,rearTrack*.5,wheelbase*.5,1)
    rotation.makeRotationFromQuaternion(car.quaternion)
    inverse.value.setFromMatrix4(rotation).transpose()
  }

  const delta=positionWorld.sub(axle)
  const terrain=Fn(()=>{
    const light=float(1).toVar()
    If(wheels.w.greaterThan(0).and(delta.dot(delta).lessThan(18)),()=>{
      const local=inverse.mul(delta)
      const p=local.abs()
      const track=mix(wheels.x,wheels.y,local.z.smoothstep(-.4,.4))
      const body=p.x.smoothstep(track.mul(.62),track.add(.93)).oneMinus()
        .mul(p.z.smoothstep(wheels.z.mul(.92),wheels.z.add(1.49)).oneMinus())
      const q=p.xz.sub(vec2(track,wheels.z)).mul(vec2(5.34,2.85))
      const patch=q.dot(q).smoothstep(.096,1.7).oneMinus()
      const ambient=body.mul(.589).mul(p.y.smoothstep(.086,.814).oneMinus())
      const rubber=patch.mul(.89).mul(p.y.smoothstep(.079,.287).oneMinus())
      light.assign(ambient.oneMinus().mul(rubber.oneMinus()))
    })
    return light
  })
  // Keep the on-road bake from following the car onto a bridge above it.
  const seal=Fn(()=>{
    const weight=float(1).toVar()
    If(wheels.w.greaterThan(0),()=>{
      const height=inverse.mul(delta).y.abs()
      weight.assign(height.smoothstep(.13,.8).oneMinus())
    })
    return weight
  })
  return {update,terrain,seal,inverse,wheels}
}
