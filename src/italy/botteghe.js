// Ground-floor details live by the shop, not at a fixed world heading.
// A door-to-sill footprint keeps chalkboards and canvas off the lane.
import {pattern as P} from './patterns.js'
import {dim} from './kit.js'
import {puff,spray} from './boughs.js'

const {sin,cos,PI}=Math
const iron=0x35322c,pine=0xba8f5f,cream=0xfff2dc

export function plumbing(m,x,z,height){
  const patina=0x756455
  const previous=m.layer
  m.layer='trim'
  m.frustum(x,.012,z+.14,.061,.061,height-.576,1,patina,0,8)
  m.frustum(x,.016,z+.14,.073,.073,1.165,1,0x55453b,0,8)
  m.beam([x,height-.579,z+.14],[x,height-.155,z+.436],.127,patina)
  m.frustum(x,height-.272,z+.44,.105,.105,.15,1.23,patina)
  for(let y=1.111;y<height-.89;y+=2.768){
    m.frustum(x,y,z+.14,.081,.081,.073,.934,0x554638)
    m.box(x,y+.036,z+.069,.22,.084,.115,0x564c42,0,0,1,'ub')
  }
  m.layer=previous
}

export function canvas(m,x,y,z,w,color,depth){
  const stripe=.352+.082*sin(w*6.84)
  const n=1+2*Math.floor(.5*w/stripe),pitch=w/n
  const reach=depth??1.321+.271*cos(w*.513)
  const pale=color===0xdec8a3||color===0xebd7b9
  const ivory=pale?cream:0xffedd2
  const lowering=.42+.144*(.5+.5*sin(w*1.287))
  const t=y-lowering,k=z+reach
  const flat=(i,j)=>{
    const a=i/n
    return [x+(a-.5)*w,y-lowering*j-.089*sin(PI*j)*(.729+.261*sin(i)),z+reach*j]
  }
  for(let i=0;i<n;i++){
    const tint=i%2?ivory:color
    const c=dim(tint,.974+sin(i+w)*.022)
    for(let j=0;j<3;j++){
      const a=j/3,b=(j+1)/3
      m.face(flat(i,b),flat(i+1,b),flat(i+1,a),flat(i,a),c,P.linen,.739,.715,.946)
    }
    const edge=j=>[x-w*.5+(i+j)*pitch,t,k+.011]
    const hem=j=>[x-w*.5+(i+j)*pitch,t-.156-.058*sin(PI*j),k+.044+.034*sin(PI*j)]
    for(let j=0;j<4;j++){
      const a=j*.25,b=a+.25
      m.face(hem(a),hem(b),edge(b),edge(a),c,P.linen,.211,.372,.91)
    }
  }
  m.box(x,y+.018,z,w+.098,.088,.134,iron)
  m.box(x,t-.026,k-.05,w+.039,.047,.064,0x585041)
  for(const sign of [-1,1]){
    const a=x+sign*(w*.5-.036)
    m.beam([a,y-.872,z-.188],[a,t-.04,k-.067],.039,iron)
    m.beam([a,y-.886,z-.182],[a,y-.037,z],.042,iron)
    m.beam([a,y-.036,z],[a,t-.048,k-.086],.034,iron)
  }
}
export function menu(m,x,y,z){
  const face=(a,k,j)=>[x+a,y+j,z+k*(.264-.216*j)]
  for(const k of [-1,1]){
    const p=(a,j)=>face(a,k,j)
    const w=.316
    m.face(p(-w,.217),p(w,.217),p(w,1.163),p(-w,1.163),cream,P.lavagna)
    for(const d of [-1,1])m.beam(p(w*d,.0),p(w*d,1.204),.048,pine,P.timber)
    for(const h of [.188,1.177])m.beam(p(-w,h),p(w,h),.074,pine,P.timber)
  }
  m.beam([x-.29,y+.454,z-.166],[x-.29,y+.454,z+.166],.013,iron)
}
export function kitchenGarden(m,r,x,y,z,w){
  const color=dim(0xaa6240,.88+r()*.16),radius=w*.41
  const h=w*.84
  // Smooth 16-sided curved terracotta Tuscan olive urn instead of a faceted bucket.
  m.lathe(x,y,z,[
    [radius*.66,0],[radius*.74,h*.14],[radius*.96,h*.48],[radius*1.02,h*.74],
    [radius*.95,h*.85],[radius*1.06,h*.90,dim(color,1.12)],[radius*1.04,h*.98,dim(color,1.12)],
    [radius*.86,h*.99,0x362c1c],[0,h*.97,0x362c1c]
  ],color,16,P.plaster)
  const flat=r()<.47
  const l=flat?w*1.16:w*2.08
  if(!flat)m.frustum(x,y+h,z,.042,.042,l*.58,.67,0x62513c,P.bark,8)
  puff(m,r,flat?2:3,x,y+h+(flat?0:l*.251),z,.62*w,l*(flat?.94:.70),0xb4c8a8,32,true)
  if(flat)for(let j=0;j<6;j++)spray(m,7,x,y+h,z,.44,.42,j*2.4,.632,.3*r(),0xdcf2de)
}

