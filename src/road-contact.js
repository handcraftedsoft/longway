import {contactRail,streetContact} from './rail-contact.js'
import {fieldContact} from './obstacle-contact.js'
import {bridgeCentre,bridgeKerb,kerbTop,throat,wingLength,jointHeight} from './bridge-profile.js'
// A position is physical (world X, station towards -Z). Main-road offsets
// are measured along X. The two side roads turn their cross sections into
// the normal over the first 62 m, then unwind them at the returning taper.
import {beside,lanePosition,path,roadFrame,extraSeal,windrow,layby,mouth,forkSeam,portKerb} from './turnoffs.js'
import {surveyField} from './road-survey.js'
import {frame,route,section,gravelBay,LENGTH} from './route.js'
import {band,clamp,mix,smooth,mod} from './math.js'
import {sealHeight,apronSurface} from './road-profile.js'
import {pavement,walkEdge,supported} from './italy/berths.js'
import dimensions from './coachwork.json' with {type:'json'}

const {abs,cos,sin,max,min,sign,hypot}=Math
// Newton projection using the signed error along the road. Searching all
// segments for the nearest would jump across a switchback or a grade.
export function localPoint(line,x,s,guess){
  let u=clamp(guess,0,line.length),off=0
  for(let i=0;i<4;i++){
    const p=line.at(u),dx=x-p.x,ds=s-p.s
    const c=cos(p.yaw),a=sin(p.yaw),scale=p.nx*c+p.ns*a
    off=(dx*c+ds*a)/scale
    const error=(ds*p.nx-dx*p.ns)/scale
    if(abs(error)<1e-7)break
    u+=error/max(.4,1+p.k*off)
    if(u<0||u>line.length)break
  }
  return {u,off}
}

export function advanceRoad(v,road,dx,ds,heading){
  const was=lanePosition(road,v.offset)
  const x=was.x+dx,s=was.s+ds
  const turn=beside(s,12,12)
  const join=turn&&mouth(turn,mod(s,LENGTH))
  // The lane is chosen by crossing the actual asphalt seam. An
  // indicator has no steering authority and cannot teleport the car.
  let line,guess
  if(v.branch){
    line=path(v.branch,v.s)
    guess=v.u
    if((v.u<100||v.u>line.length-100)&&join&&x-route(s).x<=forkSeam)line=null
  }else if(join&&x-route(s).x>forkSeam){
    line=path(turn.id,s)
    guess=s-line.from<line.to-s?s-line.from:line.length-(line.to-s)
  }
  // Outside the slip road the Frenet projection can invert at an
  // apex. Only attach to a nearby surveyed strip and preserve the
  // physical position and heading at every change of coordinates.
  let rejoin=false
  // Inside a taper the seam above is definitive. The surveyed strips
  // overlap there, even on the opposite verge of the through road.
  if(!line&&turn&&!join&&!v.branch&&v.ground){
    const candidate=path(turn.id,s)
    const near=surveyField(candidate).closest(x,s)
    const reach=turn.id==='harbour'&&near?.u>=pavement.from&&near.u<=pavement.to?16:9.8
    if(near&&near.dist<reach&&abs(near.h-v.ground.base)<1.8){
      line=candidate
      guess=near.u
      rejoin=true
    }
  }
  let next
  if(line){
    const {u,off}=localPoint(line,x,s,guess)
    const wide=line.turn.id==='harbour'&&u>pavement.from-3&&u<pavement.to+3
    const limit=wide&&(v.branch||rejoin)?17:v.branch?10:rejoin?9.74:4.08+extraSeal(line.turn.id,u,off)
    if(u>=0&&u<=line.length&&abs(off)<limit&&(!v.ground||abs(line.at(u).h-v.ground.base)<2.8)){
      v.u=u
      v.offset=off
      v.branch=line.turn.id
      next=roadFrame(v)
      v.s=next.s
    }
  }
  if(!next){
    next=frame(s)
    v.offset=x-next.x
    v.s=s
    v.u=0
    v.branch=null
  }
  // A signal armed at the advance sign should last until the player
  // crosses the fork or runs out of paved taper on the through road.
  if(v.choice&&(v.branch||!join&&v.s>path(v.choice,v.s).from))v.choice=null
  v.steer=heading-next.yaw
  return next
}

