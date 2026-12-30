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
export function boarding(m,p,width,length,flip){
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
  // Two bearers carry the deck on piles. Pitch the planking across
  // the jetty so each slat has its own wet rim.
  const middle=5.012+.5*length
  m.box(0,.146,middle,2.137,.32,length+.57,tar,P.boards,1.322,.627)
  m.box(sign*4.746,.149,far,11.928,.337,1.699,tar,P.boards,1.453,.63)
  for(const k of [-1,1]){
    m.box(k*1.118,.298,middle,.148,.294,length+.63,oak,P.boards,1.832,.757)
    m.box(sign*4.72,.298,far+k*.878,11.923,.262,.142,oak,P.boards,1.629,.733)
  }
  const count=Math.ceil((length+.27)/.225)
  const pitch=(length+.27)/count
  for(let j=0;j<count;j++){
    m.box(0,.451,4.716+(j+.5)*pitch,2.397,.082,pitch-.008,
      dim(0xccaa8b,.916+.073*Math.sin(j*14.837)),P.boards,1.74,.81,'us')
  }
  for(let j=0;j<56;j++){
    m.box(sign*((j+.5)*.214-1.232),.45,far,.206,.084,1.821,0xb59c82,P.boards,2,.805,'ufb')
  }
  m.layer='trim'
  for(let z=4.912;z<far;z+=3.34)for(const k of [-1,1])bollard(m,k*1.19,z)
  for(const x of [-1.16,1.49,4.86,7.59,10.661]){
    bollard(m,sign*x,far+.838)
    if(x>2.1)bollard(m,sign*x,far-.878)
  }
  for(const k of [-1,1]){
    const x=sign*(k>0?10.61:-1.135)
    m.pipe([[x,.497,far+.838],[x,1.546,far+.838]],.042,iron,7)
    m.lathe(x,1.471,far+.838,[[.133,0],[.133,.286],[.167,.302,iron],[0,.351,iron]],
      k>0?0xa02814:0x144e3d,9)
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
