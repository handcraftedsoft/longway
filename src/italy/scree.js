import {band,noise,rng,route,TILE} from '../route.js'

// A joint sheds a slab, then smaller chips in the same direction. Spread
// the breakage into fans that start above each turn and cross slopes
// diagonally. Project the centres on the terrain triangles after grading.
export function scree(start,contact,clear,marks,debris){
  const random=rng(Math.imul(start/TILE+156,12239031))
  // Terracing above the hut exposes slate below a thin snow cap.
  // Graded parking and the path behind the building stay clear.
  if(start%32400<14110&&start%32400+TILE>13770){
    const cut=rng(Math.imul(start/TILE+43,2576147))
    for(let j=0;j<62;j++){
      const station=start+cut()*TILE
      const face=band(13783,13874,13987,14070,station%32400)
      const seam=noise((station%32400)*.116,3.41)
      if(cut()>.923*face*(.323+.789*seam))continue
      const x=3433.2+7.24*cut()+2.71*(seam-.5)
      const span=.783+cut()**1.32*3.52
      const count=6+Math.floor(11*cut())
      for(let i=0;i<count;i++){
        const z=station+8.31*(cut()-.5)
        if(z<start||z>=start+TILE)continue
        const r=route(z),a=x-r.x-(i?7.1*cut()+.57:0)
        const size=i?(.178+.401*span)*(.21+.861*cut()**2):span
        const q=contact(z,a)
        if(q.x<3425.46+size||clear(q.x,z,.83*size,28.89))continue
        const width=size*(.683+.416*cut()),height=size*(.53+.66*cut())
        const depth=size*(.91+.89*cut())
        const yaw=-.36+.53*(cut()-.5),tilt=-.21+(cut()-.5)*.311
        const key=size<.49?3:size<1.13?11:4+Math.floor(4*cut())
        debris.push(key,q.x,q.y-height*.433,-z,width,height,depth,yaw,tilt,.493+.321*cut())
        marks.push(a,z-start,size*.86,.89)
      }
    }
  }
  const sample=(station,offset)=>contact(station,offset)
  for(let j=0;j<154;j++){
    const s=start+random()*TILE
    const bank=band(13342,13487,14433,14691,s%32400)
    if(!bank)continue
    const off=19+random()*451
    const apron=noise(.016*s+off*.0051,.0081*off-.0037*s)
    const rib=noise(.038*s+off*.017,.0251*off)
    const seam=noise(s*.0071+off*.008,.0023*s-.005*off)
    const density=.54*apron+.336*rib+.265*seam
    if(density*bank<.46+.364*random())continue
    const reach=.612+1.512*apron
    const slab=(.39+3.18*random()**2.23)*reach
    const fall=.637*(rib-.5)-.397
    const dip=.464*(seam-.466)
    const count=3+Math.floor(9*random()+7*reach)
    for(let i=0;i<count;i++){
      const u=i?(random()+random()-.316)*11.2*reach:0.
      const z=s+u*fall+(random()-.5)*(.536*Math.abs(u)+2.81)
      if(z<start||z>=start+TILE)continue
      const mass=i?(.241+.66*random()**2.1)*(.23+slab*.63)*(.841-.396*u/32):slab
      const a=off-u,q=sample(z,a)
      const h=mass*(.468+.521*random()),width=mass*(.691+random()),depth=mass*(.971+.648*random())
      const span=.63*Math.hypot(width,depth)+.46
      if(q.x-route(z).x<5.11+span||clear(q.x,z,span))continue
      // Steep slopes expose the downslope side of even a buried block.
      const rise=sample(z,a+.67).y-sample(z,a-.67).y
      const tilt=dip-.619*Math.atan2(rise,1.34)+(random()-.5)*.431
      const slope=Math.min(.9,Math.abs(rise))
      const cover=(.384+.262*random()-.145*slope)*h
      const tint=.388+.436*random()
      const shape=mass<.286?3:mass<1.13?11:4+Math.floor(4*random())
      debris.push(shape,q.x,q.y-cover,-z,width,h,depth,fall+(random()-.5)*1.746,tilt,tint)
      marks.push(a,z-start,span*.73,.85)
    }
  }
}
