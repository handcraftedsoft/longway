import {headStrike} from './obstacle-contact.js'
import {girder,bridgeCentre,channelEdge,deckEdge,footwayTop,narrowing} from './bridge-profile.js'
// A four-point ground plane in world coordinates. Navigation can still
// track the nearest station, but exerts no force and imposes no boundary.
import dimensions from './coachwork.json' with {type:'json'}
import {route,section,frame} from './route.js'
import {lanePosition,portKerb,turnById,extraSeal,forkSeam} from './turnoffs.js'
import {surface,roadLip,sealGrip,tyreSurface,pavingTransition} from './road-contact.js'
import {sealHeight,crossfall} from './road-profile.js'
import {stance} from './stance.js'
import {clamp,mix,smooth} from './math.js'
import {waterLevel} from './water-bounds.js'

const {abs,min,max,sin,cos,atan,atan2,hypot}=Math
const gravity=9.81

export function bareGround(x,s){
  const r=route(s)
  return section(r,x-r.x).y
}

// Match the four-point contact plane to the simple crown only when
// both axles have left the raised pavement or the extra layby width.
export function contactLimit(v,r,compact){
  const edge=roadLip(r,v.offset,compact)
  if(!r.branch)return edge
  const {wheelbase,frontTrack,rearTrack,rollingRadius}=v.chassis??dimensions
  const across=abs(sin(v.steer))
  const span=.5*(wheelbase*across+max(frontTrack,rearTrack)*abs(cos(v.steer)))
  // Along a kerb, one pair of wheels rides the step on its own springs.
  // Across it, pick up the tyre circumference before the leading axle
  // makes contact, in either direction.
  const step=portKerb-.012-max(.46,(span+rollingRadius*across)*smooth(.09,.59,across))
  return mix(3.47-span,step,pavingTransition(r))
}

// Project the four tyre centres onto the same triangles as the mesh.
// Resolve rock ledges from below as walls. A drop is a ballistic flight
// until the contact plane catches the body, never a cut back to the road.
export function groundContact(v,r,dt,terrain=bareGround,departure,resume){
  if(fitGround(v,r,dt,terrain,departure,resume))return true
  // A landing can widen the tyre footprint onto the face of a rock.
  // Try the same proposed motion on the last supported footprint
  // before treating that change of contact as a rigid collision.
  return !!v.ground&&fitGround(v,r,dt,terrain,departure,resume,v.ground)
}

