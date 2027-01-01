// Worker-side kit. Model in metres, local +Z out of the façade. Bake
// its instances into a small number of indexed, tile-relative batches
// (including the shadow draw). A single batch never promotes indices.
import {normals} from '../normals.js'
import {stripIndex} from './strips.js'
import {extent} from '../extent.js'
import {TILE} from '../route.js'
import {lanePosition} from '../turnoffs.js'

const {hypot,sin,cos,max,PI}=Math
const white=0xffffff
const batch=()=>({p:[],uv:[],ink:[],idx:[]})
export function besideLane(p,off=0,y=0,angle=0){
  const yaw=p.yaw+angle
  return {...lanePosition(p,off),h:p.h+y,yaw,nx:cos(yaw),ns:sin(yaw)}
}
export const dim=(color,v)=>[16,8,0].reduce((t,k)=>t+(Math.min(255,Math.round(v*(color>>k&255)))<<k),0)

// Fine relief in the shutters and cast-iron balustrades needs a lot
// of faces. Preserve XYZ on the GPU to within 1/32767 without sending
// three floats for each normal. Snorm16 has a four-lane vertex format.
function packedNormals(mesh){
  const n=normals(mesh),out=new Int16Array(n.length/3*4)
  for(let i=0,j=0;i<n.length;i+=3,j+=4){
    out[j]=Math.round(n[i]*32767)
    out[j+1]=Math.round(n[i+1]*32767)
    out[j+2]=Math.round(n[i+2]*32767)
  }
  return out
}

