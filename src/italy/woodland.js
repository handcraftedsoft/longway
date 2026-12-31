// Worker-side coppice on the two banks of the Lario bypass. Roots live
// in survey space. Keep both road corridors clear even where the slip
// turns back across a row of the main-road terrain grid.
import {route,rng,band,mod,LENGTH,harbourRange} from '../route.js'
import {pattern as P} from './patterns.js'
import {dim} from './kit.js'
import {groveTree,spray} from './boughs.js'
import {surveyField,vezioCrag} from './earthworks.js'

const {cos,sin,min}=Math
let highway
export function woodlandSurvey(line){
  // Match the two-metre steps in the road mesh. Bins in surveyField
  // use every third point, hence a three-way subdivision of each span.
  if(!highway){
    const points=[]
    for(let i=0;i<=2850;i++){
      const s=5000+i*2/3
      const {x,h}=route(s)
      points.push({x,h,s,u:s})
    }
    highway=surveyField({points})
  }
  const harbour=surveyField(line)
  return (x,s)=>min(highway.closest(x,s)?.dist??60,harbour.closest(x,s)?.dist??60)
}

// A sliced tree spans up to 1.365 widths front to back. Include the
// two flared horizontal slices and reserve room for the shoulder.
export function hillsideTree(m,clearance,site,id,h,width,yaw,col){
  const dist=clearance(site.x,site.s)
  if(dist<Math.min(23,6.8+h*.92))return
  const w=min(width,(dist-5.6)/(id===2?.91:.79))
  if(w<.6*h)return
  // Scrub stays low on the wind-exposed bluff where the road forks.
  // Thin only the outside slope, keeping the wooded median intact.
  const d=mod(site.s,LENGTH)-harbourRange.from
  const shelf=band(13,35,86,143,d)*band(16,23,48,65,site.x-route(site.s).x)
  groveTree(m,site,id,h*(1-.52*shelf),w*(1-.46*shelf),yaw,col)
}

// A young holm oak in three dimensions. Buds are attached to the tips
// and elbows of tapered stems. Only the leaf-only top slices of the
// olive atlas are used here, so no planar trunk crosses the silhouette.
export function coppice(m,site,seed,h){
  const r=rng(seed),shade=m.layer
  m.layer='structure'
  m.origin(site)
  const stem=h*(.021+.008*r()),bark=dim(0x60513e,.87+.26*r())
  const phi=r()*6.283,lean=h*(.038+.094*r()),fork=h*(.186+.224*r())
  const turn=(seed&8?1:-1)*(.47+.55*r())
  const lower=[lean*.72*cos(phi),fork*.65,lean*.72*sin(phi),stem*.78]
  const upper=[lean*cos(phi+turn*.58),fork,lean*sin(phi+turn*.58),stem*.59]
  const head=[upper[0]+lean*.53*cos(phi+turn),h*(.625+.13*r()),upper[2]+lean*.53*sin(phi+turn),stem*.13]
  m.pipe([[0,-1.15,0,stem*1.45],[0,.09,0,stem*1.31],
    [lean*.18*cos(phi-turn),fork*.28,lean*.18*sin(phi-turn),stem*.88],lower,upper,head],stem,bark,6,P.bark)
  const hue=[0x637753,0x526749,0x6f784e,0x55684b][seed&3]
  function foliage(at,span,a,k){
    const [x,y,z]=at
    const tint=dim(hue,k)
    for(let j=0;j<3;j++){
      const theta=a+2.39996*j
      const lift=.37+.47*j+r()*.34
      const w=span*(.88+.29*r())
      spray(m,j===1?14:22,x-.31*w*sin(theta)*cos(lift),y-.22*w*sin(lift),
        z-.31*w*cos(theta)*cos(lift),w,w*.86,theta,lift,r()*.84-.42,tint,.64,.4*w)
    }
    for(let j=0;j<3;j++){
      const theta=a+j*2.094
      spray(m,(seed+j)%2+2,x,y,z,span*.55,span*(.32+r()*.32),theta,.06+r()*1.14,
        (r()-.5)*.72,dim(tint,1.22),.76,(r()-.5)*span*.51)
    }
  }
  for(let j=0;j<5;j++){
    const [x,y,z]=j<(seed&4?2:1)?lower:upper
    const a=phi+2.39996*j+.66*r(),b=a+1.1*(r()-.5),c=a+(j%2?1:-1)*.82
    const reach=h*(.17+.147*r()),rise=h*(.19+.197*r())
    const elbow=[x+.58*reach*cos(b),y+(.21+.39*r())*rise,z+.58*reach*sin(b),stem*.26]
    const tip=[x+reach*cos(a),y+rise,z+reach*sin(a),stem*.083]
    const bud=[elbow[0]+.54*reach*cos(c),y+.88*rise,elbow[2]+.54*reach*sin(c),stem*.046]
    m.pipe([[x,y,z,stem*.46],elbow,tip],stem,bark,4,P.bark)
    m.pipe([[...elbow.slice(0,3),stem*.156],bud],stem,bark,3,P.bark)
    foliage(tip,h*(.285+r()*.085),a,1)
    foliage(bud,h*.237,c,.87)
  }
  foliage(head,h*.445,phi,1.12)
  m.layer=shade
}

export function edgeWood(m,seat,clearance){
  // Staggered rows share a deterministic phase on adjacent tiles. Each
  // seed consumes the same random draws regardless of tile ownership.
  for(const side of [-1,1]){
    const r=rng(side<0?58665:735015)
    for(let s=side<0?5498:5540;s<6334;s+=8.4+24*r()**2.36){
      const off=side*(10.3+11.2*r()**1.45),h=8.7+r()*8.9
      if(!m.owns(s)||side<0&&vezioCrag(s,off)>.30)continue
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<5.8)continue
      const dist=clearance(root.x,s)
      if(dist<9.8)continue
      coppice(m,{x:root.x,s,h:root.y,yaw:s*.56},Math.floor(s*100)+side,min(h,(dist-4.4)*1.85))
    }
  }
}
