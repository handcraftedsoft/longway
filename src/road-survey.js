import {mix,clamp,smooth} from './math.js'
const {abs,min,sqrt,floor}=Math
const span=32
const key=(x,s)=>floor(x/span)+floor(s/span)*8192
const fields=new WeakMap()

// Bin short pieces of the survey rather than searching an entire
// serpentine per vertex, rock or reed. Store also the side of the road.
export function surveyField(line){
  if(fields.has(line))return fields.get(line)
  const rows=new Map(),{points}=line
  for(let i=0;i<points.length-1;i+=3){
    const a=points[i],b=points[min(i+3,points.length-1)]
    const dx=b.x-a.x,ds=b.s-a.s,inv=1/(dx*dx+ds*ds)
    const piece={a,b,dx,ds,inv}
    const centre=key(a.x,a.s)
    for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++){
      const n=centre+j*8192+k
      let r=rows.get(n)
      if(!r)rows.set(n,r=[])
      r.push(piece)
    }
  }
  function closest(x,s){
    let best=3600,match,at=0
    const near=rows.get(key(x,s))
    if(!near)return
    for(let i=0;i<near.length;i++){
      const p=near[i],u=x-p.a.x,v=s-p.a.s
      const along=clamp((u*p.dx+v*p.ds)*p.inv)
      const r=u-along*p.dx,k=v-along*p.ds
      const d2=r*r+k*k
      if(d2>=best)continue
      best=d2
      match=p
      at=along
    }
    if(!match)return
    const {a,b,dx,ds}=match
    const dist=sqrt(best)
    return {h:mix(a.h,b.h,at),u:mix(a.u,b.u,at),dist,side:(x-a.x)*ds>(s-a.s)*dx?1:-1}
  }
  function section(s){
    let i=0,j=points.length-1
    while(j>i+1){
      const k=(i+j)>>>1
      if(points[k].s<s)i=k
      else j=k
    }
    const p=points[i],q=points[j]
    const v=clamp((s-p.s)/(q.s-p.s))
    return {x:mix(p.x,q.x,v),h:mix(p.h,q.h,v),u:mix(p.u,q.u,v),nx:mix(p.nx,q.nx,v)}
  }
  // Estimate the open mountainside between switchbacks by interpolating
  // each surveyed height's residual from the mean slope. Projecting the
  // highway's normal all the way to the top leaves a trench on both sides.
  const samples=points.filter((_,i)=>i%11===0)
  const incline=.356
  function contour(main){
    const row=[]
    for(const p of samples){
      const d=main.s-p.s
      if(abs(d)>184)continue
      row.push(p.x,d*d+358,p.h-p.x*incline,smooth(184,104,abs(d)))
    }
    const anchor=main.h-incline*main.x
    return off=>{
      const x=main.x+off
      let sum=14/(950+off*off)**2,value=anchor*sum
      for(let i=0;i<row.length;i+=4){
        const dx=x-row[i]
        const k=row[i+3]/(dx*dx+row[i+1])**2
        sum+=k
        value+=row[i+2]*k
      }
      return value/sum+x*incline
    }
  }
  const result={closest,section,contour}
  fields.set(line,result)
  return result
}
