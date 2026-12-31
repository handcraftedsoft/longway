// Foundation centres from the dry relief survey. s, transverse offset,
// yaw and footprint are measured in the road frame. Use mesh contact,
// not the analytic height of the road or the lake.
import {route,rng,noise,LENGTH} from '../route.js'
import {pattern as P} from './patterns.js'
import {dim} from './kit.js'
import {coppice} from './woodland.js'
import {groveTree,puff,spray} from './boughs.js'

export const spit=[
  [6489,37,.18,9.5,6.8],[6494,50,-.12,11.2,7.4],
  [6500,32,.08,9,6.6],[6507,45,-.16,11.8,7.8],
  [6512,24,.06,10.4,7.2],[6518,39,-.08,11.4,7.6],
  [6530,32,.14,9.8,7],[6541,38,-.10,10.6,7.2],
  [6523,21,.05,9,6.4],[6531,43,.05,4.2,4.2,true]
]
export const ridge=[
  [7260,-80,1.33,13.6,7.4],[7412,-128,.64,12,8],
  [7270,-64,.77,11.8,8],[7392,-104,.61,13.9,7.9],
  [7530,-128,.94,12.9,8],[7290,-52,.99,12.5,8],
  [7398,-80,.58,12.9,7.6],[7532,-100,1.29,13.6,7.8],
  [7330,-44,1.17,11.5,7.8],[7366,-44,.65,13.2,8.2],
  [7394,-40,.59,11.9,7.8],[7436,-38,.92,13.7,8.5],
  [7472,-34,1.08,12.8,7.7]
]

const plaster=[0xedc896,0xc6895b,0xddd1ae,0xcb7953,0xdca464,0xe1b285,0xddc099]
const tiles=[0x9c5839,0x934b32,0x814b34,0xa06645,0x9a5543]
const half=Math.PI*.5

// The new lake bends can expose another 3.6 m of retaining wall on
// the downhill corners. Extend the footing two masonry repeats below
// grade while preserving the terrace and floor datums.
const embed=5

// A short retaining wall follows the downhill facade. Keep the gardens
// on the extension of the floor slab, even on the steepest switchback.
function loggia(m,w,d,seed){
  const r=rng(470+seed),edge=d*.5+2.1,span=w+2.35
  const stone=dim(0xb1a084,.9+.14*r())
  m.box(0,-5.05-embed*.5,edge-1.62,span,10.14+embed,3.24,stone,P.wall,2.5,.62,'u')
  m.box(0,.06,edge-1.51,span+.24,.24,3.28,0xcabba1,P.paving,2,.82,'u')
  m.box(0,.49,edge-.14,span,.69,.33,stone,P.wall,2.4,.81,'u')
  m.box(0,.86,edge-.14,span+.11,.12,.46,0xe0cbae,P.paving,1.9,.73,'u')
  for(const dir of [-1,1]){
    m.box(dir*(span*.5-.18),.56,edge-1.63,.36,.86,2.8,stone,P.wall,2.5,.78,'u')
    const x=(.27+.09*r())*dir*span
    puff(m,r,2,x,.29,edge-.87,1.94,1.7+r()*.69,0x496039,7)
    puff(m,r,3,x+dir*.96,.21,edge-.91,1.3,2.15,0x71834d,5)
    if(r()>.42)continue
    for(let j=0;j<4;j++)spray(m,2,x+r()-.5,.98,edge+.14,1.3,1.4+r()*1.52,
      .22*(r()-.5),-1.39,.49*(r()-.5),0x465936,.81,.18)
  }
}

// Interweave the higher treeline and the buildings. Terrain contact is
// evaluated on each tile. Test the footprint in world space as the main
// road curves away from the houses. The width includes the atlas flare.
export function ridgeWood(m,ground,lap){
  const clear=ridge.map(([s,off,yaw,w,d])=>({s:s+lap,x:route(s+lap).x+off,
    c:Math.cos(yaw),t:Math.sin(yaw),w:w*.5+2,d:d*.5+3}))
  const r=rng(52483),tints=[0x465742,0x506143,0x627351,0x424e38,0x4a5939]
  for(let i=0;i<276;i++){
    const at=7203+339*r(),s=at+lap,off=-25-127*r()**1.46
    const id=i%4,h=7.9+8.4*r(),w=h*(.64+.42*r())*(id===2?.81:1)
    const yaw=r()*6.28,k=noise(at*.031,.038*off)
    if(!m.owns(s)||k<.27)continue
    const {x,y}=ground(s,off)
    if(!(y>5.5&&Number.isFinite(x)))continue
    const radius=w*(id===2?.91:.79)
    const inside=clear.some(site=>{
      const dx=x-site.x,ds=s-site.s
      const u=Math.abs(site.c*dx+site.t*ds)-site.w
      const v=Math.abs(site.t*dx-site.c*ds)-site.d
      return Math.hypot(Math.max(0,u),Math.max(0,v))<radius
    })
    if(!inside)groveTree(m,{x,s,h:y},id,h,w,yaw,dim(tints[i%5],.89+.29*k))
  }
}

