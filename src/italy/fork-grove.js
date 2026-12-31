// Old, unpollarded trees where the chestnut wood meets the lakeside
// meadow. Stations are local to the two roads at the Porto Lario fork.
import {route,rng,noise} from '../route.js'
import {meadowPerTile} from '../plant-pages.js'
import {dim,besideLane} from './kit.js'
import {spray,puff} from './boughs.js'
import {coppice} from './woodland.js'
import {bark} from './platanus.js'
import {leaders} from './plane-curves.js'
import {pattern as P} from './patterns.js'

const {PI,sin,cos,max}=Math
const along=(p,q,t)=>p.slice(0,3).map((x,i)=>x+t*(q[i]-x))
const step=(p,a,d,h,r)=>[p[0]+cos(a)*d,p[1]+h,p[2]+sin(a)*d,r]
const wood=0x514738

function lateral(m,r,arc,a,i,leaf,size){
  const j=2+i%4,root=along(arc[j],arc[j+1],.15+r()*.73)
  const side=i%2?1:-1
  const phi=a+side*(i<4?.84:1.19)+.69*(r()-.5)
  const reach=size*(1.12+1.36*r())
  const tip=step(root,phi,reach,size*(i<4?.62+r()*1.45:r()*1.25-.35),.012)
  const elbow=step(root,phi-.36*side,reach*.54,(tip[1]-root[1])*.72+.19,.039*size)
  m.pipe([[...root,.054*size],elbow,tip],.025,wood,4,P.bark)
  for(let k=0;k<8;k++){
    const u=(k+r())/8
    const petiole=u<.36?along(root,elbow,.33+u*1.83):along(elbow,tip,(u-.36)/.64)
    const yaw=.5*PI-phi+2.4*k+.24*r()
    const len=(.74+r()*.72)*size
    const lift=.08+u*1.21+.52*(r()-.5)-(i<4?0:.53)
    spray(m,k%2,...petiole,len*(.78+.27*r()),len,yaw,lift,1.35*(r()-.5),
      dim(leaf,.566+.285*r()+.112*(tip[1]-6)),.57,len*(r()-.5)*.84)
  }
}

function arch(m,site,off,size,seed){
  m.origin(site)
  const r=rng(seed),lean=off>0?-1:1
  const leaf=[0x9b9b63,0x86925a,0x989355,0x9a995c][seed%4]
  const radius=size*(.237+.143*r())
  const h=2.26+1.7*r(),dx=lean*(.21+.56*r()),dz=(r()-.5)*1.04
  const stem=(y,w=1,k=1)=>{
    const t=y/h
    return [dx*t+.12*sin(6.28*t),y,dz*t+.122*sin(t*3.14),w*radius,k]
  }
  // A dominant upright axis carries the smaller limbs. Avoid a row
  // of pollarding knobs and identical whorls above the bank.
  bark(m,[stem(-.32,1.66,.49),stem(.045,1.49,.62),stem(.29,1.21,.83),
    stem(.71,1.02,.91),stem(1.37,.94,.94),stem(h-.36,.87,.92),
    stem(h,.86,.89),stem(h+.74,.71,.85),stem(h+1.52,.58,.83),
    stem(h+2.3,.49),stem(h+2.85,.16)],13,wood,seed)
  // Start the first scaffold over the lane. Subsequent limbs reach
  // along the road or break upwards into the lighter, upper crown.
  const angle=(lean<0?PI:0)+.63*(r()-.5)
  for(let j=0;j<6;j++){
    const base=h+(j===0?0:j*.493-.07)
    const head=stem(base)
    // The open-grown lakeside tree branches along the road as well
    // as across it. Light through these two limbs reaches the other
    // carriageway and the outside of the turn.
    const bank=seed===636&&(j===1||j===2)
    const offset=.53*(r()-.5)
    const a=bank?(j===1?4.46:1.746)+offset*.52:angle+j*2.39996+offset
    const span=j?2.6+r()*2.44:6.15
    const reach=(bank?5.25:span)*size
    const tall=j?1.21+size*(1.49+.25*j+1.17*r()):max(2.93,6.29-h)
    const droop=j>0&&j<4&&off<0&&cos(a)<.16
    const rise=bank?6.69-base:droop?1.88:tall
    const arc=leaders[(seed+j)%leaders.length].map(([f,y,z,t])=>{
      const at=step(head,a,reach*f,rise*y,radius*t*(j?.52-.048*j:.577))
      at[0]-=z*reach*sin(a)
      at[2]+=z*reach*cos(a)
      return at
    })
    bark(m,arc,j?6:8,wood,seed+j)
    for(let i=0;i<6;i++)lateral(m,r,arc,a,i,leaf,size)
    // A few dense sun-catching sprays on the low side of the outer
    // forks break up the much thinner crown without filling its holes.
    for(let i=0;i<3;i++){
      const [x,y,z]=arc[3+i]
      puff(m,r,(i+j)%2,x,y-.31,z,(1.21+.47*r())*size,1.26*size,leaf,7)
    }
  }
}

