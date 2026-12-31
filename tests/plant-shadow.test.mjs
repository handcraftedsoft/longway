import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Matrix4} from 'three/webgpu'
import {plantPages} from '../src/plant-pages.js'
import {tuftShadow} from '../src/tuft-shadow.js'
import {TILE,originAt,rng} from '../src/route.js'

test('Sun draw spans contain every accepted root across prefetch, late tiles and origin shifts',t=>{
  if(!globalThis.GPUBufferUsage){
    globalThis.GPUBufferUsage={COPY_DST:8,COPY_SRC:4,UNIFORM:64}
    t.after(()=>{delete globalThis.GPUBufferUsage})
  }
  const buffer=({size})=>({size,words:new Uint32Array(size/4)})
  const device={
    createBuffer:buffer,createBindGroup(){},createSampler(){},createShaderModule(){},
    createRenderPipeline(){return {getBindGroupLayout(){}}},
    createCommandEncoder(){return {
      copyBufferToBuffer(a,i,b,j,n){b.words.set(a.words.subarray(i/4,(i+n)/4),j/4)},
      finish(){}
    }},
    queue:{
      writeBuffer(dst,off,a,start=0,length=a.length){
        const words=new Uint32Array(a.buffer,a.byteOffset,a.length)
        dst.words.set(words.subarray(start,start+length),off/4)
      },
      submit(){}
    }
  }
  const renderer={initTexture(){},backend:{device,get(){return {texture:{createView(){}}}}}}
  const roots=buffer({size:32768*32}),verge={source:buffer({size:512*1024})}
  const update=plantPages(device,roots,verge,20000)
  const shadow=tuftShadow(renderer,{},roots),values=new Float32Array(roots.words.buffer)
  const corridor=new Map(),r=rng(3347)
  function population(n,tree){
    const data=new Float32Array(8*n)
    for(let i=0;i<n;i++)data.set([r()*75,0,-r()*TILE,tree?11*r():1,tree?16*r():.44,tree?43:11,r(),1],8*i)
    // A large crown crosses a cell boundary. Its centre sits outside
    // the nominal tile and outside the raw 49 m clipping volume.
    if(tree)data.set([2,0,13.25,23,21,6,.2,.8],0)
    return data
  }
  function add(i){
    corridor.set(i,{grass:population(3901,false),shrubs:population(703,true),
      conifers:population(559,true),highCrowns:population(33,true),
      tussocks:population(121,false),sward:new Uint32Array(2048)})
  }
  for(let i=-12;i<=24;i++)if(i!==7)add(i)
  let accepted=0,saved=0,submitted=0
  function verify(s,prefetch){
    const {size,meadow,trees,spans}=update(s,corridor,prefetch)
    assert.equal(spans[0].first,0)
    assert.equal(spans.at(-1).last,size)
    for(const [cascade,radius] of [[1,49],[2,325]]){
      const z=Math.fround(originAt(s)-s)
      const layer={axis:new Vector3(1,0,0),pos:new Vector3(0,0,z),r:radius,projected:{value:new Matrix4()}}
      const seen=new Uint8Array(size),ranges=[]
      const pass={setPipeline(){},setBindGroup(){},draw(n,count,v,first){
        assert.equal(n,4)
        assert.equal(v,0)
        assert.ok(count>0&&first>=0&&first+count<=size)
        ranges.push(count)
        for(let i=first;i<first+count;i++)seen[i]++
      }}
      const draws=shadow(pass,layer,cascade,meadow,trees,size,spans)
      assert.equal(draws,ranges.length)
      assert.ok(draws<=(cascade===1?2:1))
      for(let i=0;i<size;i++){
        const belongs=cascade===1?i<meadow||i>=trees:i>=meadow
        if(!belongs){assert.equal(seen[i],0);continue}
        submitted++
        if(!seen[i])saved++
        const k=i*8
        const pad=Math.fround(radius+Math.fround(Math.max(values[k+3],values[k+4])*Math.fround(1.15)))
        if(Math.abs(Math.fround(values[k+2]-z))<=pad){
          assert.equal(seen[i],1)
          accepted++
        }
      }
    }
  }
  for(const s of [895.2,897.5,899.99,900,900.01,1079.9,1080])verify(s,true)
  add(7)
  verify(1080,'complete')
  for(const s of [1259.9,1260,2698,2700,896,-904,-900,-877])verify(s,true)
  assert.ok(accepted>20000)
  assert.ok(saved>.35*submitted)
})

test('Near light includes the standalone shrub band without including remote impostors',t=>{
  if(!globalThis.GPUBufferUsage){
    globalThis.GPUBufferUsage={COPY_DST:8,COPY_SRC:4,UNIFORM:64}
    t.after(()=>{delete globalThis.GPUBufferUsage})
  }
  const settings=[]
  const device={
    createBuffer:b=>b,createSampler(){},createShaderModule(){},createBindGroup(){},
    createRenderPipeline(){return {getBindGroupLayout(){}}},
    createCommandEncoder(){return {copyBufferToBuffer(){},finish(){}}},
    queue:{submit(){},writeBuffer(target,offset,words){
      if(words instanceof Float32Array)settings.push(words.slice())
    }}
  }
  const roots={size:65536},verge={source:{size:16384}}
  const renderer={initTexture(){},backend:{device,get(){return {texture:{createView(){}}}}}}
  const frame=plantPages(device,roots,verge,256),cast=tuftShadow(renderer,{},roots)
  const shoot=(kind,opacity=1,height=3)=>[2,0,-.23,1.7,height,kind,.28,opacity]
  for(const id of [3,5,-5]){
    const s=id*TILE,z=originAt(s)-s
    const corridor=new Map([[id,{grass:new Float32Array(shoot(11)),
      shrubs:new Float32Array([...shoot(6),...shoot(6,-1.3),...shoot(6,1,.34)]),
      conifers:new Float32Array(shoot(43)),sward:new Uint32Array(0)}],
      [id+6,{highCrowns:new Float32Array(shoot(6))}]])
    const {meadow,shrubEnd,trees,size,spans}=frame(s,corridor,false)
    assert.deepEqual([meadow,shrubEnd,trees,size],[1,4,5,6])
    for(const cascade of [1,2]){
      const layer={axis:new Vector3(1,0,0),pos:new Vector3(0,0,z),r:cascade===1?49:325,projected:{value:new Matrix4()}}
      const calls=[],pass={setPipeline(){},setBindGroup(){},draw(n,count,start,first){
        assert.equal(n,4)
        calls.push([first,first+count])
      }}
      const drawCount=cast(pass,layer,cascade,meadow,trees,size,spans,shrubEnd)
      assert.equal(drawCount,calls.length)
      assert.deepEqual(calls,cascade===1?[[0,1],[1,4],[5,6]]:[[1,6]])
      assert.deepEqual([...settings.at(-1).slice(18,20)],[1,4])
    }
  }
})
