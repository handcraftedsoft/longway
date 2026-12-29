import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferAttribute,BufferGeometry,InterleavedBuffer,InterleavedBufferAttribute} from 'three/webgpu'
import {shadowStreams} from '../src/sun-streams.js'

function fixture(t){
  const prev=globalThis.GPUBufferUsage
  globalThis.GPUBufferUsage={VERTEX:32,INDEX:16}
  t.after(()=>{if(prev)globalThis.GPUBufferUsage=prev;else delete globalThis.GPUBufferUsage})
  const data=new WeakMap(),owners=new WeakSet(),local=[]
  const device={createBuffer({size}){
    const buffer={size,bytes:new ArrayBuffer(size),deaths:0,getMappedRange(){return this.bytes},unmap(){},destroy(){this.deaths++}}
    local.push(buffer)
    return buffer
  }}
  const renderer={backend:{device,get:a=>data.get(a)},
    _geometries:{has:g=>owners.has(g),initGeometry:g=>owners.add(g)},
    _attributes:{disposeVersion:0,update(a){
      if(!data.has(a))data.set(a,{buffer:{version:a.version}})
      data.get(a).buffer.version=a.version
    }}}
  const triangle=()=>{
    const g=new BufferGeometry()
    g.setAttribute('position',new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,1,0]),3))
    g.setIndex([0,1,2])
    return g
  }
  return {bind:shadowStreams(renderer),triangle,renderer,local,data}
}

test('Opaque casters reuse native buffers on the first sun exposure and after a strap moves',t=>{
  const {bind,triangle,renderer,local,data}=fixture(t)
  const g=triangle(),p=g.attributes.position
  g.setIndex([0,1,2,1,0,2]);g.userData.fullCount=3
  const {index,base,size}=bind(g)
  assert.equal(size,3)
  assert.equal(data.get(p).buffer,base)
  assert.equal(data.get(g.index).buffer,index)
  p.setZ(0,.023)
  p.needsUpdate=true
  assert.equal(bind(g).base.version,1)
  data.delete(p)
  renderer._attributes.disposeVersion++
  assert.notEqual(bind(g).base,base)
  assert.equal(bind(g).index,index)
  g.dispose()
  assert.equal(local.length,0)
})

test('Adjacent tiles retain full shadow connectivity independently of the camera culler',t=>{
  const {bind,triangle,local,data}=fixture(t)
  const [a,b,c]=Array.from({length:3},triangle)
  const profile=new Uint16Array([0,1,2])
  for(const g of [a,b,c])g.userData.shadowIndices=profile
  const shared=bind(a).index
  assert.equal(data.has(a.index),false)
  assert.equal(bind(b).index,shared)
  assert.equal(local.length,1)
  a.dispose()
  assert.equal(shared.deaths,0)
  b.dispose()
  assert.equal(shared.deaths,1)
  assert.notEqual(bind(c).index,shared)
  c.dispose()
  assert.equal(local[1].deaths,1)
})

test('Cutout shadows decode normalised UVs only on demand and leave the borrowed buffers alive',t=>{
  const {bind,triangle,local}=fixture(t),g=triangle()
  g.setAttribute('uv',new BufferAttribute(new Uint16Array([0,0,65535,0,0,65535]),2,true))
  const {base}=bind(g)
  assert.equal(local.length,0)
  const mask=bind(g,true).uv
  assert.deepEqual([...new Float32Array(mask.bytes)],[0,0,1,0,0,1])
  assert.equal(bind(g,true).uv,mask)
  assert.equal(bind(g).base,base)
  g.dispose()
  assert.equal(mask.deaths,1)
  const h=triangle()
  h.setAttribute('position',new InterleavedBufferAttribute(new InterleavedBuffer(
    new Float32Array([0,1,2,7,3,4,5,8,6,7,8,9]),4),3,0))
  const packed=bind(h).base
  assert.deepEqual([...new Float32Array(packed.bytes)],[0,1,2,3,4,5,6,7,8])
  h.dispose()
  assert.equal(packed.deaths,1)
})
