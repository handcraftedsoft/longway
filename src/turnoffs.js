import {LENGTH,TILE,frame,route,clamp,mix,band,smooth,mod} from './route.js'

export const turns=[
  {id:'harbour',name:'Porto Lario',kind:'Harbour',from:5460,to:6440,
    copy:'Follow the cypresses down to the water. The quay at Porto Lario is best taken at walking pace.'},
  {id:'pass',name:'Passo delle Torri',kind:'Summit',from:13390,to:14430,
    copy:'Four hairpins cross the high snowfields. At the saddle, pull in by the stone refuge for a view of the towers.'}
]
export const turnById=id=>turns.find(t=>t.id===id)
export const advanceSign=280
// Part of the pass surface, so a stopped driver can actually pull
// clear of the lane in front of the refuge. Distances are metres.
export const layby=u=>4.56*band(1290,1332,1398,1455,u)
export function junction(s,reach=advanceSign){
  const d=mod(s,LENGTH)
  return turns.find(t=>d<=t.from&&t.from-d<=reach)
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
  const x=3265,y=13775,r=37
  function spline(p,q,k,l){
    for(let i=0;i<260;i++){
      const t=i/260
      emit(cubic(p[0],q[0],k[0],l[0],t),base+cubic(p[1],q[1],k[1],l[1],t))
    }
  }
  function arc(mx,d,side,sign){
    for(let i=0;i<88;i++){
      const th=i*PI/88
      emit(mx+side*r*cos(th),base+d+sign*r*sin(th))
    }
  }
  function line(x,p,q,bend){
    const n=ceil(abs(p-q)/1.65)
    for(let i=0;i<n;i++){
      const d=mix(p,q,i/n)
      emit(x+bend*sin(PI*i/n)**2,base+d)
    }
  }
  spline([A.x,13390],[A.x-85*tan(A.yaw),13475],[x,13650],[x,y])
  arc(x+r,y,-1,1)
  line(x+2*r,y,13492,4.8)
  arc(x+3*r,13492,-1,-1)
  line(x+4*r,13492,14368,-13)
  arc(x+3*r,14368,1,1)
  line(x+2*r,14368,14085,-4.6)
  arc(x+r,14085,1,-1)
  spline([x,14085],[x,14210],[B.x+85*tan(B.yaw),14345],[B.x,14430])
  emit(B.x,B.s)
}

function harbour(A,B,emit){
  for(let i=0;i<=560;i++){
    const d=(B.s-A.s)*i/560,s=A.s+d
    const lateral=(135+9*sin(d*.0243)+4*cos(d*.044))*band(0,320,701,980,d)
    emit(route(s).x+lateral,s)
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
  const crest=pass?span*.5-35:q===A?418:321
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
    const flare=summit?14*band(0,114,122,306,B.s-s):0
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
  return {turn,lap,points,at,highest,length,from:A.s,to:B.s}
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
