import {rng} from '../route.js'
import {spray} from './boughs.js'
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

import {leaders,roots} from './plane-curves.js'

// Opposite trees at a given station need independent silhouettes.
export const planeSeed=(u,off)=>Math.round(u*661)+(off<0?523:0)

const {cos,sin,PI,hypot,max,min}=Math
const tau=2*PI
export const promenadeTrees=[396,421,452,492,505.5,541,570,592,605,627,650,685,724,743,755]
export const setback=u=>u===505.5?7.55:7.865+.353*sin(u*1.278)
// Additional pollards, in metres from the harbour road centreline.
export const gardenPlanes=[
  [472,setback(472)-1.5],[484,setback(484)-1.4],
  [764,6.2],[774,5.18],[784,5.91],[796,5.86],[807,5.82],
  [764,-6.4],[776,-6.0]
]
const point=([x,y,z],a,d,h,r)=>[x+cos(a)*d,y+h,z+sin(a)*d,r]

// Run one continuous fluted skin over each fork, swelling at the cut
// and flaring into the older wood. Measure V along the branch, so a
// nearly horizontal arm still gets the full bark relief.
export function bark(m,centres,n,col,seed){
  let length=0,ux=1,uy=0,uz=0,vx,vy,vz
  const phase=sin(seed*2.93)
  const steps=centres.length-1
  const width=centres[1][3]*tau
  m.grid(steps,n,P.bark,(i,j)=>{
    const base=centres[i]
    if(!j){
      const a=centres[max(0,i-1)],b=centres[min(i+1,steps)]
      let x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]
      const k=hypot(x,y,z)
      x/=k;y/=k;z/=k
      if(Math.abs(x*ux+y*uy+z*uz)>.965){ux=0;uy=+(Math.abs(y)<.65);uz=1-uy}
      vx=y*uz-z*uy;vy=z*ux-x*uz;vz=x*uy-y*ux
      const f=hypot(vx,vy,vz)
      vx/=f;vy/=f;vz/=f
      ux=vy*z-vz*y;uy=vz*x-vx*z;uz=vx*y-vy*x
      length+=hypot(base[0]-a[0],base[1]-a[1],base[2]-a[2])
    }
    const a=j*tau/n
    const scallop=sin(a*5+.476*length+phase)+.561*cos(a*3-length*1.34)
    const w=base[3]*(1+scallop*(.068+.075*max(0,1-base[1]*1.91)))
    const c=cos(a)*w,s=sin(a)*w
    const rgb=dim(col,(base[4]??1)*(.923+.057*scallop+.079*cos(a*3+length)))
    return [m.coords(base[0]+c*ux+s*vx,base[1]+c*uy+s*vy,base[2]+c*uz+s*vz),
      phase+.49*width*j/n,.48*length+phase,rgb]
  })
}

