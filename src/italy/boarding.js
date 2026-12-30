import {besideLane,dim} from './kit.js'
import {pattern as P} from './patterns.js'
import {preserver} from './riva.js'

const oak=0x987a61,white=0xf4e7cf,iron=0x3e423e,tar=0x372d25
function bollard(m,x,z){
  m.lathe(x,0,z,[[.172,-.496],[.152,.081],[.143,.508],[.147,.753],[.15,.805,tar],[.134,.833,tar],
    [.072,.841,iron],[.064,.913,iron],[.091,.934,iron],[0,.948,iron]],oak,9,P.boards)
  m.pipe([[x-.154,.893,z],[x+.157,.893,z]],.027,iron,5)
  const coil=Array.from({length:18},(_,i)=>[x+.148*Math.cos(.84*i),.616+.005*i,z+.148*Math.sin(.84*i)])
  m.pipe(coil,.015,0xcfbc93,4)
}
export function boarding(m,p,width,length,flip,style=1){
  m.origin({...besideLane(p,width-.24,0,Math.PI*.5),h:4.1})
  m.layer='structure'
  const sign=flip?-1:1,far=5.91+length
  // Granite stairs with a handrail. The outer cheeks meet the water.
  for(let j=0;j<12;j++){
    const z=.537+j*.379,y=2.19-.144*j
    m.box(0,y-1.011,z,3.109,1.981,.389,0xc8bda8,P.tidal,1.66,.658,'su')
    m.box(0,y-.065,z+.029,3.167,.115,.453,0xddd0b8,P.setts,1.022,.804,'ub')
  }
  for(const k of [-1,1]){
    const x=k*1.433
    const rail=[]
    for(let j=0;j<=12;j+=3){
      const z=.191+j*.367,y=2.278-.143*j
      m.pipe([[x,y-.306,z],[x,y+.917,z]],.026,iron,5)
      rail.push([x,y+.925,z])
    }
    m.pipe(rail,.035,iron,6)
  }
  const middle=5.012+.5*length
  if(style===0){
    // Style 0 (u=509): Weathered Lombardy stone-masonry landing mole with
    // wet dark tidal base, granite paving top, and compact 6.8 m stone head.
    const headW=6.8,headCx=sign*2.05
    m.box(0,-.10,middle,2.86,.86,length+.56,0x6e6c5e,P.tidal,1.9,.68)
    m.box(0,.39,middle,2.94,.18,length+.62,0xa79e8e,P.setts,1.65,.82,'u')
    m.box(headCx,-.10,far,headW,.86,2.15,0x6b695b,P.tidal,1.9,.68)
    m.box(headCx,.40,far,headW+.12,.19,2.25,0xb1a898,P.setts,1.65,.84,'u')
    // Low stone kerb blocks along the mole sides
    for(const k of [-1,1]){
      m.box(k*1.36,.52,middle,.20,.14,length+.45,0xc4bba9,P.wall,1.4,.85,'u')
    }
    m.layer='trim'
    for(let z=5.2;z<far;z+=3.9)for(const k of [-1,1])bollard(m,k*1.28,z)
    for(const x of [-1.1,2.2,5.1])bollard(m,sign*x,far+.92)
    // Short stone harbour lantern pillar at the outer corner of the mole
    const lx=sign*5.15
    m.box(lx,1.08,far+.65,.48,1.18,.48,0xb8ae9c,P.wall,1.2,.82,'u')
    m.lathe(lx,1.68,far+.65,[[.14,0],[.14,.30],[.19,.33,iron],[0,.39,iron]],0xa02814,9)
  }else if(style===2){
    // Style 2 (u=666): Narrow straight weathered-cedar finger dock with
    // compact 3.8 m square platform and tall timber mooring dolphin pilings
    // (no wide L-head, breaking the identical-pier rhythm).
    m.box(0,.14,middle,1.88,.30,length+.45,tar,P.boards,1.35,.60)
    for(const k of [-1,1])m.box(k*.98,.29,middle,.13,.27,length+.52,0x65574a,P.boards,1.8,.72)
    const count=Math.ceil((length+.22)/.24)
    const pitch=(length+.22)/count
    for(let j=0;j<count;j++){
      m.box(0,.44,4.72+(j+.5)*pitch,2.14,.08,pitch-.009,
        dim(0x887968,.88+.10*Math.sin(j*11.3)),P.boards,1.7,.76,'us')
    }
    // Compact square end landing (3.8 x 2.1 m)
    m.box(0,.14,far,3.75,.31,2.05,tar,P.boards,1.4,.62)
    for(let j=0;j<17;j++){
      m.box((j+.5)*.22-1.87,.44,far,.21,.08,2.16,dim(0x807262,.90+.08*Math.sin(j*7.7)),P.boards,1.8,.76,'ufb')
    }
    m.layer='trim'
    for(let z=5.4;z<far;z+=3.8)for(const k of [-1,1])bollard(m,k*.96,z)
    // Tall weathered timber mooring pilings ("briccole") flanking the outer end
    for(const [px,pz,ph] of [[-2.25,far+.9,2.35],[2.25,far+.9,2.15],[-2.15,far-.8,1.95],[2.15,far-.8,2.25]]){
      m.lathe(px,-.55,pz,[[.16,0],[.15,.55],[.14,ph],[.12,ph+.14,tar],[0,ph+.18,tar]],0x5d4b3c,8,P.boards)
    }
    m.pipe([[1.68,.48,far+.9],[1.68,1.48,far+.9]],.038,iron,6)
    m.lathe(1.68,1.42,far+.9,[[.12,0],[.12,.25],[.15,.27,iron],[0,.32,iron]],0x144e3d,9)
  }else{
    // Style 1 (u=576): Main Navigazione Lago di Como dark-oak ferry jetty
    // with full 11.9 m ferry landing head and pitched lakeside shelter canopy.
    m.box(0,.146,middle,2.137,.32,length+.57,tar,P.boards,1.322,.627)
    m.box(sign*4.746,.149,far,11.928,.337,1.699,tar,P.boards,1.453,.63)
    for(const k of [-1,1]){
      m.box(k*1.118,.298,middle,.148,.294,length+.63,0x6d5642,P.boards,1.832,.72)
      m.box(sign*4.72,.298,far+k*.878,11.923,.262,.142,0x6d5642,P.boards,1.629,.70)
    }
    const count=Math.ceil((length+.27)/.225)
    const pitch=(length+.27)/count
    for(let j=0;j<count;j++){
      m.box(0,.451,4.716+(j+.5)*pitch,2.397,.082,pitch-.008,
        dim(0x8a7059,.88+.10*Math.sin(j*14.837)),P.boards,1.74,.76,'us')
    }
    for(let j=0;j<56;j++){
      m.box(sign*((j+.5)*.214-1.232),.45,far,.206,.084,1.821,
        dim(0x7c6550,.90+.09*Math.sin(j*9.4)),P.boards,2,.75,'ufb')
    }
    m.layer='trim'
    for(let z=4.912;z<far;z+=3.34)for(const k of [-1,1])bollard(m,k*1.19,z)
    for(const x of [-1.16,1.49,4.86,7.59,10.661]){
      bollard(m,sign*x,far+.838)
      if(x>2.1)bollard(m,sign*x,far-.878)
    }
    // Classic Lake Como ferry waiting shelter pavilion on the jetty head
    const sx=sign*5.2,sz=far-.10,sw=3.8,sd=1.65,sh=2.45,peak=sh+.72
    for(const dx of [-sw*.44,sw*.44])for(const dz of [-sd*.42,sd*.42]){
      m.pipe([[sx+dx,.46,sz+dz],[sx+dx,sh+.46,sz+dz]],.045,0x273936,6)
    }
    m.box(sx,.92,sz-.42,sw*.76,.09,.44,0x70533c,P.timber,1.2,.8,'u')
    m.box(sx,sh+.44,sz,sw+.32,.10,sd+.32,0x273936)
    const rx=sw*.5+.26,rz=sd*.5+.26,ridge=sw*.28
    for(const s of [-1,1]){
      m.face([sx-rx,sh+.48,sz+s*rz],[sx+rx,sh+.48,sz+s*rz],[sx+ridge,peak+.48,sz],[sx-ridge,peak+.48,sz],0x505a5c,P.slate,2,1.2)
      m.face([sx+s*rx,sh+.48,sz+rz],[sx+s*rx,sh+.48,sz-rz],[sx+s*ridge,peak+.48,sz],null,0x454f51,P.slate,1.4,1.2)
    }
    for(const k of [-1,1]){
      const x=sign*(k>0?10.61:-1.135)
      m.pipe([[x,.497,far+.838],[x,1.546,far+.838]],.042,iron,7)
      m.lathe(x,1.471,far+.838,[[.133,0],[.133,.286],[.167,.302,iron],[0,.351,iron]],
        k>0?0xa02814:0x144e3d,9)
    }
  }
  const x=-sign*1.166,z=7.782
  m.pipe([[x,.351,z],[x,1.967,z]],.043,iron,7)
  preserver(m,x,1.455,z+.094)
  const pole=sign*2.263
  m.pipe([[pole,1.86,.057],[pole,4.6,.057]],.049,iron,6)
  m.box(pole,4.146,.071,1.142,1.028,.084,0x4e3c2c)
  m.front(pole,4.146,.117,1.07,.947,0x8c8474,P.timetable)
  m.face([pole+.535,3.671,.024],[pole-.535,3.671,.024],[pole-.535,4.622,.024],[pole+.535,4.622,.024],0x8c8474,P.timetable)
  m.box(pole,4.62,.074,1.22,.16,.18,0x263844)
  m.layer='structure'
}
