// Beyond the finite height survey, carry the shingle terraces on a
// moving grid. Grid keys are world coordinates, never road offsets.
// Only a long excursion out of the valley needs a mesh here.
import {LENGTH} from './route.js'
import {mod,noise,mix,smooth} from './math.js'

export const rim=10800
const step=18,block=step*24
export const overlap=rim-3*step
const {abs,round,floor,max,sign}=Math

// Integer repeats along the lap. A low apron meets the outermost row
// of the mountain survey and rises gradually into the next foothills.
function vertex(x,s){
  function layer(n){
    const d=s/LENGTH*n,z=mod(d,n)
    return mix(noise(x*n/LENGTH,z),noise(x*n/LENGTH,z-n),smooth(n-1,n,z))
  }
  const hill=layer(29),stone=layer(189),bump=layer(652)
  const distance=abs(x)-rim
  // A low shingle bar crosses the perimeter of the survey. The inner
  // edge is buried below its lowest posts, even on the coarser phone
  // grid. At the rim itself the bar covers the last decimated triangle.
  const bar=distance<0?mix(-.35,1.04,smooth(overlap-rim,0,distance)):1.04*smooth(90,0,distance)
  const w=smooth(0,850,distance)
  return -51+bar+w*(12+137*hill+26*stone+4.3*bump)
}

export function outerGround(x,s){
  const i=floor(x/step),j=floor(s/step)
  const a=i*step,b=j*step,u=x/step-i,v=s/step-j
  const B=vertex(a+step,b),C=vertex(a,b+step)
  // Exactly the B–C diagonal of the rendered surface, including when
  // the origin moves with the car while it is parked on a hillside.
  if(u+v<=1)return B*u+C*v+vertex(a,b)*(1-u-v)
  return B*(1-v)+C*(1-u)+vertex(a+step,b+step)*(u+v-1)
}

// Increase spacing only beyond the full-density centre. Crossing a
// patch boundary never changes the triangulation beneath the car.
function axis(centre){
  return Array.from({length:129},(_,j)=>{
    const d=j-64
    return centre+step*(d+sign(d)*round(.524*max(0,abs(d)-39)**2))
  })
}
export function outerPatch(x,s){
  const row=axis(x),xs=row.filter(q=>abs(q)>rim)
  if(x>0&&row[0]<=rim)xs.unshift(overlap,rim-2*step,rim-step,rim)
  if(x<0&&row.at(-1)>=-rim)xs.push(-rim,step-rim,2*step-rim,-overlap)
  const cols=xs.length,zs=axis(s),count=cols*zs.length
  const p=new Float32Array(count*3),uv=new Float32Array(count*2),state=new Float32Array(count*4)
  const idx=new Uint16Array((cols-1)*(zs.length-1)*6)
  let cursor=0
  for(let i=0;i<zs.length;i++)for(let j=0;j<cols;j++){
    const k=i*cols+j,x0=xs[j],s0=zs[i]
    const h=vertex(x0,s0)
    p.set([x0-x,h,s-s0],k*3)
    uv.set([x0,mod(s,2880)+s0-s],k*2)
    state[k*4]=.083+.41*smooth(24,124,h)
    if(i+1===zs.length||j+1===cols)continue
    const c=k+cols
    idx[cursor++]=k;idx[cursor++]=k+1;idx[cursor++]=c
    idx[cursor++]=k+1;idx[cursor++]=c+1;idx[cursor++]=c
  }
  return {p,uv,idx,state,veil:new Uint8Array(count*4),ao:new Float32Array(count).fill(1)}
}

export function outskirts(scene,build){
  let mesh,x,s
  function release(){
    if(!mesh)return
    scene.remove(mesh)
    mesh.geometry.dispose()
    mesh.dispose()
    mesh=null
  }
  function update(ground,origin){
    if(!ground||abs(ground.x)<rim-1900){
      if(mesh)release()
      return
    }
    const cx=round(ground.x/block)*block,cs=round(ground.s/block)*block
    if(!mesh||x!==cx||s!==cs){
      release()
      x=cx;s=cs
      mesh=build(outerPatch(x,s))
      mesh.name='Outer terraces'
      scene.add(mesh)
    }
    mesh.position.set(x,0,origin-s)
  }
  return {update,release}
}
