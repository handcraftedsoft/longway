// Lakeside cafés. Sizes in metres. A stretched cloth bends between ribs,
// the hems droop under gravity, and the folded shades have a turned tie.
import {dim} from './kit.js'
import {rng} from '../route.js'
import {pattern as P} from './patterns.js'
import {spray} from './boughs.js'

const {sin,cos,PI,abs,sqrt}=Math
const TAU=2*PI,brass=0xc5965e,pecan=0x996343,iron=0x3b403c,porcelain=0xfff5e0
const spoke=(a,r,h)=>[sin(a)*r,h,cos(a)*r]
const seatBase=.423,seatTop=.053
export const seatHeight=seatBase+seatTop
function canopy(m,brand,spin,closed,rand){
  const height=2.721+rand()*.148
  m.lathe(0,0,0,[[.312,0],[.312,.042],[.183,.058],[.077,.133],[.054,.333],[.035,.337],
    [.034,height+.038,pecan],[.054,height+.063,brass],[.038,height+.125,brass],[0,height+.156,brass]],iron,8)
  const ecru=rand()<.43?0xfff5dc:0xffebca,solid=rand()>.53||!closed&&(brand===0xfff5dc)
  const main=solid?ecru:dim(brand,1.157)
  if(closed){
    m.rings(8,27,P.linen,2,(t,a)=>{
      const y=height-(1-t)*1.62
      const r=.047+.115*(1-t)+.053*sin(a*9+2.6*t)*sqrt(1-t)+.039*abs(t-.524)
      return [cos(a)*r,y+.044*(1-t)*sin(7*a),sin(a)*r,dim(main,.91-.087*sin(9*a))]
    })
    m.frustum(0,height-.743,0,.167,.167,.088,.984,brand,P.linen,12)
    return
  }
  const n=8,drop=.471+rand()*.108,reach=1.526+.176*rand(),rim=height-drop
  const left=Array.from({length:n+1},(_,i)=>spin+i*TAU/n)
  m.lathe(0,height-1.152,0,[[.038,0],[.067,.031],[.069,.148],[.031,.165]],brass,7)
  for(let i=0;i<n;i++){
    const color=i%2===0&&rand()>.17?main:ecru
    const cloth=(u,t,d=0)=>{
      const a=spoke(left[i],reach*t,0),b=spoke(left[i+1],reach*t,0)
      const y=height-drop*t-.062*sin(PI*t)-.079*sin(PI*u)*t
      const wave=sin(3*PI*u)*d*.024
      return [a[0]*(1-u)+b[0]*u+wave*sin(left[i]),y-d*(.164+.032*sin(3*PI*u+.1)),a[2]*(1-u)+b[2]*u+wave*cos(left[i])]
    }
    for(let j=0;j<6;j++){
      const a=j/6,b=(j+1)/6
      const tint=dim(color,.946+.051*cos(a*TAU))
      const u=cloth(a,.572),v=cloth(b,.572),p=cloth(a,1),q=cloth(b,1)
      m.face(u,v,[0,height,0],null,dim(tint,1.05),P.linen,.283,1,.925)
      m.face(p,q,v,u,tint,P.linen,.251,.833,.976)
      const A=cloth(a,1,.814),B=cloth(b,1,.814)
      m.face(A,B,q,p,tint,P.linen,.218,.21,.954)
      m.face(cloth(a,1,1),cloth(b,1,1),B,A,solid?brand:dim(color,.832),P.linen,.214,.036)
    }
    m.pipe([[0,height-1.081,0],spoke(left[i],reach*.586,rim+.098)],.015,pecan,4)
    m.pipe([[0,height-.039,0],spoke(left[i],reach*.536,rim+.175),spoke(left[i],reach,rim-.04)],.019,pecan,5)
  }
}
function bentwood(m,angle,distance,yaw,tint,cane){
  const x=sin(angle)*distance,z=cos(angle)*distance
  const a=angle+yaw,c=cos(a),s=sin(a)
  const at=(u,y,v)=>[x+c*u+s*v,y,z+c*v-s*u]
  // Steam bent hoop, splayed rear legs and the smaller inner loop.
  const back=(radius,y,h,z)=>Array.from({length:11},(_,i)=>{
    const t=PI*i/10
    return at(-radius*cos(t),y+sin(t)*h,z+.063*sin(t))
  })
  m.pipe([at(-.195,.006,.194),...back(.194,.619,.311,.171),at(.195,.006,.194)],.019,tint,5)
  m.pipe(back(.121,.468,.34,.195),.012,tint,5)
  for(const k of [-1,1])m.pipe([at(.188*k,.006,-.181),at(.149*k,.458,-.124)],.019,tint,5)
  m.lathe(x,seatBase,z,[[0,0],[.221,0],[.236,.012],[.234,.044],[.214,seatTop],[.202,seatTop,cane],[0,seatTop,cane]],tint,11,P.linen)
  m.pipe([at(-.184,.177,.183),at(-.154,.153,-.15),at(.154,.153,-.15),at(.184,.177,.183)],.014,tint,4)
  return {x,z,heading:a+PI}
}
function place(m,x,z,offset,linen,rand){
  const y=.799+offset
  const color=rand()>.852?0x405453:porcelain
  m.lathe(x,y,z,[[0,0],[.059,0],[.077,.013],[.079,.019],[.047,.012],[0,.011]],linen,9)
  m.lathe(x,y+.013,z,[[.026,0],[.033,.006],[.043,.056],[.045,.065],[.038,.064],[.036,.058,0x6e391e],[0,.058,0x32180f]],color,10)
  m.pipe([[x+.042,y+.067,z],[x+.064,y+.064,z],[x+.061,y+.039,z],[x+.032,y+.036,z]],.0063,color,4)
}
function table(m,linen,rand,n,forceCream=false){
  const marble=!forceCream&&rand()>.52,d=.453
  m.lathe(0,.681,0,[[.068,0],[.086,.021],[.168,.055],[.432,.061],[d,.089],[d,.113],[0,.116]],
    marble?0xe5daca:0xe4b17c,15,marble?P.plaster:P.boards)
  if(!marble){
    const shift=rand()*.83
    m.rings(7,32,P.linen,3,(t,a)=>{
      const k=cos(4*(a+shift))*.5+.5
      const height=t>.71?.799:.799-(.71-t)*(.184+k**2*.219)
      const r=t>.71?.461*(1-t)/.294:.479+.032*cos(a*12+2*t)*(.874-t)
      return [r*cos(a),height,r*sin(a),dim(linen,.88+.161*t+.06*sin(12*a))]
    })
  }
  const wood=rand()>.43?0x874930:0x523226
  const angle=rand()*2*PI,chairs=[]
  for(let i=0;i<n;i++){
    const a=angle+i*TAU/n+rand()*.45
    chairs.push(bentwood(m,a,.595+rand()*.18,(rand()-.422)*.79,wood,0xd8a86c))
    if(i===0||rand()<.67)place(m,.321*sin(a),.321*cos(a),.006,porcelain,rand)
  }
  const x=-.134,z=.104
  m.lathe(x,.805,z,[[.044,0],[.065,.11],[.052,.122],[.036,.124],[0,.124,0x483022]],0x99623e,8)
  for(let j=0;j<4;j++)spray(m,j%2?2:7,x,.922,z,.137,.167,j*1.67,1.015,0,0xe1f3e7)
  return chairs
}

export function terrace(m,brand,code,folded,forceCream=false){
  const rand=rng(code*21)
  m.layer='trim'
  canopy(m,forceCream?0xfff5dc:brand,rand(),forceCream?false:folded,rand)
  m.layer='detail'
  return table(m,forceCream?0xfff5df:(rand()<.862?0xfff2d3:dim(brand,1.23)),rand,2+(rand()>.422?1:0),forceCream)
}

// The chair frame includes its pull-out distance and a small rotation
// relative to the table. Attach each guest to the actual seat centre.
export function seatFrame(table,{x,z,heading}){
  const c=cos(table.yaw),s=sin(table.yaw)
  return {x:table.x+c*x+s*z,s:table.s+s*x-c*z,h:table.h,yaw:table.yaw+heading}
}
