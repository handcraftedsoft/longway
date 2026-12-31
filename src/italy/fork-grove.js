// Old, unpollarded trees where the chestnut wood meets the lakeside
// meadow. Stations are local to the two roads at the Porto Lario fork.
import {route,rng,noise} from '../route.js'
import {apronWidth,grassStature} from './turnoff.js'
import {meadowPerTile} from '../plant-pages.js'
import {dim,besideLane} from './kit.js'
import {spray} from './boughs.js'
import {coppice} from './woodland.js'
import {bark} from './platanus.js'
import {leaders} from './plane-curves.js'
import {pattern as P} from './patterns.js'

const {PI,sin,cos,max}=Math
const along=(p,q,t)=>p.slice(0,3).map((x,i)=>x+t*(q[i]-x))
const step=(p,a,d,h,r)=>[p[0]+cos(a)*d,p[1]+h,p[2]+sin(a)*d,r]
const wood=0x514738

function lateral(m,r,arc,a,i,leaf,size,spread,goal){
  const j=2+i%4,root=along(arc[j],arc[j+1],.15+r()*.73)
  const side=i%2?1:-1
  const phi=a+side*(i<4?.84:1.19)+1.251*(r()-.5)
  const reach=size*(1.12+1.36*r())
  const rise=size*(i<4?.62+r()*1.45:r()*1.25-.35)
  const tip=goal?[...goal,.012]:step(root,phi,reach,rise,.012)
  const angle=goal?Math.atan2(tip[2]-root[2],tip[0]-root[0]):phi
  const span=goal?Math.hypot(tip[2]-root[2],tip[0]-root[0]):reach
  const elbow=step(root,angle-.36*side,span*.54,(tip[1]-root[1])*.72+.19,.039*size)
  m.pipe([[...root,.054*size],elbow,tip],.025,wood,4,P.bark)
  for(let k=0;k<8;k++){
    const u=(k+r())/8
    const petiole=u<.36?along(root,elbow,.33+u*1.83):along(elbow,tip,(u-.36)/.64)
    const yaw=.5*PI-angle+2.4*k+.24*r()
    const length=.542+r()*.749
    const len=size*.94*(goal?.55+.28*(length-.542):length*spread)
    const lift=.165+u*1.17+.78*(r()-.5)-(i<4?0:.67)
    spray(m,k%2,...petiole,len*(.78+.27*r()),len,yaw,lift,1.35*(r()-.5),
      dim(leaf,.412+.376*r()+max(-.113,.109*(tip[1]-6))),.49,len*(r()-.5)*.84)
  }
  return [root,elbow]
}

// Lower shoots emerge alternately from the two woody laterals at
// each fork. A cloud of radial offsets leaves cut ends in midair.
function shoots(m,r,id,a,b,size,leaf){
  const breadth=(1.26+.43*r())*size
  for(let j=0;j<7;j++){
    const twig=j%2?a:b
    const phi=2.39996*j+.711*r()
    const t=(j+r())/7
    const root=along(twig[0],twig[1],.047+.84*r())
    const span=.76+.43*r()
    const tint=.533+.22*t+.29*r()
    const lift=1.337*t-.484+.453*r()
    const roll=r()-.5
    const len=size*span*(1.223-.24*t)
    spray(m,id,...root,breadth*.74*span,len,phi,lift,roll*1.39,
      dim(leaf,tint),.585,len*(j%2?.45:-.386))
  }
}