// A rosette of new growth sprouts from each old pollarding cut.
// Strong leaders grow up through the centre. Outward shoots hang
// lower, letting distinct lobes of sunlit leaves break the silhouette.
const along=(a,b,t)=>a.slice(0,3).map((v,i)=>v+(b[i]-v)*t)
function rosette(m,r,arc,a,size,leaf,wood,habit,summer,off,bends,open){
  const cut=arc[6],forks=[]
  const count=7+Math.floor(4*r())
  for(let i=0;i<count;i++){
    const b=a+2.39996*i+r()*.433
    const level=(i+r())/count
    const radius=(1.67+.87*r())*(1-.78*level)*size
    const distance=radius*(1.08-.46*habit)
    // Allow generous overarching road-side canopy while preserving >3.15 m carriageway clearance.
    const reach=cut[0]+cos(b)*distance
    const clearance=max(0,min(1,(5.9-Math.abs(off+reach))/1.82))
    const rise=(.34+level*(1.62+.82*r())-.44*summer*(1-level))*size+clearance*1.02
    const bend=point(cut,b+.153,distance*.457,rise*.56+.20*size,.044*size)
    const tip=point(cut,b,distance,rise,.009)
    // Epicormic shoots break at intervals along old wood. Let a
    // few young leaders fork again, part way to the outer crown.
    const fork=i>3&&i%3!==0
    const f=.18+.66*((i*.618+.1)%1)
    const sucker=summer&&i===3&&arc[2][1]>3.26
    const parent=fork?forks[i-4]:sucker?[arc[2],arc[3]]:i%3===0?[arc[4],arc[5]]:[arc[5],cut]
    const start=along(parent[0],parent[1],f)
    if(fork)for(let k=0;k<3;k++)bend[k]+=(start[k]-cut[k])*.46
    if(sucker)for(let k=0;k<3;k++){
      bend[k]+=(start[k]-cut[k])*.84
      tip[k]+=(start[k]-cut[k])*.59
    }
    const base=[...start,(fork?.036:.063)*size]
    if(Math.abs(off+bend[0])<5.3)bend[1]=max(bend[1],3.22)
    if(Math.abs(off+tip[0])<5.3)tip[1]=max(tip[1],3.30)
    if(fork)bend[3]*=.70
    forks.push([base,bend])
    if(!fork&&bends)bends.push(bend)
    m.pipe([base,bend,tip],.03,wood,5,P.bark)
    // A spray's base really joins a twig, including on the underside.
    // Older leaders carry alternating vigorous and spindly growth.
    // Retain long bare twigs between clusters to admit flecks of sun.
    const scale=open?(i%3?.824:1.07):summer&&count===10?(i%3?.45:.93):1
    const n=9+(i%4)
    for(let j=0;j<n;j++){
      const theta=b+j*2.39996+r()*.263
      const t=(j+r())/n
      const stem=t<.31?along(base,bend,.53+1.5*t):along(bend,tip,(t-.31)/.69)
      const len=(.53+r()*.57)*size
      const outer=point(stem,theta,len*(.178+.355*r()),len*(t-.432)*.427,.006)
      if(Math.abs(off+outer[0])<5.3)outer[1]=max(outer[1],3.26)
      const shade=.468+.345*level+.192*t+.205*r()
      if(j%2===0)m.pipe([[...stem.slice(0,3),.017],outer],.01,0x887258,3,P.bark)
      const slope=max(3.38+clearance*.92-stem[1],.088+1.84*t-.78*summer*(1-level))
      const x=j%2===0?outer:stem
      const spread=len*(.74+.38*r()),tilt=slope+.439*(r()-.5)
      const lift=tilt>=0?max(.249,tilt):min(-.28,tilt)
      spray(m,(j+i)%2,...x.slice(0,3),spread*scale,len*scale,
        PI*.5-theta,lift,r()*1.327-.654,dim(leaf,shade),.586,scale*len*(j%2?.351:-.41))
    }
    // Feather the underside over the open water, well above head level.
    if(summer&&i<3&&tip[1]>3.56+1.44*clearance){
      for(let j=0;j<4;j++)spray(m,j%2,...along(bend,tip,.75+.25*(j+.5)/4),
        (open?.663:.72)*min(size,1.06),(.60+.37*r())*min(size,1.10)*(open?.93:1),
        PI*.5-b+r()*1.45-.735,-.561-.73*r(),r()-.5,dim(leaf,.689+.296*r()),.64)
    }
  }
}

function foot(m,w,seed){
  // Socket of fine gravel and an iron ring flush with the granite.
  // A small amount of ground cover softens the root-to-paving seam.
  m.box(0,.002,0,1.774,.061,1.774,0x7b6144,P.wall,1.54)
  for(const d of [-1,1]){
    m.box(d*.857,.022,0,.098,.041,1.807,0x756c59,P.setts,.72)
    m.box(0,.022,d*.857,1.617,.041,.098,0x918771,P.setts,.72)
  }
  const r=rng(seed+77)
  for(let i=0;i<38;i++){
    const a=i*2.39996,d=w+.062+r()*.287
    const x=d*cos(a),z=d*sin(a)
    spray(m,i%3===0?2:1,x,.026,z,.148+.324*r(),.087+.257*r(),a,1.061+r(),r()-.5,0xb7aba3,.58)
  }
}

