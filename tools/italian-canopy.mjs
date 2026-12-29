// Project overlapping sprays into a little library of eight cutouts.
// Retain the branching structure and the differences between individual
// leaf scans. Nothing here is a picture of a whole tree. Metres of
// crown use many orientations of these same handful of twigs.
import sharp from 'sharp'
import {mkdir,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {rng} from '../src/route.js'

const dir='.cache/v3/plates',s=512
const {PI,cos,sin,round,min,max,hypot}=Math
const byte=v=>max(0,min(255,round(v)))
await mkdir(dir,{recursive:true})
const r=rng(11733209)
async function source(name,leaf=false){
  const load=async(alpha=false)=>{
    const path=dir+'/'+name+(alpha?'_a':'_diff')+'.jpg'
    const map=(leaf?'leaves_':'')+(alpha?'alpha':'diff')
    try{await access(path)}catch{
      const f=`${name}_${map}_1k.jpg`
      execFileSync('curl',['-fsSL','--retry','2','--max-time','60',
        `https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/${name}/${f}`,'-o',path])
    }
    return sharp(path).toColourspace('srgb').raw().toBuffer()
  }
  return {c:await load(),a:await load(true)}
}
const plane=await source('shrub_01')
const laurel=await source('island_tree_02',true)
const linden=await source('shrub_04')
const cypress=await source('jacaranda_tree',true)
// Unpacked twig atlas. Cells 0 and 1 span about a metre of plane tree,
// 2 laurel, 3 angled slender-leaved olive, 4 vertical cypress sprays,
// 5 climbing greenery, 6 cascades of glicine and 7 geraniums.
const images=[]
let dest
function pixel(x,y,red,green,blue,opacity=1){
  const i=(y*s+x)*4
  const w=1-opacity
  for(let j=0;j<3;j++){
    const v=j===0?red:j===1?green:blue
    dest[i+j]=byte(dest[i+j]*w+opacity*v)
  }
  dest[i+3]=byte(255*opacity+w*dest[i+3])
}
function disk(x,y,d,c){
  for(let j=max(5,round(y-d));j<=min(s-6,round(y+d));j++){
    for(let i=max(5,round(x-d));i<=min(s-6,round(x+d));i++){
      const q=1-hypot(i-x,j-y)/d
      if(q>=0)pixel(i,j,...c,min(1,.4+q*d))
    }
  }
}
function twig(x,y,u,v,w=2){
  const n=round(hypot(x-u,y-v))
  for(let i=0;i<n;i++){
    const t=i/n
    disk(x+(u-x)*t,y+(v-y)*t,w*(1-.68*t),[82+35*t,76+28*t,47+4*t])
  }
}
const shapes=[
  [plane,37,398,284,863],[plane,450,5,690,526],[plane,212,398,482,825],
  [laurel,181,13,354,417],[laurel,14,468,181,892],[laurel,369,6,532,390],
  [linden,550,403,643,643],[linden,741,389,831,616],
  [cypress,0,0,994,535]
]
function leaf(id,x,y,height,angle,tint,squash=1){
  const [{c,a},x0,y0,x1,y1]=shapes[id]
  const w=x1-x0,h=y1-y0,b=cos(angle),g=sin(angle)
  const sx=w*height/h*squash,sy=height
  const dx=(Math.abs(sx*b)+Math.abs(sy*g))*.5+.8
  const dy=(Math.abs(sx*g)+Math.abs(sy*b))*.5+.8
  // Illuminate the midrib independently of the sun on the card.
  const curl=(r()-.5)*.51
  for(let j=max(4,round(y-dy));j<min(s-4,round(y+dy));j++){
    for(let i=max(4,round(x-dx));i<min(s-4,round(x+dx));i++){
      const u=((i-x)*b+(j-y)*g)/sx+.5
      const v=((j-y)*b-(i-x)*g)/sy+.5
      if(u<=0||v<=0||u>=1||v>=1)continue
      const k=3*(Math.floor(y0+v*h)*1024+Math.floor(x0+u*w))
      if(a[k]<117)continue
      const gain=1+.214*(.5-v)+curl*(u<.5?-1:1)
      pixel(i,j,c[k]*tint[0]*gain,c[k+1]*tint[1]*gain,c[k+2]*tint[2]*gain)
    }
  }
}
function sprig(type,x,y,ax,ay,n,length,brightness){
  const angle=Math.atan2(ax-x,y-ay)
  const group=type<2?0:type===3?6:3
  twig(x,y,ax,ay,length*.042)
  for(let k=0;k<n;k++){
    const t=.1+.9*(k+r()*.45)/(n-.5)
    const a=angle+(k===n-1?0:(k%2?-1:1)*(.652+.814*r()))
    const h=length*(.71+r()*.572),b=h*(.342+r()*.17)
    const l=brightness*(.56+.65*r()+.229*t)
    const dx=x+(ax-x)*t,dy=y+(ay-y)*t
    const i=group+(r()*(group===6?2:3)|0)
    const tint=group===0?[.84*l,.924*l,.863*l]:group===6?[.72*l,.872*l,.742*l]:[1.17*l,1.31*l,1.688*l]
    twig(dx,dy,dx+.84*b*sin(a),dy-.84*b*cos(a),1.83)
    leaf(i,dx+b*sin(a),dy-b*cos(a),h,a,tint,.784+r()*.646)
  }
}
function spray(id){
  const x=256+r()*44-22,y=471
  const back=x+r()*86-43
  const arms=id===0?10:id===1?8:id===2?11:14
  twig(x,y,back,65,6.6)
  for(let k=0;k<arms;k++){
    const t=.04+.834*k/arms
    const a=(k%2?-1:1)*(.571+.579*r())
    const u=x+(back-x)*t,v=y-393*t
    const h=min((.78+.54*r())*(214-112*t),190/Math.abs(sin(a)),(v-54)/cos(a))
    sprig(id,u,v,u+sin(a)*h,v-cos(a)*h,5+(r()*6|0),id<2?69:id===2?57:53,.832+.281*t)
  }
  sprig(id,back,211,238,56,8,66,1.13)
}
function flowers(id){
  const hyacinth=id===6
  for(let k=0;k<22;k++){
    const x=63+r()*389,y=(hyacinth?115:335)+r()*93
    const angle=hyacinth?(k%2?1:-1)*2.284*r():1.53*(r()-.5)*2
    const h=45+86*r()
    sprig(2,x,y,x+h*sin(angle),y-h*cos(angle),7,42,.704+.56*r())
  }
  for(let k=0;k<(hyacinth?9:16);k++){
    const x=45+411*(k+r()*.76)/(hyacinth?9:16),y=hyacinth?66+r()*143:66+r()*264
    const h=hyacinth?77+218*r():44
    const swing=hyacinth?r()*48-24:r()*70-35
    twig(x,y,x+swing,y+(hyacinth?h:125),1.573)
    const hue=r()
    for(let z=0;z<(hyacinth?116:78);z++){
      const q=r(),d=(hyacinth?(1-q*.774)*18:29)*Math.sqrt(r()),a=r()*6.283
      const u=x+d*sin(a)+q*swing,v=y+d*cos(a)+(hyacinth?h*q:0)
      const light=(.54+r()*.49+.19*z/120)*(hyacinth?.847+.263*q:1)
      const c=hyacinth?[191,157+47*hue,231]:hue>.77?[248,130,118]:[249,38+43*hue,57+35*hue]
      disk(u,v,3+5*r(),c.map(x=>light*x))
      disk(u-.627,v-2.2,1.926,c.map(x=>light*1.18*x+14))
    }
  }
}
for(let id=0;id<8;id++){
  dest=Buffer.alloc(s*s*4)
  if(id<4)spray(id)
  else if(id===4){
    for(let i=0;i<17;i++){
      const x=256+r()*68-34,y=433-i*18,a=r()*.79*(i%2?1:-1)
      const l=172+86*r()
      const f=.491+r()*.589
      leaf(8,x+sin(a)*l*.26,y-cos(a)*l*.239,l,a-PI*.5,[f*.972,f*1.21,f*1.32],.452)
    }
  }else if(id===5){
    for(let i=0;i<37;i++){
      const x=74+r()*366,y=48+r()*259,a=PI+.85*(r()-.5),l=58+r()*158
      sprig(2,x,y,x+l*sin(a),y-l*cos(a),10,52,.62+r()*.52)
    }
  }else flowers(id)
  images.push({input:dest,raw:{width:s,height:s,channels:4},left:id%4*s,top:(id>>2)*s})
}
await sharp({create:{width:s*4,height:s*2,channels:4,background:'#00000000'}}).composite(images)
  .webp({quality:92,alphaQuality:100,effort:5}).toFile('public/textures/fronde.webp')