export function signwriting(m,w,z,seed,n,pitch,store,cafe,flower,r,lot){
  const wood=[0x4b3728,0x364a42,0x4c2b22,0x334046][seed%4]
  const shop=lot===undefined?P.shop+((seed*301)%8):lot===6?P.shop:P.shop+1+((lot*3+(seed&1))%7)
  const right=w*.5
  const street=seed%7
  if(!cafe&&store&&!flower){
    if(lot===7){
      // Lettering mounted on the right door leaf of the two-bay
      // bottega. The reveal is at .146, between 68 mm timber stiles.
      const x=.5*pitch+.38
      m.box(x,1.637,z+.157,.598,.192,.023,wood,P.boards,1.018,.812,'b')
      m.front(x,1.637,z+.17,.564,.161,cream,shop)
    }else if(lot!==6){
      const size=Math.min(3.946,w*.746)
      const at=seed%3?.0:-right+size*.5+.595
      m.box(at,3.087,z+.196,size+.166,.682,.192,wood,P.boards,1.018,.812,'b')
      m.front(at,3.087,z+.296,size,.588,cream,shop)
      m.box(at,3.439,z+.197,size+.274,.072,.334,dim(wood,1.774),P.boards,1.864)
    }
    if(lot===6||seed%2===0){
      // Suspended double-sided trade board, perpendicular to the wall.
      const x=right-.431
      m.box(x,3.135,z+.796,.066,.078,1.572,iron)
      m.beam([x,3.591,z+.03],[x,3.178,z+.894],.038,iron)
      for(const s of [z+.466,z+1.287])m.box(x,2.941,s,.026,.441,.026,iron)
      m.box(x,2.588,z+.874,.086,.591,1.215,wood)
      for(const side of [-1,1]){
        const a=x+side*.046,b=z+.874-side*.568,c=b+side*1.136
        m.face([a,2.338,c],[a,2.338,b],[a,2.816,b],[a,2.816,c],cream,shop)
      }
    }
  }
  if(seed%5===0){
    const a=pitch*(Math.floor(n*.5)-.5*(n-1))
    m.box(a-1.103,1.963,z+.114,.288,.225,.065,0xc3ad8e)
    m.front(a-1.103,1.963,z+.151,.278,.216,cream,P.number)
  }
  if(lot===6){
    // Place FORNO chalkboard prominently right beside the bakery bay facing quay-street-chase.
    menu(m,right-.82,.158,z+1.53)
    kitchenGarden(m,r,-right+.72,.135,z+.86,.46)
    kitchenGarden(m,r,right-.36,.139,z+.82,.48)
    return
  }
  if(cafe||store&&street%2){
    menu(m,-right+.651,.158,z+1.106)
    kitchenGarden(m,r,-right+1.681,.135,z+.991,.642)
  }
  if(flower||cafe||r()<.45)kitchenGarden(m,r,right-.412,.139,z+.811,.624+r()*.42)
}
