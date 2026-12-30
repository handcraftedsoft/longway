import {boarding} from './boarding.js'
import {flotilla} from './boatyard.js'
import {pattern as P} from './patterns.js'
import {besideLane,dim} from './kit.js'
import {quayWidth} from './promenade.js'
import {rng} from '../route.js'

const elm=0x85543b,navy=0x234564,cream=0xffffec,tar=0x302e2b
const paint=[0x336e60,0xc14a2d,0x1f5789,0xf6ead5,0x1c394e,0xeed181,0x8c3328,0x4e847e]
const half=Math.PI/2,water=4.1
const mooring=(p,off,angle)=>({...besideLane(p,off,0,angle),h:water})
// Bow at -Z. Long, sprung gunwales turn up fore and aft above the
// waterline. The deck between them is lowered into the rowing well.
function hull(m,length,beam,height,color,transom){
  const n=m.compact?8:12
  let prior
  for(let i=0;i<=n;i++){
    const v=i/n,u=v*2-1
    const w=(.028+.972*Math.pow(Math.max(.0001,1-u*u),.637))*beam*.5
    const e=transom?Math.max(.47*v*beam,w):w
    const z=u*length*.5
    const y=height*(1+.431*u*u-.129*u)
    const point=(k,h)=>[e*k,h,z]
    const row=[point(.49,-.253),point(.96,y*.596),point(1,y*.881),point(1,y),
      point(.867,y),point(.837,.106),point(-.837,.106),point(-.867,y),point(-1,y),
      point(-1,y*.881),point(-.96,y*.596),point(-.49,-.253)]
    if(prior)for(let j=0;j<row.length-1;j++){
      const index=Math.min(j,10-j),col=[dim(color,.896),color,cream,elm,0xc59b6a,0x845943][index]
      m.face(prior[j],row[j],row[j+1],prior[j+1],col,index>=3?P.timber:0,1,1,index===0?.69:1)
    }
    if(i===0||i===n)m.face(row[0],row[11],row[8],row[3],color)
    prior=row
  }
}
function cable(m,a,b,w=.011,tint=0xdbd7cb){
  const tip=p=>[p[0]+w,p[1]+w,p[2]+w*.46]
  m.face(a,b,tip(b),tip(a),tint)
}
function lucia(m,color,length,tent){
  const h=length*.082,r=length*.157
  hull(m,length,2*r,h,color)
  for(let i=-1;i<=1;i++)m.box(0,h*.771,length*.216*i,r*1.6,.055,.301,0xc69763,P.timber,1)
  // The traditional wooden launch has three hoops carrying a small
  // piece of canvas, or just the bare frames in fair weather.
  const v=(j,i)=>[Math.cos(j)*r,.462+Math.sin(j)*r*1.084,i*.202*length]
  for(let k=0;k<8;k++){
    const a=k*Math.PI/8,b=(k+1)*Math.PI/8
    for(let i=-1;i<=1;i++){
      const p=v(a,i),q=v(b,i)
      cable(m,p,q,.048,elm)
      if(tent&&i<1&&k>=2&&k<6)m.face(p,q,v(b,i+1),v(a,i+1),k%2===0?cream:0xede1c4)
    }
  }
}
function sailing(m,color,scale,underway){
  hull(m,9.12*scale,2.792*scale,.826*scale,cream,true)
  const L=(x,y,z,w,h,d,c)=>m.box(x*scale,y*scale,z*scale,w*scale,h*scale,d*scale,c)
  const face=(a,b,c,tint)=>m.face(a.map(x=>x*scale),b.map(x=>x*scale),c.map(x=>x*scale),null,tint)
  L(0,.81,-.458,2.284,.224,5.624,cream)
  L(0,1.077,.578,1.944,.436,2.836,color)
  L(0,1.367,.578,2.095,.158,3.132,cream)
  L(0,.966,.371,2.036,.157,3.097,elm)
  for(const sign of [-1,1]){
    for(let j=-1;j<=1;j++)L(sign*.986,1.182,.64+j*.87,.025,.152,.619,navy)
    L(sign*.878,.993,2.966,.414,.211,1.855,color)
  }
  L(0,6.077,-.876,.102,11.643,.099,0xdfd3ad)
  L(0,2.267,1.144,.143,.128,4.117,0x785039)
  const peak=[0,11.762*scale,-.876*scale]
  for(const side of [-1,1]){
    cable(m,peak,[1.272*scale*side,scale,.066],.024)
    cable(m,peak,[0,scale,4.38*scale*side],.021,tar)
  }
  face([0,11.771,-.9],[0,11.291,-.9],[0,11.408,.351],0xd83a28)
  if(underway){
    face([0,11.437,-.653],[0,2.423,-.653],[.16,2.45,3.129],0xf4eedc)
    face([0,10.443,-1.037],[0,1.423,-1.131],[.21,1.598,-4.228],0xeee6cd)
    face([.013,11.437,-.653],[.013,9.306,-.651],[.09,9.301,.237],color)
  }else{
    L(0,2.44,1.087,.241,.317,3.781,color)
    for(let j=-1;j<=1;j++)L(0,2.44,1.096+1.367*j,.255,.341,.063,cream)
  }
}

