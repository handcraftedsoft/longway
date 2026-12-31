// The shore has three kinds of craft. The planked rowing boats are
// double ended, the smaller tenders have transoms, while the sailing
// cruisers carry decks, a deep footwell and standing rigging.
import {dim,besideLane} from './kit.js'
import {pattern as P} from './patterns.js'
import {rng} from '../route.js'
import {quayWidth} from './promenade.js'

const {sin,cos,PI,max,min}=Math
const half=PI/2,white=0xf1ede0,canvas=0xe9dfca,deck=0xb98358,oak=0x824e36
const rope=0xcbbea8,fitting=0xb5b5ad,tar=0x322e29,blue=0x204458
const h0=4.1
const paint=[0x415d59,0x2f4d62,0x862d1f,0xc2aa83,0x394939,0x285865,0x8e3e2a]
const polythene=[0xfbfbf7,0x737f85,0x457599,0xe8e6dc,0xefeae1,0xb8b3a3]
const point=(p,off,angle)=>({...besideLane(p,off,0,angle),h:h0})
const arc=(count,f)=>Array.from({length:count+1},(_,i)=>f(i/count,i))
function cable(m,a,b,sag,r,c=rope,n=5){
  m.pipe(arc(n,t=>a.map((v,j)=>v+(b[j]-v)*t-(j===1?4*sag*t*(1-t):0))),r,c,4)
}
function fender(m,x,y,z,size,color=white){
  m.lathe(x,y,z,[[0,0],[.74*size,.019],[size,.085],[size,.274],[.67*size,.318],
    [.029,.338,blue],[.019,.367,blue],[0,.367,blue]],color,8)
}
function float(m,a,bow,tint,size){
  m.origin(a)
  const r=size
  m.lathe(0,0,0,[[r*.88,-.119],[r,.027],[.721*r,.768*r],[.302*r,1.22*r],[.244*r,1.378*r,tar],[0,1.388*r,tar]],tint,9,P.hull)
  if(bow){
    const p=m.coords(0,r*1.409,0)
    for(let j=0;j<7;j++){
      const f=t=>p.map((v,k)=>v+(bow[k]-v)*t-(k===1?.749*t*(1-t):0))
      const u=f(j/7),v=f((j+1)/7)
      const edge=q=>[q[0]+.018,q[1]+.019,q[2]-.012]
      m.poly(u,v,edge(v),edge(u),rope)
    }
  }
}
function buildHull(m,length,width,freeboard,clr,launch,covered,decked=false){
  const n=decked?24:17
  const trim=decked?0x334356:oak
  const sample=(t,sign=1)=>{
    const u=t*2-1
    const flare=.016+.984*Math.pow(1-u*u,.819)
    const x=width*.5*(launch?Math.hypot(flare*(1-.16*t*t),.724*t**1.57):flare)
    const y=freeboard*(1+.261*u*u-.177*u)
    const z=length*(t-.5)
    return [sign*x,y,z]
  }
  const rail=[]
  for(const direction of [-1,1]){
    const rows=arc(n,t=>{
      const [x,y,z]=sample(t,direction)
      const aft=t===1&&launch
      const pos=(a,b,l=0)=>[x*a,b,z+l]
      const body=pos(aft?.652:.368,-.154,.261*(1-t)**8)
      const q=pos(.773,.017,.131*(1-t)**9)
      const rub=pos(.989,y-.14)
      const gunwale=pos(1,y-.044)
      const top=pos(.997,y)
      const coaming=pos(.849,y-.015)
      return [body,q,pos(.864,.086),rub,gunwale,top,coaming,
        pos(decked?.784:.818,decked?y-.081:.091),pos(0,decked&&t<.635?y-.048:.116)]
    })
    rail.push(rows)
    // Share normals from stem to stern. Keep separate hard edges at
    // the spray rail, rubbing strip and the seam of the painted boot.
    const colours=[0x423632,trim,clr,decked?trim:dim(white,.932),white,
      decked?white:oak,decked?0xc5a077:0xbe9c76,decked?white:0xa77757]
    for(let i=0;i<(covered?6:8);i++){
      const slot=i>=6&&!decked?P.boards:P.hull
      m.grid(n,i===2?2:1,slot,(j,k)=>{
        const stations=rows[j]
        const t=direction<0?1-(i===2?k*.5:k):i===2?k*.5:k
        const p=t===0?stations[i]:t===1?stations[i+1]:stations[i].map((v,q)=>
          .5*(v+stations[i+1][q])*(q===0?1.035:1))
        const shade=i===2?.59+.433*Math.sqrt(t):i===6?.513+t*.475:.917+.072*t
        return [m.coords(...p),j*length/(n*2.151),.562*t,dim(colours[i],shade)]
      })
    }
    m.pipe(rows.map(R=>R[5]),decked?.033:.023,decked?fitting:trim,5)
    // Narrow lapstrake seams run the length of a rowing boat.
    if(!decked)for(const v of [.48,.855])m.pipe(rows.map(R=>
      R[2].map((a,k)=>a+(R[3][k]-a)*v)),.007,dim(clr,.69),3)
    if(!covered&&!decked){
      for(let j=2;j<n-1;j+=2){
        const k=rows[j]
        m.pipe([k[6].map((s,i)=>s*(i===0?1.01:1)),k[7],[0,.114,k[7][2]]],.014,deck,4)
      }
    }
  }
  for(const j of [0,n]){
    const a=rail[0][j],b=rail[1][j]
    for(let i=0;i<5;i++)m.face(a[i],b[i],b[i+1],a[i+1],i===1||i===4?trim:clr,P.hull)
    if(j===n&&launch){
      m.pipe([a[5],b[5]],.027,trim,5)
      if(decked)m.front(0,freeboard*.728,length*.5+.007,.764,.189,white,P.registration)
    }
  }
  return sample
}
// A sheet is drawn over the boat. Its centre seam is held up by a
// single prop. There are tied corners, wrinkles and a hanging skirt.
function cover(m,sample,color){
  const n=23,folds=14
  function fabric(t,j){
    const [x,y,z]=sample(t)
    const a=2*j/folds-1,v=Math.abs(a)
    const hang=v>.861
    const prop=.086+.53*(1-Math.abs(t-.555)*1.94)
    const ridge=Math.max(0,prop)*Math.pow(1-v,.947)*Math.pow(sin(PI*t),.45)
    const wrinkle=.024*sin(t*49+a*6)*v*v+.014*cos(t*22-a*6.67)
    const seam=.009*cos(PI*j)
    return [a*x*(hang?1.102:1.167),y+ridge+(hang?-.161:.031)+wrinkle+seam,z]
  }
  m.grid(n,folds,P.linen,(i,j)=>{
    const t=i/n
    const c=dim(color,j===0||j===folds?.632:.953+.073*cos(t*42+j*2))
    return [m.coords(...fabric(t,j)),j*.147,t*2.324,c]
  })
  for(const k of [0,folds])m.pipe(arc(n,t=>fabric(t,k)),.009,dim(color,.779),3)
  for(const i of [3,8,13,18,21]){
    const t=i/n
    const tie=arc(folds,(v,j)=>{
      const p=fabric(t,j)
      p[1]+=.014
      p[0]*=1.013
      return p
    })
    m.pipe(tie,.009,rope,3)
  }
}
function lucia(m,length,r,tint,tent){
  const g=length*.082
  const pos=buildHull(m,length,length*.304,g,tint,false,false)
  for(const t of [.29,.482,.697]){
    const [w,y,z]=pos(t)
    m.box(0,y-.097,z,w*1.791,.056,.284,deck,P.boards,.702,.811)
  }
  for(const t of [.306,.51,.715]){
    const [w,y,z]=pos(t)
    const hoop=a=>[cos(a)*w*.924,y-.021+sin(a)*1.054,z]
    m.pipe(arc(15,t=>hoop(t*PI)),.034,oak,6)
    for(const sign of [-1,1])m.box(w*sign*.933,y,z,.089,.087,.114,fitting)
  }
  if(tent){
    // Scalloped sides over the traditional three arched ribs.
    const pos=(t,k)=>{
      const [w,y,z]=pos3(t)
      const a=PI*(.097+.806*k)
      return [cos(a)*(w*.924+.039),y+1.066*sin(a)-.086*sin(t*PI*2)**2,z]
    }
    function pos3(t){return [length*.141,g,length*(.442*t-.21)]}
    for(let u=0;u<12;u++)for(let j=0;j<7;j++){
      const t=j/7,q=(j+1)/7,a=u/12,b=(u+1)/12
      m.face(pos(t,a),pos(q,a),pos(q,b),pos(t,b),u===0||u===11?dim(tint,1.42):canvas,P.linen,.301,.369)
    }
  }
  for(const sign of [-1,1]){
    const x=length*.148*sign
    cable(m,[x*.917,g*1.04,0],[x*1.14,.324,.064],.036,.012)
    fender(m,x*1.103,.017,.064,.079,r()>.42?white:0x928577)
    const a=[.128*sign,g*.959,1.82],b=[.526*sign,g*.965,-1.381]
    m.pipe([a,b],.024,0xc9955a,5)
    m.box(.543*sign,g*.968,-1.489,.144,.028,.386,oak,P.boards,.517)
  }
  return pos
}