function promenade(r,u){
  return r.branch==='harbour'?band(pavement.from,pavement.from+12,pavement.to-13,pavement.to,u):0
}
// The ends of the promenade bed into the adjoining gravel. Apply this
// small longitudinal ramp to its width, height and tyre contacts alike.
export function pavingTransition(r,along=0){
  const {from,to}=pavement
  return r.branch==='harbour'?band(from,from+1,to-1,to,r.u+along):0
}
export function onBridge(r,d=r.d){
  return !r.branch&&r.crossing&&d>=r.crossing.from&&d<=r.crossing.to
}

export function roadLip(r,off,compact=false,along=0){
  const u=r.u+along
  if(r.branch==='harbour'&&u>=pavement.from&&u<=pavement.to){
    const boards=off>0&&!compact&&supported(pavement.from+3*Math.floor((u-pavement.from)/3))
    return mix(4.2,abs(walkEdge(u,sign(off)))+(boards?1.29:0),pavingTransition(r,along))
  }
  if(r.branch)return 4.2+extraSeal(r.branch,u,off)
  if(r.crossing){
    const {centre,edge}=throat(r.crossing,r.d)
    return edge+(off<0?-centre:centre)+.133
  }
  return 3.76
}

export function surface(r,off,along=0){
  const a=abs(off),u=r.u+along
  const bay=r.branch?extraSeal(r.branch,u,off):off>0?gravelBay(r.d+along):0
  if(bay&&r.branch==='harbour')return max(-.24,apronSurface(off,bay))
  const edge=a-bay
  const onSeal=sealHeight(a)+(r.branch?0:jointHeight(r.crossing,r.d+along))
  if(onBridge(r,r.d+along))return mix(onSeal,kerbTop,smooth(bridgeKerb-.026,bridgeKerb+.064,abs(off-bridgeCentre)))
  if(!r.branch&&r.crossing){
    const {edge,centre,t}=throat(r.crossing,r.d+along)
    if(t>0){
      const outside=smooth(-.07,.05,abs(off-centre)-edge)
      return outside?mix(onSeal,section(r,off).y-r.h,outside):onSeal
    }
  }
  if(edge<=3.4)return onSeal
  const paving=promenade(r,u)
  if(edge<3.6&&!paving)return onSeal
  let shoulder=r.branch?max(-.24,-.041-.093*(edge-3.65)-.021*bay):section(r,off).y-r.h
  if(r.branch==='pass'){
    const {x,h,spread}=windrow(u,sign(off),path(r.branch,r.s).length)
    const phase=(a-x)/spread
    const snow=h*band(-.15,.08,.19,1.83,phase)-.069
    shoulder=max(shoulder,snow)
  }
  const verge=mix(onSeal,clamp(shoulder,-.46,.32),smooth(3.60,3.83,edge))
  if(!paving)return verge
  const cap=portKerb+.245
  const fall=clamp((a-cap)/(abs(walkEdge(u,sign(off)))-cap))*.025
  const top=mix(onSeal,.156*paving-.012-fall,smooth(portKerb-.058,portKerb+.045,a))
  return mix(verge,top,pavingTransition(r,along))
}

// A rolling tyre touches the vertical face of the kerb before its axle
// reaches the edge. Both the paved-road springs and the terrain plane
// must follow the same arc through the bevel, including in reverse.
export function tyreSurface(r,off,along,across,radius,forward){
  const y=surface(r,off,along)
  if(!r.branch&&r.crossing){
    // The raised strip starts with a transverse face at each abutment.
    // A wheel can meet that corner from either end, even backing in.
    const d=r.d+along,{from,to}=r.crossing
    const ds=clamp(d,from,to)-d
    if(!ds||abs(ds)>=radius)return y
    const gap=ds/((forward<0?-1:1)*max(.18,abs(forward)))
    if(abs(gap)>=radius)return y
    const x=off-across*gap/cos(r.yaw)
    const overlap=smooth(bridgeKerb-.026,bridgeKerb+.064,abs(x-bridgeCentre))
    if(!overlap)return y
    const cap=mix(sealHeight(x),kerbTop,overlap)
    return max(y,cap-radius+Math.sqrt(radius**2-gap**2))
  }
  if(r.branch!=='harbour'||abs(off)>=portKerb+.045||!promenade(r,r.u+along))return y
  const gap=max(0,portKerb-abs(off))/max(.18,abs(across))
  if(gap>=radius)return y
  const cap=surface(r,portKerb+.065,along)
  return mix(y,max(y,cap-radius+Math.sqrt(radius**2-gap**2)),pavingTransition(r,along))
}

