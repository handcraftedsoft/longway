// Lakefront roofscape. All heights are metres above the plot datum.
// The red half-round tiles follow the fall, including on a cross gable.
// Opposite walls of a terrace meet behind a stepped masonry party wall.
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'
import {rng} from '../route.js'

const {min,max,abs,hypot}=Math
const eaves=0x523928,lead=0x574c41,cotto=0xcb7d54
function gutter(m,a,b){
  m.beam(a,b,.116,lead,0,.121)
}

function flue(m,x,y,z,paint,seed){
  const r=rng(seed+375),w=.39+r()*.24,d=.37+r()*.15
  // An oversailing rain cap, black air gap and a limewashed lip.
  const vent=dim(0x251e19,.81+.254*r()),h=.625+r()*.601
  const k=y+h
  m.box(x,y+h*.5-.325,z,w,h+.65,d,paint,P.plaster,1.861,.731,'ut')
  m.box(x,k-.004,z,w+.079,.102,d+.072,dim(paint,.784),P.plaster,1.5,1,'ut')
  if(seed%5!==3){
    m.box(x,k+.145,z,w-.044,.211,d-.035,vent,0,0,1,'ut')
    m.box(x,k+.271,z,w+.171,.107,d+.129,seed%2?cotto:paint,P.coppi,.97,.683,'u')
  }else{
    m.frustum(x,k+.043,z,.187,.185,.565,.74,0xac6449,0,7)
  }
}

function altana(m,w,d,H,tint,seed){
  const a=w/2,b=d/2,c=dim(tint,.893)
  m.box(0,H,0,w+.16,.254,d+.19,0xb99275,P.paving,2,.561,'u')
  for(const s of [-1,1]){
    m.box(0,H+.285,s*b,w+.19,.469,.208,c,P.plaster,2.416,.63,'u')
    m.box(s*a,H+.285,0,.208,.469,d,c,P.plaster,2.416,.63,'u')
    m.box(0,H+.554,s*b,w+.299,.098,.278,0xe8d9c5)
  }
  const span=w*.373,len=d*.285,wood=seed%2?0x594937:0x3a443c
  for(const s of [-1,1]){
    for(const x of [-span,span])m.box(x,H+1.417,s*len,.106,2.761,.101,wood,0,0,1,'ut')
    m.box(0,H+2.711,s*len,2*span+.436,.162,.138,wood,P.timber,1.786)
  }
  // One end of the roof garden is shaded by the climbing vine.
  for(let i=0;i<6;i++){
    const x=(i*.4-1)*span
    m.box(x,H+2.831,0,.115,.125,2*len+.36,eaves,0,0,1,'s')
  }
  const leaves=0x738439
  m.face([-span,H+2.85,len],[span,H+2.87,len],[span,H+2.86,-len],[-span,H+2.89,-len],
    leaves,P.leaves,3*span,3*len)
  m.front(0,H+2.785,len+.029,span*2.09,.797,leaves,P.leaves,span*1.712,1,.54)
}