function campanile(m,site,w,roof){
  m.box(0,10.45,0,w,20.9,w,0xb7a28a,P.wall,2.44,.76,'ut')
  for(const h of [5.2,15.66,20.63]){
    m.box(0,h,0,w+.43,.34,w+.43,0xcbbc9d,P.paving,2.2,.72,'u')
  }
  roof(m,w+.22,w+.22,20.9,4.54,0x885745,1)
  for(let side=0;side<4;side++){
    m.origin({...site,yaw:site.yaw+side*half})
    const z=w*.5+.03
    for(const x of [-.72,.72]){
      m.front(x,17.94,z,1.05,2.78,0x292728)
      for(let i=0;i<6;i++){
        const a=i*Math.PI/6,b=(i+1)*Math.PI/6
        const arc=(t,r)=>[x+r*Math.cos(t),19.33+r*Math.sin(t),z+.03]
        m.face(arc(a,.53),arc(b,.53),[x,19.32,z],null,0x292728)
        m.face(arc(a,.53),arc(b,.53),arc(b,.72),arc(a,.72),0xf4dcae)
      }
    }
    m.front(0,12.68,z,2.64,2.64,0xffead1,P.clock)
    m.front(0,7.04,z,.53,1.15,0x37332d)
  }
}

function casa(m,site,w,d,seed,roof){
  const r=rng(seed*9231),h=9.47+Math.floor(3*r())*2.71
  const color=plaster[seed%plaster.length],clay=tiles[seed%tiles.length]
  m.box(0,h*.5,0,w,h,d,color,P.plaster,3.4,.75,'ut')
  m.box(0,h-.34,0,w+.38,.22,d+.38,dim(color,1.02),P.plaster,2.8,.71,'ut')
  roof(m,w,d,h,d*(.26+r()*.139),clay,seed%4===0?0:.5+r()*.45)
  const x=w*(r()-.5)*.63,stack=3.24+.94*r()
  m.box(x,h+stack*.5,.98,.85,stack,.94,dim(color,.87),P.plaster,1.8,.84,'ut')
  m.box(x,h+stack-.11,.98,1.02,.18,1.13,0xe1cdaf,P.plaster,1.8,.84,'u')
  m.box(x,h+stack+.14,.98,.74,.33,.78,0x564338,0,0,.76,'ut')
  m.box(x,h+stack+.35,.98,1.07,.18,1.21,clay,P.coppi,1.6,.74,'u')
  for(let side=0;side<4;side++){
    m.origin({...site,yaw:site.yaw+side*half})
    const width=side%2?d:w,z=(side%2?w:d)*.5+.03
    const n=Math.max(2,Math.round(width/3.25)),rows=Math.floor(h/3.02)
    for(let k=0;k<rows;k++)for(let i=0;i<n;i++){
      const u=width*((i+.5)/n-.5),v=h-2.13-3.04*k
      const window=r()
      if(window<.077)continue
      if(k===rows-1&&i===0&&side%2===0){
        m.front(u,1.52,z,1.76,3.1,0x644534,P.door)
        continue
      }
      m.front(u,v,z,1.29,1.98,0xecdabb)
      m.front(u,v,z+.028,1.02,1.76,window<.24?0x6b7265:0x323630,window<.24?P.olive:P.hotel)
      if(window>.38)for(const a of [-1,1])m.front(u+a*.788,v,z+.074,.48,1.82,seed%3?0x45604f:0x704a38,P.olive)
      if(side===0)m.front(u,v-.98,z+.079,1.46,.15,0xf2dec0)
    }
  }
}