// Paired pinnae sweep forwards along a curved rachis. At the first
// few metres of the bank individual fern silhouettes are visible.
function fern(m,p,r,size){
  m.origin(p)
  for(let i=0;i<8;i++){
    const a=i*2.39996+r()*.44,len=(.52+.52*r())*size
    const drop=.67+i*.064
    const at=t=>step([0,-.044,0],a,len*t,len*(1.57*t-drop*t*t))
    const frond=dim(0x85994c,.67+.36*r())
    for(let j=0;j<9;j++){
      const t=j/9,u=t+1/9
      const x=at(t),y=at(u)
      const w=sin(PI*u*.95)*.148*len
      const base=step(x,a+.5*PI,.008,0),end=step(y,a+.5*PI,.006,0)
      m.face(x,base,end,y,frond)
      if(!j)continue
      for(const s of [-1,1]){
        const tip=step(y,a+s*1.19,w,w*(.21+r()*.24))
        m.face(x,tip,at(t+.078),null,dim(frond,.78+.22*r()))
      }
    }
  }
}

export function forkGrove(m,line,seat,tile,clumps){
  if(m.compact||!m.owns(line.from))return
  const r=rng(44681)
  const ground=(u,off,spur=false)=>{
    const p=spur?besideLane(line.at(u),off):{s:line.from+u,yaw:0}
    const q=seat(p.s,spur?p.x-route(p.s).x:off)
    return {x:q.x,h:q.y,s:p.s,yaw:p.yaw}
  }
  for(const [u,x,k,seed,spur] of [
    [38.4,-5.94,1.14,237],[52.7,-6.35,1.06,782],[67.5,-5.89,1.19,425],
    [82.3,-7.2,.97,676],[101,-6.2,1.12,450],
    [62.6,6.2,1,345],[76,10.5,.96,863],[97,6.45,1.17,570],
    [48.2,5.28,1.07,636,true],[66.7,7.37,1.10,903,true]
  ])arch(m,ground(u,x,spur),x,k,seed)
  for(const [d,x,h,seed=d*41] of [[57,-10,5.8],[43,-8,4.2],[68,6.29,3.52,2832],[77,11.7,4.2,3160],
    [89,10,10.8,3651],[105,7.9,7.8],[111,-8,9.5]]){
    coppice(m,ground(d,x),seed,h)
  }
  for(const [d,x,high] of [[35.6,-5.84,1.22],[40.3,-5.71,1.32],[46.5,-6.15,1.78],[60,-6.5,.83]]){
    for(let i=0;i<13;i++){
      const a=i*2.4,spread=i?1.1+.86*r():0
      const h=high*(i===0?1:i<4?.44+.24*r():.16+.2*r())
      const root=ground(d+sin(a)*spread*1.3,Math.min(-4.47-h*.86,x+cos(a)*spread))
      tile.blocks.push(i===0&&d===40.3?6:4+(i+Math.floor(d))%7,root.x,root.h-.25*h,tile.base-root.s,
        h*(1.23+.65*r()),h,1.42*h,r()*6.28,.22*r(),.33+.17*r())
    }
  }
  for(const [d,x,k] of [[34.6,-4.77,.9],[38,-4.79,.69],[43.3,-5.52,.88],[48,-5.3,.71]])fern(m,ground(d,x),r,k)
  const free=meadowPerTile*8-tile.grass.length
  // The first few metres of the island are sealed. As the roads
  // separate, short grass grows into the space behind the white vee.
  const island=rng(29831)
  for(let i=0;i<226&&clumps.length+8<=free;i++){
    const d=52+21*island()
    const x=4.23+(.28+.249*(d-52))*island()
    const p=ground(d,x)
    const h=.066+.177*island()
    clumps.push(p.x,p.h-.129*h,tile.base-p.s,.15+1.38*h,h,8+i%4,island(),1.48+.64*island())
  }
  for(let i=0;i<6570&&clumps.length+8<=free;i++){
    const bank=i%3===1,near=!bank&&i%3===2
    const u=bank?17+92*r():near?11+30*r():11+86*r()
    const x=(bank?-1:1)*((bank?4.26:3.96)+(bank?5.66:near?4.86:9.17)*r()**1.36)
    const p=ground(u,x,!bank)
    const cover=noise(.59*p.x,.43*(p.s-line.from))
    if(cover<r()*.64)continue
    const height=r(),span=r()
    const h=(.082+height*height*.136)*(.71+cover*.59)
    const w=Math.min(.534,.114+1.37*h+.178*span)
    clumps.push(p.x,p.h-.106*h,tile.base-p.s,w,h,8+i%4,r(),1.23+cover)
    if(x>4.28&&i%13===0&&cover>.51){
      m.origin(p)
      const col=i%5?0xfff9ed:0xf4c755
      for(let k=0;k<3;k++){
        const a=r()*6.28,t=.112+.176*r(),span=.039+.046*r()
        const core=step([0,0,0],a,t*.35,t)
        const x=step(core,a+.5*PI,.006,0)
        m.face([0,-.03,0],core,x,null,0x809441)
        spray(m,7,...core.slice(0,3),span,span,a,1.16+.48*r(),r()-.5,col,.83)
      }
    }
  }
}