// A gable toward the water, sometimes set on a longer one-way pitch.
// Return the roof height where the chimney comes through the tiles.
function gable(m,w,d,H,rise,tint,trim,paint,lean){
  const a=w/2+.263,b=d/2+.384
  const ridge=lean?a:0,top=H+rise
  const y=x=>top-rise*abs(x-ridge)/(a+ridge)
  const high=y(ridge)
  const gableWall=(x,z)=>[x,y(x),z]
  const end=w*.5
  for(const s of [-1,1]){
    const z=s*d*.5,t=s*b
    if(lean){
      m.face([-end,H,z],[end,H,z],gableWall(end,z),gableWall(-end,z),paint,P.plaster,w/2.95,rise/2.95)
    }else{
      m.face([-end,H,z],[end,H,z],gableWall(end,z),gableWall(-end,z),paint,P.plaster,w/3.11,.12)
      m.face(gableWall(-end,z),gableWall(end,z),[0,top,z],null,paint,P.plaster,w/3.11,rise/3.11)
    }
    m.beam([-a,H,t],[ridge,high,t],.133,eaves,P.timber,.172)
    if(!lean)m.beam([a,H,t],[0,high,t],.133,eaves,P.timber,.172)
    const x=end*s
    m.face([x,H,-z],[x,H,z],gableWall(x,z),gableWall(x,-z),paint,P.plaster,d/3.11,(y(x)-H)/3.11)
  }
  for(const k of lean?[-1]:[-1,1]){
    const e=k*a
    m.face([e,H,b],[e,H,-b],[ridge,top,-b],[ridge,top,b],tint,P.coppi,b*.772,hypot(e-ridge,rise)*.394)
    gutter(m,[e,H-.04,-b],[e,H-.04,b])
  }
  m.box(ridge,top+.046,0,.158,.129,2*b+.15,dim(cotto,.806),P.coppi,1.22,.61,'u')
  if(!lean&&rise>1.171){
    // A pair of attic vents cut into the limewash under the ridge.
    for(const s of [-1,1]){
      const x=s*.447
      m.front(x,H+.578,d*.5+.014,.472,.61,dim(trim,.745))
      m.front(x,H+.578,d*.5+.022,.367,.512,0x313632,P.louvre)
    }
  }
  return y
}

function padiglione(m,w,d,H,rise,tint,hip,paint,side){
  const a=w/2+.388,b=d/2+.475
  const ridge=max(.217,a-hip*b),top=H+rise
  for(const s of [-1,1]){
    m.face([-a,H,s*b],[a,H,s*b],[ridge,top,0],[-ridge,top,0],tint,P.coppi,2*a/2.5,hypot(b,rise)/2.5)
    if(hip){
      m.face([a*s,H,b],[a*s,H,-b],[ridge*s,top,0],null,dim(tint,.94),P.coppi,2*b/2.5,hypot(a-ridge,rise)/2.5)
      // The overlapping cap rolls cast a thin broken line along the hip.
      for(const z of [b,-b])m.beam([a*s,H+.021,z],[ridge*s,top+.035,0],.154,dim(cotto,.874),P.coppi,.119)
    }else{
      const x=w*.5*s
      m.face([x,H,d*.5],[x,H,-d*.5],[x,top,0],null,paint,P.plaster,2,1)
    }
    if(s===1||side)gutter(m,[-a,H-.042,s*b],[a,H-.042,s*b])
  }
  m.box(0,top+.036,0,2*ridge+.154,.115,.19,dim(cotto,.87),P.coppi,1.071,.8,'u')
  return (x,z)=>H+rise*min(1-abs(z)/b,(a-abs(x))/(a-ridge||1e-4))
}

export function tetto(m,opts,H,trim,seed){
  const {w,d,tint,color,near}=opts,r=rng(seed+5237)
  const alt=!near&&opts.form==='altana'
  if(alt)return altana(m,w,d,H,color,seed)
  const cross=opts.form==='gable'||opts.form==='lean'
  const lean=opts.form==='lean'
  const half=cross?w*.5:d*.5
  const rise=min(2.49,max(1.188,half*(.269+r()*.223)))*(lean?1.153:1)
  const hip=opts.form==='ridge'?0:.564+r()*.41
  m.box(0,H-.074,0,w+(cross?.524:.771),.143,d+(cross?.764:.942),eaves,P.timber,2,1,'t')
  const top=cross?gable(m,w,d,H,rise,tint,trim,color,lean):
    padiglione(m,w,d,H,rise,tint,hip,color,near)
  const vents=near&&w>10?2:seed%7===4?0:1
  for(let k=0;k<vents;k++){
    const x=(k||seed%2&&vents<2?1:-1)*(.083+.237*r())*w
    const z=(r()-.56)*d*.465
    flue(m,x,top(x,z),z,(seed+k)%3?trim:color,seed+723*k)
  }
  if(near&&!cross){
    for(let i=-w*.5;i<=w*.5;i+=.598)
      m.box(i,H-.213,d*.5+.184,.079,.148,.442,0x5e402a,P.boards,1.245,.64,'but')
  }
}
