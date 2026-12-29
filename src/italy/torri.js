// Standing blocks of dolomite, in the gap between the large surveyed
// walls. Loft jointed rings so the rock can undercut a ledge. A second
// height field here would turn the overhangs back into sloping banks.
import {noise,clamp,mix,smooth} from '../route.js'
import {normals} from '../normals.js'
import {extent} from '../extent.js'

const {sin,cos,PI,max,min,hypot,abs,pow,sign}=Math
// East, station, cap, radii of vertical run, rotation, slant.
const towers=[
  [3331,14797,499,37,34,.05,11],
  [3263,14705,393,14,19,-.45,-8],
  [3399,14784,427,21,26,.46,2],
  [3378,14675,383,19,21,-.34,5],
  [3228,14755,334,10,20,.12,-6],
  [3355,14741,419,15,22,.63,-8],
  [3300,14737,424,16,20,-.29,-13],
  [3276,14659,334,15,19,.16,7],
  [3337,14697,376,13,28,.35,4],
  [3320,14640,318,17,23,-.47,7],
  [3399,14721,361,16,23,.67,2],
  [3326,14880,411,42,52,.32,7],
  [3253,14879,318,20,41,.55,-2]
]
const corner=x=>sign(x)*pow(abs(x),.683)

export function torri(compact){
  const p=[],idx=[],uv=[]
  for(const [j,[cx,base,cap,rx,rz,angle,slant]] of towers.entries()){
    const big=j<5
    const count=(compact?big?32:21:big?55:32)
    const rows=compact?big?25:16:big?49:28
    const C=cos(angle),S=sin(angle),start=p.length/3
    const foot=171
    for(let i=0;i<=rows;i++)for(let k=0;k<count;k++){
      const phi=k/count*2*PI,level=i/rows
      const a=corner(sin(phi)),b=corner(cos(phi))
      const x=rx*a,z=rz*b
      const rough=noise(x*.213,j*73+z*.084)-.5
      const top=cap+x*.256-z*.218+8*rough+15*(noise(.065*x+j,.089*z)-.5)
      const t=1-(1-level)**1.46
      const fall=smooth(.775,1,t),fan=smooth(.516,.031,t)
      const y=mix(foot,top,t)
      const w=1+noise(a+j,b)*.16
      const v=y+.196*x+.114*z
      const layer=noise(v*.112,j+3.1)-.45
      const fault=noise(x*.193+.015*v,z*.182-.029*v)-.47
      const joint=noise(a*6+j+.303*t,b*4+t*.832)-.5
      const r=w+fan*1.61-.29*t-.238*fall+.264*joint+.104*fault+
        .096*layer+.098*rough+.029*sin(v*.214)
      const dx=x*r+slant*t,dy=z*r
      p.push(max(3207,cx+C*dx+S*dy),y,-base+C*dy-S*dx)
      const open=clamp(.69+.61*joint+.25*fault+.27*layer+.14*t)
      uv.push(open,1)
      if(i===rows)continue
      const a0=start+i*count+k,b0=start+i*count+(k+1)%count
      idx.push(a0,b0,a0+count,b0,b0+count,a0+count)
    }
    const top=p.length/3
    p.push(cx+C*slant,cap+6,-base-S*slant)
    uv.push(1,1)
    for(let i=0;i<count;i++)idx.push(top-count+i,top-count+(i+1)%count,top)
  }
  // Inter-tower shadow and sky exposure persist beyond the last
  // real-time cascade. Local fractures use the same triplanar rock
  // and snow as the larger cirque, with no second set of bitmaps.
  for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1],z=p[i+2]
    let sky=1,sun=1
    for(const [cx,s,top,rx,rz] of towers){
      if(top<y+8)continue
      const dx=cx-x,dz=-s-z
      const d=hypot(dx,dz),w=.82*(rx+rz)*.5
      if(d<=w)continue
      sky-=.11*min(1,(top-y)/d)*min(1,2*w/d)
      const along=-.523*dx-.852*dz
      if(along<w*.79)continue
      const away=abs(-.852*dx+.523*dz)
      const block=smooth(w+8,w-4,away)*smooth(4,19,top-y-along*.545)
      sun=min(sun,1.-block)
    }
    uv[2*i/3]*=max(.44,sky)
    uv[2*i/3+1]=sun
  }
  const mesh={p:new Float32Array(p),idx:new Uint16Array(idx),uv:new Float32Array(uv)}
  mesh.bounds=extent(mesh.p)
  mesh.n=normals(mesh)
  return mesh
}