// Where the walk tapers, small masonry projections carry the plane
// roots beyond the parapet. The foot of the wall reaches below water.
export function treePier(m,off,h){
  const inner=4.43-off,outer=1.19,span=outer-inner,centre=(outer+inner)/2
  const depth=h-3.55
  m.box(centre,-depth*.5-.12,0,span,depth,2.47,0x99886c,P.wall,2.32,.66,'ut')
  m.box(centre,-.147,0,span+.12,.22,2.64,0xb1a081,P.wall,2.36,.78,'u')
  m.box(centre,-.081,0,span+.08,.165,2.57,0xc7b89e,P.paving,1.82,.78,'u')
  m.box(centre,-depth+.42,0,span+.094,1.32,2.54,0x6e6c5c,P.tidal,1.79,.73,'u')
}

// Regrowth from the upper side of a street-facing cut. The crown
// reaches toward the open sky above the seal. Leave holes between
// laterals, allowing points of direct sun to reach the pavement.
function overhang(m,cut,side,seed,tint,spread,scale,goal){
  const r=rng(seed),climb=.84+r()*.84
  const ax=side<0?1:-1
  const [x,y,z]=cut
  const length=(1.59+r()*1.41)*spread
  const bend=(r()-.5)*1.37
  const end=goal?[...goal,.024]:[x+ax*length,y+climb,z+bend,.024]
  const mid=[x+(end[0]-x)*.39,y+.27*(end[1]-y),z+(end[2]-z)*.31+(r()-.5)*.44,.068]
  m.pipe([[x,y,z,.093],mid,end],.047,0x85745a,6,P.bark)
  for(let j=0;j<7;j++){
    const origin=j<3?along(cut,mid,.51+.233*j):along(mid,end,.34+(j-3)*.214)
    const a=(j%2?.94:-.94)+.49*(r()-.5)+(ax<0?PI:0)
    const dist=(.56+r()*1.09)*spread
    const tip=point(origin,a,dist,(r()-.28)*1.07,.011)
    tip[1]=max(4.2,tip[1])
    m.pipe([[...origin.slice(0,3),.034],tip],.023,0x716447,4,P.bark)
    for(let i=0;i<10;i++){
      const phase=i*2.39996+r()*.4
      const w=(.52+r()*.38)*spread,h=(.56+r()*.51)*spread
      const lift=(r()-.25)*1.57
      // More growth in the crooks of a broad inner scaffold.
      // Move the first sprays back onto the lateral, leaving a few
      // long outer twigs. Keep the same number of leaf silhouettes.
      const inner=goal&&j%2===0
      const root=inner?.084:.36,size=inner?1:scale
      const node=along(origin,tip,root+(1-root)*(i+.5)/10)
      spray(m,i%2,...node,w*size,h*size,phase,lift,r()*.78-.39,dim(tint,.62+.37*r()),.71,h*size*(r()-.5)*.57)
    }
  }
}

// Long branches across the gaps at the two ends of the quay. Each
// goal is a local XYZ position reached from the nearest high fork.
const extension=new Map([
  [planeSeed(472,1),[[-2.48,4.92,2.87,1.31],[1.49,4.22,-2.05,1.34],[-3.85,5.83,-2.04,1.12]]],
  [planeSeed(484,1),[[-1.52,4.81,-2.72,1.46],[-2.91,5.76,-3.11,.93],[-4.05,5.47,4.23,1.02],[-5.31,5.62,1.38,1.38],[-4.96,6.18,-2.14,1.22]]],
  [planeSeed(492,1),[[-4.67,5.45,.89,1.27],[-2.16,4.4,3.56,1.34],[-5.84,6.07,-1.78,1.42]]],
  [planeSeed(505.5,1),[[-5.1,5.55,2.35,1.26],[-3.73,5.37,-3.26,1.11]]],
  [planeSeed(755,1),[[-6.37,5.96,-3.56]]],
  [planeSeed(764,1),[[-4.54,5.83,2.19]]],
  [planeSeed(774,1),[[-3.42,5.63,4.17,.76]]]
])

