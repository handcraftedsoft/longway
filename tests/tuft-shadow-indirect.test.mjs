import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Matrix4,Frustum} from 'three/webgpu'
import {tuftShadow} from '../src/tuft-shadow.js'

test('tuftShadow GPU compute compaction dispatches per-cascade cull and issues single drawIndirect',t=>{
  const prev=globalThis.GPUBufferUsage
  globalThis.GPUBufferUsage={COPY_DST:8,COPY_SRC:4,UNIFORM:64,STORAGE:128,INDIRECT:256}
  t.after(()=>{if(prev)globalThis.GPUBufferUsage=prev;else delete globalThis.GPUBufferUsage})

  const dispatches=[],clears=[],indirects=[],writes=[]
  const device={
    createBuffer(desc){return {desc}},
    createBindGroup(desc){return {desc}},
    createSampler(){return {}},
    createShaderModule(desc){return {desc}},
    createRenderPipeline(desc){return {desc,getBindGroupLayout(){return {}}}},
    createComputePipeline(desc){return {desc,getBindGroupLayout(){return {}}}},
    queue:{writeBuffer(b,o,d){writes.push({b,o,d})}}
  }
  const renderer={initTexture(){},backend:{device,get(){return {texture:{createView(){}}}}}}
  const cast=tuftShadow(renderer,{},{size:1024*32},4096)
  assert.equal(typeof cast.compact,'function')

  const enc={
    clearBuffer(b,o,s){clears.push({b,o,s})},
    beginComputePass(desc){
      return {
        setPipeline(){},setBindGroup(){},
        dispatchWorkgroups(x){dispatches.push({label:desc.label,x})},
        end(){}
      }
    }
  }
  const spans=[{first:0,last:300,lo:-100,hi:100},{first:300,last:700,lo:-400,hi:400}]
  const proj=new Matrix4().makeOrthographic(-50,50,50,-50,-200,200)
  const frustum=new Frustum().setFromProjectionMatrix(proj)
  const layer={axis:new Vector3(1,0,0),pos:new Vector3(0,0,0),r:49,projected:{value:proj},frustum}

  cast.compact(enc,layer,1,300,500,700,spans,400)
  assert.equal(clears.length,1)
  assert.equal(dispatches.length,1)
  assert.equal(dispatches[0].label,'Tussock / shadow compact')
  assert.equal(dispatches[0].x,Math.ceil(700/128))

  const pass={
    setPipeline(){},setBindGroup(){},
    draw(){throw new Error('Expected drawIndirect, not direct draw')},
    drawIndirect(buf,off){indirects.push({buf,off})}
  }
  const draws=cast(pass,layer,1,300,500,700,spans,400)
  assert.equal(draws,1)
  assert.equal(indirects.length,1)
  assert.equal(indirects[0].off,0)
})
