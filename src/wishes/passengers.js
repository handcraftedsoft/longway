import {BufferAttribute,BufferGeometry} from 'three/webgpu'
import {group,mesh} from '../encounters/shape.js'
import {fabrics} from './materials.js'
import {rig} from './rig.js'

async function sculpt(){
  let worker
  try{
    worker=new Worker(new URL('./sculpt.worker.js',import.meta.url),{type:'module'})
    return await new Promise((resolve,reject)=>{
      worker.onmessage=e=>resolve(e.data)
      worker.onerror=worker.onmessageerror=reject
    })
  }catch{
    // Some embedded browsers restrict module workers. The same local
    // generators also work on the main thread.
    const [girl,dog]=await Promise.all([import('./outfit.js'),import('./doodle.js')])
    return {...girl.passenger(),...dog.labradoodle()}
  }finally{worker?.terminate()}
}

function surface({p,c,n,idx,st,count}){
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(p,3))
  g.setAttribute('normal',new BufferAttribute(n,3))
  g.setAttribute('color',new BufferAttribute(c,3))
  if(st)g.setAttribute('uv',new BufferAttribute(st,2))
  g.setIndex(new BufferAttribute(idx,1))
  g.userData.fullCount=count
  g.setDrawRange(count,idx.length-count)
  return g
}

function detail(renderer,scene,camera,geometry){
  const a=camera.matrixWorld.elements,b=this.matrixWorld.elements
  const d2=(a[12]-b[12])**2+(a[13]-b[13])**2+(a[14]-b[14])**2
  const near=d2<Math.max(5,1.55*camera.projectionMatrix.elements[5]**2)
  const n=geometry.userData.fullCount
  if(near)geometry.setDrawRange(n,geometry.index.count-n)
  else geometry.setDrawRange(0,n)
}

// Build once, off the scene. Register the joints with both velocity and
// shadow passes before compiling the driving lens and the mirrors.
export function passengers(body,light,coachwork){
  const root=group()
  root.name="Denis's Daughter's Wishes"
  root.visible=false
  let pending
  async function board(build,compile){
    const parts=await build()
    const materials=fabrics(light)
    const shapes=new Map()
    function fit(parent,name,finish,x,y,z){
      if(!shapes.has(name))shapes.set(name,surface(parts[name]))
      const o=mesh(parent,shapes.get(name),materials[finish],x,y,z)
      o.onBeforeRender=detail
      coachwork.add(o)
      return o
    }
    const actors=rig(root,fit)
    if(compile){
      root.visible=true
      await compile(root)
      root.visible=false
    }
    // Attach alongside the driver. The dashboard itself is removed
    // for exterior and mirror passes, but both passengers stay.
    body.add(root)
    Object.assign(crew,actors)
  }
  const crew={
    root,
    prepare(compile,build=sculpt){return pending??=board(build,compile)},
    get ready(){return !!this.pose},
    update(v){
      if(!this.ready)return
      root.visible=v.wishes===true
      if(root.visible)this.pose(v)
    }
  }
  return crew
}
