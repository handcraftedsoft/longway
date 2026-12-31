import {apronWidth} from './road-profile.js'
import {LENGTH,TILE,noise,harbourRange,frame,route,clamp,mix,band,smooth,mod} from './route.js'

export const turns=[
  {id:'harbour',name:'Porto Lario',kind:'Harbour',...harbourRange,
    copy:'Follow the cypresses to the lake. Wooden boats bob at the foot of the steps below the bell tower.'},
  {id:'pass',name:'Passo delle Torri',kind:'Summit',from:13390,to:14430,
    copy:'Four hairpins cross the snowfields. Pull in by the refuge for a view of the limestone towers.'}
]
export const turnById=id=>turns.find(t=>t.id===id)
export const advanceSign=280
// Shared by the survey mesh, the roadside furniture and tyre contacts.
export const forkSeam=3.421
export const portKerb=3.527
export function mouth(turn,s){
  const delta=Math.min(s-turn.from,turn.to-s)
  return delta>-12&&delta<(turn.id==='pass'?65:74)
}
// Keep the same chords and rolled-down terminals in the mesh and the
// rigid body contact survey, including the sharpest switchbacks.
export const railCount=(a,b,pass)=>Math.ceil((b-a)/(pass?2.77:4.86))
export const terminalDrop=(i,n)=>Math.max(0,1-Math.min(i,n-i)/2)**1.27
export function railRuns(pass,length){
  return pass?[[87,511,-1],[515,902,1],[902,1301,-1],[1430,1886,-1],[1894,2305,1],[2258,length-86,-1]]:
    [[98,224,1],[910,length-97,1]]
}
// Part of the pass surface, so a stopped driver can actually pull
// clear of the lane in front of the refuge. Distances are metres.
export const layby=u=>4.56*band(1290,1332,1398,1455,u)
// Both widened strips are on the outside of the positive shoulder.
export function extraSeal(branch,u,off){
  return off>0?(branch==='harbour'?apronWidth(u):branch==='pass'?layby(u):0):0
}

// The blade leaves a fairly regular kerb on the lane side. Behind it
// powder is thrown in pulses, then slumps in the thaw. Seed everything
// by distance, including the two end sections of each streamed strip.
export function windrow(u,side,length){
  const inner=side<0?86:117
  const cut=band(54,109,length-93,length-51,u)*(1.-band(1312,1332,1398,1422,u))
  const run=noise(.0187*u,inner)
  const lobe=noise(.235*u,inner*.795)
  const scrape=noise(.38*u,1.2*inner)
  const drift=noise(.059*u,inner+9.12)
  const cutback=smooth(.59,.271,drift+.17*(lobe-.45))
  const summitLift=.32*band(1265,1295,1318,1336,u)+.22*(side<0?band(1275,1300,1370,1410,u):0)
  // Wind piles deeper snow against the uphill blade. The downhill
  // edge stays low so the rail still projects above the windrow.
  const deposit=side>0?band(902,1034,1243,1310,u)*(.197+.138*drift):0
  const volume=.085+deposit+summitLift+.462*run**2.1+.255*lobe+.20*(scrape-.45)+.155*drift
  const h=cut*Math.max(0,volume*(1.-.88*cutback)+.145*smooth(.56,.82,run))
  const pad=side<0?0:layby(u)
  const spread=.381+.478*h+.389*run+.414*noise(.3*u,inner+.164)
  const x=3.773+.14*(scrape-.53)+.15*lobe+.391*cutback+pad
  return {u,h,x,spread,cut,cutback,drift}
}

