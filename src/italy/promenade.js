import {band} from '../route.js'
import {pattern as P} from './patterns.js'
import {besideLane} from './kit.js'

const stone=0xcfc5b6,marble=0xeee2ce,iron=0x28302d,oxide=0x9a3b2e
export const quayWidth=u=>5.2+(6.81+1.37*Math.sin(.036*u))*band(364,409,742,785,u)
const front=(m,p,off,y)=>{
  m.origin(p)
  return m.coords(off,y,0)
}
// The kerb, promenade, parapet and its iron rail all use the same
// sections. V always starts at the previous boundary, including after
// a road tile changes its origin.
function waterside(m,line){
  const start=359,end=791,step=3
  for(let u=start;u<end;u+=step){
    const a=line.at(u),b=line.at(u+step),middle=(a.s+b.s)*.5
    if(!m.owns(middle))continue
    const taper=band(start,start+12,end-13,end,u)
    const next=band(start,start+12,end-13,end,u+step)
    const top=taper*.156-.012,after=next*.156-.012
    function ribbon(x,y,r,t,c,k,span=.54,y1=y,x1=x,t1=t,r1=r,shade=1){
      m.poly(front(m,a,x,y),front(m,b,x1,y1),front(m,b,r1,t1),front(m,a,r,t),c,k,
        step/span,Math.hypot(x-r,y-t)/span,shade,0,u/span)
    }
    for(const side of [-1,1]){
      const edge=3.527*side,cap=edge+.245*side
      const verge=side>0?quayWidth(u):-6.21-4.9*band(380,412,739,771,u)
      const far=side>0?quayWidth(u+step):-6.21-4.9*band(380,412,739,771,u+step)
      ribbon(edge,-.451,edge,top,stone,P.wall,2.417,-.451,edge,after,edge,.59)
      ribbon(edge,top,cap,top,marble,P.plaster,1.68,after,edge,after,cap)
      ribbon(cap,top,verge,top-.025,side>0?0xddc7ae:0xdcd4c9,P.paving,2.972,after,cap,after-.025,far)
      ribbon(verge,top-.025,verge,side>0?-3.428:-1.21,stone,P.wall,2.914,after-.025,far,side>0?-3.428:-1.21,far,1.26)
      if(side<0)continue
      ribbon(verge-.436,top+.011,verge,top+.011,marble,P.paving,2.381,after+.011,far,after+.011,far)
      if(u<380||u>=767||u>=500&&u<520||u>=569&&u<583||u>=658&&u<674)continue
      // Oxide-red balustrade modelled after a lakeside passerella.
      m.layer='trim'
      const x=verge-.237,r=far-.237
      for(const h of m.compact?[.35,1.121]:[.332,.791,1.112]){
        ribbon(x,h,x,h+.065,oxide,P.plain,1,h,r,h+.065,r)
        ribbon(x,h+.065,x-.079,h+.065,oxide,P.plain,1,h+.065,r,h+.065,r-.079)
      }
      m.origin(a)
      m.box(x,.659,0,.099,1.053,.093,oxide,0,0,.62,'u')
      if(!m.compact){
        m.layer='detail'
        for(let j=1;j<8;j++){
          const t=u+step*j/8
          m.origin(line.at(t))
          const d=quayWidth(t)-.239
          m.face([d,.349,-.017],[d,.349,.014],[d,1.134,.014],[d,1.134,-.017],iron)
        }
      }
      m.layer='structure'
    }
  }
  for(const edge of [start,end]){
    const p=line.at(edge)
    if(!m.owns(p.s))continue
    m.origin(p)
    m.front((5.2+3.52)*.5,-1.756,0,1.68,3.46,stone,P.wall)
    m.front(-(6.21+3.52)*.5,-.634,0,2.69,1.195,stone,P.wall)
  }
}
function piazza(m,line){
  const p=line.at(565)
  if(!m.owns(p.s))return
  m.origin(besideLane(p,-21.42,.979,Math.PI*.5))
  m.box(0,-.899,2.883,30.026,.987,12.433,marble,P.paving,3.412,.719,'u')
  m.box(0,-.957,10.291,26.91,.972,5.249,stone,P.paving,3.412,.66,'u')
  for(let i=0;i<4;i++)m.box(0,-.584-.137*i,13.12+.346*i,10.73,.247,.41,marble,P.paving,2.411,.71,'u')
  for(const side of [-1,1]){
    m.box(side*8.741,-.323,11.374,6.77,.767,3.719,0xc2b39a,P.wall,2.61,.6,'u')
    m.box(side*8.741,.133,11.374,6.924,.137,3.847,ivory,P.plaster,3)
  }
}
function alleys(m,line){
  // Stepped granite paths climb between the houses.
  for(const u of [424,492,636,682]){
    const r=line.at(u)
    if(!m.owns(r.s))continue
    m.origin(besideLane(r,-15,.03,Math.PI*.5))
    for(let j=0;j<20;j++)m.box(0,.085+j*.153,6.547-j*.367,1.421,.313,.39,stone,P.paving,2,1,'ub')
  }
}
const ivory=0xffe8bb
function lamp(m,p,off){
  m.origin(besideLane(p,off,.114))
  const s=off>0?-1:1
  m.frustum(0,-.1,0,.174,.174,.861,.61,iron)
  m.box(0,1.886,0,.096,3.672,.096,iron,0,0,.69,'u')
  m.box(0,3.556,0,.198,.156,.198,iron)
  m.beam([0,3.116,0],[s*.48,3.673,0],.061,iron)
  m.beam([0,3.683,0],[s*.8,3.683,0],.078,iron)
  m.frustum(s*.701,3.025,0,.199,.197,.459,1.35,0xf2d69b,0,4,.785)
  m.frustum(s*.701,3.47,0,.39,.387,.213,.099,iron,0,4,.785)
  m.frustum(s*.701,2.979,0,.287,.301,.075,.51,iron,0,4,.785)
  if(!m.compact)for(const x of [-1,1])for(const z of [-1,1])
    m.beam([s*.701+x*.144,3.02,z*.131],[s*.701+x*.198,3.495,z*.193],.021,iron)
}
function bench(m,p){
  m.origin(besideLane(p,5.788,.156,-Math.PI*.5))
  for(const x of [-.759,.759]){
    m.box(x,.245,0,.088,.471,.485,iron)
    m.box(x,.627,-.211,.073,.64,.091,iron)
  }
  m.box(0,.46,0,1.936,.081,.49,0x91664a,P.timber,1.24)
  for(const y of [.649,.844])m.box(0,y,-.184,1.935,.171,.052,0x99613e,P.timber,1.247)
}
function caffe(m,line){
  const red=0xc23629,green=0x236654,canvas=0xfff0cb
  for(const [u,brand] of [[448,green],[474,green],[527,red],[553,red],[634,0xdaa044],[693,green],[715,red]]){
    for(let i=0;i<3;i++){
      const p=line.at(u+i*4.117)
      if(!m.owns(p.s))continue
      m.origin(besideLane(p,7.58+.17*Math.sin(u+i),.16,i*.34))
      m.layer='trim'
      m.box(0,1.529,0,.068,3.078,.069,iron)
      m.frustum(0,2.334,0,1.624,1.624,.719,.031,[canvas,brand],0,10,.362)
      m.frustum(0,2.144,0,1.618,1.618,.194,1,[canvas,brand],0,10,.362)
      m.box(0,3.057,0,.116,.17,.112,brand)
      m.layer='detail'
      m.box(0,.783,0,.965,.046,.965,canvas)
      m.box(0,.651,0,.831,.28,.831,brand)
      m.box(0,.298,0,.109,.614,.109,iron)
      m.box(0,.019,0,.485,.036,.484,iron)
      for(const sign of [-1,1]){
        const x=.731*sign
        m.box(x,.422,0,.452,.064,.437,0x7d4c31)
        m.box(x+.197*sign,.686,0,.046,.447,.434,0x936238)
        if(!m.compact)for(const k of [-1,1])for(const j of [-1,1])
          m.box(x+k*.171,.208,j*.168,.042,.419,.042,iron,0,0,1,'ut')
        else m.box(x,.22,0,.186,.44,.231,iron)
      }
      if(!m.compact){
        m.box(.261,.887,.159,.137,.161,.146,0xb16e4b)
        m.frustum(.261,.936,.159,.167,.171,.217,.169,green,P.leaves)
        m.box(-.293,.837,.173,.107,.09,.103,white)
      }
    }
  }
  m.layer='structure'
}
const white=0xffffff
export function promenade(m,line){
  waterside(m,line)
  piazza(m,line)
  alleys(m,line)
  for(let u=389;u<765;u+=23.4){
    const p=line.at(u)
    if(m.owns(p.s)){
      m.layer='trim'
      lamp(m,p,4.81)
      m.layer='structure'
    }
  }
  m.layer='detail'
  for(const u of [414,433,468,510,545,580,611,656,738]){
    const p=line.at(u)
    if(m.owns(p.s))bench(m,p)
  }
  m.layer='structure'
  caffe(m,line)
}
