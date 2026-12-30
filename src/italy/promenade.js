import {pavement} from './berths.js'
import {riva,supported} from './riva.js'
import {lampione,panchina} from './lungolago.js'
import {gutter} from './gutter.js'
import {mercato,sagrato} from './mercato.js'
import {terrace} from './terrace.js'
import {band} from '../route.js'
import {pattern as P,pocket as Q} from './patterns.js'
import {besideLane,dim} from './kit.js'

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
  const {from:start,to:end,pitch}=pavement,step=3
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
      const rock=side>0?0xc9beb0:0xd8cbbd
      if(m.compact){
        ribbon(cap,top,verge,top-.025,rock,side>0?P.paving:P.setts,pitch,after,cap,after-.025,far)
      }else{
        // The second UV is perpendicular distance from the kerb.
        // Carry it through both triangles even where the quay narrows.
        m.grid(1,1,side>0?P.lido:P.corte,(i,j)=>{
          const off=i?(j?far:verge):cap
          return [front(m,j?b:a,off,(j?after:top)-.025*i),
            (u+j*step)/pitch,Math.abs(off-cap)/pitch,rock]
        })
      }
      if(!m.compact){
        const edgeWidth=.116*side
        // Course of contrasting setts and a warm granite arris.
        ribbon(cap,top+.003,cap+edgeWidth,top+.003,0x978678,P.setts,1.166,
          after+.003,cap,after+.003,cap+edgeWidth,.75)
        const slab=side*3.546
        ribbon(edge,top,slab,top+.012,stone,P.plaster,1.41,after,edge,after+.012,slab,.766)
        if(taper*next>.998){
          m.origin(a)
          const y=top+.006
          m.face([edge,y,-.007],[cap,y,-.007],[cap,y,.007],[edge,y,.007],0x695746)
        }
      }
      if(side<0){
        ribbon(verge,top-.025,verge,-1.21,stone,P.wall,2.914,after-.025,far,-1.21,far)
        continue
      }
      // Upper coping, a run of split granite, tide stain and toe.
      // Give the wall a slight batter and a projecting drip edge.
      ribbon(verge+.041,top+.009,verge+.041,top-.176,stone,P.plaster,1.755,
        after+.009,far+.041,after-.176,far+.041,.91)
      ribbon(verge+.041,top-.176,verge-.044,top-.201,0x504739,P.wall,1.5,
        after-.176,far+.041,after-.201,far-.044)
      ribbon(verge-.044,top-.201,verge+.038,-1.69,0xb3a896,P.wall,2.005,
        after-.201,far-.044,-1.69,far+.038,.84)
      ribbon(verge+.038,-1.69,verge+.18,-3.428,0x61604a,P.tidal,2.005,
        -1.69,far+.038,-3.428,far+.18,.72)
      ribbon(verge-.436,top+.011,verge+.041,top+.011,marble,P.plaster,2.381,after+.011,far-.436,after+.011,far+.041)
      if(u<380||u>=767||u>=500&&u<520||u>=569&&u<583||u>=658&&u<674)continue
      if(!m.compact&&(supported(u)||[433,552,643,732].some(j=>u>=j-3&&u<j+3)))continue
      // Oxide-red balustrade modelled after a lakeside passerella.
      m.layer='trim'
      const x=verge-.237,r=far-.237
      for(const h of m.compact?[.35,1.121]:[.332,.791,1.112]){
        ribbon(x,h,x,h+.065,oxide,P.plain,1,h,r,h+.065,r)
        ribbon(x,h+.065,x-.079,h+.065,oxide,P.plain,1,h+.065,r,h+.065,r-.079)
      }
      m.origin(a)
      if(m.compact){
        m.face([x,.135,-.05],[x,.135,.05],[x,1.186,.05],[x,1.186,-.05],oxide,0,1,1,.638)
        m.front(x,.659,0,.103,1.053,oxide,0,1,1,.494)
        // Slender intermediate balusters silhouetted against the water.
        for(let j=1;j<4;j++){
          const t=u+step*j/4
          m.origin(line.at(t))
          const d=quayWidth(t)-.236
          m.face([d,.348,-.019],[d,.348,.019],[d,1.136,.019],[d,1.136,-.019],oxide)
        }
      }else m.box(x,.659,0,.099,1.053,.093,oxide,0,0,.62,'u')
      if(!m.compact){
        m.layer='detail'
        for(let j=1;j<8;j++){
          const t=u+step*j/8
          m.origin(line.at(t))
          const d=quayWidth(t)-.239
          m.face([d,.349,-.017],[d,.349,.014],[d,1.134,.014],[d,1.134,-.017],oxide)
          m.face([d-.027,.349,.012],[d+.007,.349,.012],[d+.007,1.133,.012],[d-.027,1.133,.012],dim(oxide,.746))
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
    m.box(side*9.633,-.323,11.374,4.986,.767,3.719,0xc2b39a,P.wall,2.61,.6,'u')
    m.box(side*9.633,.133,11.374,5.14,.137,3.847,ivory,P.plaster,3)
  }
  if(!m.compact)sagrato(m)
}
function alleys(m,line){
  // Steep stepped granite lanes (contrade) with weathered stone parapets and
  // arched masonry sottoportici climb between the staggered townhouse clusters.
  const lanes=m.compact?[424,492,636,682]:[384,418,452,486,518,544,596,630,666,704,742]
  const steps=m.compact?20:54
  for(const [idx,u] of lanes.entries()){
    const r=line.at(u)
    if(!m.owns(r.s))continue
    m.origin(besideLane(r,-15,.03,Math.PI*.5))
    for(let j=0;j<steps;j++){
      const y=.085+j*(m.compact?.153:.272),z=6.547-j*.435
      m.box(0,y,z,1.62,.42,.46,stone,P.paving,2,1,'ub')
      if(!m.compact&&j%5===0){
        for(const side of [-1,1])m.box(side*.96,y+.62,z-.68,.26,1.48,1.95,0xb8ae9f,P.wall,2.2,.74,'u')
      }
      if(!m.compact&&idx%2===0&&(j===14||j===32)){
        m.box(0,y+3.35,z-.4,2.25,.85,1.85,0xd9c29f,P.plaster,2.4,.82,'u')
        for(const side of [-1,1])m.box(side*.98,y+1.65,z-.4,.34,3.1,1.85,0xb5ab9c,P.wall,2.2,.76,'u')
      }
    }
  }
}
const ivory=0xffe8bb
function lamp(m,p,off){
  m.origin(besideLane(p,off,.114))
  const s=off>0?-1:1
  m.lathe(0,-.074,0,[[.173,0],[.176,.182],[.099,.796],[.074,.816],[.047,3.731],
    [.077,3.774,0x78695b],[.017,3.925]],0x39443b,6)
  m.pipe([[0,3.003,0],[.119*s,3.303,0],[.331*s,3.542,0],[.531*s,3.669,0]],.027,iron,4)
  m.pipe([[0,3.683,0],[s*.692,3.683,0],[s*.764,3.606,0]],.032,iron,4)
  m.frustum(s*.701,3.025,0,.199,.197,.459,1.35,0xf2d69b,0,4,.785)
  m.frustum(s*.701,3.47,0,.39,.387,.213,.099,iron,0,4,.785)
  m.frustum(s*.701,2.979,0,.287,.301,.075,.51,iron,0,4,.785)
  for(const z of [-1,1])m.face([s*.837,3.02,.131*z],[s*.868,3.02,.131*z],[s*.927,3.49,.193*z],[s*.89,3.49,.193*z],iron)
  // Hanging baskets frame the lake without a separate foliage batch.
  const x=.569
  m.front(x*.5,2.875,0,x,.042,iron)
  m.frustum(x,1.991,0,.14,.139,.223,1.995,0x96624a,0,5)
  for(const k of [-1,1])m.face([x+.197*k,2.189,0],[x+.213*k,2.189,0],[x+.008*k,2.876,0],[x-.008*k,2.876,0],iron)
  for(let j=0;j<7;j++){
    const a=j*2.4,d=.18*Math.sin(a),z=.18*Math.cos(a)
    const pt=(u,v)=>[x+d*(1+v*1.536)+z*u,2.054+v*(.375+.116*Math.sin(j*8)),z*(1+v*1.38)-d*u]
    m.face(pt(-1.4,0),pt(1.4,0),pt(1.4,1),pt(-1.4,1),0xc0be8a,Q.twig)
  }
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
function parasol(m,brand,canvas,spin){
  m.box(0,1.471,0,.059,2.958,.059,iron,0,0,1,'ut')
  const point=(a,r,h)=>[Math.sin(a)*r,h,Math.cos(a)*r]
  // Slightly bowed canvas panels and a separate scalloped valance.
  const segments=8,step=2*Math.PI/segments
  for(let j=0;j<segments;j++){
    const a=spin+step*j,b=a+step,mid=.5*(a+b)
    const tint=j%2?brand:canvas
    const edge=angle=>point(angle,1.471,2.218)
    const A=edge(a),B=edge(b)
    const draw=angle=>point(angle,1.471,2.096)
    const peak=[0,2.945,0]
    if(m.compact)m.face(A,B,peak,null,tint)
    else {
      const U=point(a,.657,2.723),V=point(b,.657,2.723)
      m.face(A,B,V,U,tint)
      m.face(U,V,peak,null,dim(tint,1.07))
    }
    const bow=point(mid,1.471*Math.cos(step*.5),2.021)
    m.face(draw(a),draw(b),B,A,dim(tint,.94))
    m.face(draw(a),bow,draw(b),null,dim(tint,.94))
  }
  m.frustum(0,2.903,0,.127,.127,.1,.531,brand,0,6)
}
function trattoria(m,brand,canvas,code){
  const round=code%3===0
  const n=round?10:4,rad=round?.508:.598
  const corners=[]
  for(let j=0;j<n;j++){
    const angle=Math.PI*(.25+2*j/n)
    const x=Math.cos(angle),z=Math.sin(angle)
    corners.push([[x*rad,.782,z*rad],[x*(rad+.016),round?.656:.411,z*(rad+.016)]])
  }
  for(let j=0;j<n;j++){
    const [A,B]=corners[j],[C,D]=corners[(j+1)%n]
    m.face(A,[0,.782,0],C,null,canvas)
    if(round)m.face(B,A,C,D,canvas)
    else{
      const middle=[(B[0]+D[0])*.5,.612,(B[2]+D[2])*.5]
      m.face(A,middle,C,null,brand)
      m.face(B,middle,A,null,dim(brand,.914))
      m.face(middle,D,C,null,dim(brand,.747))
    }
  }
  m.box(0,.019,0,.472,.043,.472,iron,0,0,1,'u')
  for(const sign of [-1,1]){
    const x=sign*(.646+.09*Math.sin(code+sign)),wood=0x9e653c
    m.box(x,.43,0,.404,.041,.435,wood,P.timber)
    for(const side of [-1,1]){
      const z=side*.178
      const a=x+sign*.177
      m.face([a+.024,0,z],[a-.024,0,z],[a-.024+sign*.052,.861,z],[a+.024+sign*.052,.861,z],iron)
      m.face([a,0,z+.016],[a,0,z-.016],[a+sign*.052,.861,z-.016],[a+sign*.052,.861,z+.016],iron)
      m.box(x-.178*sign,.223,z,.037,.446,.038,iron,0,0,1,'ut')
    }
    const at=x+sign*.217
    for(const y of [.706,.826])m.box(at,y,0,.037,.079,.419,wood,P.timber,0,1,'s')
    // A porcelain cup on its saucer, espresso dark at the rim.
    if(code%2===0||sign===1){
      const c=.283*sign
      m.frustum(c,.789,.134,.084,.084,.015,1,canvas,0,6)
      m.frustum(c,.803,.134,.032,.032,.065,1.43,white,0,6)
      m.face([c-.03,.864,.101],[c-.03,.864,.167],[c+.03,.864,.167],[c+.03,.864,.101],0x563021)
      m.front(c,.804,.131,.14,.02,canvas)
    }
  }
}
function caffe(m,line){
  const red=0xb6302b,green=0x21594b,canvas=0xfff0d2
  const tables=[[448,green,2],[474,green,3],[527,red,3],[553,red,2],
    [634,0xdaa044,2],[693,green,2],[715,red,2]]
  if(!m.compact)tables.push([596,green,2])
  for(const [u,brand,count] of tables){
    for(let i=0;i<count;i++){
      const spacing=m.compact?4.117:4.463+.72*Math.sin(u*.199)
      const p=line.at(u+i*spacing)
      if(!m.owns(p.s))continue
      const depth=m.compact?7.58:7.074+.697*Math.sin(u*4+i*1.52)
      m.origin(besideLane(p,depth+.21*Math.sin(u+i),.137,i*.34+Math.sin(u*.76)*.54))
      if(!m.compact){
        terrace(m,brand,u+i,(u===474||u===553||u===693)&&i===0)
        continue
      }
      m.layer='trim'
      parasol(m,brand,canvas,i*.33)
      m.layer='detail'
      trattoria(m,brand,canvas,u+i)
    }
  }
  m.layer='structure'
}
const white=0xffffff
export function promenade(m,line){
  waterside(m,line)
  if(!m.compact)gutter(m,line)
  riva(m,line,quayWidth)
  piazza(m,line)
  alleys(m,line)
  for(let u=389;u<765;u+=23.4){
    const p=line.at(u)
    if(m.owns(p.s)){
      m.layer='trim'
      if(m.compact)lamp(m,p,4.81)
      else lampione(m,p,4.771,Math.round(u))
      m.layer='structure'
    }
  }
  m.layer='detail'
  for(const u of [414,433,468,510,545,580,611,656,738]){
    const p=line.at(u)
    if(m.owns(p.s)){
      if(m.compact)bench(m,p)
      else panchina(m,p,u)
    }
  }
  m.layer='structure'
  caffe(m,line)
  if(!m.compact)mercato(m,line)
}
