import dimensions from './coachwork.json' with {type:'json'}
import {smooth} from './math.js'
import {sealHeight,crossfall} from './road-profile.js'

// LWB chassis on the optional 6J x 15 forged wheels. The rolling
// radius drives spin and shutter integration. The extended crown
// and the sprung hub height determine road contact separately.
export const {frontTrack,rearTrack,hub,tread,rollingRadius}=dimensions

// The road builder samples horizontal X offsets on sections of constant
// station. In a bend the road's uphill direction generally isn't parallel
// to the car. Rotate that surface normal into the heading of the car.
export function stance(r,offset=0,steer=0,spec=dimensions){
  if(r.ground)return r.ground
  const {frontTrack,rearTrack,wheelbase}=spec
  const yaw=r.yaw+steer
  const branch=!!r.branch
  const angle=branch?steer:yaw
  const sine=Math.sin(angle),cosine=Math.cos(angle)
  const dx=branch?0:-Math.tan(r.yaw)
  const dh=Math.tan(r.pitch)/(branch?1:Math.cos(r.yaw))
  const across=cosine-dx*sine,along=sine+dx*cosine
  // Ease through the crown between the two lanes over the actual span
  // of the contact patch. Each upright follows its own side below.
  const half=(frontTrack+rearTrack)*.25*Math.abs(across)+wheelbase*.5*Math.abs(along)
  const slope=-crossfall*Math.max(-1,Math.min(1,offset/half))
  const longitudinal=dh*cosine-slope*along
  const transverse=dh*sine+slope*across
  const pitch=Math.atan(longitudinal)
  const bank=Math.atan2(transverse,Math.hypot(1,longitudinal))
  const lift=sealHeight(offset)
  return {yaw,pitch,bank,dx,dh,offset,lift,branch,roadYaw:branch?r.yaw:0,base:r.h+lift-.003}
}

// p is the bottom of the tyre in road-aligned world axes relative to the
// chassis. Keep 8 mm of compression as it travels across the crowned seal.
export function uprightHeight({dx,dh,offset,lift,branch,roadYaw=0,field},p,spec=dimensions,contact){
  if(field)return spec.hub+(contact?.bump||0)
  const {hub,tread}=spec
  const c=Math.cos(roadYaw),s=Math.sin(roadYaw)
  const distance=offset+c*p.x-s*p.z+dx*p.z
  // At the turnouts the bevel dives below the graded shoulder.
  let pad=sealHeight(distance)
  if(contact)pad+=contact.bump
  else if(!branch&&offset>2.4&&distance>3.48)pad=Math.max(pad,-.052*smooth(3.58,5.28,distance))
  const rise=-dh*(s*p.x+c*p.z)+pad-lift
  return hub+rise+(hub-tread)-p.y
}