function lateral(m,bends,goal,seed,leaf){
  const r=rng(seed+972),[x,y,z,vigour=1]=goal
  const distance=p=>hypot(x-p[0],y-p[1],z-p[2])
  const high=bends.filter(p=>p[1]>=3.8)
  if(!high.length)return
  const start=high.reduce((a,b)=>distance(a)<distance(b)?a:b)
  const a=Math.atan2(z-start[2],x-start[0])
  const mid=point(along(start,goal,.45),a+PI*.5,.173,.184,.039)
  const end=[x,y,z,.021]
  const wood=0x79664b
  m.pipe([[...start.slice(0,3),.051],mid,end],.036,wood,6,P.bark)
  for(let i=0;i<5;i++){
    const origin=i<3?along(mid,end,(i+.5)/3):end
    const angle=a+(i%2?1:-1)*(.72+r()*.86)
    const tip=point(origin,angle,.55+.63*r(),(r()-.13)*.86,.007)
    m.pipe([[...origin.slice(0,3),.023],tip],.019,wood,4,P.bark)
    for(let j=0;j<6;j++){
      const t=(j+.75)/6
      // The last thinning cut left shorter tips on the outer side of this fork.
      const len=(.53+.41*r())*vigour
      const yaw=.5*PI-angle+j*2.4+.25*r()
      spray(m,(i+j)%2,...along(origin,tip,t),len*(.86+.23*r()),len,
        yaw,(r()-.4)*1.48,r()-.5,dim(leaf,.513+.253*t+.164*r()),.67,len*.54*(r()-.5))
    }
  }
}

