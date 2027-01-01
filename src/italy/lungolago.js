// Cast and wrought pieces. Keep the turned sockets and collars in
// the long silhouette pass. The narrow slats belong to the near view.
import {rng} from '../route.js'
import {pattern as P} from './patterns.js'
import {spray} from './boughs.js'
import {dim,besideLane} from './kit.js'

const iron=0x252e2a,copper=0x675233,brass=0xc1a976
const {sin,cos,PI}=Math
const backplate=0x5b5b4a

function basket(m,seed){
  const r=rng(seed*38+171),x=.574
  m.pipe([[0,2.921,0],[.583,2.938,0],[.637,2.896,0],[.61,2.858,0],[x,2.875,0]],.021,iron,4)
  m.beam([0,2.64,0],[.475,2.928,0],.029,iron)
  m.lathe(x,2.036,0,[[.142,0],[.227,.046],[.295,.197],[.312,.226],[0,.218,0x582f1c]],0x8e6441,8)
  for(let i=0;i<3;i++){
    const a=i*PI*2/3
    m.pipe([[x,2.877,0],[x+.298*cos(a),2.256,.298*sin(a)]],.009,iron,3)
  }
  for(let i=0;i<22;i++){
    const a=i*2.39996,b=.12+.16*r(),j=x+b*cos(a),k=b*sin(a)
    const hue=[0xd82828,0xe63a34,0xf05c60][(seed+i)%3]
    spray(m,2,j,2.19,k,.411,.322+r()*.175,PI*.5-a,1.18*r()+.05,.45*r()-.25,0x94b878)
    // Geraniums come out of the same little crown as the leaves.
    // Some flower above it, the rest trail over the basket rim.
    const high=i%3===0,trail=i%5===1
    const height=high?.394:trail?.339:.253
    spray(m,7,j,2.28+(r()-.55)*.092,k,.288+.037*sin(a),height+r()*.126,
      PI*.5-a+.84*cos(i),trail?-.64-r()*.67:high?1.11+r()*.32:.36+r()*.66,
      .94*r()-.47,hue,.97)
    if(i%3===1)spray(m,5,j,2.19,k,.398,.313+.259*r(),PI*.5-a,-.67-r()*.56,.41*r(),0x94a477,.84)
  }
}
export function lampione(m,p,off,seed){
  m.origin(besideLane(p,off,.129))
  m.lathe(0,-.05,0,[[.202,0],[.202,.11],[.17,.136],[.166,.174],[.157,.188],[.129,.206],
    [.119,.641],[.13,.678],[.134,.705,copper],[.124,.742],[.089,.789],[.073,.834],
    [.053,2.61],[.078,2.632],[.077,2.679,copper],[.056,2.686],[.048,3.738],
    [.082,3.771],[.066,3.802],[.091,3.897,backplate],[.008,3.993]],iron,8)
  const x=-.792
  m.pipe([[0,3.713,0],[x-.039,3.713,0],[x-.123,3.672,0],[x-.137,3.596,0],[x-.089,3.588,0]],.029,iron,6)
  m.pipe([[0,3.047,0],[-.057,3.256,0],[-.149,3.412,0],[-.231,3.496,0],
    [-.377,3.605,0],[-.547,3.671,0],[-.721,3.713,0]],.024,iron,5)
  m.pipe([[-.246,3.516,0],[-.331,3.582,0],[-.325,3.641,0],[-.221,3.694,0],
    [-.123,3.669,0],[-.118,3.596,0],[-.164,3.572,0]],.017,iron,4)
  // Recess the amber glass inside a dark sill and the cast cap.
  // The top few centimetres sit in the eave's shadow.
  m.lathe(x,2.839,0,[[.025,0],[.067,.091,copper],[.211,.148],[.218,.191],
    [.182,.2,0x75644c],[.198,.265,0xb79e78],[.23,.474,0xd3bd97],
    [.249,.579,0x988365],[.251,.602,0x605440],[.269,.614],[.288,.652],[.211,.69],
    [.078,.728],[.048,.829],[.042,.866,brass]],iron,6)
  for(let i=0;i<6;i++){
    const a=i*PI/3,v=cos(a),w=sin(a)
    m.pipe([[x+.196*v,3.021,.196*w],[x+.271*v,3.478,.271*w]],.012,iron,4)
  }
  // Keep lush crimson geranium baskets along the town quay (u < 740) while
  // leaving northern 0.8 km approach streetlamps clean wrought iron like the target.
  if(seed%4!==1&&seed<740)basket(m,seed)
}
export function panchina(m,p,seed){
  const wood=seed%3===0?0xb38357:0x9f6d4d
  // The curved iron feet meet the paving. Most face the lake.
  m.origin(besideLane(p,5.881,.137,(seed%5===0?-1:1)*PI*.5))
  for(const x of [-.711,.711]){
    for(const k of [-1,1]){
      m.pipe([[x,-.009,k*.235],[x,.137,k*.148],[x,.279,k*.134],[x,.417,k*.208]],.036,iron,5)
      m.box(x,.006,k*.225,.109,.036,.177,iron)
    }
    m.pipe([[x,.419,.234],[x,.411,-.175],[x,.488,-.263],[x,.63,-.297],[x,.908,-.323]],.031,iron,5)
    m.pipe([[x,.441,.193],[x,.596,.198],[x,.66,.164],[x,.675,-.238],[x,.677,-.286]],.026,iron,5)
  }
  for(let i=0;i<5;i++){
    const k=i-2
    m.box(0,.439+k*k*.004,.101*k,1.893,.048,.093,dim(wood,1+.069*sin(i)),P.boards,1.403,.664,'u')
  }
  for(let i=0;i<3;i++){
    const z=-.235-i*.021
    m.box(0,.616+i*.112,z,1.916,.1,.048,dim(wood,.967+.057*cos(i)),P.boards,1.664,.898,'s')
  }
}