// Old limbs retained low over the wood and the water. Coordinates
// are in each tree's own bark frame. Bends are part of the living
// scaffolds, so every small twig and leaf socket follows the change.
const hanging={
  237:{arm:2,end:[-.22,3.84,-2.96],tips:[[.85,3.40,-4],[1.24,3.12,-1.54]]},
  782:{arm:2,end:[-1,3.58,-.63],tips:[[-.42,3,.6],[-1.15,2.61,-1.31]]},
  636:{arm:4,end:[3.26,3.45,-.70],tips:[[3.85,3.96,.42],[2.54,3.1,1.52]]}
}
// Terminal leaders dip at different heights over the climbing lane.
// Their twig ends are in local metres, from the root of each tree.
const crossing={
  425:[4.52,4.69,-.91],676:[6.7,5.14,.71],570:[-5.16,5.2,.62]
}
function arch(m,site,off,size,seed,lakeside){
  m.origin(site)
  const r=rng(seed),lean=off>0?-1:1
  const leaf=[0x9b9b63,0x86925a,0x989355,0x9a995c][seed%4]
  const radius=size*(.187+.176*r())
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
    const hanger=hanging[seed]?.arm===j?hanging[seed]:null
    const base=hanger?Math.min(h+.11,seed===636?2.55:3.13):h+(j===0?0:j*.493-.07)
    const head=stem(base)
    // The open-grown lakeside tree branches along the road as well
    // as across it. Light through these two limbs reaches the other
    // carriageway and the outside of the turn.
    const lakeOak=seed===636
    const bank=lakeOak&&(j===1||j===2)
    const opening=lakeOak&&j===0
    const inner=seed===903&&(j===2||j===5)
    const isle=seed===345&&j===2
    const offset=.53*(r()-.5)
    // The tree in the splitter forks towards both roads.
    const turn=seed===863&&j>=3?2.90:0
    const a=bank?(j===1?4.46:1.746)+offset*.52:angle+j*2.39996+offset+turn
    const span=j?2.6+r()*2.44:6.15
    const reach=(bank?5.25:opening?5.6:span)*size
    const tall=j?1.21+size*(1.49+.25*j+1.17*r()):max(2.93,6.29-h)
    const droop=j>0&&j<4&&off<0&&cos(a)<.16
    const rise=bank?6.69-base:droop?.581:tall
    const arcEnd=step(head,a,reach,rise,0)
    const destination=hanger?.end||(isle?[1.25,6.25,5.26]:null)
    const bearing=hanger?Math.atan2(destination[2]-head[2],destination[0]-head[0]):a
    const arc=leaders[(seed+j)%leaders.length].map(([f,y,z,t])=>{
      const at=step(head,a,reach*f,rise*y,radius*t*(j?.52-.048*j:.577))
      at[0]-=z*reach*sin(a)
      at[2]+=z*reach*cos(a)
      // On the little island the crown turns back above the bare
      // verge. Its outer leader dips as the branch gains weight.
      if(destination){
        at[0]+=f*(destination[0]-arcEnd[0])
        at[1]+=y*(destination[1]-arcEnd[1])
        at[2]+=f*(destination[2]-arcEnd[2])
        if(hanger)at[1]+=.41*sin(PI*f)
      }
      return at
    })
    bark(m,arc,j?6:8,wood,seed+j)
    const twigs=[]
    // The two wind-exposed crowns have shorter terminal shoots.
    // Keep gaps between the pairs of twigs on the first lake oak.
    for(let i=0;i<6;i++){
      const spread=opening?(i%2?.81:.66):inner?.68:bank?(j===1?(i%2?.414:.726):i<2?.65:.93):1
      // Shorter terminal growth opens narrow sun paths. Nest the
      // sprays on the wood even where the lateral has turned back.
      const goal=hanger&&i>=4?hanger.tips[i-4]:bank&&j===2?(i===5?[-1.55,6.25,2.96]:i===4?[-.72,6.08,1.18]:null):
        isle&&i===5?[.28,6.26,7.02]:j===0&&i===5?crossing[seed]:null
      twigs.push(lateral(m,r,arc,bearing,i,leaf,hanger?.8*size:size,spread,goal))
    }
    const tipSize=size*((opening||inner)?.423:hanger?.64:lakeside?.58:1)
    for(let i=0;i<3;i++)shoots(m,r,(i+j)%2,twigs[i],twigs[i+3],tipSize,leaf)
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

// Small loose chips along the soil lip. Use groups dragged along the
// line of travel and conform each corner to the triangulated shoulder.
function looseStone(m,line,seat){
  const r=rng(37982)
  for(let i=0;i<86;i++){
    const u=14+28*r(),setback=.63*r()**1.39
    for(let k=0;k<4;k++){
      const q=line.at(u+1.126*(r()-.5))
      const yaw=q.yaw,a=2*PI*r()
      const width=.009+.028*r()**1.6
      const x=apronWidth(q.u)+3.816+setback+.236*r()
      const cx=q.x+cos(yaw)*x,cs=q.s+sin(yaw)*x
      const corner=(t,scale,y)=>{
        const radius=width*scale
        const s=cs+radius*sin(a+t),off=cx+radius*cos(a+t)-route(s).x
        const root=seat(s,off)
        return [root.x,root.y+y*width,m.start-s]
      }
      const tint=dim(k===1?0x6b5d4e:0xaca283,.61+.59*r())
      m.poly(corner(.0,.93,.11),corner(2.17,1.21,.35),corner(3.82,.83,.18),null,tint)
    }
  }
}

function northBank(line,seat,tile,clumps){
  const r=rng(770073),free=meadowPerTile*8-tile.grass.length
  // Restrict this low meadow to the open lakeside turnout. The
  // last 60 m had only the terrain wash between the two verges.
  for(let i=0;i<5400&&clumps.length+8<=free;i++){
    const q=line.at(line.length-1.7-86*r())
    const edge=besideLane(q,4.02+5.26*r()**1.42)
    const off=edge.x-route(edge.s).x
    if(off<4.12)continue
    const p=seat(edge.s,off)
    const cover=noise(p.x*.452,.376*(edge.s-line.from))
    if(cover<r()*.68||p.y<3)continue
    const h=(.067+r()**2*.184)*(.66+cover*.736)
    const w=.058+.95*h+.174*r()
    clumps.push(p.x,p.y-.096*h,tile.base-edge.s,w,h,8+i%4,r(),1.15+cover)
  }
}

export function forkGrove(m,line,seat,tile,clumps){
  if(m.compact)return
  if(m.owns(line.to))northBank(line,seat,tile,clumps)
  if(!m.owns(line.from))return
  looseStone(m,line,seat)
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
  ])arch(m,ground(u,x,spur),x,k,seed,spur)
  for(const [d,x,h,seed=d*41] of [[57,-10,5.8],[43,-8,4.2],[68,6.29,3.52,2832],[77,11.7,4.2,3160],
    [89,10,10.8,3651],[105,7.9,7.8],[111,-8,9.5],
    [61,-8.3,4.8],[72,-8.8,4],[89,-9,5.45],[98,-8,5.1],[72,7.5,4.9],
    [57,5.49,.937,3162],[64,7.81,1.66,3165]]){
    coppice(m,ground(d,x),seed,h)
  }
  // Collapse small scree around a few parent rocks rather than
  // lining the shoulder with a continuous ring of equal clusters.
  for(const [d,x,high,count,extent] of [[34.4,-5.84,.92,7,.62],[40.3,-6.1,1.32,15,.83],
    [47.8,-6.15,1.78,21,1.21],[60,-6.5,.83,9,.88]]){
    for(let i=0;i<count;i++){
      const a=i*2.4+d,spread=i?extent*(.9+1.12*r()):0
      const h=high*(i===0?1:i<4?.44+.24*r():.16+.2*r())
      const root=ground(d+sin(a)*spread*1.3,Math.min(-4.47-h*.86,x+cos(a)*spread))
      // Glacial erratics. The bedded limestone stacks belong to the sea.
      const shape=i===0&&d===40.3?6:i===0&&d===47.8?5:4+(i+Math.floor(d))%4
      tile.blocks.push(shape,root.x,root.h-(i>3?.43:.3)*h,tile.base-root.s,
        h*(1.23+.65*r()),h,1.42*h,r()*6.28,.22*r(),.33+.17*r())
    }
  }
  const ferns=[[34.6,-4.77,.9],[38,-4.79,.69],[43.3,-5.52,.88],[48,-5.3,.71]]
  for(const [d,x,k] of ferns)fern(m,ground(d,x),r,k)
  const edge=rng(14531)
  for(const [d,x,k] of [[36.92,-4.78,.54],[37.45,-5.13,.64],[44,-4.81,.63]]){
    fern(m,ground(d,x),edge,k)
  }
  const free=meadowPerTile*8-tile.grass.length
  // The first few metres of the island are sealed. As the roads
  // separate, short grass grows into the space behind the white vee.
  for(let i=0;i<63&&clumps.length+8<=free;i++){
    const d=47.66+4.76*edge(),t=(d-47.66)/4.76
    const width=.21+.834*t,h=.044+.118*t*edge()
    const p=ground(d,4.011+edge()*width)
    clumps.push(p.x,p.h-.11*h,tile.base-p.s,.06+1.07*h,h,8+i%4,edge(),1.4+.68*edge())
  }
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
    const x=(bank?-1:1)*((bank?4.26:3.96+apronWidth(u))+(bank?5.66:near?4.86:9.17)*r()**1.36)
    const fringe=bank&&i%11===1
    let p
    if(fringe){
      const [d,root]=ferns[i%4]
      const radial=.47+.364*sin(i*.734)
      p=ground(d+radial*cos(i),Math.min(-4.01,root+radial*sin(i)))
    }else if(bank)p=ground(u,x)
    else{
      const q=line.at(u)
      const s=q.s+x*sin(q.yaw)
      const root=seat(s,q.x+x*cos(q.yaw)-route(s).x)
      p={x:root.x,h:root.y,s,yaw:q.yaw}
    }
    const cover=noise(.59*p.x,.43*(p.s-line.from))
    if(cover<r()*.64)continue
    const height=r(),span=r()
    const cut=grassStature(u,x,cover)
    const h=(.076+height*height*.136)*(.59+cover*.89)*(fringe?.76:cut)
    const w=Math.min(.679,.069+1.25*h+.228*span)*(.61+.61*span)
    clumps.push(p.x,p.h-.106*h,tile.base-p.s,w,h,8+i%4,r(),1.09+cover+span*.235)
    if(x>4.28&&i%13===0&&cover>.51){
      m.origin(p)
      const col=i%5?0xfff9ed:0xf4c755
      // Patches in deeper soil support several heads on staggered stems.
      const stems=1+Math.min(4,Math.floor(3.2*(cover-.51)+3.41*r()))
      for(let k=0;k<stems;k++){
        const a=r()*6.28,t=(.106+.257*r()**1.47)*cut,span=(.025+.036*r()**1.75)*cut
        const core=step([0,0,0],a,t*.35,t)
        const x=step(core,a+.5*PI,.006,0)
        m.face([0,-.03,0],core,x,null,0x809441)
        spray(m,7,...core.slice(0,3),span,span,a,1.16+.48*r(),r()-.5,col,.83)
      }
    }
  }
}