// Old plane trees beside the lake. Alternate cuts and ages across the
// row, with the sunny, lake-facing arms free to grow furthest.
export function platanus(m,p,seed,off=7.8){
  // Survey stations include half-metres. Resolve all grade and
  // palette indices from the same integer before choosing a leader.
  seed=Math.round(seed)
  m.origin(p)
  const r=rng(seed)
  const habit=r(),summer=+(habit<.782)
  const k=(1.18-.263*habit)*(.904+.258*r())
  const villa=seed===planeSeed(764,-1)||seed===planeSeed(776,-1)
  const bank=seed===planeSeed(764,1)||seed===planeSeed(774,1)
  const h=1.854+.813*r()+(villa?1.852:bank?.741:0),a=tau*r(),lean=(r()-.5)*.619
  const w=(.247+r()*.082)*k*(villa?.858:bank?1.132:1)
  const tone=seed%4
  const skin=[0x928c73,0x92886d,0x786e5c,0x847c68][tone]
  const leaf=[0x88a074,0x7c9468,0x90a476,0x829a6e][tone]
  foot(m,w*1.253,seed)
  // Root flares use the measured profiles of Tevy's four buttresses.
  // Stagger their azimuth with the trunk. The last rings sink into the bed.
  const rootSpan=min(1.04,w*3.36)
  for(const root of roots)bark(m,root.slice(0,8).map(([x,y,z,q],j)=>{
    const span=rootSpan*(j===0?.34:j===1?.68:1)
    return [span*(x*cos(a)-z*sin(a)),w*2.65*y+.067-(j===7?.143:0),
      span*(x*sin(a)+z*cos(a)),w*q*(j===0?.89:j===7?.55:1.74),.77]
  }),6,skin,a)
  const head=[lean,h,.183]
  const shaft=[[-.08,w*1.57,.523],[.093,1.36*w,.637],[.26,w*1.14,.79],[.73,w*1.035,.939],
    [1.29,w,.993],[h-.54,w*1.036,.962],[h-.22,w*1.12,.894],[h,w*1.21,.873],[h+.128,w*1.09,.836],[h+.248,.011,.736]]
  bark(m,shaft.map(([y,r,light])=>{
    const t=y/h
    return [lean*t+.053*sin(6*t+a),y,.183*t*t+.058*sin(t*5),r,light]
  }),15,skin,a)
  const goals=extension.get(seed),bends=goals?[]:null
  const arms=4+Math.floor(r()*2)
  for(let i=0;i<arms;i++){
    const b=a+tau*(i+(r()-.5)*.24)/arms
    const lake=cos(b)
    const roadSide=max(0,off<0?lake:-lake)
    const l=k*(1.68+.85*r()+.24*Math.abs(lake)+.32*roadSide)
    const up=(1.22+1.16*r()+.58*roadSide)*k
    const thick=w*(.663+.147*r())
    const tilt=(r()-.5)*.094
    // Retain the pollard's low fork. Vary the ascent of each leader,
    // giving it a measured centreline, taper and lateral bow.
    const leader=leaders[(seed+7*i)%leaders.length]
    const lift=(i===0?.22:i===2?-.11:0)+tilt
    const length=l*(i===0?.82:i===1?1.15:.97)*(villa&&lake<.1?.611:1)
    const arc=leader.map(([x,y,z,r])=>[
      head[0]+length*(cos(b)*x-sin(b)*z),head[1]-.10+lift+(up-.07+lift)*y,
      head[2]+length*(sin(b)*x+cos(b)*z),thick*(r*.72+.35)
    ])
    // Retain two swollen end rings at the old cut, before new shoots.
    const cut=arc[6]
    cut[3]=thick*.83
    arc.push([cut[0]+cos(b)*.045,cut[1]+.105,cut[2]+sin(b)*.045,thick*.64],
      [cut[0]+cos(b)*.058,cut[1]+.147,cut[2]+sin(b)*.058,.011])
    bark(m,arc,10,skin,b)
    // Two of the older pollards grow in the open gap by the café.
    // Let them retain fuller leaders between the two stone buildings.
    const square=seed===planeSeed(472,1)||seed===planeSeed(484,1)||seed===planeSeed(492,1)
    const byLanding=seed===planeSeed(484,1)
    const overStreet=byLanding&&cut[0]<-1.37&&cut[2]>-2.93
    const size=k*(.864+r()*.36)*(overStreet?.79:square?1.29:.881+.142*summer)
    const inner=roadSide>.55&&Math.abs(off)<7.25&&cut[1]>3.56
    const open=inner&&seed===planeSeed(774,1)
    rosette(m,r,arc,b,size,leaf,0x766752,habit,summer,off,bends,open)
    if(inner){
      const short=overStreet||seed===planeSeed(764,1)||seed===planeSeed(774,1)
      const bend=open&&cut[2]<0?[-4.40,5.45,-1.02]:null
      overhang(m,cut,off,seed+597*i,leaf,open?.869:short?.726:1,open?.91:1,bend)
    }
    // Old saw cuts leave sideways knuckles, some with fresh suckers.
    const h=arc[3+(i%3)]
    const bump=point(h,b+1.69,.162,.064,thick*.582)
    const end=point(bump,b+1.72,.065,.095,thick*.418)
    bark(m,[[...h.slice(0,3),thick*.5],bump,end,[end[0],end[1]+.039,end[2],.004,.56]],7,skin,a)
    if(summer){
      const twig=point(end,b+1.481,.258,.633,.012)
      m.pipe([[...end.slice(0,3),.044],twig],.016,0x6c5e4a,4,P.bark)
      for(let j=0;j<11;j++){
        const q=j*2.4
        spray(m,j%2,...along(end,twig,.32+.68*(j+.5)/11),.72+.292*r(),.744+.28*r(),q,1.57*r()-.273,.84*r()-.469,
          dim(leaf,.619+.306*r()),.63)
      }
    }
  }
  if(goals)goals.forEach((goal,j)=>lateral(m,bends,goal,seed+2731*j,leaf))
}
