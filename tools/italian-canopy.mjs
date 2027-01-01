// Project overlapping sprays into eight foreground cutouts. Combine
// those with the deeper, sliced crowns behind the campanile below.
import {plate} from './canopy-masters.mjs'
import {grove} from './italian-grove.mjs'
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
  const load=async(alpha=false,normal=false)=>{
    const path=dir+'/'+name+(normal?'_normal':alpha?'_a':'_diff')+'.jpg'
    const map=(leaf?'leaves_':'')+(normal?'nor_gl':alpha?'alpha':'diff')
    try{await access(path)}catch{
      const f=`${name}_${map}_1k.jpg`
      execFileSync('curl',['-fsSL','--retry','2','--max-time','60',
        `https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/${name}/${f}`,'-o',path])
    }
    return sharp(path).toColourspace('srgb').raw().toBuffer()
  }
  const rgb=await load(),a=await load(true)
  const pixels=Buffer.alloc(1024*1024*4)
  for(let i=0;i<1024*1024;i++){
    for(let j=0;j<3;j++)pixels[4*i+j]=rgb[3*i+j]
    pixels[4*i+3]=a[3*i]
  }
  return {data:pixels,info:{width:1024},normal:await load(false,true)}
}
async function master(name){
  const {data,info}=await (await plate(name)).raw().toBuffer({resolveWithObject:true})
  const normal=await (await plate(name,'normal')).resize(info.width,info.height)
    .removeAlpha().raw().toBuffer()
  return {data,info,normal}
}
const plane=await master('plane')
const laurel=await source('island_tree_02',true)
const linden=await source('shrub_04')
const cypress=await master('cypress')
const hydrangea=await master('flower')
// Unpacked twig atlas. Cells 0 and 1 span about a metre of plane tree,
// 2 laurel, 3 angled slender-leaved olive, 4 vertical cypress sprays,
// 5 climbing greenery, 6 cascades of glicine and 7 a flower head.
const images=[],reliefs=[]
let dest,relief
function pixel(x,y,red,green,blue,opacity=1,nx=0,ny=0){
  const i=(y*s+x)*4
  const w=(1-opacity)*dest[i+3]/255,coverage=w+opacity
  if(!coverage)return
  for(let j=0;j<3;j++){
    const v=j===0?red:j===1?green:blue
    dest[i+j]=byte((dest[i+j]*w+opacity*v)/coverage)
  }
  dest[i+3]=byte(255*coverage)
  const nz=Math.sqrt(max(.001,1-nx*nx-ny*ny))
  const j=i*.75
  relief[j]=byte((relief[j]*w+opacity*(128+nx*127))/coverage)
  relief[j+1]=byte((relief[j+1]*w+opacity*(128+ny*127))/coverage)
  relief[j+2]=byte((relief[j+2]*w+opacity*(128+nz*127))/coverage)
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
// Rectangles are measured on the alpha plates. In particular, everything
// right of column 700 on shrub_04 belongs to the solid bark strip.
const shapes=[
  [plane,66,1412,564,2046],[plane,780,1408,1253,2046],[plane,1413,39,1906,681],
  [laurel,166,18,350,406],[laurel,706,16,841,430],[laurel,364,24,500,379],
  [linden,237,652,341,945],[linden,380,706,496,956],
  [cypress,110,1390,490,2046],[cypress,840,1392,1160,2046],[cypress,1543,1391,1875,2046],
  [hydrangea,7,132,250,379],[hydrangea,264,132,506,379]
]
function leaf(id,x,y,height,angle,tint,squash=1,bankX=0,bankY=0){
  const [{data:c,normal,info},x0,y0,x1,y1]=shapes[id]
  const w=x1-x0,h=y1-y0,b=cos(angle),g=sin(angle)
  const sx=w*height/h*squash,sy=height
  const dx=(Math.abs(sx*b)+Math.abs(sy*g))*.5+.8
  const dy=(Math.abs(sx*g)+Math.abs(sy*b))*.5+.8
  // Several translucent edges can overlap. Composite in straight alpha
  // and leave the interpolation to the trilinear sampler at runtime.
  const curl=(r()-.5)*(id>=3&&id<8?.39:.17)
  for(let j=max(9,round(y-dy));j<min(s-9,round(y+dy));j++){
    for(let i=max(9,round(x-dx));i<min(s-9,round(x+dx));i++){
      const u=((i-x)*b+(j-y)*g)/sx+.5
      const v=((j-y)*b-(i-x)*g)/sy+.5
      if(u<=0||v<=0||u>=1||v>=1)continue
      const k=4*(Math.floor(y0+v*h)*info.width+Math.floor(x0+u*w))
      const coverage=max(0,min(1,(c[k+3]-10)/235))
      if(!coverage)continue
      const gain=1+.162*(.5-v)+curl*(u<.5?-1:1)
      // Rotate the normal with its own blade. Image rows grow down
      // whereas tangent-space Y points up in the original glTF.
      const m=k*.75
      const tx=normal[m]/127.5-1,ty=normal[m+1]/127.5-1
      const tilt=id<=2?1.4:1
      const a=(b*tx+g*ty)*tilt+bankX,d=(b*ty-g*tx)*tilt+bankY
      const length=id<=2||id>=11?hypot(a,d,max(.05,normal[m+2]/127.5-1)):1
      const nx=a/length,ny=d/length
      if(id>=11){
        // Encode flower value in red, keeping a wide separation from
        // the green supporting foliage even through mip filtering.
        const l=(.28*c[k]+.66*c[k+1]+.58*c[k+2])*gain
        pixel(i,j,l*tint[0],l*tint[1],l*tint[2],coverage,nx,ny)
      }else pixel(i,j,c[k]*tint[0]*gain,c[k+1]*tint[1]*gain,c[k+2]*tint[2]*gain,coverage,nx,ny)
    }
  }
}
function sprig(type,x,y,ax,ay,n,length,brightness){
  const angle=Math.atan2(ax-x,y-ay)
  const group=type===3?6:3
  twig(x,y,ax,ay,length*.042)
  for(let k=0;k<n;k++){
    const t=.1+.9*(k+r()*.45)/(n-.5)
    const a=angle+(k===n-1?0:(k%2?-1:1)*(.652+.814*r()))
    const h=length*(.71+r()*.572),b=h*(.342+r()*.17)
    const l=brightness*(.56+.65*r()+.229*t)
    const dx=x+(ax-x)*t,dy=y+(ay-y)*t
    const i=group+(r()*(group===6?2:3)|0)
    const tint=group===6?[.77*l,.872*l,.827*l]:[1.09*l,1.15*l,1.59*l]
    twig(dx,dy,dx+.84*b*sin(a),dy-.84*b*cos(a),1.83)
    leaf(i,dx+b*sin(a),dy-b*cos(a),h,a,tint,.784+r()*.646)
  }
}
function spray(id){
  const x=256+r()*36-18,y=471
  const back=x+r()*86-43
  const arms=id===2?13:16
  twig(x,y,back,65,6.6)
  for(let k=0;k<arms;k++){
    const t=.04+.834*k/arms
    const a=(k%2?-1:1)*(.571+.579*r())
    const u=x+(back-x)*t,v=y-393*t
    const h=min((.78+.54*r())*(214-112*t),(191-Math.abs(u-256))/Math.abs(sin(a)),(v-72)/cos(a))
    sprig(id,u,v,u+sin(a)*h,v-cos(a)*h,5+(r()*6|0),id===2?64:60,.832+.281*t)
  }
  sprig(id,back,211,238,78,8,66,1.13)
}
function floretHead(x0,y0,radius,count,angle,light){
  // Raised petal centres over a flatter umbel. A few flowers droop
  // independently past the rim and catch light on their folded edges.
  for(let i=0;i<count;i++){
    const a=i*2.3999632+angle,t=Math.sqrt(1-i/count)
    const x=sin(a)*t,y=cos(a)*t,z=Math.sqrt(1-t*t)
    const fall=sin(5*a+angle)*.076+cos(3*a)*.08
    const u=x0+radius*x*(1+fall)+r()*9-4
    const v=y0+radius*(.817*y*(1+fall)+.19*x*sin(angle))+r()*9-4
    const l=light*(.46+.68*z-.16*y+.13*x)*(.73+.46*r())
    const size=radius*(.21+.29*r())
    leaf(11+(i%2),u,v,size,a+PI/2,[l,l*.232,l*.286],.52+z*.55,.68*x,-.68*y)
    disk(u,v,.85+r()*1.45,[223*l,142*l,91*l])
  }
}
function mophead(){
  // Three overlapping flower heads with a single rooted basal stem.
  // Smaller flowers and different tilts keep the outer silhouette
  // broken even when the plant is viewed edge-on from the pavement.
  twig(256,495,251,233,6.5)
  const heads=[[145,199,88,82,1.7,.87],[374,187,82,74,3.84,.98],[244,117,95,96,.17,1.12]]
  for(const [x,y] of heads){
    const x0=x*.42+149,y0=255+.381*(y-121)
    twig(253,350,x0,y0,4.7)
    twig(x0,y0,x,y,3.5)
  }
  for(let i=0;i<12;i++){
    const a=(i%2?1:-1)*(.63+.91*r()),y=453-i*18
    const h=101+54*r(),d=.39*h
    const u=254+d*sin(a),v=y-d*cos(a)
    twig(254,y,u,v,3.91)
    leaf(3+i%3,u+.39*h*sin(a),v-.39*h*cos(a),h,a,[.87,1.06,1.32],1.52)
  }
  for(const head of heads)floretHead(...head)
}
function glicine(){
  for(let k=0;k<22;k++){
    const x=78+r()*356,y=115+r()*93,angle=(k%2?1:-1)*2.28*r()
    const h=min(45+86*r(),(207-Math.abs(x-256))/Math.abs(sin(angle)))
    sprig(2,x,y,x+h*sin(angle),y-h*cos(angle),7,42,.704+.56*r())
  }
  for(let k=0;k<9;k++){
    const x=45+411*(k+r()*.76)/9,y=66+r()*143
    const h=77+205*r(),swing=r()*48-24
    twig(x,y,x+swing,y+h,1.573)
    const hue=r()
    for(let z=0;z<116;z++){
      const q=r(),d=(1-q*.774)*18*Math.sqrt(r()),a=r()*6.283
      const u=x+d*sin(a)+q*swing,v=y+d*cos(a)+h*q
      const light=(.54+r()*.49+.19*z/120)*(.847+.263*q)
      const c=[191,157+47*hue,231]
      disk(u,v,3+5*r(),c.map(x=>light*x))
      disk(u-.627,v-2.2,1.926,c.map(x=>light*1.18*x+14))
    }
  }
}
function evergreen(){
  twig(256,495,241,77,7)
  for(let i=0;i<32;i++){
    const a=(i%2?1:-1)*(.15+.64*r()),d=230-112*i/32
    const y=482-i*9.9,length=min(d*(.87+r()*.58),(y-53)/cos(a))
    const k=1.6+.58*r()+.31*i/32
    leaf(8+i%3,256+sin(a)*length*.49,y-cos(a)*length*.49,length,a,[k*1.09,k,k*1.31],1.24)
  }
}
for(let id=0;id<8;id++){
  dest=Buffer.alloc(s*s*4)
  relief=Buffer.alloc(s*s*3,Buffer.from([128,128,255]))
  if(id===0){
    leaf(2,205,272,386,-.41,[1.39,1.24,1.84])
    leaf(0,261,257,482,.061,[1.93,1.66,2.31],1.21)
  }else if(id===1){
    leaf(2,309,267,394,.41,[1.29,1.23,1.68])
    leaf(1,241,252,462,-.148,[2.04,1.73,2.45],1.21)
  }else if(id<4)spray(id)
  else if(id===4)evergreen()
  else if(id===5){
    for(let i=0;i<37;i++){
      const x=92+r()*327,y=69+r()*237,a=PI+.85*(r()-.5),l=min(452-y,58+r()*158)
      sprig(2,x,y,x+l*sin(a),y-l*cos(a),10,52,.62+r()*.52)
    }
  }else if(id===6)glicine()
  else mophead()
  // A gutter protects adjacent species in the first few mip levels.
  // Reserve the whole projection, even for a long, leaning blade.
  for(let j=0;j<s;j++)for(let i=0;i<s;i++){
    const inset=min(i,j,s-1-i,s-1-j)
    if(inset<18)dest[(j*s+i)*4+3]*=max(0,(inset-11)/7)
  }
  reliefs.push({input:relief,raw:{width:s,height:s,channels:3},left:id%4*s,top:(id>>2)*s})
  images.push({input:dest,raw:{width:s,height:s,channels:4},left:id%4*s,top:(id>>2)*s})
}
const output=process.argv[2]||'public/textures/fronde.webp'
const sheet=await sharp({create:{width:s*4,height:s*2,channels:3,background:'#8080ff'}})
  .composite(reliefs).removeAlpha().png().toBuffer()
// The fine normals only need the top half. The hillside is distant
// enough that its separate spatial slices supply the whole silhouette.
await sharp(sheet).resize(1024,512).webp({quality:94,effort:5,smartSubsample:true})
  .toFile(output.replace(/\.webp$/,'-n.webp'))
images.push({input:await grove(),left:0,top:s*2})
await sharp({create:{width:s*4,height:s*4,channels:4,background:'#00000000'}}).composite(images)
  .webp({quality:92,alphaQuality:100,effort:5}).toFile(output)
