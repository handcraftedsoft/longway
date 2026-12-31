// Run after changing quay geometry or berths. Project the lowest part
// of each boat and the pier foundations, including vertical quaysides,
// onto a 12.5 cm grid. No screen-space guesses or per-boat draw calls.
import {paving} from './italian-light.mjs'
import sharp from 'sharp'
import {masonry} from '../src/italy/kit.js'
import {marina} from '../src/italy/marina.js'
import {promenade} from '../src/italy/promenade.js'
import {berths,pilingTransmission} from '../src/italy/berths.js'
import {TILE} from '../src/route.js'
import {path} from '../src/turnoffs.js'

const {floor,ceil,min,max,abs,exp,SQRT2}=Math
const samples=8,w=berths.w*samples,h=berths.h*samples
const piles=new Float32Array(w*h).fill(1e3),hulls=piles.slice()
const line=path('harbour',berths.s)
function paint(buffer,a,b,c){
  const put=(x,y)=>{
    const i=floor(x),j=floor(y)
    if(i>=0&&i<w&&j>=0&&j<h)buffer[j*w+i]=0
  }
  function edge(p,q){
    const x=q[0]-p[0],y=q[1]-p[1],n=ceil(1.3*max(abs(x),abs(y)))||1
    for(let i=0;i<=n;i++)put(p[0]+i/n*x,p[1]+i/n*y)
  }
  edge(a,b);edge(b,c);edge(c,a)
  const x=b[0]-a[0],y=b[1]-a[1],s=c[0]-a[0],t=c[1]-a[1]
  const det=x*t-y*s
  if(abs(det)<.8)return
  for(let j=floor(min(a[1],b[1],c[1]));j<=max(a[1],b[1],c[1]);j++){
    for(let i=floor(min(a[0],b[0],c[0]));i<=max(a[0],b[0],c[0]);i++){
      const dx=i+.5-a[0],dy=j+.5-a[1]
      const u=(dx*t-dy*s)/det,v=(dy*x-dx*y)/det
      if(u>=0&&v>=0&&u+v<=1)put(i,j)
    }
  }
}
for(let i=floor(berths.s/TILE);i<=floor((berths.s+berths.h)/TILE);i++){
  const start=i*TILE,m=masonry({start})
  promenade(m,line)
  marina(m,line)
  for(const {layer,data:{p,idx}} of m.finish()){
    const floating=layer==='watercraft'
    const coord=j=>[(p[j]-berths.x)*samples,(start-p[j+2]-berths.s)*samples]
    for(let j=0;j<idx.length;j+=3){
      const a=idx[j]*3,b=idx[j+1]*3,c=idx[j+2]*3
      const heights=[p[a+1],p[b+1],p[c+1]]
      if(max(...heights)<3.64||min(...heights)>(floating?4.22:4.84))continue
      paint(floating?hulls:piles,coord(a),coord(b),coord(c))
    }
  }
}
// Two chamfer sweeps. Refuse to wrap the left edge of one row to the
// right edge of the previous one, even for the last bay of the pier.
function sweep(d,step){
  for(let y=step>0?1:h-2;y>=0&&y<h;y+=step){
    const prev=(y-step)*w
    for(let x=step>0?1:w-2;x>=1&&x<w-1;x+=step){
      const k=w*y+x
      d[k]=min(d[k],1+min(d[k-step],d[prev+x]),SQRT2+min(d[prev+x-1],d[prev+x+1]))
    }
  }
}
for(const d of [piles,hulls]){sweep(d,1);sweep(d,-1)}
const rgb=Buffer.alloc(w*h*3)
for(let i=0;i<w*h;i++){
  const a=piles[i]/samples,b=hulls[i]/samples
  rgb[i*3]=Math.round(255*exp(-3.66*min(a,b)))
  rgb[i*3+1]=Math.round(255*pilingTransmission(a))
  rgb[i*3+2]=Math.round(255*exp(-1.32*b))
}
const width=w/2,height=h/2
const mask=await sharp(rgb,{raw:{width:w,height:h,channels:3}}).resize(width,height).raw().toBuffer()
const light=paving(width,height)
const {size}=await sharp(mask,{raw:{width,height,channels:3}})
  .joinChannel(light,{raw:{width,height,channels:1}})
  .webp({lossless:true,effort:5}).toFile('public/textures/ormeggi.webp')
console.log(size,'bytes of waterline coverage and paving visibility')
