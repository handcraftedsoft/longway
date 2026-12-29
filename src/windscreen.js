import {Matrix4,Vector3} from 'three/webgpu'
import {clamp} from './math.js'

// Same laminated surfaces as greenhouse.front and valdora.screen. X is
// measured in half-widths at the sill. V runs from the seal to the header.
export const coupe={half:.6795,rake:.964,narrow:.1255,
  neck:[[-.076783,.918542,-.701917],[.439637,.908851,-.659087]]}
export const roadster={half:.77,rake:.888,narrow:.156,
  neck:[[-.08701,.850999,-.504614],[.49819,.847533,-.422076]]}
const positions=[.10,.86]
export function contact(d,side,t,angle){
  const f=positions[side],pivot=f-.213,v=.113-.061*t
  const x=(f-.99+.63*t)*(1-d.narrow*v/d.half)-pivot
  const y=(v+.049)*d.rake
  const c=Math.cos(angle),s=Math.sin(angle)
  return {x:pivot+x*c+y*s,v:(y*c-x*s)/d.rake-.049}
}
function surface(d,x,v,p){
  const u=x*d.half/(d.half-d.narrow*v)
  const q=u*u,r=q*q,h=q*r,w=r*r
  const spy=d===roadster
  const low=spy?831-19*r:911-48*r,high=spy?1149-11*q-20*w:1285-31*q-41*w
  const foot=spy?-465+175*q+157*h:-661+73*q+180*h
  const cap=spy?142+40*q+22*h:-119+35*q+23*h
  return p.set(x*d.half,(low+(high-low)*v+(spy?6:9)*v*(1-v))*.001,
    (foot+(cap-foot)*v-(spy?15:13)*v*(1-v))*.001)
}
const count=20
const v3=()=>new Vector3()
// Each station on the rubber has its own surface normal. The glTF
// carries the metal bows, rivets and rubber in three existing batches.
// Deform the small residual bend in their local coordinates while the
// centre frame handles rigid motion, including temporal reprojection.
function mechanism(shell,d,side){
  const blade=shell.getObjectByName(side?'bladeR':'bladeL')
  const spring=shell.getObjectByName(side?'springR':'springL')
  const hinge=v3().fromArray(d.neck[side])
  const arm=new Matrix4(),basis=new Matrix4(),relative=new Matrix4()
  const line=Array.from({length:count+1},()=>new Matrix4())
  const inverse=line.map(()=>new Matrix4())
  const hub=line[count/2]
  const point=v3(),right=v3(),across=v3(),up=v3(),along=v3()
  const knuckle=v3(),axis=v3(),base=v3(),joint=v3()
  const inverseArm=new Matrix4(),initial=new Matrix4()
  const master=new Matrix4()
  function rail(angle){
    for(let i=0;i<=count;i++){
      const {x,v}=contact(d,side,i/count,angle)
      surface(d,x,v,point)
      surface(d,x+.0001,v,right).sub(point)
      surface(d,x,v+.0001,up).sub(point)
      up.cross(right).normalize()
      const q=contact(d,side,i/count+.0001,angle)
      surface(d,q.x,q.v,along).sub(point).normalize()
      across.crossVectors(along,up).normalize()
      up.crossVectors(across,along)
      line[i].makeBasis(along,up,across).setPosition(point)
    }
    // The arm swivels at the scuttle and telescopes slightly as the
    // sprung bows are pushed over the curved corners of the glass.
    knuckle.set(0,.028,0).applyMatrix4(hub)
    axis.subVectors(knuckle,hinge)
    up.setFromMatrixColumn(hub,1)
    across.crossVectors(axis,up).normalize()
    up.crossVectors(across,axis).normalize()
    arm.makeBasis(axis,up,across).setPosition(hinge)
  }
  rail(0)
  inverseArm.copy(arm).invert()
  initial.copy(hub)
  line.forEach((m,i)=>inverse[i].copy(m).invert())
  blade.matrixAutoUpdate=spring.matrixAutoUpdate=false
  // Attribute layout and pipeline keys stay unchanged. Keep the rest
  // position as an absolute reference, never integrate a displaced one.
  const meshes=blade.children.map(mesh=>{
    mesh.updateMatrix()
    const {position,normal}=mesh.geometry.attributes
    const points=new Float32Array(position.count*7)
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrix)
      point.toArray(points,i*7)
      right.fromBufferAttribute(normal,i).toArray(points,i*7+3)
      // The parked rail is monotonic in X, even at the side posts.
      let lo=0,hi=count
      for(let j=0;j<10;j++){
        const u=(lo+hi)*.5
        if(contact(d,side,u/count,0).x*d.half<point.x)lo=u
        else hi=u
      }
      points[i*7+6]=clamp((lo+hi)*.5,0,count-.001)
    }
    // Re-centre the signed normalized meshopt positions on the blade
    // so that bending never saturates a component at the old AABB.
    mesh.position.setFromMatrixPosition(initial)
    mesh.scale.setScalar(.34)
    mesh.updateMatrix()
    mesh.frustumCulled=false
    return {position,normal,points}
  })
  base.setFromMatrixPosition(initial)
  relative.copy(initial).invert()
  return angle=>{
    rail(angle)
    spring.matrix.multiplyMatrices(arm,inverseArm)
    blade.matrix.multiplyMatrices(hub,relative)
    spring.matrixWorldNeedsUpdate=blade.matrixWorldNeedsUpdate=true
    master.copy(blade.matrix).invert()
    for(let i=0;i<=count;i++)line[i].premultiply(master).multiply(inverse[i])
    const m=basis.elements
    for(const {position,normal,points} of meshes){
      for(let i=0;i<position.count;i++){
        const offset=i*7,t=points[offset+6],n=t|0,k=t-n
        const a=line[n].elements,b=line[n+1].elements
        for(let j=0;j<16;j++)m[j]=a[j]+(b[j]-a[j])*k
        joint.fromArray(points,offset).applyMatrix4(basis).sub(base).multiplyScalar(1/.34)
        position.setXYZ(i,joint.x,joint.y,joint.z)
        up.fromArray(points,offset+3).transformDirection(basis)
        normal.setXYZ(i,up.x,up.y,up.z)
      }
      position.needsUpdate=normal.needsUpdate=true
    }
  }
}
export function linkage(shell,spy){
  let last=0,pair
  return angle=>{
    if(angle===last)return
    pair??=positions.map((_,i)=>mechanism(shell,spy?roadster:coupe,i))
    for(const move of pair)move(angle)
    last=angle
  }
}
