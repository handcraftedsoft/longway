import {rng} from '../route.js'
import {spray} from './boughs.js'
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

const {cos,sin,PI,hypot,max,min}=Math
const tau=2*PI
export const promenadeTrees=[396,421,442,492,518,541,570,592,605,627,650,685,724,743,755]
export const setback=u=>7.865+.353*sin(u*1.278)
const point=([x,y,z],a,d,h,r)=>[x+cos(a)*d,y+h,z+sin(a)*d,r]

// Run one continuous fluted skin over each fork, swelling at the cut
// and flaring into the older wood. Measure V along the branch, so a
// nearly horizontal arm still gets the full bark relief.
function bark(m,centres,n,col,seed){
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
function rosette(m,r,cut,a,size,leaf,wood,habit,summer){
  const count=7+Math.floor(4*r())
  for(let i=0;i<count;i++){
    const b=a+2.39996*i+r()*.433
    const level=(i+r())/count
    const radius=(1.48+.78*r())*(1-.78*level)*size
    const distance=radius*(1.08-.46*habit)
    // Allow generous overarching road-side canopy while preserving >3.15 m carriageway clearance.
    const reach=cut[0]+cos(b)*distance
    const clearance=max(0,min(1,(-reach-1.50)/1.40))
    const rise=(.34+level*(1.62+.82*r())-.44*summer*(1-level))*size+clearance*1.02
    const bend=point(cut,b+.153,distance*.457,rise*.56+.20*size,.044*size)
    const tip=point(cut,b,distance,rise,.009)
    const base=point(cut,b,.053,.034,.064*size)
    if(bend[0]<3.53)bend[1]=max(bend[1],3.22)
    if(tip[0]<3.53)tip[1]=max(tip[1],3.30)
    m.pipe([base,bend,tip],.03,wood,5,P.bark)
    // A spray's base really joins a twig, including on the underside.
    const n=12+(i%3)
    for(let j=0;j<n;j++){
      const theta=b+j*2.39996+r()*.263
      const t=(j+r())/n
      const stem=t<.41?bend:tip
      const len=(.76+r()*.86)*size
      const outer=point(stem,theta,len*(.101+.274*r()),len*(t-.432)*.427,.006)
      if(outer[0]<3.53)outer[1]=max(outer[1],3.26)
      const shade=.512+.318*level+.177*t+.271*r()
      if(j%3===0)m.pipe([[...stem.slice(0,3),.017],outer],.01,0x887258,3,P.bark)
      const slope=max(3.38+clearance*.92-stem[1],.088+1.84*t-.78*summer*(1-level))
      const x=j%3===0?outer:stem
      const spread=len*(.78+.34*r()),tilt=slope+.439*(r()-.5)
      const lift=tilt>=0?max(.247,tilt):min(-.26,tilt)
      spray(m,(j+i)%2,...x.slice(0,3),spread,len,
        PI*.5-theta,lift,r()*1.327-.654,dim(leaf,shade),.586,len*(j%2?.351:-.41))
    }
    // Feather the underside over the open water, well above head level.
    if(summer&&i<3&&tip[1]>3.43+clearance){
      for(let j=0;j<4;j++)spray(m,j%2,...tip.slice(0,3),.862*size,(.628+.636*r())*size,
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

// Old plane trees beside the lake. Alternate cuts and ages across the
// row, with the sunny, lake-facing arms free to grow furthest.
export function platanus(m,p,seed){
  m.origin(p)
  const r=rng(seed)
  const habit=r(),summer=+(habit<.782)
  const k=(1.18-.263*habit)*(.904+.258*r())
  const h=1.854+.813*r(),a=tau*r(),lean=(r()-.5)*.619
  const w=(.203+r()*.102)*k
  const tone=seed%4
  const skin=[0x8c7f6c,0x968976,0x807462,0x8f826e][tone]
  const leaf=[0x88a074,0x7c9468,0x90a476,0x829a6e][tone]
  foot(m,w*1.253,seed)
  const head=[lean,h,.183]
  const shaft=[[-.08,w*2.13,.523],[.093,1.71*w,.637],[.26,w*1.374,.79],[.73,w*1.035,.939],
    [1.29,w,.993],[h-.423,w*1.036,.962],[h-.198,w*1.29,.894],[h,w*1.515,.873],[h+.128,w*1.15,.836],[h+.248,.011,.736]]
  bark(m,shaft.map(([y,r,light])=>{
    const t=y/h
    return [lean*t+.053*sin(6*t+a),y,.183*t*t+.058*sin(t*5),r,light]
  }),15,skin,a)
  const arms=4+Math.floor(r()*2)
  for(let i=0;i<arms;i++){
    const b=a+tau*(i+(r()-.5)*.24)/arms
    const lake=cos(b)
    const roadSide=max(0,-lake)
    const l=k*(1.68+.85*r()+.24*Math.abs(lake)+.32*roadSide)
    const up=(1.22+1.16*r()+.58*roadSide)*k
    const thick=w*(.663+.147*r()),bend=.312*(2*r()-1)
    const c=(t,f,s,q=0)=>point(head,b+q,l*t,up*f,thick*s)
    const arc=[c(.012,-.106,1.19),c(.145,.078,1.227,-bend),c(.304,.239,1.018,-bend),
      c(.495,.388,.883,-bend*.168),c(.633,.494,.943,bend*.38),c(.784,.54,.814,bend*.526),
      c(.908,.694,.741,bend*.365),c(.931,.819,.692,bend*.24),c(.978,.935,.954),
      c(1,1,1.172),c(1.021,1.058,.883),c(1.022,1.127,.036)]
    bark(m,arc,9,skin,b)
    const cut=arc[9]
    const size=k*(.864+r()*.36)*(.881+.142*summer)
    rosette(m,r,cut,b,size,leaf,0x766752,habit,summer)
    // Old saw cuts leave sideways knuckles, some with fresh suckers.
    const h=arc[3+(i%3)]
    const bump=point(h,b+1.69,.162,.064,thick*.582)
    const end=point(bump,b+1.72,.065,.095,thick*.418)
    bark(m,[h,bump,end,[end[0],end[1]+.039,end[2],.004,.56]],7,skin,a)
    if(summer){
      const twig=point(end,b+1.481,.258,.633,.012)
      m.pipe([[...end.slice(0,3),.044],twig],.016,0x6c5e4a,4,P.bark)
      for(let j=0;j<11;j++){
        const q=j*2.4
        spray(m,j%2,...twig.slice(0,3),.72+.292*r(),.744+.28*r(),q,1.57*r()-.273,.84*r()-.469,
          dim(leaf,.619+.306*r()),.63)
      }
    }
  }
}
