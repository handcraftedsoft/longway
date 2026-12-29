// One vehicle per document. A garage change releases the device and
// all decoder and pipeline caches with it. Never overlap two cabins on
// a phone. Only allow known IDs, including on shared links.
export const garage=[
  {id:'targa',label:'912 Targa',engine:'Flat four'},
  {id:'spyder',label:'Valdora Spyder',engine:'4.7 V8'}
]
export const chooseCar=(params,prefs={})=>
  garage.find(c=>c.id===(params.get('car')??prefs.car))||garage[0]

export function garageLink(href,id,v,view,quality,paused){
  if(!garage.some(c=>c.id===id))return
  const url=new URL(href),p=url.searchParams
  for(const k of ['gpuRetry','gpuCut','rehearse','intro','paused','branch','u'])p.delete(k)
  p.set('car',id)
  p.set('s',v.s.toFixed(2))
  if(v.branch){
    p.set('branch',v.branch)
    p.set('u',v.u.toFixed(2))
  }
  p.set('view',view)
  p.set('quality',quality)
  p.set('rolling','1')
  if(paused)p.set('paused','1')
  return url.href
}