// Both mouths include a strip where the centre can be on one survey
// and a wheel on the other. Sample the same blended seal as the builder.
function forkHeight(line,x,s){
  const main=route(s),d=x-main.x
  if(d<=forkSeam)return d>=-3.5?main.h+sealHeight(d):null
  const guess=s-line.from<line.to-s?s-line.from:line.length-(line.to-s)
  const {u,off}=localPoint(line,x,s,guess)
  const width=extraSeal(line.turn.id,u,off)
  if(u<0||u>line.length||abs(off)>3.52+width)return null
  const slip=line.at(u)
  const h=slip.h+(width&&line.turn.id==='harbour'?apronSurface(off,width):sealHeight(off))
  if(slip.x-route(slip.s).x>14)return h
  return mix(main.h+sealHeight(forkSeam)+.007,h,smooth(3.43,6.93,d))
}

// Airborne snow can fill the windscreen before it covers the seal.
// The ploughed pull-in retains more grip than the untreated climb.
// Wheel and terrain contacts use the same friction on this pavement.
export function sealGrip(v,r){
  const cleared=r.branch==='pass'?smooth(0,4.56,layby(r.u)):0
  const {mist,wet,snow}=v.screen
  return .923-.12*mist-.062*wet-(.095-.041*cleared)*snow
}

// Four tyres see their own transition onto the shoulder, kerb or snow.
// Wheel numbering follows automobile.chassis: LF, LR, RF, RR.
export function readContacts(v,r){
  const {frontTrack,rearTrack,wheelbase,rollingRadius}=v.chassis??dimensions
  const c=cos(v.steer),a=sin(v.steer)
  const width=r.branch?r.nx*cos(r.yaw)+r.ns*sin(r.yaw):cos(r.yaw)
  const camber=cos(r.yaw+v.steer),long=sin(r.yaw+v.steer)
  const dry=sealGrip(v,r)
  const turn=beside(r.s,3,3)
  const fork=turn&&mouth(turn,r.d)&&path(turn.id,r.s)
  const at=fork&&lanePosition(r,v.offset)
  let loose=0,kerb=0
  for(let i=0;i<4;i++){
    const front=i%2===0,tyre=v.tyres[i]
    const x=(i<2?-.5:.5)*(front?frontTrack:rearTrack),z=(front?.5:-.5)*wheelbase
    const off=v.offset+(x*c-z*a)/width
    const along=r.branch?(z*c+x*a)/(1+r.k*v.offset):z*camber+x*long
    tyre.offset=off
    tyre.soil=0
    if(fork&&(r.branch||off>forkSeam)){
      const h=forkHeight(fork,at.x+x*camber-z*long,at.s+z*camber+x*long)
      if(h!==null){
        tyre.grip=dry
        tyre.bump=h-r.h-Math.tan(r.pitch)*along/(r.branch?1:width)-sealHeight(off)
        continue
      }
    }
    const onKerb=onBridge(r,r.d+along)||promenade(r,r.u+along)>.1
    const bend=!r.branch&&r.crossing&&throat(r.crossing,r.d+along)
    const edge=onKerb?(r.branch?portKerb:bridgeKerb):bend?bend.edge-.127:3.5
    const margin=abs(off-(bend?.centre||0))-edge-extraSeal(r.branch,r.u+along,off)
    const outside=smooth(-.076,.116,margin)
    const snow=r.branch==='pass'?1:r.snow
    tyre.grip=mix(dry,onKerb?.66:.53-.21*snow,outside)
    tyre.bump=tyreSurface(r,off,along,a,rollingRadius,camber)-sealHeight(off)
    if(onKerb)kerb+=outside*.25
    else{tyre.soil=outside;loose+=outside*.25}
  }
  v.loose=loose
  v.kerb=kerb
}

function solid(r,side){
  if(r.branch){
    if(r.branch==='pass'){
      const line=path(r.branch,r.s)
      if(line.rails.some(([a,b,k])=>side===k&&r.u>=a-3&&r.u<=b+3))return
      const row=windrow(r.u,side,line.length)
      // Compacted faces can stop a door. Slush and low windrows yield.
      if(row.h-.122*row.cutback>.48)return [row.x,min(1,row.spread*.42)]
    }
    return
  }
  if(r.tunnel>.02)return [4.43,.52]
}

