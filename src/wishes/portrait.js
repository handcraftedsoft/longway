import {Sculpt} from './sculpt.js'
import {tint} from '../encounters/shape.js'
import {smooth,rng} from '../math.js'
import {ringlets} from './curls.js'

const {abs,cos,sin,PI,sqrt,exp,min}=Math
const skin=0xffc696,blush=0xf37968,lip=0xd87562
const gaussian=(x,y)=>exp(-x*x-y*y)

// Horizontal sections in millimetres, from chin to crown. Each records
// height, half breadth and the two ends of the midsagittal section.
const sections=[
  [-86,.1,-49,-48],[-84,16,-61,-35],[-80,28,-69,-15],[-74,42,-74,9],
  [-65,53,-76,34],[-50,65,-78,54],[-34,72,-79,74],[-18,75,-80,85],
  [-4,76,-80,90],[13,78,-83,94],[35,78,-82,95],[58,73,-74,88],
  [75,63,-61,77],[89,46,-41,58],[98,26,-19,37],[102,.1,8,9]
]
function section(t,i){
  const j=min(sections.length-2,Math.floor(t)),v=t-j
  const a=sections[Math.max(j-1,0)][i],b=sections[j][i],c=sections[j+1][i],d=sections[min(j+2,sections.length-1)][i]
  return b+.5*v*(c-a+v*(2*a-5*b+4*c-d+v*(3*(b-c)+d-a)))
}
// The eyes, brows and lips follow the same curvature as the skin. A
// small amount of cheek fullness continues round under each lower lid.
function features(x,y){
  const u=abs(x)
  const eye=gaussian((u-31)/17,(y+6)/11)
  const cheek=gaussian((u-42)/21,(y+31)/18)
  const tip=gaussian(x/9.5,(y+26)/8)
  const nose=7.2*gaussian(x/9.2,(y+14)/20)+9.6*tip+5.4*gaussian((u-8.6)/5,(y+29)/5)
  const mouth=3*gaussian(x/23,(y+50)/13)+2.1*gaussian(x/19,(y+73)/9)
  return 3.4*eye-1.7*gaussian((u-28)/19,(y-8)/7)-6.4*cheek-nose-mouth
}
const curve=c=>c*(1+.23*(1-c*c))
function depth(x,y){
  let a=0,b=sections.length-1
  for(let i=0;i<12;i++){
    const p=(a+b)*.5
    if(section(p,0)<y)a=p
    else b=p
  }
  const t=(a+b)*.5,front=section(t,2),rear=section(t,3)
  const c=sqrt(Math.max(0,1-(x/section(t,1))**2))
  return .5*(rear+front-(rear-front)*curve(c))+features(x,y)
}
const line=(shape,points,hue,n=7)=>shape.tube(points.map(([x,y,r,z=0])=>
  [x*.001,y*.001,(depth(x,y)-z)*.001,r*.001]),hue,n,3)

function complexion(face){
  face.patch(100,90,true,(u,v)=>{
    const t=v*(sections.length-1),angle=2*PI*u
    const y=section(t,0),x=-sin(angle)*section(t,1),front=section(t,2),back=section(t,3)
    const c=cos(angle),weight=smooth(0,.5,c)
    const z=.5*(front+back-(back-front)*(c<0?c:curve(c)))+weight*features(x,y)
    const cheek=gaussian((abs(x)-42)/21,(y+29)/16)
    const colour=tint(skin,blush,weight*(.61*cheek+.37*gaussian(x/12,(y+29)/10)+.23*gaussian(x/26,(y+54)/12)))
    const shadow=1-.28*gaussian((abs(x)-32)/20,(y+3)/10)-.29*gaussian(x/14,(y+33)/4)
      -.13*gaussian(x/19,(y+65)/4)-.23*smooth(28,57,y)-.3*smooth(-71,-90,y)
    return [x*.001,y*.001,z*.001,colour,shadow]
  })
  const random=rng(152)
  for(const s of [-1,1]){
    // A little fold around the nostril, peach-coloured ears and freckles.
    line(face,[[s*4,-30.8,.26],[s*6,-30.5,.86],[s*8,-30.2,.9],[s*9.8,-30.6,.17]],0x9d5040)
    face.oval([s*.073,-.016,.003],[.011,.019,.012],0xf9ae86,[.24,0,s*.15])
    face.oval([s*.0805,-.015,.001],[.0046,.012,.0074],0xca6c59,[.17,0,s*.12])
    face.tube([[s*.081,-.024,-.001,.002],[s*.085,-.015,-.004,.0023],
      [s*.083,-.01,.001,.0017],[s*.082,-.013,.003,.001]],skin)
    for(let j=0;j<17;j++){
      const x=s*(14+random()*38),y=-19-random()*12,r=(.32+random()*.48)*.001
      face.oval([x*.001,y*.001,(depth(x,y)-.09)*.001],[r,r*.83,r*.58],tint(skin,0xa3472d,.49+random()*.41),null,6,4)
    }
  }
}

