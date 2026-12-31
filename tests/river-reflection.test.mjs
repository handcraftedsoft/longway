import {test} from 'node:test'
import assert from 'node:assert/strict'
import {basinData,lakes} from '../src/basin.js'
import {reflectionRange,needsBlur} from '../src/water-visibility.js'

test('Only mirrors close to an actual lake surface can contribute blurred reflections',()=>{
  const data=basinData(0,0)
  const blur=reflectionRange(data.cells,lakes[0][2])
  const patch={visible:true,userData:{blur}}
  assert.ok(blur.low<4.1-.451&&blur.high>4.1+.451)
  for(const [, ,side, ,level] of lakes)assert.equal(needsBlur(patch,level),side>0,'lake envelope at '+level)
  for(const side of [-1,0]){
    const other={visible:true,userData:{blur:reflectionRange(data.cells,side)}}
    assert.equal(needsBlur(other,4.1),false)
  }
  patch.visible=false
  assert.equal(needsBlur(patch,4.1),false)
})

test('Both displaced wave extrema include the projection fade and a safety margin',()=>{
  const cells=new Float32Array([0,4,0,0,1,.2,1,0,0,4.2,0,1,1,.37,1,0])
  const patch={visible:true,userData:{blur:reflectionRange(cells,1)}}
  for(const level of [4-.2-.451,4.2+.37+.451])assert.equal(needsBlur(patch,level),true)
  for(const level of [4-.2-.5,4.2+.37+.5])assert.equal(needsBlur(patch,level),false)
})

import {PerspectiveCamera,Frustum,Matrix4,Vector3,WebGPUCoordinateSystem} from 'three/webgpu'
import {patchList} from '../src/patch-list.js'

test('Ordered water keeps every possible sample row for a jittered eye and a shifted origin',()=>{
  const camera=new PerspectiveCamera(36,16/9,.059,41000),m=new Matrix4()
  camera.coordinateSystem=WebGPUCoordinateSystem
  const records=new Uint32Array(3),draw=new Uint32Array(5),f=new Frustum()
  const patch=new Float32Array([0,4.125,0,170,12,.081,16,7+15*8+65*128])
  let hits=0,skipped=0
  for(const dz of [-1800,0,32400])for(const jitter of [-.43,0,.29]){
    camera.position.set(0,8,0)
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[9]+=jitter/540
    camera.updateMatrixWorld()
    m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    f.setFromProjectionMatrix(m,WebGPUCoordinateSystem)
    for(let z=170;z<=5540;z+=17){
      patch[2]=-z-dz
      const list=(rows=540)=>patchList(patch,f.planes,dz,records,draw,true,null,m.elements,rows)
      assert.equal(list(0),1)
      const kept=list()
      const top=new Vector3(0,patch[1]+patch[5],-z-patch[6]).project(camera)
      const bottom=new Vector3(0,patch[1]-patch[5],-z+patch[6]).project(camera)
      if(Math.ceil((1-top.y)*540-.5)<=Math.floor((1-bottom.y)*540-.5)){
        hits++
        assert.equal(kept,1)
      }
      if(!kept){
        assert.equal(draw[0],0)
        skipped++
      }
    }
  }
  assert.ok(hits>100&&skipped>100)
})
