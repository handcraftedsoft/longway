// Cast-iron passerella on shallow cantilevers. Its coping, planks,
// rails and ladders share the surveyed edge of the wall. The landings
// descend to the actual water datum, independent of the grade.
import {dim,besideLane} from './kit.js'
import {spray,puff} from './boughs.js'
import {pattern as P} from './patterns.js'
import {rng} from '../route.js'

const {sin,cos,PI}=Math
const stone=0xbdb19d,iron=0x41433d,red=0xa23026,bronze=0x786751
const half=PI*.5
function ladder(m,x,z,top=0){
  for(const side of [-1,1]){
    const u=x+.247*side
    m.pipe([[u,top-.042,z-.275],[u,top+.38,z-.275],[u,top+.543,z-.206],
      [u,top+.584,z-.082],[u,top+.524,z+.039],[u,top+.434,z+.078],[u,-2.651,z+.078]],.028,0xd3cfc0,7)
  }
  for(let y=top-.111;y>-2.49;y-=.29)m.beam([x-.24,y,z+.076],[x+.24,y,z+.076],.044,0xaa9f88)
}
export function preserver(m,x,y,z){
  const at=(a,t=0)=>[x+(.325+t)*cos(a),y+(.325+t)*sin(a),z]
  for(let i=0;i<8;i++){
    const a=i*PI*.25,b=(i+1)*PI*.25
    const stops=[a,.5*(a+b),b].map(t=>at(t))
    m.pipe(stops,.069,0xc04e2e,7)
    if(i%2===1)m.pipe([at(b-.186),at(b),at(b+.186)],.071,0xeee5ce,7)
    m.pipe([at(a,.064),at(a+.273,.103),at(a+.543,.103),at(b,.064)],.012,0xe4dac3,4)
  }
  m.box(x,y+.306,z-.083,.148,.091,.123,iron)
}
function planter(m,x,y,z,r,width){
  m.box(x,y-.081,z,width,.193,.356,0x874a34,P.boards,1.02,.549,'b')
  m.box(x,y+.013,z,width+.035,.071,.392,0xb46d50,P.plaster,1.451,.693,'b')
  const n=Math.ceil(width/.536)
  for(let j=0;j<n;j++){
    const a=(j+.5)/n-.5
    spray(m,2,x+width*a,y+.034,z,.826,.421+r()*.19,r()*6,.936,.31,0xc2d7aa)
    spray(m,7,x+width*a,y-.061,z,.732,.437+r()*.228,.128*r(),1.092,.062-r()*.19,0xece0cf)
    spray(m,5,x+width*a,y-.488,z+.406,.748,.456+r()*.259,r()-.5,1.925,.937*r()-.48,0xd1e8bd)
  }
  for(const sign of [-1,1])m.box(x+width*.4*sign,y-.193,z-.136,.044,.046,.664,iron)
}
const range=(u,start,end)=>u>=start&&u<end
export function supported(u){
  return range(u,440,473)||range(u,480,491)||range(u,608,632)||range(u,692,719)
}
function catwalk(m,line,width){
  for(let u=440;u<720;u+=3){
    if(!supported(u))continue
    const a=line.at(u),b=line.at(u+3)
    if(!m.owns((a.s+b.s)*.5))continue
    const r=rng(u*371)
    const local=(p,x,y)=>{
      m.origin(p)
      return m.coords(width(p.u)+x,y,0)
    }
    function face(x,y,z,t,c,slot=0,scale=1,shade=1){
      m.poly(local(a,x,y),local(b,x,y),local(b,z,t),local(a,z,t),c,slot,3/scale,Math.hypot(z-x,t-y)/scale,shade)
    }
    m.layer='trim'
    const span=1.29
    face(.013,.148,span,.148,0xb79b82,P.boards,2.155)
    face(span,.154,span,-.071,0x7f6752,P.boards,2.439,.743)
    face(span,-.07,.003,-.072,0x534233,P.boards,1.23)
    for(const y of [.245,.625,.915]){
      const h=y===.915?.068:.048
      face(span-.097,y,span-.097,y+h,red)
      face(span-.097,y+h,span-.17,y+h,dim(red,1.17))
    }
    const fixed=q=>m.origin(besideLane(q,width(q.u),0,half))
    fixed(a)
    const column=()=>{
      m.box(0,.454,span-.119,.081,1.086,.087,red)
      m.box(0,.174,span-.119,.143,.247,.153,bronze)
    }
    column()
    m.box(0,-.112,span*.461,.181,.149,1.54,iron)
    m.box(0,-.686,.121,.169,1.47,.161,iron)
    m.beam([0,-1.126,.187],[0,-.164,span-.094],.112,0x656557)
    for(const y of [-1.49,-.39])m.box(0,y,.177,.376,.252,.093,bronze)
    if(u%9===2)ladder(m,.274,1.27,.13)
    if(!supported(u-3)||!supported(u+3)){
      if(!supported(u+3)){
        fixed(b)
        column()
      }
      for(const h of [.255,.655,.945])m.box(0,h,.58,.062,.062,1.301,red)
    }
    // The upper rail throws a thin broken shadow on the baulks.
    for(let j=1;j<12;j++){
      fixed(line.at(u+j*.25))
      m.face([-.015,.264,span-.101],[.018,.264,span-.101],[.018,.965,span-.101],[-.015,.965,span-.101],red)
    }
    fixed(line.at(u+1.47))
    if(u%15===5)preserver(m,0,.605,span+.022)
    // Leave foreground quay-street railing (u=455..490) open to moored hulls below
    if(r()<.41&&(u<455||u>490))planter(m,0,.845,span+.193,r,1.439+r()*.579)
    if(r()<.81)for(let j=0;j<4;j++){
      spray(m,5,(r()-.5)*2.28,-1.123-r()*.89,.692,.927+r(),1.169+r()*.703,0,1.838,r()*.32-.16,0x829669,.662)
    }
  }
}
function landing(m){
  // A flight along the wall and a squared-off apron just above the
  // lake. Block joints descend below the water line.
  for(let i=0;i<13;i++){
    const x=2.677-.391*i,y=.154-.153*(i+1)
    m.box(x,y-1.771,.72,.391,3.497,2.16,stone,P.tidal,1.911,.554,'su')
    m.box(x,y-.061,.773,.436,.119,2.321,0xd8cbb9,P.setts,1.676,.816,'u')
    if(i===0)m.box(x+.124,-1.761,1.01,.22,3.49,2.241,stone,P.wall,1.834,.726,'u')
  }
  const bottom=.154-13*.153
  m.box(-3.78,bottom-.931,1.022,3.106,1.862,2.997,0x948e7f,P.tidal,1.624,.721,'u')
  m.box(-3.78,bottom-.011,1.022,3.197,.137,3.085,stone,P.setts,2.14,.783,'u')
  for(let i=0;i<5;i++){
    m.box(-.796+i*.862,-1.364+i*.338,2.054,.098,1.237,.097,iron)
  }
  m.beam([-.796,-.756,2.054],[2.811,.659,2.054],.07,iron)
  for(const x of [-4.738,-2.882])m.lathe(x,bottom,2.196,[[.112,0],[.139,.079],[.078,.091],[.08,.214],[.121,.236],[.112,.262],[0,.262]],iron,7)
  ladder(m,-3.776,2.62,bottom)
}
function fishing(m,r){
  for(const side of [-1,1]){
    const x=side*.894
    const angle=(r()-.5)*.24
    m.pipe([[x,.017,.039],[x+angle,-.971,.312],[x+angle,-1.726,.318]],.016,0x574238,4)
    m.pipe(Array.from({length:17},(_,i)=>{
      const a=PI*.125*i
      return [x+angle+.32*cos(a),-1.687+.319*sin(a),.263+.051*cos(a)]
    }),.088,0x352f2c,7)
  }
  m.box(0,.098,-.121,.637,.201,.172,0xa9967e,P.wall,1.263)
  m.pipe([[0,.13,-.107],[0,.32,-.107],[0,.39,-.072]],.098,iron,7)
  m.pipe([[-.173,.361,-.074],[.181,.361,-.074]],.071,iron,7)
}
export function riva(m,line,width){
  if(m.compact)return
  const root=u=>besideLane(line.at(u),width(u),0,half)
  catwalk(m,line,width)
  m.layer='trim'
  for(const u of [433,476,552,643,732]){
    const p=root(u)
    if(!m.owns(p.s))continue
    m.origin(p)
    landing(m)
  }
  for(const u of [403,421,448,461,469,486,495,526,540,567,588,604,650,678,690,737,742]){
    const p=root(u)
    if(!m.owns(p.s))continue
    m.origin(p)
    const r=rng(u*212)
    fishing(m,r)
    if(u%2===0)ladder(m,0,.234,.15)
    else preserver(m,0,.709,.028)
  }
  for(let u=398;u<756;u+=1.756){
    const p=root(u)
    if(!m.owns(p.s)||supported(u))continue
    const r=rng(Math.floor(u*7))
    const clear=[433,476,509,552,576,643,666,732].every(x=>Math.abs(x-u)>6)
    if(!clear)continue
    m.origin(p)
    const ivy=.248*sin(u*.431)+.174*sin(u*.091)+r()*.308
    const flowers=sin(u*.129)>.61
    if(flowers&&r()<.69)planter(m,0,.955,.087,r,1.165+.181*r())
    else if(ivy>.162){
      for(let i=0;i<4;i++){
        const h=.421+r()*.876+ivy*.86
        spray(m,5,r()*1.36-.68,.241-h,.279,.866+r()*.619,h,0,1.648,.519*r()-.26,0xb0cc9c,.623)
      }
    }
    if(ivy>.279||flowers){
      puff(m,r,2,0,.031,-.877,.592+r()*.489,.671+r()*.861,0xafc3a6,13)
      m.box(0,.176,-.962,1.735,.302,.942,0xb0a494,P.wall,1.274,.622,'u')
    }
  }
  m.layer='structure'
}
