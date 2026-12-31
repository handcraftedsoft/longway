// Solid scenery below or beside the route. Test a finite car body in
// world coordinates so going around a column works in either direction.
import {lanePosition} from './turnoffs.js'
import {route} from './route.js'
import {clamp} from './math.js'
import {honey} from './luggage.js'
import {deckStation,girder,opening,channelEdge,bridgePlan,bridgeCentre,pierOutline,columnRadius,columnOffset,columnSeat,padAcross,padAlong,deckEdge} from './bridge-profile.js'

const {abs,min,max,sin,cos,hypot,floor}=Math

function round(body,x,s,radius){
  const {C,A,nose,tail,half}=body
  const dx=x-body.x,ds=s-body.s
  const across=C*dx+A*ds,along=C*ds-A*dx
  const side=clamp(across,-half,half),tip=clamp(along,-tail,nose)
  const u=across-side,w=along-tip,distance=hypot(u,w)
  if(distance>=radius)return
  if(!distance)return body.parked?{depth:radius}:undefined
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

// Horizontal slices of the superstructure at bonnet, cabin and
// luggage heights. A low bonnet can lead the windscreen under a
// flange. Use the same two-metre deck chords as the rendered span.
function clearance(body,r,check){
  const c=r.crossing,lap=r.s-r.d
  const {arches,bearings}=bridgePlan(c)
  const left=channelEdge(c,-1),right=channelEdge(c,1)
  const low=r.d-3,high=r.d+3
  function section(half,nose,tail,height){
    const rise=max(nose*body.pitch,-tail*body.pitch)+half*abs(body.bank)
    const y=body.y+height+rise-c.grade[0]
    const shape={...body,half,nose,tail}
    function strip(a,b,l=left,u=right){
      if(a>=b||a>=high||b<=low)return
      for(let d=max(a,2*floor(low*.5));d<b&&d<high;){
        const next=min(b,2*floor(d*.5)+2)
        const x=deckStation(d).x+bridgeCentre,z=deckStation(next).x+bridgeCentre
        const hit=polygon(shape,[{x:x+l,s:d+lap},{x:x+u,s:d+lap},
          {x:z+u,s:next+lap},{x:z+l,s:next+lap}])
        if(hit)check(hit)
        d=next
      }
    }
    if(arches.length){
      for(const arch of arches){
        if(arch.b<low||arch.a>high)continue
        // Allow for the chord between consecutive intrados blocks.
        const room=opening(arch,y+.026)
        if(room>=(arch.b-arch.a)*.5)continue
        strip(arch.a,arch.mid-room)
        strip(arch.mid+room,arch.b)
      }
    }else{
      if(y>girder.slab)strip(c.from,c.to)
      if(y>girder.bottom)for(const k of [-1,1]){
        const x=k*girder.axis
        strip(c.from,c.to,x-girder.flange,x+girder.flange)
      }
      if(y>girder.cap)for(let i=1;i<bearings.length-1;i++){
        const s=bearings[i]
        strip(s-.774,s+.774)
      }
    }
  }
  section(body.half,body.nose,body.tail,.813)
  section(body.half*.82,.74,1.09,body.height)
  if(body.rack)section(.46,.066,.609,honey.y+honey.height)
}

function shell(v,g,half,x,s,angle){
  return {x,s,y:g.base,C:cos(angle),A:sin(angle),half,
    pitch:sin(g.pitch||0),bank:sin(g.bank||0),
    height:v.chassis?.height??1.32,rack:!v.chassis?.height&&!v.open,
    nose:-(v.chassis?.nose??-2),tail:v.chassis?.tail??2.04}
}

// Terrain can rise into a stationary beam after the side sweep
// succeeds. Reject that step just like a rock face, preserving the
// prior physical support instead of transferring to the deck above.
export function headStrike(v,r,g){
  let hit=false
  const half=(v.chassis?.width??1.61)*.5
  clearance(shell(v,g,half,g.x,g.s,g.yaw),r,c=>{if(c.depth>.002)hit=true})
  return hit
}

function underpass(body,r,check){
  const c=r.crossing,lap=r.s-r.d
  const above=body.y-c.water
  clearance(body,r,check)
  const {bearings,tips}=bridgePlan(c)
  for(const [i,s] of bearings.entries()){
    if(abs(s-r.d)>5)continue
    const bearing=route(s)
    const end=s===c.from||s===c.to
    const place=([off,ds])=>{
      const d=s+ds,x=deckStation(d).x
      return {x:x+bridgeCentre+off,s:lap+d}
    }
    if(c.arches){
      const h=above*2.93/tips[i]
      const width=h<1.58?.148:0,tip=1-.98*clamp((h-1.58)/1.35)
      check(polygon(body,pierOutline(c,s,width,tip).map(place)))
    }else if(end){
      const w=.74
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

export function fieldContact(v,r,half,terrain,parked=false){
  const ground=v.ground
  if(!ground.field)return
  const low=!r.branch&&r.crossing&&abs(v.offset)<12&&(ground.below||ground.base<r.h+girder.slab)
  if(!low&&!terrain?.obstacles)return
  const angle=r.yaw+v.steer
  const {x,s}=lanePosition(r,v.offset)
  const body=shell(v,ground,half,x,s,angle)
  if(parked)body.parked=true
  // Only block a surface crossed from outside. A newly streamed
  // object already enveloping the car cannot eject it from the bed.
  const distance=hypot(body.x-ground.x,body.s-ground.s)
  const sweep=parked?Infinity:distance+2.76*abs(angle-ground.yaw)+.012
  let hit
  function check(other){
    if(other&&other.depth<=sweep&&(!hit||other.depth>hit.depth))hit=other
  }
  if(low)underpass(body,r,check)
  terrain?.obstacles?.(body,(x,s,radius)=>check(round(body,x,s,radius)))
  return hit
}