function fitGround(v,r,dt,terrain,departure,resume,footprint,resurvey=false){
  const prior=v.ground
  const distance=abs(v.offset)
  const at=lanePosition(r,v.offset),yaw=r.yaw+v.steer
  const height=prior?.base??resume?.level
  const span=!r.branch&&r.crossing
  const below=!!(span&&r.d>=span.from-.74&&r.d<=span.to+.74&&distance<12&&
    (prior?.below||height<r.h+girder.slab))
  const separated=below||height<r.h-1.1||height>r.h+1.1&&!prior?.air
  const limit=contactLimit(v,r,terrain.compact)
  if(distance<limit&&!separated&&!prior?.air&&!prior?.rocking){
    v.ground=null
    return true
  }
  const {frontTrack,rearTrack,wheelbase,rollingRadius}=v.chassis??dimensions
  const c=cos(yaw),a=sin(yaw)
  // Preserve the projected footprint on a steep bank when changing
  // wheelbase. A horizontal first sample can miss the upper shelf and
  // hit the valley floor underneath one axle.
  const plane=prior??resume
  // On a steep shelf a centimetre of footprint rotation can move a
  // stationary wheel from one face of the shelf to another and back.
  // Hold the settled footprint until the car starts rolling again.
  if(prior&&!prior.air&&v.speed<.12&&min(prior.length,prior.width)<.9)footprint=prior
  const width=footprint?.width??cos(plane?.bank||0)
  const length=footprint?.length??cos(plane?.pitch||0)
  const row=r.branch?route(at.s):r
  const level=waterLevel(row,at.x-row.x)
  const ceiling=!resurvey&&height!==undefined?height+1.56+v.speed*dt*1.37:Infinity
  const dry=sealGrip(v,r)
  // Transfer the load from the outer springs to the body across a
  // half track on graded shoulders, or the shorter bevel on the quay.
  // Keep a deck independent of the bed beneath and preserve free fall.
  const shoulder=!r.branch&&!prior?.air
  const travel=r.branch==='harbour'?.45:
    shoulder?.5*max(frontTrack,rearTrack)*(1-smooth(0,.42,narrowing(r.crossing,r.d))):0
  const fit=!separated&&travel?smooth(limit,limit+travel,distance):1
  const crown=fit<1&&stance(r,v.offset,v.steer,v.chassis)
  // Even at the wide pass turnout one tyre can overlap the apron
  // while the body is still outside the surveyed strip. Join the
  // graded terrain before the navigation coordinates change.
  const turn=r.branch&&turnById(r.branch)
  const stem=turn?min(row.d-turn.from,turn.to-row.d):Infinity
  // At the two fork mouths the paved surveys overlap. Leave the
  // branch's crown by the outer edge of its approach strip.
  const taper=1-smooth(74,92,stem)
  const branchWeight=1-taper*smooth(3.47,4.08,distance-extraSeal(r.branch,r.u,v.offset))
  const apron=r.branch==='pass'?branchWeight*(1-smooth(.18,.94,distance-roadLip(r,v.offset))):branchWeight
  let loose=0,kerb=0,borrowed=0
  for(let i=0;i<4;i++){
    const front=i%2===0,t=v.tyres[i]
    const w=(i<2?-.5:.5)*(front?frontTrack:rearTrack)
    const along=(front?.5:-.5)*wheelbase
    const x=at.x+w*width*c-along*length*a
    const s=at.s+along*length*c+w*width*a
    const pt=r.branch?null:route(s)
    // Use the same projected track to enter a side road. At a steep
    // toe, the full wheelbase would touch the raised paving early.
    const off=r.branch?v.offset+w*width*cos(v.steer)-along*length*sin(v.steer):x-pt.x
    const alongRoad=r.branch?along*length*cos(v.steer)+w*width*sin(v.steer):s-r.s
    const shoulder=roadLip(r,off,terrain.compact,alongRoad)
    const paving=pavingTransition(r,alongRoad)
    const verge=smooth(shoulder-.29,shoulder-.067,abs(off))
    // Sample the flared strip independently at each contact patch.
    const bay=extraSeal(r.branch,r.u+alongRoad,off)
    let soil=separated?1:r.branch?mix(smooth(3.47,3.7,abs(off)-bay),verge,paving):verge
    const roadWt=separated?0:apron*(1-smooth(shoulder-.23,shoulder+.46,abs(off)))
    const rise=Math.tan(r.pitch)*alongRoad/(r.branch?1:cos(r.yaw))
    // Without a resident terrain provider, keep the side road's grade
    // on its verge. The main survey can lie a full valley below it.
    const incline=resume?.pitch===undefined?0:along*sin(resume.pitch)+w*sin(resume.bank)*length
    // Losing speed reduces the clearance for an approaching ledge.
    // A tyre already resting against it must retain its last support,
    // including when retrying the last pose after a blocked step.
    const roof=max(ceiling+max(0,incline),prior?t.support??-Infinity:-Infinity)
    let y=roadWt===1?0:terrain===bareGround&&r.branch?
      r.h+rise+surface(r,off,alongRoad):terrain(x,s,roof)
    // A wider replacement tyre can be just inside a wall. Retain
    // that corner of the last support plane while parked. Subsequent
    // ticks still test the real wall before allowing any motion.
    if(!Number.isFinite(y)&&Number.isFinite(resume?.level)){
      borrowed++
      y=resume.level+incline+.003
    }
    if(!Number.isFinite(y))return false
    if(roadWt>0){
      const contact=tyreSurface(r,off,alongRoad,sin(v.steer),rollingRadius,c)
      y=mix(y,r.h+rise+contact,roadWt)
    }
    // The raised walking path is outside the traffic lane. Only tyres
    // at deck height can climb it. A car in the gorge stays below it.
    const crossing=pt?.crossing
    let onWalk=false
    if(crossing?.walk&&!separated){
      // The footway is wider than the seal and bypasses tyreSurface.
      // Follow the tyre circle around its end cap. Project the contact
      // onto the end chord along the rolling axis, even in reverse.
      const ds=clamp(pt.d,crossing.from,crossing.to)-pt.d
      if(!ds||abs(ds)<abs(c)*rollingRadius){
        const gap=ds?ds/c:0
        const lateral=ds?x-a*gap-route(s+ds).x:off
        if(lateral>=bridgeCentre+channelEdge(crossing,-1)&&lateral<=bridgeCentre-deckEdge){
          const top=crossing.grade[0]+footwayTop
          const contact=ds?top-rollingRadius+Math.sqrt(max(0,rollingRadius**2-gap**2)):top
          if(!ds||contact>y){
            y=contact
            soil=0
            onWalk=true
          }
        }
      }
    }
    t.height=y
    t.offset=off
    t.soil=soil
    const stone=onWalk?1:paving*(1-soil)*smooth(portKerb-.076,portKerb+.116,abs(off))
    t.grip=mix(mix(dry,.66,stone),.54-.232*r.snow,soil)
    kerb+=stone*.25
    loose+=soil*.25
  }
  // A level from another terrain tier may be below the whole mesh.
  // When no tyre finds a surface, remeasure the parked footprint at
  // this exact location, keeping the deck decision and the saved yaw.
  if(borrowed===4&&!prior&&!resurvey)return fitGround(v,r,dt,terrain,departure,resume,footprint,true)
  const [lf,lr,rf,rr]=v.tyres
  const mean=(lf.height+lr.height+rf.height+rr.height)*.25
  const up=(lf.height+rf.height-lr.height-rr.height)*.5
  const right=.5*((rf.height-lf.height)/frontTrack+(rr.height-lr.height)/rearTrack)
  let pitch=atan2(up,max(.39,length)*wheelbase)
  let bank=atan(right*cos(pitch)/max(.49,width))
  let target=mean-.003
  if(crown){
    target=mix(crown.base,target,fit)
    pitch=mix(crown.pitch,pitch,fit)
    bank=mix(crown.bank,bank,fit)
  }
  // Approach the through road on its own crossfall at the painted
  // seam. Never project an airborne car or a higher switchback onto it.
  const mainOffset=at.x-row.x
  if(taper&&v.offset<0&&!separated&&!prior?.air&&!prior?.rocking&&
    mainOffset>=forkSeam&&mainOffset<forkSeam+1.5&&abs(row.h-r.h)<1.1){
    const main=frame(at.s)
    const seal=stance(main,mainOffset,yaw-main.yaw,v.chassis)
    const weight=taper*(1-smooth(forkSeam,forkSeam+1.5,mainOffset))
    target=mix(target,seal.base,weight)
    pitch=mix(pitch,seal.pitch,weight)
    bank=mix(bank,seal.bank,weight)
  }
  let base=target,vertical=0,air=0,landing=0,tilt=pitch,roll=bank,rocking=false
  // At a lip there may be no grounded off-road sample yet. Carry
  // departure height and vertical velocity into the very first fall.
  const flight=prior??departure
  if(flight){
    const difference=target-flight.base
    if(prior){
      // As the car lands its axles flatten and the outer tyres move
      // even when the centre is still. Include the change of footprint
      // in the ledge test, or a rear tyre can stick on the landing.
      const extension=.5*wheelbase*abs(length-prior.length)+.5*max(frontTrack,rearTrack)*abs(width-prior.width)
      if(difference>.092+1.35*(hypot(at.x-prior.x,at.s-prior.s)+extension))return false
    }
    const falling=flight.vertical-gravity*dt
    const free=flight.base+falling*dt
    // When landing nose first, the front contact arrives well before
    // the centre reaches the fitted plane. Rotate around that contact
    // as the other axle falls. An instantaneous change of pitch would
    // extend the wheelbase on the ground and kick the car up the bank.
    // Displacement is bounded by rotation about the contact patch.
    // Terrain slope, unlike suspension travel, can approach infinity.
    const nose=.5*wheelbase*abs(sin(pitch)-sin(flight.pitch))
    const side=.5*max(frontTrack,rearTrack)*abs(sin(bank)*cos(pitch)-sin(flight.bank)*cos(flight.pitch))
    const reach=nose+side
    if((flight.air||flight.rocking)&&reach>.024&&free<target+reach){
      const dp=pitch-flight.pitch,db=bank-flight.bank
      const fraction=min(1,(target+reach-free)/reach,5.6*dt/hypot(dp,db))
      tilt=flight.pitch+dp*fraction
      roll=flight.bank+db*fraction
      // A single wheel touching an outcrop can rotate the car, but
      // cannot lift its centre above the ballistic path in one tick.
      air=min((1-fraction)*reach,max(0,free-target))
      base=target+air
      vertical=max(falling,min(0,(base-flight.base)/dt))
      // Include the remaining fall of the centre of mass as the
      // suspension takes weight on the second axle.
      landing=flight.rocking?0:min(1,.083*Math.sqrt(min(falling,0)**2+2*gravity*air))
      rocking=fraction<1
    }else if(free>target+.012||flight.air&&free>target){
      base=free
      air=base-target
      vertical=falling
      tilt=flight.pitch
      roll=flight.bank
      rocking=!!flight.rocking
    }else{
      // An isolated kerb step compresses a spring. Only the component
      // of travel up the fitted plane can launch the entire chassis.
      const climb=v.longitudinal*sin(pitch)-v.lateral*sin(bank)
      vertical=clamp(difference/dt,-v.speed,max(0,climb))
      landing=flight.air&&!flight.rocking?min(1,max(0,-falling*.083)):0
    }
  }
  const depth=clamp(level-base,0,.68)
  // In deep water there is no traction. Leave recovery in the player's
  // hands. Keep the body in the water even if the bed drops out of sight.
  const immersed=smooth(.09,.64,depth)
  if(depth===.68){
    // A finite water mesh can begin high above a dry depression.
    // Do not use the new waterline as an instantaneous height correction.
    // Bound upward acceleration and terminal rise, retaining bed support
    // and the immersion of a parked car when its wheelbase changes.
    const surface=level-depth
    const last=flight?.base??resume?.level??surface
    const rise=min(1.34,max(0,flight?.vertical??0)+3.6*dt)
    base=min(surface,max(target,last+rise*dt))
    vertical=base<surface?rise:0
    air=0
  }
  const support={x:at.x,s:at.s,yaw,base,pitch:tilt,bank:roll}
  if(below&&prior&&headStrike(v,r,support)&&!headStrike(v,r,prior))return false
  const tread=air?0:1-immersed
  for(let i=0;i<4;i++){
    const t=v.tyres[i]
    const front=i%2===0
    const w=(i<2?-.5:.5)*(front?frontTrack:rearTrack)
    const axle=(front?.5:-.5)*wheelbase
    // Residual from the fitted plane, measured along the body normal.
    // A constant slope in two axes must not twist the suspension.
    t.bump=clamp((t.height-mean-axle*up/wheelbase-w*right-air)*cos(tilt)*cos(roll),-.094,.11)
    if(crown){
      const rise=Math.tan(r.pitch)*(axle*cos(v.steer)+w*sin(v.steer))
      const slope=-crossfall*Math.sign(v.offset)
      const spring=t.height-r.h-rise-sealHeight(v.offset)-slope*(t.offset-v.offset)
      t.bump=mix(r.branch?spring:clamp(spring,-.094,.11),t.bump,fit)
    }
    t.support=t.height
    t.soil*=tread
    t.grip*=tread
  }
  v.loose=loose
  v.kerb=kerb
  v.ground={field:true,dx:0,...support,below,air,vertical,landing,depth,
    immersed,tread,width,length,rocking}
  Object.defineProperty(v.ground,'terrain',{value:terrain})
  return true
}
