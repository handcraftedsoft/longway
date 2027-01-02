import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {contactPass,contactSoftenWGSL} from '../src/contact.js'

if(typeof globalThis.GPUTextureUsage==='undefined'){
  globalThis.GPUTextureUsage={STORAGE_BINDING:0x08,TEXTURE_BINDING:0x04}
}
if(typeof globalThis.GPUBufferUsage==='undefined'){
  globalThis.GPUBufferUsage={UNIFORM:0x40,COPY_DST:0x08}
}

function mockRenderer(){
  const textures=[],passes=[]
  const device={
    createShaderModule(d){return d},
    createComputePipeline(d){return {d,getBindGroupLayout(){return {}}}},
    createBuffer(d){return {d,destroy(){}}},
    createTexture(d){
      const t={d,destroyed:false,createView(){return {t}},destroy(){this.destroyed=true}}
      textures.push(t)
      return t
    },
    createBindGroup(d){return d},
    createCommandEncoder(){
      return {
        beginComputePass(d){
          passes.push(d?.label||'')
          return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(){},end(){}}
        },
        copyTextureToTexture(){},
        finish(){return {}}
      }
    },
    queue:{writeBuffer(){},submit(){}}
  }
  const map=new WeakMap()
  const renderer={
    initTexture(){},
    backend:{
      device,
      get(obj){
        if(!map.has(obj))map.set(obj,{texture:device.createTexture({label:'mock'})})
        return map.get(obj)
      }
    }
  }
  return {renderer,textures,passes}
}

test('contactSoftenWGSL binds r32uint contact texture and unpacks half-float pairs',()=>{
  const code=contactSoftenWGSL(11)
  assert.match(code,/@group\(0\) @binding\(11\) var contactTex:texture_2d<u32>;/)
  assert.match(code,/unpack2x16float/)
  assert.match(code,/shadowGuard/)
})

test('contactPass horizonsOnly skips full-res out texture and soften pass',()=>{
  const {renderer,textures,passes}=mockRenderer()
  const cp=contactPass(renderer)
  let onDispose=null
  const target={width:1920,height:1080,depthTexture:{},texture:{},addEventListener(e,fn){if(e==='dispose')onDispose=fn}}
  const layer=cp.create(target,true)
  assert.equal(layer.texture,null)
  assert.ok(layer.scratchView)
  assert.equal(textures[0].d.format,'r32uint')
  assert.deepEqual(textures[0].d.size,[960,540,1])
  const cam=new T.PerspectiveCamera(58.5,16/9,0.06,41000)
  cam.updateProjectionMatrix()
  layer.draw(cam,0,0)
  assert.deepEqual(passes,['Ground contact / horizons'])
  onDispose()
  assert.equal(textures[0].destroyed,true)
  cp.dispose()
})

test('contactPass full mode preserves out texture and both horizons+soften passes for film',()=>{
  const {renderer,passes}=mockRenderer()
  const cp=contactPass(renderer)
  const target={width:1920,height:1080,depthTexture:{},texture:{},addEventListener(){}}
  const layer=cp.create(target,false)
  assert.ok(layer.texture)
  const cam=new T.PerspectiveCamera(36,16/9,0.06,41000)
  cam.updateProjectionMatrix()
  layer.draw(cam,0,0)
  assert.deepEqual(passes,['Ground contact / horizons','Ground contact / soften'])
  cp.dispose()
})
