import {rng,TILE,route,noise,smooth,band} from '../route.js'

// The last clusters of mountain pines lean out of the drifts below
// the wind-exposed crest. Keep avalanches and convex rock shelves open.
// Route-space coordinates would make the trees line up with the rail.
export function treeLine(start,base,contact,plant,clear,shrubs,marks,compact=false){
  const random=rng(Math.imul(start/TILE,17639027))
  const grove=rng(Math.imul(start/TILE,75926951))
  // Keep the seed of each grove and thin the second generation. A
  // shortened run reproduces the same first group of adult stems.
  // Small lee-side stands above the two fractured shelves, beyond
  // the road and the graded parking court. Bed orientation sets the
  // direction of growth. Clear the ledge where snow cannot settle.
  for(const [s,x,reach,fall] of [[13761,3434,19,.31],[13802,3452,21,.23],[13923,3442,18,-.29]]){
    const groveStart=start+s-start%32400
    if(groveStart<start-reach||groveStart>=start+TILE+reach)continue
    const cluster=rng(s*73421)
    for(let i=0;i<14;i++){
      const delta=reach*(cluster()+cluster()-1),z=groveStart+delta
      const pos=x+delta*fall+10*(cluster()-.5)
      const h=2.53+cluster()**1.48*6.92,lean=cluster(),hue=cluster()
      if(z<=start||z+1>=start+TILE||compact&&i>=6)continue
      const off=pos-route(z).x
      if(off<18||clear(pos,z,h*.55+2.3))continue
      const root=contact(z,off)
      const dx=root.y-contact(z,off+1).y,dz=root.y-contact(z+1,pos-route(z+1).x).y
      const grade=Math.hypot(dx,dz)
      if(grade>.73||root.y>284||root.y<198)continue
      plant(pos,root.y-.24-.47*grade,z,off,h,lean,hue,h*.294,.88)
    }
  }
  const groups=compact?142:225
  for(let i=0;i<groups;i++){
    const x=3146+random()*391,d=start+random()*TILE
    const shoulder=band(13266,13421,14462,14611,d%32400)
    const spur=noise(x*.027,d*.013)
    const lee=.593*noise(x*.0163+d*.005,d*.033)+.407*spur
    const apron=band(13734,13834,14165,14300,d%32400)*band(3422,3444,3498,3520,x)
    if(shoulder*lee+.245*apron<.512+.259*random())continue
    const count=3+Math.floor(5*random()+3*spur)
    for(let j=0;j<count;j++){
      const u=j?(random()-.5)*28:0,z=d+u*.641+(random()-.5)*11
      if(z<=start||z>=start+TILE)continue
      const off=x+u-route(z).x
      if(off<15.47||off>421)continue
      const root=contact(z,off)
      const grade=Math.hypot(root.y-contact(z,off+1).y,root.y-contact(z+1,off).y)
      if(grade>.894||root.y<94)continue
      const rim=216+59*noise(root.x*.026,z*.021)+18*spur+29*apron
      const covered=smooth(rim+11,rim-53,root.y)*smooth(.91,.43,grade)
      if(random()>.057+.921*covered||root.y>rim+14)continue
      const height=(1.376+7.53*random()**1.39)*(.53+.67*covered)*(1.-.224*apron)
      if(clear(root.x,z,height*.527+2.31))continue
      if(random()<.33||height<1.57){
        // Clumps crawling across the ground instead of a forest of
        // straight, postage-stamp silhouettes along the skyline.
        const h=.317+.947*random(),w=h*(1.57+random()*.87)
        shrubs.push(root.x,root.y-h*.39,base-z,w,h,6,random(),.423)
        marks.push(off,z-start,w*.48,.825)
      }else{
        plant(root.x,root.y-.269-grade*.41,z,off,height,random(),random(),height*.291,.891)
        // Saplings and dwarf pine grow in the shelter cast by a
        // mature stem. A wind corridor leaves the exposed side bare.
        if(compact||height<2.14||grove()>.56+.29*lee)continue
        const companions=2+Math.floor(4*grove()+2*covered)
        for(let n=0;n<companions;n++){
          const radius=1.117+grove()**1.61*6.54,angle=grove()*4.26-.93
          const a=z+Math.sin(angle)*radius
          if(a<=start||a>=start+TILE)continue
          const b=root.x-Math.cos(angle)*radius-route(a).x
          const site=contact(a,b)
          if(b<12||Math.abs(root.y-site.y)>.763*radius||clear(site.x,a,3.8))continue
          const t=height*(.265+.675*grove()**1.442)
          if(t>1.361&&grove()<.617){
            plant(site.x,site.y-.296,a,b,t,grove(),grove(),t*.29,.88)
          }else{
            const h=.431+grove()**1.16*.947
            const w=h*(1.632+grove()*1.314)
            shrubs.push(site.x,site.y-h*.32,base-a,w,h,6,grove(),.234+.209*grove())
            marks.push(b,a-start,w*.494,.898)
          }
        }
      }
    }
  }
}
