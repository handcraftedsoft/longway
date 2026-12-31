import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {stripRange} from '../src/strip-range.js'
import {groundView} from '../src/relief.js'
import {stripIndex} from '../src/italy/strips.js'
import {masonry} from '../src/italy/kit.js'
import {extent} from '../src/extent.js'
import {rng} from '../src/route.js'

const vector=new T.Vector3()
test('The district can disappear for a probe and return for the primary view without an empty draw',()=>{
  const mesh=new T.Mesh()
  mesh.geometry.userData.strips=new Float32Array([-2,0,-3,2,6,3,0,18])
  const group=new T.Group(),ground=new T.Mesh()
  group.position.z=-150
  ground.geometry.boundingBox=new T.Box3(new T.Vector3(-9,-1,-5),new T.Vector3(9,1,5))
  const clip=groundView(new Map([[0,{district:[mesh],ground,group}]]))
  const camera=new T.PerspectiveCamera(50,1,.1,500)
  camera.coordinateSystem=T.WebGPUCoordinateSystem
  camera.projectionMatrix.makePerspective(-.05,.05,.05,-.05,.1,500,T.WebGPUCoordinateSystem,true)
  for(const hidden of [true,false,true,false]){
    camera.position.set(hidden?280:0,2,0)
    camera.updateMatrixWorld()
    clip(camera,hidden?{isCubeRenderTarget:true}:null,{submit(){}},0)
    assert.equal(mesh.layers.test(camera.layers),!hidden)
    assert.equal(mesh.geometry.drawRange.count,hidden?0:18)
    assert.equal(mesh.visible,true)
  }
})

const checkBox=(a,i,p,idx)=>{
  for(let j=a[i+6];j<a[i+7];j++)for(let k=0;k<3;k++){
    const v=p[3*idx[j]+k]
    assert.ok(a[i+k]<=v&&a[i+3+k]>=v)
  }
}
test('The district index keeps every oriented triangle, its full span and the original winding',()=>{
  const r=rng(30846)
  const p=Float32Array.from({length:3000*3},(_,i)=>r()*[20,50,170][i%3])
  const idx=Uint16Array.from({length:18000},()=>Math.floor(r()*3000))
  function triangles(){
    const all=[]
    for(let i=0;i<idx.length;i+=3)all.push(idx[i]*2**32+idx[i+1]*65536+idx[i+2])
    return all.sort((a,b)=>a-b)
  }
  const before=triangles()
  const a=stripIndex({p,idx,bounds:extent(p)})
  assert.deepEqual(triangles(),before)
  assert.ok(a.length>32&&a.every(Number.isFinite))
  let n=0
  for(let i=0;i<a.length;i+=8){
    assert.equal(a[i+6],n)
    checkBox(a,i,p,idx)
    n=a[i+7]
  }
  assert.equal(n,idx.length)
})

test('View spans are independent for the driver, reflection and shadow, including rebases and sway',()=>{
  for(const axis of [0,2]){
    const m=masonry({start:0})
    m.origin({x:0,h:0,s:0,yaw:axis?Math.PI*.5:0})
    for(let i=0;i<800;i++)m.box(i*.25-100,4,0,.5,8,3)
    const {p,idx,strips}=m.finish()[0].data
    assert.ok(strips?.length>=8*24)
    const visible={start:0,count:0}
    for(const z of [-230,-23,0,41,260]){
      const y=.066
      for(const shift of [-152,-96,38,1,100,0]){
        const lens=new T.OrthographicCamera(-12,12,7,-7,.1,28)
        lens.coordinateSystem=T.WebGPUCoordinateSystem
        lens.position.set(axis?0:shift,y+4,z+(axis?shift:0)+14)
        lens.updateMatrixWorld()
        lens.updateProjectionMatrix()
        const f=new T.Frustum().setFromProjectionMatrix(lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse),T.WebGPUCoordinateSystem)
        stripRange(strips,f,y,z,visible)
        const {start,count}=visible
        assert.equal(count%3,0)
        assert.ok(count<=idx.length*.25)
        if(shift===-152)assert.equal(count,0)
        else assert.ok(count>0)
        for(let j=0;j<idx.length;j+=3){
          if(j>=start&&j<start+count)continue
          const box=new T.Box3()
          for(let k=0;k<3;k++)box.expandByPoint(vector.fromArray(p,idx[j+k]*3))
          box.translate(vector.set(0,y,z)).expandByScalar(.055)
          assert.ok(!f.intersectsBox(box),'clipped a visible triangle at '+shift)
        }
      }
    }
  }
})
