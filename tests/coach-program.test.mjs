import assert from 'node:assert/strict'
import test from 'node:test'
import {Group,Mesh,MeshStandardNodeMaterial,MeshBasicNodeMaterial,MeshPhysicalNodeMaterial,DoubleSide,Texture} from 'three/webgpu'
import {float,vec3} from 'three/tsl'
import {coachLight} from '../src/coach-light.js'
import {sharedFinish} from '../src/coach-program.js'

test('the phone reuses a finish program while keeping per-part uniforms and attributes',()=>{
  const plain=new MeshStandardNodeMaterial({roughness:.39,color:0x28261e})
  const lit=new MeshStandardNodeMaterial({roughness:.15,color:0x923121})
  lit.emissiveNode=vec3(.32,.08,.04)
  lit.receiverNode=float(.625)
  lit.normalNode=vec3(0,0,1)
  lit.aoNode=float(.83)
  sharedFinish([plain,lit])
  for(const key of ['normalNode','emissiveNode','receiverNode','aoNode']){
    assert.ok(plain[key]?.isNode)
    assert.equal(plain[key],lit[key])
  }
  assert.equal(plain.color.getHex(),0x28261e)
  assert.equal(lit.color.getHex(),0x923121)
  assert.equal(plain.roughness,.39)
  assert.equal(lit.roughness,.15)
  assert.equal(plain.roughnessNode,null)
})

test('the compact cabin separates moving geometry, mirrors, lacquer and the scan maps',()=>{
  const body=new Group()
  const fit=material=>{
    body.add(new Mesh(undefined,material))
    return material
  }
  const dial=fit(new MeshBasicNodeMaterial()),radio=fit(new MeshBasicNodeMaterial())
  const mirror=fit(new MeshBasicNodeMaterial())
  mirror.receiverNode=float(-1)
  const hood=fit(new MeshPhysicalNodeMaterial({clearcoat:.81}))
  const wrist=fit(new MeshStandardNodeMaterial())
  wrist.positionNode=vec3(0)
  const brushed=fit(new MeshStandardNodeMaterial()),buckle=fit(new MeshStandardNodeMaterial())
  const shell=fit(new MeshStandardNodeMaterial({side:DoubleSide}))
  const scan=()=>fit(new MeshStandardNodeMaterial({
    map:new Texture(),metalnessMap:new Texture(),roughnessMap:new Texture(),normalMap:new Texture(),side:DoubleSide
  }))
  const leather=scan(),handle=scan()
  const list=[dial,radio,mirror,hood,wrist,brushed,buckle,shell,leather,handle]
  const before=list.map((m,i)=>m.colorNode=vec3(.01*i))
  coachLight(body,{})
  assert.equal(dial.colorNode,radio.colorNode)
  assert.equal(brushed.colorNode,buckle.colorNode)
  assert.equal(leather.colorNode,handle.colorNode)
  assert.notEqual(leather.normalMap,handle.normalMap)
  assert.notEqual(leather.colorNode,brushed.colorNode)
  for(const i of [2,3,4,7])assert.equal(list[i].colorNode,before[i])
})
