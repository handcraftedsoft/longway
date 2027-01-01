import {band,noise,rng,route,TILE,LENGTH,mod} from '../route.js'
import {beds} from './beds.js'

// The tilt in placement.js rotates around the rock's *local* X axis.
// Follow the rise along its rotated Z axis, including the road's sweep.
// A cap tilted into a bank needs more vertical cover, not less.
export function bedrockPose(dx,dz,aspect,roll,variation){
  const grade=Math.hypot(dx,dz)
  const weight=Math.min(1,grade*3.82)
  const yaw=aspect*(1-weight)+(Math.atan2(dx,dz)+roll)*weight
  const rise=dx*Math.sin(yaw)+dz*Math.cos(yaw)
  const tilt=-(.763+.122*variation)*Math.atan(rise)+roll*(.317-.144*weight)
  const fraction=.438+.172*variation+.124*Math.min(1,grade)
  const cover=fraction/Math.cos(tilt)
  return {yaw,tilt,cover}
}

// A joint sheds a slab, then smaller chips in the same direction. Spread
// the breakage into fans that start above each turn and cross slopes
// diagonally. Project the centres on the terrain triangles after grading.
export function scree(start,contact,clear,marks,debris,compact=false){
  const random=rng(Math.imul(start/TILE+156,12239031))
  const axis=Array.from({length:TILE+1},(_,i)=>route(start+i).x)
  const rX=z=>{
    const d=z-start,i=Math.min(TILE-1,Math.floor(d))
    return axis[i]+(d-i)*(axis[i+1]-axis[i])
  }
  function seat(q,z,a,depth,aspect,roll,lay){
    // The mesh is sampled in road space, but debris rotates about
    // world axes. Hold eastings fixed on the fore and aft samples.
    const step=Math.min(2.62,Math.max(.52,depth*.417))
    const near=Math.max(start,z-step),far=Math.min(start+TILE,z+step)
    const dx=(contact(z,a+step).y-contact(z,a-step).y)/(2*step)
    const dz=(contact(near,q.x-rX(near)).y-contact(far,q.x-rX(far)).y)/(far-near)
    return bedrockPose(dx,dz,aspect,roll,lay)
  }
  // Terracing above the hut exposes slate below a thin snow cap.
  // Graded parking and the path behind the building stay clear.
  if(start%32400<14110&&start%32400+TILE>13770){
    const cut=rng(Math.imul(start/TILE+43,2576147))
    for(let j=0;j<62;j++){
      const station=start+cut()*TILE
      const face=band(13783,13874,13987,14070,station%32400)
      const seam=noise((station%32400)*.116,3.41)
      if(cut()>.923*face*(.323+.789*seam))continue
      const x=3433.6+4.8*cut()+2.96*(seam-.5)
      const span=.733+cut()**1.42*3.18
      const count=6+Math.floor(11*cut())
      for(let i=0;i<count;i++){
        const z=station+8.31*(cut()-.5)
        if(z<start||z>=start+TILE)continue
        const r=route(z),a=x-r.x+(z-station)*.483-(i?4.98*cut()+.74:0)
        const size=i?(.178+.401*span)*(.21+.861*cut()**2):span
        const q=contact(z,a)
        if(q.x<3425.46+size||clear(q.x,z,.83*size,28.89))continue
        const width=size*(.683+.416*cut()),height=size*(.53+.66*cut())
        const depth=size*(.91+.89*cut())
        const lay=cut(),dip=-.18+(cut()-.5)*.31
        if(compact&&size<.775)continue
        const key=size<.49?3:size<1.13?11:4+Math.floor(4*cut())
        const {yaw,tilt,cover}=seat(q,z,a,depth,-.36+.53*(lay-.5),dip,lay)
        debris.push(key,q.x,q.y-height*(cover+.124),-z,width,height,depth,yaw,tilt,.298+.189*cut())
        marks.push(a,z-start,size*.86,.89)
      }
    }
  }
  function slabAt(z,a,mass,fall,dip,rand,expose=0){
    // Avoid instancing sub-pixel chips on a compact display. Every
    // fan has an independent seed, so the large blocks and lines of
    // drainage coincide with those in the desktop survey.
    if(compact&&mass<.814)return
    const q=contact(z,a)
    const h=mass*(.592+.637*rand()),width=mass*(.821+1.14*rand()),depth=mass*(.641+.718*rand())
    const span=.63*Math.hypot(width,depth)+.46
    if(q.x-rX(z)<5.11+span||clear(q.x,z,span))return
    const spin=rand(),lay=rand(),tint=.514+.487*rand()
    const shape=mass<.286?3:mass<1.13?11:spin<.58?4+Math.floor(4*rand()):15+Math.floor(3*rand())
    const {yaw,tilt,cover}=seat(q,z,a,depth,fall+(rand()-.5)*2.442,dip+(spin-.5)*.754,lay)
    // Wind fills the chute on the last climb. Loose debris below the
    // connected beds is buried progressively deeper toward the road.
    const lee=band(13649,13702,13799,13842,mod(z,LENGTH))*band(3397,3409,3445,3473,q.x)
    const bank=lee*(.298+.35*(1-noise(z*.074,q.x*.067)))
    if(bank>.37&&mass<1.16)return
    debris.push(shape,q.x,q.y-h*(cover-expose+bank),-z,width,h,depth,yaw,tilt,tint)
    marks.push(a,z-start,.491*Math.hypot(width,depth),.731)
  }
  // Angular debris breaks from the downhill lip of each exposed bed.
  // Fines travel farther than the buttresses. Regenerating a whole fan
  // on both tiles retains its centreline through a streaming seam.
  for(const [s,x,length,width,sweep,dip,scale] of beds){
    const centre=start+s-mod(start,LENGTH)
    if(centre<start-75||centre>start+TILE+75)continue
    const rand=rng(Math.imul(s,1654177))
    for(let j=0;j<length*.26;j++){
      const u=length*(rand()-.5)*.947
      const wall=x+u*sweep+4.32*(noise(.109*u+s,41.12)-.5)
      const size=scale*(.32+1.269*rand()**1.51)
      const bearing=(rand()-.457)*1.087
      const count=9+Math.floor(rand()*24)
      for(let k=0;k<count;k++){
        const shift=k?1.26+rand()**2*18.81:0.
        const along=shift*bearing+(rand()+rand()-1)*(.49*shift+6.73)
        const z=centre+u+along
        const off=wall-(.124+.447*rand())*width-shift
        const r=k?(.132+rand()**2.4*(.461+size*.617))/(1.+shift*.054):size
        const scatter=rng(Math.imul(s+317*j+31*k,488237))
        if(z<start||z>=start+TILE)continue
        slabAt(z,off-rX(z),r,sweep,dip,scatter,k?.083:.024)
      }
    }
  }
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
      slabAt(z,off-u,mass,fall,dip,random)
    }
  }
}
