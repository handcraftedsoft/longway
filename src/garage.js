import {LENGTH,clamp} from './route.js'
import {path} from './turnoffs.js'

// One vehicle per document. A garage change releases the device and
// all decoder and pipeline caches with it. Never overlap two cabins on
// a phone. Only allow known IDs, including on shared links.
export const garage=[
  {id:'targa',label:'912 Targa',engine:'Flat four'},
  {id:'spyder',label:'Valdora Spyder',engine:'4.7 V8'}
]
export const chooseCar=(params,prefs={})=>
  garage.find(c=>c.id===(params.get('car')??prefs.car))||garage[0]

// A return from another document parks the replacement car where the
// previous car stood. Keep the floor hint separate from its reset point.
const real=n=>Number.isFinite(n)&&Number.isSafeInteger(Math.trunc(n*1000))
function parking(params){
  if(!params.has('park')||params.has('rolling')||params.get('cruise')==='1')return
  const fields=params.get('park').split(',')
  if(![2,3,6,8].includes(fields.length))return
  if(fields.some((s,i)=>i!==4&&(!s.trim()||!real(+s))))return
  const [offset,steer,level,s,branch,u,pitch,bank]=fields
  const pose={offset:+offset,steer:+steer}
  if(level!==undefined)pose.level=+level
  if(pitch!==undefined){
    if(Math.abs(+pitch)>Math.PI/2||Math.abs(+bank)>Math.PI/2)return
    pose.pitch=+pitch
    pose.bank=+bank
  }
  if(branch!==undefined){
    if(branch&&(!path(branch,+s)||+u<0||+u>path(branch,+s).length))return
    pose.home={s:+s,branch:branch||null,u:+u}
  }
  return pose
}

export function startingPoint(params){
  const s=+params.get('s')
  const parked=real(s)&&params.has('s')?parking(params):undefined
  // Both manual parking and an explicit rolling return can be before
  // the first kilometre marker, or many laps beyond the opening.
  const scenic=params.has('rolling')&&params.get('cruise')==='1'
  const station=parked||scenic&&real(s)?s:clamp(s||0,0,LENGTH*10)
  const point=path(params.get('branch'),station)?.at(+params.get('u')||0)
  return {start:point?.s??station,point,parked}
}

export function garageLink(href,id,v,view,quality,paused,home){
  if(!garage.some(c=>c.id===id))return
  const url=new URL(href),p=url.searchParams
  for(const k of ['gpuRetry','gpuCut','rehearse','intro','paused','branch','u','park'])p.delete(k)
  p.set('car',id)
  p.set('s',v.player?v.s:v.s.toFixed(2))
  if(v.branch){
    p.set('branch',v.branch)
    p.set('u',v.player?v.u:v.u.toFixed(2))
  }
  p.set('view',view)
  p.set('quality',quality)
  if(v.player&&!v.assistance){
    p.delete('rolling')
    p.delete('cruise')
    const pose=[v.offset,v.steer]
    if(v.ground){
      const spot=home??v
      pose.push(v.ground.base,spot.s,spot.branch,spot.u,v.ground.pitch,v.ground.bank)
    }
    p.set('park',pose.join(','))
  }else{
    p.set('rolling','1')
    if(v.player)p.set('cruise','1')
  }
  if(v.player)p.set('auto',v.automatic?'1':'0')
  if(paused)p.set('paused','1')
  return url.href
}