export function masonry(works,compact=false){
  const {start}=works,results=[],batches={}
  const district=works.line?.turn?.id
  const packPanels=!compact&&(district==='harbour'||district==='pass')
  const packRails=!compact&&district==='pass'
  let baseX=0,baseY=0,baseZ=start,c=1,s=0,layer='structure'
  // Optional tangent plane at the contact patch. Keep the basis
  // orthonormal so even a canted prop retains its round cross sections.
  let slope
  function origin(r,roll=0,pitch=0){
    baseX=r.x;baseY=r.h;baseZ=start-r.s
    c=cos(r.yaw);s=sin(r.yaw)
    if(roll||pitch){
      const l=1/hypot(1,roll),n=1/hypot(1,roll,pitch)
      slope={l,n,roll,pitch}
    }else slope=null
  }
  function save(name){
    const b=batches[name]
    if(!b?.idx.length)return
    // One-shot plates, ironwork and plain faces use only the four
    // corners. UNORM16 preserves them exactly. Keep repeated, phased
    // and metric coordinates at full precision in the adjacent batch.
    const unit=name.startsWith('unit/')
    const uv=unit||name==='canopy'?Uint16Array.from(b.uv,x=>Math.round(x*65535)):new Float32Array(b.uv)
    const data={p:new Float32Array(b.p),uv,
      ink:new Uint8Array(b.ink),idx:new Uint16Array(b.idx)}
    data.n=packedNormals(data)
    data.bounds=extent(data.p)
    if(!compact){
      const strips=stripIndex(data)
      if(strips)data.strips=strips
    }
    results.push({layer:unit?name.slice(5):name,data})
    batches[name]=batch()
  }
  function coords(x,y,z){
    if(slope){
      const {l,n,roll,pitch}=slope
      const a=x*l,b=y*n,d=z*l*n*pitch
      x=a-roll*(b+d)
      y=a*roll+b+d
      z=z*n/l-b*pitch
    }
    return [baseX+c*x+s*z,baseY+y,baseZ-s*x+c*z]
  }
  function vertex(buf,M,u,v,col,i){
    buf.p.push(M[0],M[1],M[2])
    buf.uv.push(u,v)
    buf.ink.push(col>>16&255,col>>8&255,col&255,i)
  }
  // A hipped roof is a trapezoid. Its short edge uses only the
  // middle of the eave's texture span so tile courses stay parallel.
  function poly(a,b,f,g,col=white,i=0,u=1,v=1,shade=1,t=0,phase=0,inset=0){
    const panel=layer==='structure'||layer==='detail'||layer==='watercraft'||layer==='trim'||layer==='glazing'
    const key=(packPanels&&panel||packRails&&layer==='trim')&&g&&u===1&&v===1&&t===0&&phase===0&&inset===0?'unit/'+layer:layer
    let buf=batches[key]??=batch()
    if(buf.p.length/3>65530){save(key);buf=batches[key]}
    const n=buf.p.length/3,k=shade===1?col:dim(col,shade)
    vertex(buf,a,phase,t,k,i)
    vertex(buf,b,u+phase,t,k,i)
    vertex(buf,f,phase+(g?u-inset:u*.5),t+v,col,i)
    buf.idx.push(n,n+1,n+2)
    if(g){
      vertex(buf,g,phase+inset,t+v,col,i)
      buf.idx.push(n,n+2,n+3)
    }
  }
  function face(a,b,f,g,...paint){
    poly(coords(...a),coords(...b),coords(...f),g&&coords(...g),...paint)
  }
  function front(x,y,z,w,h,...paint){
    const a=x-w*.5,b=x+w*.5,l=y-h*.5,r=y+h*.5
    poly(coords(a,l,z),coords(b,l,z),coords(b,r,z),coords(a,r,z),...paint)
  }
  // Leave out the bottom on footings and the back on attached objects.
  function box(x,y,z,w,h,d,col=white,i=0,span=0,shade=1,omit=''){
    const a=x-w*.5,b=x+w*.5,k=y-h*.5,l=y+h*.5,e=z+d*.5,f=z-d*.5
    const A=coords(a,k,e),B=coords(b,k,e),C=coords(b,l,e),D=coords(a,l,e)
    const E=coords(a,k,f),F=coords(b,k,f),G=coords(b,l,f),H=coords(a,l,f)
    const u=span?w/span:1,v=span?h/span:1,t=span?d/span:1
    if(!omit.includes('f'))poly(A,B,C,D,col,i,u,v,shade)
    if(!omit.includes('b'))poly(F,E,H,G,col,i,u,v,shade)
    if(!omit.includes('s')){
      poly(E,A,D,H,col,i,t,v,shade)
      poly(B,F,G,C,col,i,t,v,shade)
    }
    if(!omit.includes('t'))poly(D,C,G,H,col,i,u,t)
    if(!omit.includes('u'))poly(E,F,B,A,dim(col,.73),i,u,t)
  }
  function beam(p,q,width,col=white,i=0,depth=width){
    const [x,y,z]=p,[a,b,d]=q
    const k=hypot(a-x,d-z),length=hypot(k,b-y)
    if(k<.0001)return box(x,(b+y)/2,z,width,length,depth,col,i)
    const nx=(z-d)/k*width*.5,nz=(a-x)/k*width*.5
    const f=(y-b)/length*depth*.5
    const ux=(a-x)/k*f,uy=k/length*depth*.5,uz=(d-z)/k*f
    const ring=([x,y,z])=>[[1,-1],[1,1],[-1,1],[-1,-1]].map(([i,j])=>coords(x+i*nx+j*ux,y+j*uy,z+i*nz+j*uz))
    const A=ring(p),B=ring(q)
    for(let h=0;h<4;h++){
      const j=(h+1)%4
      poly(A[h],B[h],B[j],A[j],col,i,max(1,length*.47))
    }
    poly(...A,col,i)
    poly(...B.reverse(),col,i)
  }
  function frustum(x,y,z,rx,rz,h,top,col,i=0,n=8,rotation=0,shade=.75){
    for(let j=0;j<n;j++){
      const a=j*2*PI/n+rotation,b=a+2*PI/n
      const point=(angle,r,d)=>coords(x+rx*sin(angle)*r,y+d,z+rz*cos(angle)*r)
      poly(point(a,1,0),point(b,1,0),point(top?b:a+PI/n,top,h),top&&point(a,top,h),Array.isArray(col)?col[j%col.length]:col,i,1,1,shade)
    }
  }
  // Share neighbouring normals around a crown. Keeping one vertex per
  // post also makes the hillside plantings markedly cheaper on phones.
  function rings(rows,cols,cell,tiles,sample){
    // Slot zero is the plain white patch. On an untextured turning
    // wrap the last face back to the first post so the lighting normal
    // has no seam. Patterned work still needs the repeated UV end post.
    const closed=packPanels&&district==='harbour'&&cell===0&&cols>=3&&(layer==='structure'||
      layer==='trim'||layer==='detail'||layer==='watercraft')
    const key=closed?'unit/'+layer:layer
    let buf=batches[key]??=batch()
    const stride=closed?cols:cols+1
    if(buf.p.length/3+(rows+1)*stride>65535){save(key);buf=batches[key]}
    let prev=-1,cap=false
    for(let j=0;j<=rows;j++){
      // A duplicate boundary post avoids either a pinched UV seam or
      // a flat world-space projection down the sides of the crowns.
      const first=sample(j/rows,0)
      const offset=buf.p.length/3
      let point=true
      for(let i=0;i<stride;i++){
        const [x,y,z,color]=i===0||i===cols?first:sample(j/rows,2*PI*i/cols)
        if(x!==first[0]||y!==first[1]||z!==first[2])point=false
        vertex(buf,coords(x,y,z),closed?.25+.5*i/cols:tiles*i/cols,closed?.25+.5*j/rows:y*.79,color,cell)
      }
      // A turned cap or a clod of snow ends at one pole. Share it
      // across a triangle fan and never send empty faces to WebGPU.
      if(point){
        buf.p.length=3*(offset+1)
        buf.uv.length=2*(offset+1)
        buf.uv[2*offset]=closed?.5:tiles*.5
        buf.ink.length=4*(offset+1)
      }
      if(j)for(let i=0;i<cols;i++){
        const a=prev+i,b=offset+i,next=closed&&i+1===cols?0:i+1
        if(!cap)buf.idx.push(a,point?offset:b,prev+next)
        if(!point)buf.idx.push(cap?prev:prev+next,b,offset+next)
      }
      cap=point
      prev=offset
    }
  }
  // A parallel-transport frame keeps bentwood, fenders, coiled line
  // and chrome rails round through a bend, including a vertical end.
  function pipe(points,radius,col,n=5,cell=0){
    const rows=points.length-1
    let ux=1,uy=0,uz=0,vx,vy,vz,rad
    rings(rows,n,cell,1,(t,a)=>{
      const j=Math.round(t*rows)
      const p=points[j]
      if(a===0){
        const q=points[max(0,j-1)],r=points[Math.min(rows,j+1)]
        let x=r[0]-q[0],y=r[1]-q[1],z=r[2]-q[2]
        const k=hypot(x,y,z)||1
        x/=k;y/=k;z/=k
        if(Math.abs(ux*x+uy*y+uz*z)>.978){
          ux=0;uy=Math.abs(y)>.75?0:1;uz=1-uy
        }
        vx=uy*z-uz*y;vy=uz*x-ux*z;vz=ux*y-uy*x
        const length=hypot(vx,vy,vz)||1
        vx/=length;vy/=length;vz/=length
        ux=y*vz-z*vy;uy=z*vx-x*vz;uz=x*vy-y*vx
        rad=p[3]??radius
      }
      const c=cos(a)*rad,s=sin(a)*rad
      return [p[0]+ux*c+vx*s,p[1]+uy*c+vy*s,p[2]+uz*c+vz*s,col]
    })
  }
  // An open grid shares the normals at the joins. The caller owns the
  // world-space end rows, including the duplicate at a tile boundary.
  function grid(rows,cols,slot,point){
    const stride=cols+1,size=(rows+1)*stride
    if(size>65535)throw Error('District patch exceeds 16-bit indices')
    let buf=batches[layer]??=batch()
    if(buf.p.length/3+size>65535){save(layer);buf=batches[layer]}
    const first=buf.p.length/3
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const [xyz,u,v,col]=point(i,j)
      vertex(buf,xyz,u,v,col,slot)
      if(j===cols||i===rows)continue
      const q=first+i*stride+j
      buf.idx.push(q,q+1,q+stride,q+stride,q+1,q+stride+1)
    }
  }
  function lathe(x,y,z,profile,col,n=10,cell=0){
    rings(profile.length-1,n,cell,1,(t,a)=>{
      const [r,h,c]=profile[Math.round(t*(profile.length-1))]
      return [x+r*cos(a),y+h,z+r*sin(a),c??col]
    })
  }
  return {start,compact,winter:works.pass&&!compact,origin,face,front,box,beam,frustum,poly,coords,rings,pipe,lathe,grid,
    owns:s=>s>=start&&s<start+TILE,
    set layer(name){layer=name},get layer(){return layer},
    finish(){for(const name of Object.keys(batches))save(name);return results}}
}
