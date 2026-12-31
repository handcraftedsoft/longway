// Solid scenery below or beside the route. Test a finite car body in
// world coordinates so going around a column works in either direction.
import {lanePosition} from './turnoffs.js'
import {route} from './route.js'
import {clamp,mix} from './math.js'
import {bridgePlan,bridgeCentre,pierOutline,columnRadius,columnOffset,columnSeat,padAcross,padAlong,deckEdge} from './bridge-profile.js'

const {abs,min,max,sin,cos,hypot,floor}=Math

function round(body,x,s,radius){
  const {C,A,nose,tail,half}=body
  const dx=x-body.x,ds=s-body.s
  const across=C*dx+A*ds,along=C*ds-A*dx
  const side=clamp(across,-half,half),tip=clamp(along,-tail,nose)
  const u=across-side,w=along-tip,distance=hypot(u,w)
  if(distance>=radius||!distance)return
  const a=-w/distance,b=u/distance
  return {depth:radius-distance,nx:C*b+A*a,ns:A*b-C*a,a,b,lever:tip*b+side*a}
}

// Convex sections of piers, including the upstream and downstream noses.
function polygon(body,points){
  const {C,A,nose,tail,half}=body
  const x=body.x-A*(nose-tail)*.5,s=body.s+C*(nose-tail)*.5
  let nx,ns,depth=Infinity
  function axis(u,w){
    const radius=half*abs(C*u+A*w)+(nose+tail)*.5*abs(C*w-A*u)
    let lo=Infinity,hi=-Infinity
    for(const p of points){
      const d=(p.x-x)*u+(p.s-s)*w
      lo=min(lo,d)
      hi=max(hi,d)
    }
    if(lo>=radius||hi<=-radius)return false
    if(radius-lo<depth){nx=u;ns=w;depth=radius-lo}
    if(radius+hi<depth){nx=-u;ns=-w;depth=radius+hi}
    return true
  }
  if(!axis(C,A)||!axis(-A,C))return
  let last=points.at(-1)
  for(const p of points){
    const u=p.s-last.s,w=last.x-p.x,len=hypot(u,w)
    if(len&&!axis(u/len,w/len))return
    last=p
  }
  const a=nx*A-ns*C,b=nx*C+ns*A
  return {depth,nx,ns,a,b,tip:a<0?nose:tail}
}

function underpass(body,r,check){
  const c=r.crossing,lap=r.s-r.d
  const above=body.y-c.water
  const roof=body.y+body.height
  for(const s of bridgePlan(c).bearings){
    if(abs(s-r.d)>5)continue
    const bearing=route(s)
    const end=s===c.from||s===c.to
    const place=([off,ds])=>{
      const d=s+ds,start=floor(d/2)*2
      const x=mix(route(start).x,route(start+2).x,(d-start)*.5)
      return {x:x+bridgeCentre+off,s:lap+d}
    }
    if(c.arches){
      const width=above<1.58?.148:0,tip=1-.98*clamp((above-1.58)/1.35)
      check(polygon(body,pierOutline(c,s,width,tip).map(place)))
    }else if(end||roof>bearing.h-1.786){
      const w=end?.74:.774
      check(polygon(body,[[-deckEdge,-w],[deckEdge,-w],[deckEdge,w],[-deckEdge,w]].map(place)))
    }else{
      for(const sign of [-1,1]){
        const x=sign*columnOffset
        const seat=columnSeat(c,s,sign)
        if(seat!==null&&body.y<seat){
          const a=x-padAcross,b=x+padAcross
          check(polygon(body,[[a,-padAlong],[b,-padAlong],[b,padAlong],[a,padAlong]].map(place)))
        }else check(round(body,bearing.x+bridgeCentre+x,s+lap,above<.55?.651:columnRadius))
      }
    }
  }
}

export function fieldContact(v,r,half,terrain){
  const ground=v.ground
  if(!ground.field)return
  const low=!r.branch&&r.crossing&&abs(v.offset)<12&&ground.base<r.h-1.33
  if(!low&&!terrain?.obstacles)return
  const angle=r.yaw+v.steer
  const body={...lanePosition(r,v.offset),y:ground.base,C:cos(angle),A:sin(angle),half,
    height:v.chassis?.height??1.32,nose:-(v.chassis?.nose??-2),tail:v.chassis?.tail??2.04}
  // Only block a surface crossed from outside. A newly streamed
  // object already enveloping the car cannot eject it from the bed.
  const distance=hypot(body.x-ground.x,body.s-ground.s)
  const sweep=distance+2.76*abs(angle-ground.yaw)+.012
  let hit
  function check(other){
    if(other&&other.depth<=sweep&&(!hit||other.depth>hit.depth))hit=other
  }
  if(low)underpass(body,r,check)
  terrain?.obstacles?.(body,(x,s,radius)=>check(round(body,x,s,radius)))
  return hit
}