export function junction(s,reach=advanceSign){
  const d=mod(s,LENGTH)
  return turns.find(t=>d<=t.from&&t.from-d<=reach)
}
// A shared station can be kilometres from the carriageway. Only
// announce a turn while approaching it from the through road.
export function junctionAhead(v){
  if(v.branch||v.ground||v.gear<0||v.longitudinal<-.05||Math.cos(v.steer)<.4)return
  return junction(v.s)
}
export function beside(s,before=0,after=0){
  const d=mod(s,LENGTH)
  return turns.find(t=>d>=t.from-before&&d<=t.to+after)
}
export const turnForTile=id=>beside((id+.5)*TILE,218,218)
const {sin,cos,tan,atan,atan2,hypot,abs,PI,min,max,sqrt,ceil}=Math
const chart=new Map()
// A straight end tangent matches the main seal. On the hairpins the
// car changes heading through a half circle, then heads back along +Z.
// Keep the azimuth unwrapped across the southbound tangent.
const unwrap=(a,b)=>a+atan2(sin(b-a),cos(b-a))
const cubic=(a,b,c,d,t)=>a*(1-t)**3+3*b*t*(1-t)**2+3*c*t*t*(1-t)+d*t**3
function pass(A,B,emit){
  const base=A.s-13390
  const x=3265,y=13761,r=37
  function spline(p,q,k,l){
    for(let i=0;i<260;i++){
      const t=i/260
      emit(cubic(p[0],q[0],k[0],l[0],t),base+cubic(p[1],q[1],k[1],l[1],t))
    }
  }
  function arc(mx,d,side,sign){
    for(let i=0;i<88;i++){
      const th=i*PI/88
      emit(mx+side*r*cos(th),base+d+sign*(side*sign<0?43:48)*sin(th))
    }
  }
  // A convex shoulder just before the refuge carries the road
  // out around the rock and back into the summit clearing.
  const shoulder=(s,centre,run)=>abs(s-centre)>=run?0:cos(.5*PI*(s-centre)/run)**4
  function line(x,p,q,bend){
    const n=ceil(abs(p-q)/1.65)
    for(let i=0;i<n;i++){
      const d=mix(p,q,i/n)
      const sweep=p===13492?-6.4*shoulder(d,13694,112)+5.6*shoulder(d,14168,125):0
      emit(x+bend*sin(PI*i/n)**2+sweep,base+d)
    }
  }
  spline([A.x,13390],[A.x-85*tan(A.yaw),13475],[x,13650],[x,y])
  arc(x+r,y,-1,1)
  line(x+2*r,y,13492,4.8)
  arc(x+3*r,13492,-1,-1)
  line(x+4*r,13492,14368,-13)
  arc(x+3*r,14368,1,1)
  line(x+2*r,14368,14099,-4.6)
  arc(x+r,14099,1,-1)
  spline([x,14099],[x,14210],[B.x+85*tan(B.yaw),14345],[B.x,14430])
  emit(B.x,B.s)
}

function harbour(A,B,emit){
  for(let i=0;i<=560;i++){
    const d=(B.s-A.s)*i/560,s=A.s+d
    const lateral=(135+9*sin(d*.0243)+4*cos(d*.044))*band(0,320,701,980,d)
    const point=abs(d-780)<80?5.7*cos(.5*PI*(d-780)/80)**4:0
    emit(route(s).x+lateral-point,s)
  }
}

// Integral of a trapezoid. Horizontal landings at both ends, constant
// grade through the turns, easing to a level stretch at the lookout.
function ramp(a,b,run,d){
  const k=clamp(d-a,0,b-a)
  if(k<run)return .5*k*k/run/(b-a-run)
  if(k>b-a-run)return 1-.5*(b-a-k)**2/run/(b-a-run)
  return (k-.5*run)/(b-a-run)
}
function loft(A,B,peak,span,u,pass){
  const q=u<span*.5?A:B
  const d=u<span*.5?u:span-u
  const grade=tan(q.pitch)*(q===A?1:-1)
  const crest=pass?span*.5-35:q===A?418:278
  const climb=ramp(33,crest,pass?107:64,d)
  const toe=q.h+grade*d*smooth(132,0,d)
  return mix(toe,peak,climb)
}