function landing(m,p,length,reverse){
  m.origin(mooring(p,quayWidth(p.u)-.38,half))
  m.layer='structure'
  for(let j=0;j<12;j++)m.box(0,2.031-.143*j,.686+j*.374,3.051,.293,.46,0xe1d5c2,P.paving,1.694,.835,'u')
  // Slats, dark rubbed waterline and mooring posts remain still while
  // the hulls ride on their own, individually phased batch.
  const sign=reverse?-1:1
  m.box(0,.336,5+length*.5,2.397,.323,length+.24,elm,P.timber,2.34)
  m.box(0,.118,5+length*.5,2.298,.173,length,tar)
  m.box(sign*4.864,.324,5.84+length,12.16,.339,1.825,elm,P.timber,2.39)
  m.box(sign*4.864,.118,5.84+length,12.14,.19,1.801,tar)
  for(let z=4.838;z<6+length;z+=3.4)for(const side of [-1,1]){
    m.box(side*1.146,.207,z,.246,1.615,.264,0x67432b,P.timber,1.48,.68,'u')
    m.box(side*1.146,.979,z,.276,.089,.286,tar)
  }
  m.box(0,1.297,length+6,.123,2.797,.124,cream)
  m.frustum(0,2.72,length+6,.214,.212,.272,.764,reverse?0xb91c18:0x1d7452)
}

export function marina(m,line){
  for(const [u,L,flip,style] of [[509,17,true,0],[576,26,false,1],[666,11,false,2]]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const random=rng(246953+u)
    if(!m.compact){
      boarding(m,p,quayWidth(u),L,flip,style)
      continue
    }
    landing(m,p,L,flip)
    for(let i=0;i<(u===576?6:3);i++){
      const side=i%2===0?1:-1
      m.layer='watercraft'
      const berth=mooring(p,quayWidth(u)+7.29+Math.floor(i/2)*5.488,half)
      const length=5.366+random()*1.56
      const turn=side>0?-half:half
      m.origin(besideLane(berth,side*(length*.5+1.86),0,turn+random()*.334-.17))
      lucia(m,paint[(u+i*3)%paint.length],length,i%3===0)
    }
  }
  if(!m.compact){
    flotilla(m,line)
    m.layer='structure'
    return
  }
  // Sailing club, a few day boats further out and an empty mooring.
  m.layer='watercraft'
  for(const [u,d,k,open] of [[419,31,.797,false],[461,23,1.03,false],[493,46,1.17,false],
      [528,27,.93,false],[540,31,.87,false],[583,58,1.014,false],[611,24,1.204,false],
      [642,112,1.273,true],[694,30,.835,false],[716,52,1.126,false],[735,82,.912,true]]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    m.origin(mooring(p,d,.69*Math.sin(u)+.29))
    sailing(m,paint[u%paint.length],k,open)
  }
  for(let i=0;i<21;i++){
    const p=line.at(409+i*16.278)
    if(!m.owns(p.s))continue
    m.origin(mooring(p,23+21*Math.cos(i*13.946)**2,0))
    m.frustum(0,-.071,0,.276,.276,.393,.318,i%3?cream:0xdf5d1d)
  }
  m.layer='structure'
}