function tender(m,length,color,tarp,seed){
  const r=rng(seed),h=length*.104
  const sample=buildHull(m,length,length*.39,h,color,true,!!tarp)
  if(tarp)cover(m,sample,tarp)
  else for(const t of [.26,.54,.748]){
    const [w,y,z]=sample(t)
    m.box(0,y-.154,z,w*1.787,.048,.28,deck,P.boards,.82)
  }
  for(const k of [-1,1]){
    const [x,y,z]=sample(.587,k)
    m.pipe([[x*.83,y+.033,z],[1.053*x,y-.012,z],[x*1.087,.319,z+.079]],.012,rope,4)
    fender(m,1.07*x,.018,z+.079,.077)
  }
  if(r()<.764){
    const z=.5*length
    m.box(0,.344,z+.109,.169,.692,.166,0x56575a)
    m.box(0,.586,z+.168,.24,.292,.459,0x373f45)
    m.box(0,.757,z+.167,.265,.062,.407,white)
    m.front(0,.584,z+.403,.221,.043,0xbc4542)
  }
  return sample
}
function cruiser(m,k,sail,r){
  const L=8.414*k,W=2.773*k,H=.79*k
  const at=buildHull(m,L,W,H,white,true,false,true)
  const v=p=>p.map(a=>a*k)
  // Tumblehome and a cambered roof with a curved forward end.
  const house=(t,sign)=>{
    const z=t*4.184-2.747,w=1.067*(.539+.461*sin(PI*.5*min(1,t*3.49)))
    const camber=.2+.8*sin(PI*.5*min(1,t*4.67))
    const a=H/k+.037
    return [[w*sign,a,z],[w*.941*sign,a+.216*camber,z+.011],
      [w*.862*sign,a+.481*camber,z+.017],[sign*w*.861,a+.506*camber,z],
      [sign*w*.834,a+.594*camber,z],[0,a+.647*camber,z]].map(v)
  }
  const panel=0x2d383b
  for(const sign of [-1,1]){
    const rows=arc(16,t=>house(t,sign))
    for(let t=0;t<16;t++){
      const p=rows[t],q=rows[t+1]
      for(let i=0;i<5;i++){
        const glass=i===1&&t>2&&t<15&&t%4
        m.face(p[i],q[i],q[i+1],p[i+1],glass?panel:i===2?blue:white,P.hull)
      }
    }
    const top=arc(14,t=>{
      const [x,y,z]=at(t,sign)
      return [.953*x,y+.462*k,z]
    })
    for(let j=0;j<=14;j+=2){
      const [x,y,z]=at(j/14,sign)
      m.pipe([[x,y,z],top[j]],.016*k,fitting,4)
    }
    m.pipe(top,.012*k,fitting,4)
    m.pipe(top.map(p=>p.map((a,j)=>j===1?a-.209*k:a)),.009*k,fitting,3)
    for(const t of [.353,.566,.789]){
      const [x,y,z]=at(t,sign)
      const X=x*1.084
      cable(m,[x*.961,y+.276,z],[X,.519*k,z-.111],.053,.015,rope,3)
      fender(m,X,.161*k,z-.111,.107,white)
    }
    m.box(sign*.641*k,.673*k,2.605*k,.446*k,.323*k,1.941*k,0xe5dccc,P.hull)
    m.box(sign*.641*k,.842*k,2.605*k,.423*k,.067*k,1.965*k,blue,P.linen)
  }
  for(const t of [0,1]){
    const a=house(t,-1),b=house(t,1)
    for(let j=0;j<4;j++)m.face(a[j],b[j],b[j+1],a[j+1],t===1&&j===1?panel:white,P.hull)
  }
  m.box(0,.498*k,2.76*k,1.242*k,.077*k,2.391*k,oak,P.boards,1.146)
  m.front(0,1.082*k,1.475*k,.715*k,.461*k,panel,P.hull)
  const mast=v([0,10.84,-.728]),boom=v([0,2.256,2.765])
  m.pipe([v([0,1.423,-.728]),mast],.047*k,fitting,7)
  m.pipe([v([0,2.268,-.728]),boom],.064*k,oak,6)
  for(const sign of [-1,1]){
    cable(m,mast,v([sign*.869,1.172,3.86]),.161,.0127,rope)
    cable(m,mast,v([sign*1.336,.911,-.213]),.045,.014)
    m.pipe([v([0,6.347,-.728]),v([sign*1.145,6.518,-.728])],.022,fitting,4)
  }
  cable(m,mast,v([0,1.462,-4.154]),.116,.018,rope)
  cable(m,v([0,8.175,-.728]),boom,.16,.013)
  const pennant=[mast,v([0,10.369,-.718]),v([.082,10.504,.513])]
  m.face(...pennant,null,0xe15832,P.linen)
  if(sail){
    for(const [a,b,c] of [[10.537,-.669,2.706],[10.181,-.867,-4.043]]){
      const v0=b<-.8?1.667:2.334
      const at=(t,u)=>v([.584*sin(u*PI)*(1-t),v0+(a-v0)*t,b+(1-t)*u*(c-b)])
      for(let i=0;i<10;i++){
        const u=i*.1,v=u+.1
        m.face(at(0,u),at(0,v),at(.452,v),at(.452,u),white,P.linen)
        m.face(at(.452,u),at(.452,v),at(1,u),null,white,P.linen)
      }
    }
  }else{
    const c=paint[r()*paint.length|0]
    m.pipe(arc(13,t=>[...v([0,2.389,-.713+t*3.348]),(.152+.049*sin(PI*t)+.018*sin(48*t))*k]),.174,c,9,P.linen)
    for(let i=0;i<4;i++){
      const z=(-.41+.88*i)*k
      m.pipe([[0,2.196*k,z],[0,2.566*k,z]],.036,rope,4)
    }
  }
  const wheel=v([0,1.064,3.053])
  m.pipe([v([0,.52,3.053]),wheel],.05,fitting,6)
  m.pipe(arc(15,t=>v([.295*cos(t*PI*2),1.064+.295*sin(t*PI*2),3.053])),.019,oak,5)
  for(let j=0;j<6;j++)m.pipe([wheel,v([.295*cos(j*PI/3),1.064+.295*sin(j*PI/3),3.053])],.009,fitting,3)
}
// Metres along the quay, bearing, double-ended hull, paint and canvas.
// Keep the stair at 476 m and the corner of the yellow boathouse clear.
export const quayBerths=[
  [451.5,-1,false,0x8c5634,3],[455.2,0,true,0x7d4b2d,-1],
  [463.0,1,false,0x72442a,4],[467.0,-1,true,0x8e5736,-1],[471.0,1,true,0x6e432a,-1],
  [480.7,-1,false,0x8c5534,4],[483.5,0,true,0x724629,-1],
  [486.3,1,false,0x944827,-1],[489.2,0,true,0x925b38,-1]
]
function quayBoat(m,line,[u,k,openWood,hullCol,coverIdx]){
  const p=line.at(u)
  if(!m.owns(p.s))return
  const r=rng(Math.round(u*197))
  const L=4.35+r()*.75
  const yaw=half+k*.14+(r()-.5)*.16
  const mooring=L*.5+1.35+r()*.35
  const at=point(p,quayWidth(u)+mooring,yaw)
  m.origin(at)
  m.layer='watercraft'
  const sample=openWood?lucia(m,L,r,hullCol,false):
    tender(m,L,hullCol,coverIdx<0?null:polythene[coverIdx],Math.round(u))
  // Back-project the tie to the actual wall, irrespective of yaw.
  const ring=-mooring+.042
  cable(m,sample(0),[ring*cos(yaw),1.22,ring*sin(yaw)],.24,.016,tar)
  const knot=m.coords(...sample(1))
  const stern=at.yaw+half
  const buoy=besideLane({...at,yaw:stern,nx:cos(stern),ns:sin(stern)},-L*.5-1.45)
  float(m,buoy,knot,k<0?0xbc5031:0xe8e2d4,.16)
}
export function flotilla(m,line){
  // Change the lateral position, heading and loading at every berth.
  for(const [u,L] of [[509,17],[576,26],[666,11]]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const r=rng(746135+u)
    for(let i=0;i<(L===26?7:L===17?5:2);i++){
      if(L===26&&i===3||L===17&&i===1)continue
      const side=i%2===0?1:-1
      m.layer='watercraft'
      const berth=point(p,quayWidth(u)+7.387+Math.floor(i/2)*5.331+r()*.913,half)
      const turn=side>0?half:-half
      const yaw=turn+r()*.345-.171
      const length=(i%3===1?4.214:5.488)+r()*.84
      m.origin(besideLane(berth,side*(length*.5+1.981),0,yaw))
      if(i%3===1)tender(m,length,white,polythene[i%6],i)
      else lucia(m,length,r,paint[(u+3*i)%7],i%3===0)
      const last=length*(i%3===1?.141:.119)
      for(const sign of [-1,1])cable(m,[sign*.164,last,-length*.5+.171],[sign*.626,.693,-length*.5-.821],.071,.018)
    }
  }
  // Small covered dinghies at rings below the town (outside the hero u=450..491 row).
  for(const [u,k] of [[430,1],[539,-1],[544,1],[614,1],[618,1],[623,0],[701,-1],[706,0],[713,1]]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const r=rng(u*321)
    const L=4.216+r()*1.649
    const yaw=half+(k*.192+(r()-.53)*.431)
    const at=point(p,quayWidth(u)+L*.5+1.324+r()*.393,yaw)
    m.origin(at)
    m.layer='watercraft'
    const sample=tender(m,L,u%4?white:paint[u%7],u%3?polythene[u%6]:null,u)
    const bow=sample(0)
    cable(m,bow,[k*.411,1.24,-L*.5-1.789],.285,.017,tar)
    const tie=sample(1)
    float(m,besideLane({...at,yaw:at.yaw+half,nx:cos(at.yaw+half),ns:sin(at.yaw+half)},-L*.5-1.684),
      m.coords(...tie),u%3?white:0xd88459,.176)
  }
  for(const berth of quayBerths)quayBoat(m,line,berth)
  for(const [u,d,k,open] of [[412,35,.861,false],[442,38,.734,false],[493,46,1.042,false],
    [528,33,.884,false],[540,48,.797,false],[587,66,.957,false],[609,30,.945,false],
    [646,124,1.28,true],[688,43,.816,false],[716,54,1.164,false],[744,94,.989,true]]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const site=point(p,d,.69*sin(u)+.29)
    const r=rng(73311*u)
    m.layer='watercraft'
    m.origin(site)
    cruiser(m,k,open,r)
    if(!open){
      const bow=m.coords(0,1.112*k,-4.235*k)
      // Along local -Z rather than the tangent of the shore.
      const q=site.yaw+half
      const buoy=besideLane({...site,nx:cos(q),ns:sin(q)},6.361*k)
      float(m,buoy,bow,u%3?white:0xc66b49,.217)
    }
  }
}
