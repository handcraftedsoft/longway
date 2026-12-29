import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,BufferAttribute,StorageBufferAttribute} from 'three/webgpu'
import {basinData,lakes} from '../src/basin.js'
import {generatedInstances,staticVertices,releaseUploads} from '../src/gpu.js'
import {makeTile} from '../src/tiles.js'
import {levels} from '../src/relief.js'

function recordingBackend(t,paired=true){
  const rows=new WeakMap(),transfers=[]
  if(!globalThis.GPUBufferUsage){
    globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,STORAGE:4,COPY_DST:8}
    t.after(()=>{delete globalThis.GPUBufferUsage})
  }
  const backend={
    device:{createBuffer:desc=>desc,queue:{writeBuffer(...args){transfers.push(args)}}},
    get(attr){if(!rows.has(attr))rows.set(attr,{});return rows.get(attr)},
    createAttribute(a){transfers.push(a.array.byteLength)},
    createIndexAttribute(a){transfers.push('wide')}
  }
  releaseUploads(backend,paired)
  return {backend,transfers}
}

test('Culled landscape instances have no host mirror or empty transfer, including padded RGB',t=>{
  const {backend,transfers}=recordingBackend(t)
  for(const size of [3,4,16]){
    const a=generatedInstances({backend},18444,size)
    assert.ok(a.isStorageInstancedBufferAttribute)
    assert.equal(a.array.byteLength,0)
    assert.equal(a.count,18444)
    assert.equal(a.itemSize,size===3?4:size)
    assert.equal(backend.get(a).buffer.size,a.count*a.itemSize*4)
  }
  assert.equal(transfers.length,0)
})

test('Uploaded immutable channels lose the host copy and keep the native depth layout',t=>{
  const {backend,transfers}=recordingBackend(t)
  function strip(){
    const geo=new BufferGeometry()
    for(const [id,n] of [['position',3],['uv',2],['state',4]]){
      geo.setAttribute(id,new BufferAttribute(new Float32Array(1101*n),n))
    }
    return geo
  }
  const ground=strip(),rock=strip(),moving=strip()
  staticVertices(ground,true)
  staticVertices(rock)
  assert.ok(rock.boundingSphere)
  for(const group of [ground,rock,moving]){
    for(const a of Object.values(group.attributes)){
      assert.ok(a.array.byteLength>0)
      backend.createAttribute(a)
      assert.equal(transfers.at(-1),a.count*4*a.itemSize)
      assert.equal(a.count,1101)
      assert.equal(a.array.constructor,Float32Array)
    }
  }
  assert.equal(ground.attributes.state.array.length,0)
  assert.equal(ground.attributes.position.array.length,0)
  assert.equal(ground.attributes.uv.array.length,0)
  assert.equal(rock.attributes.position.array.length,0)
  assert.equal(moving.attributes.state.array.length,4404)
})

test('The two-index path preserves every culling quad and LOD tail, keeping large basins wide',t=>{
  const {backend,transfers}=recordingBackend(t)
  const tiles=[2,15,30,58,74].map(id=>levels(makeTile(id,true,null,true).ground))
  const water=lakes.map((_,id)=>basinData(id,0,true))
  assert.ok(water.some(b=>b.p.length/3>65535))
  assert.ok(water.some(b=>b.p.length/3<65535))
  for(const {index,p,lod} of [...tiles,...water]){
    const a=new StorageBufferAttribute(index,1)
    backend.createIndexAttribute(a)
    const wide=p&&p.length/3>65535
    if(wide){
      assert.ok(index instanceof Uint32Array)
      assert.equal(transfers.at(-1),'wide')
      continue
    }
    assert.ok(index instanceof Uint16Array)
    assert.equal(index.length%6,0)
    const [gpu,offset,array]=transfers.at(-1)
    assert.equal(gpu.size,2*index.length)
    assert.equal(offset,0)
    assert.equal(array,index)
    const end=lod?.[0].count??index.length
    const packed=index.slice(),words=new Uint32Array(packed.buffer)
    for(let i=0;i<end;i+=6){
      const a=index[i],b=index[i+2],j=i/2
      words[j]=a|((a+1)<<16)
      words[j+1]=b|(b<<16)
      words[j+2]=(a+1)|((b+1)<<16)
      // The shadow grid begins its second triangle one corner later
      // than the visibility pass. Both preserve winding and diagonal.
      if(lod){
        const tmp=packed[i+3]
        packed[i+3]=packed[i+4]
        packed[i+4]=packed[i+5]
        packed[i+5]=tmp
      }
    }
    assert.deepEqual(packed,index)
  }
})

test('Desktop discards static survey arrays without changing the desktop storage index format',t=>{
  const {backend,transfers}=recordingBackend(t,false)
  const geo=new BufferGeometry()
  const a=new BufferAttribute(new Float32Array(9000),3)
  geo.setAttribute('position',a)
  staticVertices(geo)
  backend.createAttribute(a)
  backend.createIndexAttribute(new StorageBufferAttribute(new Uint16Array(100),1))
  assert.equal(a.array.byteLength,0)
  assert.equal(a.count,3000)
  assert.deepEqual(transfers,[36000,'wide'])
})

test('Cutout and animated sources survive, even after native indices have left the CPU',t=>{
  const {backend}=recordingBackend(t)
  const oak=new BufferGeometry(),strap=new BufferGeometry()
  for(const g of [oak,strap]){
    g.setAttribute('position',new BufferAttribute(new Float32Array(15000),3))
    g.setAttribute('uv',new BufferAttribute(new Uint16Array(10000),2,true))
    g.setIndex(new BufferAttribute(new Uint16Array(6402),1))
    g.userData.strap=g===strap
    staticVertices(g,true)
    backend.createIndexAttribute(g.index)
    for(const a of Object.values(g.attributes))backend.createAttribute(a)
    assert.equal(g.attributes.uv.array.length,10000)
    assert.equal(g.index.count,6402)
    assert.equal(g.attributes.position.count,5000)
  }
  assert.equal(oak.index.array.length,0)
  assert.equal(oak.attributes.position.array.length,0)
  assert.equal(strap.index.array.length,6402)
  assert.equal(strap.attributes.position.array.length,15000)
})