function impulse(v,side,a,c,lever,bias=0){
  const across=-v.longitudinal*a-v.lateral*c
  const impact=across*side+bias
  if(impact<=0)return
  v.impact=max(v.impact,impact)
  const tangent=v.longitudinal*c-v.lateral*a
  const retained=sign(tangent)*max(0,abs(tangent)-impact*.32)
  const bounce=-.09*max(0,across*side)*side-bias*side
  v.longitudinal=retained*c-bounce*a
  v.lateral=-retained*a-bounce*c
  v.yawRate=v.yawRate*.41+clamp(side*lever*impact*.071,-.85,.85)
}

function resolve(v,r,half,contact,motion){
  const {nx,ns,a,b,tip}=contact
  let depth=contact.depth,bias=0
  // A resumed pose can already intersect a beam. The penetration
  // from this tick must be resolved, but never eject the whole car
  // sideways in a single update. Leave separating motion unopposed.
  if(motion){
    const {dx,ds,turn}=motion
    const travel=Math.hypot(dx,ds)
    if(depth>travel+2.76*abs(turn)+.00001){
      bias=min(.52,depth*6,hypot(v.lateral,v.longitudinal)*.34)
      depth=min(depth,max(0,dx*nx+ds*ns))
    }
  }
  const lever=contact.lever??(-clamp(a/.06,-1,1)*tip*b-half*a)
  impulse(v,1,a,b,lever,bias)
  // A parked bumper can touch the same face for thousands of ticks.
  // Do not reproject a stationary pose through the branch coordinates.
  if(!depth)return
  // Move along the physical normal, keeping the car's world heading.
  return advanceRoad(v,r,-nx*depth,-ns*depth,r.yaw+v.steer)
}

// A glancing impact leaves the tangential velocity intact except for
// rubbing losses. There is no edge force where the shoulder is open.
export function collide(v,r,terrain,motion){
  v.impact=0
  const half=(v.chassis?.width??1.61)*.5
  const hit=bodyContact(v,r,terrain,half,false)
  if(hit)return resolve(v,r,half,hit,motion)
}

// A garage swap has no approach vector. Check the proposed footprint
// against the same solids without moving either car to make it fit.
export function obstructed(v,r,terrain){
  const half=(v.chassis?.width??1.61)*.5
  return (bodyContact(v,r,terrain,half,true)?.depth??0)>.002
}

function bodyContact(v,r,terrain,half,parked){
  const width=r.branch?1:cos(r.yaw)
  const a=sin(v.steer),c=cos(v.steer)
  const body=v.chassis
  if(v.ground){
    const hit=fieldContact(v,r,half,terrain,parked)
    if(hit)return hit
  }
  const wing=!r.branch&&r.crossing&&r.d>=r.crossing.from-wingLength-2.8&&r.d<=r.crossing.to+wingLength+2.8
  if(!wing&&abs(v.offset)*width+half+abs(a)*2.53<3.58*width)return
  const compact=!!terrain?.compact
  const contact=contactRail(v,r,half,compact)||streetContact(v,r,half,compact)
  if(contact)return contact
  if(wing||r.branch==='harbour')return
  const wall=solid(r,sign(v.offset)||1)
  if(!wall)return
  const [reach,thickness]=wall
  if(v.ground&&abs(v.ground.base-r.h)>2.1)return
  // A barrier has two sides. Keep an outside approach on the outside.
  // A car beyond its reach must not be pushed when a new segment starts.
  const side=(sign(v.offset)||1)*(abs(v.offset)>reach+thickness?-1:1)
  const tip=(side*a<0?-(body?.nose??-2.00):body?.tail??2.04)
  const support=abs(c)*half+abs(a)*tip
  const depth=support+(thickness-abs(abs(v.offset)-reach-thickness))*width
  if(depth<=0)return
  // Tunnels and high snow banks need the same swept response as
  // guardrails. A wider body can already touch a wall at rest.
  const lever=-clamp(side*a/.06,-1,1)*tip*c*side-half*a
  return {nx:side*cos(r.yaw),ns:side*sin(r.yaw),
    a:side*a,b:side*c,tip,depth,lever}
}