// Align the diverging lanes to the existing world-X cross sections at
// the mouths only. At full separation they follow the normal to the
// branch, including where a bend runs east or west.
export function lanePosition(r,off=0){
  return {x:r.x+off*(r.nx??1),s:r.s+off*(r.ns??0)}
}
function survey(turn,lap){
  const summit=turn.id==='pass',offset=lap*LENGTH
  const A=frame(turn.from+offset),B=frame(turn.to+offset)
  const points=[]
  const draw=summit?pass:harbour
  draw(A,B,(x,s)=>{
    // Open the returning taper early even on laps where the highway
    // bends toward the exit. Keep both endpoints tangent.
    const flare=summit?14*smooth(3300,3266,x)*band(0,114,122,306,B.s-s):0
    points.push({x:x+flare,s})
  })
  const last=points.length-1
  // Ease the transition from a tangent to a 37 m arc. Averaging the
  // positions gives a continuous steering rate without a heading jump.
  for(let n=0;n<3;n++){
    const copy=points.slice()
    for(let i=5;i<=last-5;i++){
      let x=0,s=0
      for(let j=i-5;j<=i+5;j++){x+=copy[j].x;s+=copy[j].s}
      const k=smooth(5,21,min(i,last-i))
      points[i]={x:mix(copy[i].x,x/11,k),s:mix(copy[i].s,s/11,k)}
    }
  }
  let length=0,angle=A.yaw
  for(let i=0;i<=last;i++){
    const p=points[i],a=points[max(i-1,0)],b=points[min(i+1,last)]
    p.u=length+=hypot(p.x-a.x,p.s-a.s)
    p.yaw=angle=unwrap(angle,i===0?A.yaw:i===last?B.yaw:atan2(a.x-b.x,b.s-a.s))
  }
  const highest=summit?243:6.3
  for(const p of points){
    p.h=loft(A,B,highest,length,p.u,summit)
    if(min(p.u,length-p.u)<112){
      const main=route(p.s)
      p.h=mix(main.h,p.h,smooth(6.95,21,p.x-main.x))
    }
    const seal=band(3,62,length-62,length-3,p.u)
    p.nx=mix(1,cos(p.yaw),seal)
    p.ns=sin(p.yaw)*seal
  }
  for(let i=0;i<=last;i++){
    const p=points[i],a=points[max(i-1,0)],b=points[min(i+1,last)]
    p.k=(b.yaw-a.yaw)/(b.u-a.u)
    p.pitch=atan((b.h-a.h)/(b.u-a.u))
    const home=smooth(126,23,abs(p.u-length*.5))
    const pace=summit?15.25-8*home:13.5-7.93*band(204,358,length-305,length-174,p.u)
    p.limit=min(pace,sqrt(2.44/max(.0001,abs(p.k))))
  }
  for(let i=last-1;i>=0;i--){
    const p=points[i],q=points[i+1]
    p.limit=min(p.limit,sqrt(q.limit*q.limit+2.44*(q.u-p.u)))
  }
  for(let i=1;i<=last;i++){
    const p=points[i],q=points[i-1]
    p.limit=min(p.limit,sqrt(q.limit*q.limit+2.4*(p.u-q.u)))
  }
  function at(value){
    const u=clamp(value,0,length)
    let i=0,j=last
    while(j>i+1){
      const m=(i+j)>>>1
      if(points[m].u<=u)i=m
      else j=m
    }
    const a=points[i],b=points[j],t=(u-a.u)/(b.u-a.u)
    const x=mix(a.x,b.x,t),s=mix(a.s,b.s,t),h=mix(a.h,b.h,t)
    const yaw=mix(a.yaw,b.yaw,t),pitch=mix(a.pitch,b.pitch,t)
    const seal=band(3,62,length-62,length-3,u)
    return {s,d:s-offset,x,h,yaw,pitch,u,k:mix(a.k,b.k,t),limit:mix(a.limit,b.limit,t),
      nx:mix(1,cos(yaw),seal),ns:sin(yaw)*seal,branch:turn.id}
  }
  return {turn,lap,points,at,highest,length,from:A.s,to:B.s,rails:railRuns(summit,length)}
}

export function path(id,s){
  const turn=turnById(id)
  if(!turn)return
  const lap=Math.floor(s/LENGTH)
  const key=lap*2+Number(id==='pass')
  if(!chart.has(key)){
    if(chart.size>=4)chart.delete(chart.keys().next().value)
    chart.set(key,survey(turn,lap))
  }
  return chart.get(key)
}
export function roadFrame(v){
  if(!v.branch)return frame(v.s)
  const section=path(v.branch,v.s).at(v.u)
  return Object.assign(route(section.s),section,{left:0,right:0,notch:0,falls:0})
}

// The survey remains the navigation reference. Render detached cars in
// a frame at the tyre contacts, including when a deck is far overhead.
export function vehicleFrame(v){
  const g=v.ground
  if(!g)return roadFrame(v)
  return Object.assign(route(g.s),{x:g.x,h:g.base,nx:0,ns:0,ground:g,
    yaw:g.yaw,pitch:g.pitch,bridge:0,tunnel:0,lamps:0,notch:0,falls:0})
}