function smile(face){
  // Lay three curved surfaces across the mouth. The central teeth peek
  // out under the cupid's bow and disappear before the dimple on each side.
  function strip(span,top,bottom,hue,out){
    face.patch(36,5,false,(u,v)=>{
      const w=(2*u-1)*span,x=21.5*w,y=bottom(w)+(top(w)-bottom(w))*v
      return [x*.001,y*.001,(depth(x,y)-out-.47*sin(PI*v))*.001,hue]
    },true)
  }
  const upper=t=>-48+3.65*t*t-.56*cos(8*t)*(1-t*t)
  const lower=t=>-58.4+14.05*t*t
  strip(1,upper,lower,0x672a2a,.65)
  strip(.78,t=>upper(t)+.2,t=>-52.4+9.1*t*t,0xfff3de,1.28)
  strip(.61,t=>-55.3+5.7*t*t,lower,0xdf756a,1.22)
  strip(1,t=>upper(t)+2.25*(1-t*t),upper,lip,1.66)
  strip(1,lower,t=>lower(t)-3*(1-t*t),0xf68a75,1.65)
  for(const s of [-1,1])line(face,[[19*s,-46,.28],[21*s,-44.2,.87],[23*s,-44,.25]],0xb55343,6)
}

function eyes(face){
  const eye=new Sculpt(),closed=new Sculpt()
  for(const s of [-1,1]){
    // An almond cut into a curved socket. Paint a radial iris directly
    // on the cornea so the far eye stays round in three-quarter profile.
    const centre=31*s
    function point(f,g){
      const x=centre+s*16*f
      const y=(g<0?6.6:9.6)*g*(1-f*f)**.77-.4*f
      const bulge=(1-f*f)*(1-g*g)
      const z=depth(x,y-6)-1.25-4*bulge
      return [x*.001,y*.001,z*.001]
    }
    eye.patch(42,26,false,(u,v)=>{
      const f=u*2-1,g=v*2-1,p=point(f,g)
      const x=p[0]*1000-centre+s*1.55,y=p[1]*1000-1.8
      const r=Math.hypot(x,y),streaks=sin(34*Math.atan2(y,x)+.73*r)
      const iris=tint(0x214444,0x77afa6,.34+.18*streaks-.051*y)
      const hue=r>8.6?0xfff6e8:r>7.44?0x1e3033:r>5.2?iris:0x101317
      return [...p,hue,.65+.35*smooth(1,.12,g)]
    },s>0)
    for(const [dx,h,r] of [[-3.1,4.2,.0021],[2.1,-1,.00083]]){
      const p=point((dx*s-1.55)/16,h/(h<0?6.4:9.4))
      eye.oval([p[0],p[1],p[2]-.00046],[r,r,r*.53],0xfffaff,null,9,6)
    }
    for(const top of [-1,1]){
      const rim=[]
      for(let j=0;j<=16;j++){
        const f=j/8-1,p=point(f,top)
        rim.push([p[0],p[1],p[2]-.00024,(.55+.53*(1-f*f))*(top>0?.00118:.00066)])
      }
      eye.tube(rim,top>0?0x4c261c:0xac684c,6,1)
    }
    for(const f of [.65,.8,.92]){
      const [x,y,z]=point(f,1)
      eye.tube([[x,y,z,.00062],[x+s*.002,y+.0007,z-.001,.00042],[x+s*.0034,y+.0023,z-.0026,.00006]],0x492317,5)
    }
    line(face,[[s*15,10,.46],[s*20,12.4,1.38],[s*31,14.8,1.7],
      [s*40,14.3,1.22],[s*48,11,.24]],0xb0713b)
    line(closed,[[s*15,-5,.23,1],[s*22,-7.8,.84,1],[s*32,-9.1,1.25,1],
      [s*42,-7.5,1.07,1],[s*49,-3.9,.26,1]],0x502619)
    for(const x of [40,43,46])line(closed,[[s*x,-7+.46*(x-40),.78,1],
      [s*(x+3),-6+.49*(x-40),.23,2]],0x492317)
  }
  return {eyes:eye.pack(),lashes:closed.pack()}
}

export function portrait(){
  const face=new Sculpt()
  complexion(face)
  smile(face)
  const gaze=eyes(face)
  return {face:face.pack(),...gaze,...ringlets()}
}