export function borghi(m,ground,plots,roof){
  const layer=m.layer,lap=Math.floor(m.start/LENGTH)*LENGTH
  m.layer='structure'
  for(const [at,off,yaw,w,d,bell] of plots){
    const s=at+lap
    if(!m.owns(s))continue
    const anchor=ground(s,off)
    if(!(anchor.y>4.55))continue
    const site={x:anchor.x??route(s).x+off,s,h:anchor.y+(off<0?1.76:.62),yaw}
    m.origin(site)
    const below=off<0?embed:0
    m.box(0,-4.63-below*.5,0,w+.78,9.38+below,d+.76,0xa89985,P.wall,2.45,.72,'u')
    if(off<0)loggia(m,w,d,at)
    if(bell)campanile(m,site,w,roof)
    else casa(m,site,w,d,at,roof)
  }
  if(plots===ridge)ridgeWood(m,ground,lap)
  const trees=plots===spit?
    [[6489,26,9],[6501,18,8.2],[6514,50,11.6],[6536,17,10.7],[6546,24,8.9],[6554,26,12.4]]:
    [[7248,-65,12],[7280,-78,10.1],[7348,-48,13],[7387,-66,11.5],[7409,-43,12],[7451,-35,10.8],[7487,-42,14]]
  for(const [at,off,h] of trees){
    const s=at+lap
    if(!m.owns(s))continue
    const root=ground(s,off)
    if(root.y<4.6||!Number.isFinite(root.x))continue
    coppice(m,{x:root.x,s,h:root.y,yaw:at*.41},at*39,h)
  }
  m.layer=layer
}

// Bell tower and two groups of houses across the water. These footings
// are on the mountain survey, beyond the road terrain's underwater edge.
// Metres in world X, station, top of plinth, yaw, width and depth.
export const eastShore=[
  [1248,6833,9.8,-1.23,9,6],[1259,6816,11.6,-.61,11,7],
  [1279,6826,7.9,-.07,9,6],[1291,6825,7.6,-.09,10,7],
  [1306,6827,7.8,-.15,12,7],[1327,6823,9.2,-.3,11,7],
  [1340,6818,8.2,-.3,10,6],[1355,6811,12.4,-.55,5,5,true],
  [1368,6805,11,-.35,8,6],[1382,6809,6.7,-.45,8,6],
  [1347,6833,11.9,-.63,12,8],[1362,6830,10.7,-.15,12,8],
  [1376,6824,10.4,-.73,12,8],[1511,6835,13.2,-.61,10,6],
  [1525,6835,14,-.32,10,6],[1538,6835,13.2,-.27,10,6]
]
export function oppositeBank(m,roof){
  const lap=Math.floor(m.start/LENGTH)*LENGTH
  if(!m.owns(eastShore[0][1]+lap))return
  for(const [x,station,h,yaw,w,d,bell] of eastShore){
    const site={x,s:lap+station,h,yaw}
    m.origin(site)
    m.box(0,-4.63,0,w+.78,9.38,d+.76,0xa89985,P.wall,2.45,.72,'u')
    if(bell){campanile(m,site,w,roof);continue}
    const r=rng(71*x),floors=2+Math.floor(r()*3),height=3.18*floors
    const tint=plaster[x%plaster.length]
    m.box(0,height*.5,0,w,height,d,tint,P.plaster,3.4,.73,'ut')
    roof(m,w,d,height,1.73+r(),tiles[x%tiles.length],x%3?.6:0)
    for(let i=0;i<4;i++){
      m.origin({...site,yaw:yaw+i*half})
      const width=i%2?d:w,z=(i%2?w:d)*.5+.037,n=Math.round(width/3.21)
      for(let j=0;j<n;j++)for(let k=0;k<floors;k++){
        const u=width*((j+.5)/n-.5)
        const door=!j&&!k
        if(!door&&r()<.124)continue
        m.front(u,door?1.39:1.51+3.18*k,z,1.44,door?2.78:1.87,
          door?0x614437:0x3c483d,door?P.door:r()>.54?P.hotel:P.olive)
      }
    }
  }
  for(const [x,s,h] of [[1259,6834,7.7],[1262,6829,7.2],[1283,6835,8.8],
    [1317,6837,11.7],[1347,6810,6.7],[1357,6821,9.3],[1389,6818,6.2],
    [1500,6835,5.6],[1548,6833,5.9]]){
    groveTree(m,{x,s:s+lap,h},x%3,10+x%6,7.1,x*.14,0x506249)
  }
}
