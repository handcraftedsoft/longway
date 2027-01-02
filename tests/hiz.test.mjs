import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createHiZ,hizOcclusionWGSL,hizMipDimensions,packHiZUniforms,HIZ_WIDTH,HIZ_HEIGHT,HIZ_MIPS,HIZ_UNIFORM_FLOATS} from '../src/hiz.js'

if(typeof globalThis.GPUTextureUsage==='undefined'){
  globalThis.GPUTextureUsage={STORAGE_BINDING:0x08,TEXTURE_BINDING:0x04}
}
if(typeof globalThis.GPUBufferUsage==='undefined'){
  globalThis.GPUBufferUsage={UNIFORM:0x40,COPY_DST:0x08}
}

function mockRenderer(){
  const textures=[],buffers=[],dispatches=[],writes=[]
  const device={
    createTexture(desc){
      const tex={desc,destroyed:false,createView(v){return {tex,v}},destroy(){this.destroyed=true}}
      textures.push(tex)
      return tex
    },
    createBuffer(desc){
      const buf={desc,destroyed:false,destroy(){this.destroyed=true}}
      buffers.push(buf)
      return buf
    },
    createShaderModule(desc){return {desc}},
    createComputePipeline(desc){return {desc,getBindGroupLayout(){return {}}}},
    createBindGroup(desc){return {desc}},
    queue:{
      writeBuffer(buf,off,data,dOff,size){writes.push({buf,off,len:size??data.length??data.byteLength,mode:data[32]})}
    }
  }
  const map=new WeakMap()
  const renderer={
    backend:{
      device,
      get(obj){
        if(!map.has(obj))map.set(obj,{texture:device.createTexture({label:'mock'})})
        return map.get(obj)
      }
    }
  }
  const encoder={
    beginComputePass(desc){
      return {
        setPipeline(){},
        setBindGroup(){},
        dispatchWorkgroups(x,y=1,z=1){dispatches.push({label:desc?.label,x,y,z})},
        end(){}
      }
    }
  }
  return {renderer,encoder,textures,buffers,dispatches,writes}
}

test('Hi-Z pyramid dimensions halve cleanly from 256x144 down to 16x9',()=>{
  assert.deepEqual(hizMipDimensions(0),[HIZ_WIDTH,HIZ_HEIGHT])
  assert.deepEqual(hizMipDimensions(2),[64,36])
  assert.deepEqual(hizMipDimensions(HIZ_MIPS-1),[16,9])
})

test('packHiZUniforms writes aligned 48-float uniform block with active scale and safe pads',()=>{
  const out=new Float32Array(HIZ_UNIFORM_FLOATS)
  const prevVP=new T.Matrix4().makeTranslation(1,2,3)
  const currVP=new T.Matrix4().makeTranslation(4,5,6)
  packHiZUniforms(out,{prevVP,currVP,validMask:3,motionPad:1.25,eye:new T.Vector3(7,8,9),srcW:1920,srcH:1080})
  assert.equal(out[12],1)
  assert.equal(out[28],4)
  assert.equal(out[32],3)
  assert.equal(out[33],1.25)
  assert.ok(out[36]>0&&out[37]>0,'cockpit UV pad must be positive')
  assert.equal(out[40],7)
  assert.equal(out[42],9)
  assert.equal(out[46],240)
  assert.equal(out[47],135)
})

test('hizOcclusionWGSL binds requested slots and handles large mip footprints',()=>{
  const code=hizOcclusionWGSL(7,8)
  assert.match(code,/@group\(0\) @binding\(7\) var hizTex:texture_2d_array<f32>;/)
  assert.match(code,/@group\(0\) @binding\(8\) var<uniform> hiz:HiZ;/)
  assert.match(code,/for\(var y=lo\.y;y<=hi\.y;y\+\+\)/)
})

test('createHiZ desktop mode builds 2-pass 2-layer cockpit pyramid + 4x4 linear depth and disables on cuts/teleports',()=>{
  const {renderer,encoder,textures,dispatches}=mockRenderer()
  const hiz=createHiZ(renderer,true)
  assert.equal(textures[0].desc.size[0],HIZ_WIDTH)
  assert.equal(textures[0].desc.size[1],HIZ_HEIGHT)
  assert.equal(textures[0].desc.mipLevelCount,HIZ_MIPS)
  assert.ok(hiz.linView,'desktop HiZ exports 4x4 linear depth view')
  const cam=new T.PerspectiveCamera(58.5,16/9,0.06,41000)
  cam.position.set(0,1.2,0);cam.updateMatrixWorld();cam.updateProjectionMatrix()
  const quat=new T.Quaternion()
  const target={width:1920,height:1080,depthTexture:{},textures:[{},{}]}
  // Before first build: inactive
  assert.equal(hiz.beginView(cam,true,0,true,quat),0)
  // Build frame 1 in cockpit mode: 2 passes (build01 + build234)
  hiz.build(encoder,target,cam,0,true,quat)
  assert.equal(dispatches.length,2)
  assert.deepEqual([dispatches[0].x,dispatches[0].y],[120,68])
  assert.deepEqual([dispatches[1].x,dispatches[1].y],[8,5])
  // Next frame small smooth motion -> mode 3 (world + cockpit)
  cam.position.set(0,1.2,-0.6);cam.updateMatrixWorld()
  assert.equal(hiz.beginView(cam,true,0,true,quat),3)
  // Non-primary view (mirror/probe) -> disabled (mode 0)
  assert.equal(hiz.beginView(cam,false,0,true,quat),0)
  // Head turn inside cockpit -> falls back to world-only (mode 1)
  cam.rotation.y=0.3;cam.updateMatrixWorld()
  assert.equal(hiz.beginView(cam,true,0,true,quat),1)
  // Large teleport (> 4 m) -> disabled (mode 0)
  cam.position.set(0,1.2,-20);cam.updateMatrixWorld()
  assert.equal(hiz.beginView(cam,true,0,true,quat),0)
  // Cut invalidates history
  hiz.nextFrame(true)
  cam.position.set(0,1.2,-0.6);cam.rotation.y=0;cam.updateMatrixWorld()
  assert.equal(hiz.beginView(cam,true,0,true,quat),0)
  hiz.dispose()
  assert.equal(textures[0].destroyed,true)
})

test('createHiZ compact mode allocates 1x1x2 dummy texture and issues zero dispatches',()=>{
  const {renderer,encoder,textures,dispatches}=mockRenderer()
  const hiz=createHiZ(renderer,false)
  assert.deepEqual(textures[0].desc.size,[1,1,2])
  assert.equal(textures[0].desc.mipLevelCount,1)
  assert.equal(hiz.linView,null)
  const cam=new T.PerspectiveCamera(58.5,16/9,0.06,41000)
  hiz.build(encoder,{width:1920,height:1080,depthTexture:{},textures:[{},{}]},cam,0,true)
  assert.equal(dispatches.length,0)
  assert.equal(hiz.beginView(cam,true,0,true),0)
  hiz.dispose()
})
