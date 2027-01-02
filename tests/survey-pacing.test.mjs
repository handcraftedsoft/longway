import test from 'node:test'
import assert from 'node:assert/strict'
import {Texture} from 'three/webgpu'
import {backgroundPacer,uploadSurvey} from '../src/survey-upload.js'
import {streamPressSurvey,surfaceRange} from '../src/press.js'
import {channelStrip,occlusionStrip} from '../src/survey-strip.js'

test('channelStrip extracts red and blue channels accurately without RGBA padding',()=>{
  const rgba=new Uint8ClampedArray([10,20,30,255, 40,50,60,255, 70,80,90,255])
  assert.deepEqual([...occlusionStrip(rgba)],[10,40,70])
  assert.deepEqual([...channelStrip(rgba,2)],[30,60,90])
})

test('backgroundPacer admits work only in quiet inter-frame slots and backs off under frame pressure',async()=>{
  let clock=1000,pending=0,lastExposure=1000
  const timers=new Map()
  let nextId=1
  const pacer=backgroundPacer({
    now:()=>clock,
    schedule:(fn,ms)=>{const id=nextId++;timers.set(id,{fn,at:clock+ms});return id},
    cancel:id=>{timers.delete(id)},
    getPending:()=>pending,
    getLastExposure:()=>lastExposure
  })

  // Queue two waiters while a frame is in flight.
  pending=1
  const w1=pacer.wait()
  const w2=pacer.wait()
  let r1=false,r2=false
  w1.then(()=>{r1=true})
  w2.then(()=>{r2=true})
  assert.equal(pacer.pending,2)

  // Still pending -> must not admit.
  clock=1022
  pacer.onFrame({gpu:22,ms:24,cpu:5})
  await Promise.resolve()
  assert.equal(r1,false)

  // Clean frame completes in quiet window (elapsed=24 < 33) -> admits exactly ONE waiter.
  pending=0
  clock=1024
  pacer.onFrame({gpu:22,ms:24,cpu:5})
  await w1
  assert.equal(r1,true)
  assert.equal(r2,false)
  assert.equal(pacer.pending,1)

  // Heavy frame under memory pressure (gpu=45, ms=52) -> must NOT admit and escalates cooldown.
  lastExposure=1042
  clock=1068
  pacer.onFrame({gpu:45,ms:52,cpu:9})
  await Promise.resolve()
  assert.equal(r2,false)
  assert.ok(pacer.cooldown>=2)

  // First clean recovery frame is still inside cooldown -> still blocked.
  lastExposure=1084
  clock=1106
  pacer.onFrame({gpu:21,ms:23,cpu:5})
  await Promise.resolve()
  assert.equal(r2,false)

  // Second clean recovery frame clears cooldown -> waiter 2 admitted cleanly.
  lastExposure=1126
  clock=1148
  pacer.onFrame({gpu:21,ms:23,cpu:5})
  await w2
  assert.equal(r2,true)
  assert.equal(pacer.cooldown,0)
  assert.equal(pacer.pending,0)
  assert.equal(timers.size,0)

  // Abort cleans up queued waiter and timer with zero leaks.
  const ac=new AbortController()
  lastExposure=1168
  clock=1170
  const aborted=pacer.wait(ac.signal)
  assert.equal(pacer.pending,1)
  assert.equal(timers.size,1)
  ac.abort(new DOMException('stop','AbortError'))
  await assert.rejects(aborted,{name:'AbortError'})
  assert.equal(pacer.pending,0)
  assert.equal(timers.size,0)

  // Paused / idle state (> 145 ms since last exposure) resolves on short idle timer.
  clock=1400
  let idleDone=false
  const idleWait=pacer.wait().then(()=>{idleDone=true})
  assert.equal(timers.size,1)
  const [entry]=[...timers.values()]
  assert.ok(entry.at-clock<=20)
  clock=entry.at
  entry.fn()
  await idleWait
  assert.equal(idleDone,true)
})

test('uploadSurvey fences every strip and invokes pace around allocation and strips on large surveys',async t=>{
  const saved=globalThis.Worker
  t.after(()=>{if(saved)globalThis.Worker=saved;else delete globalThis.Worker})
  const width=1024,height=512,stripRows=256
  globalThis.Worker=class{
    postMessage(config){
      this.y=config?0:this.y+stripRows
      const pixels=new Uint8Array(width*stripRows*4)
      queueMicrotask(()=>this.onmessage({data:{width,height,y:this.y,rows:stripRows,pixels}}))
    }
    terminate(){}
  }
  const ops=[]
  const queue={
    writeTexture(){ops.push('write')},
    onSubmittedWorkDone(){ops.push('fence');return Promise.resolve()}
  }
  const backend={
    device:{queue,pushErrorScope(){},popErrorScope(){return null}},
    get(){return {texture:{width,height,mipLevelCount:1}}},
    generateMipmaps(){ops.push('mips')}
  }
  const renderer={backend,initTexture(){ops.push('allocate')}}
  const pace=async()=>{ops.push('pace')}
  const map=new Texture()
  map.name='slopes'
  await uploadSurvey(renderer,map,new Blob([]),new AbortController().signal,null,pace)
  assert.deepEqual(ops,[
    'pace','allocate',
    'pace','write','fence',
    'pace','write','fence',
    'pace','mips','fence'
  ])
})

test('streamPressSurvey streams BC5/BC7 band-by-band without full-res RGBA allocation and cleans up scratch textures',async t=>{
  const savedWorker=globalThis.Worker
  const savedUsage=globalThis.GPUTextureUsage
  const savedBufUsage=globalThis.GPUBufferUsage
  t.after(()=>{
    if(savedWorker)globalThis.Worker=savedWorker;else delete globalThis.Worker
    if(savedUsage)globalThis.GPUTextureUsage=savedUsage;else delete globalThis.GPUTextureUsage
    if(savedBufUsage)globalThis.GPUBufferUsage=savedBufUsage;else delete globalThis.GPUBufferUsage
  })
  globalThis.GPUTextureUsage={COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,RENDER_ATTACHMENT:16}
  globalThis.GPUBufferUsage={COPY_SRC:4,COPY_DST:8,UNIFORM:64,STORAGE:128}

  const width=64,height=32,stripRows=16
  globalThis.Worker=class{
    postMessage(config){
      if(config){this.y=0;this.mask=!!config.mask;this.blue=!!config.blue}
      else this.y+=stripRows
      const pixels=new Uint8Array(width*stripRows*(this.mask?1:4))
      const data={width,height,y:this.y,rows:stripRows,pixels}
      if(this.blue)data.blue=new Uint8Array(width*stripRows)
      queueMicrotask(()=>this.onmessage({data}))
    }
    terminate(){}
  }

  const createdTextures=[],createdBuffers=[],copies=[],ranges=[],writes=[]
  let fences=0,paces=0
  const makeTex=desc=>{
    const tex={
      label:desc.label,width:desc.size[0],height:desc.size[1],
      mipLevelCount:desc.mipLevelCount??1,format:desc.format,destroyed:false,
      createView(v){return {tex,v}},
      destroy(){this.destroyed=true}
    }
    createdTextures.push(tex)
    return tex
  }
  const device={
    features:new Set(['texture-compression-bc']),
    pushErrorScope(){},
    popErrorScope(){return null},
    createShaderModule(){return {}},
    createSampler(){return {}},
    createComputePipeline(){return {getBindGroupLayout(){return {}}}},
    createRenderPipelineAsync(){return Promise.resolve({getBindGroupLayout(){return {}}})},
    createBindGroup(){return {}},
    createBuffer(desc){
      const buf={size:desc.size,destroyed:false,destroy(){this.destroyed=true}}
      createdBuffers.push(buf)
      return buf
    },
    createTexture:makeTex,
    createCommandEncoder(){
      return {
        beginComputePass(){return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(){},end(){}}},
        beginRenderPass(){return {setPipeline(){},setBindGroup(){},setViewport(){},setScissorRect(){},draw(){},end(){}}},
        copyTextureToTexture(){},
        copyBufferToTexture(_,dst,size){copies.push({mip:dst.mipLevel,y:dst.origin[1],w:size.width,h:size.height})},
        finish(){return {}}
      }
    },
    queue:{
      writeBuffer(_,__,data){if(data instanceof Uint32Array)ranges.push([...data])},
      writeTexture(dest,pixels,_,extent){writes.push({label:dest.texture.label,y:dest.origin[1],extent,bytes:pixels.byteLength})},
      submit(){},
      onSubmittedWorkDone(){fences++;return Promise.resolve()}
    }
  }
  const gpuMap=new WeakMap()
  const renderer={
    backend:{device,get(obj){return gpuMap.get(obj)}},
    initTexture(tex){
      gpuMap.set(tex,{texture:{label:'compressed:'+tex.name,width:tex.image.width,height:tex.image.height,destroy(){}}})
    }
  }
  const pace=async()=>{paces++}

  // 1. Slopes with keepBlue=true: must allocate bandTex (64x16), halfTex (32x16), topoTex (64x32 r8unorm) — NEVER 64x32 rgba8unorm!
  const slopes=await streamPressSurvey(renderer,'slopes',new Blob([]),new AbortController().signal,{pace,keepBlue:true})
  assert.ok(slopes.map.isCompressedTexture)
  assert.ok(slopes.topo)
  const fullRgba=createdTextures.filter(tex=>tex.width===width&&tex.height===height&&tex.format==='rgba8unorm')
  assert.equal(fullRgba.length,0,'Must never allocate full-res uncompressed RGBA8 texture')
  const bandTex=createdTextures.find(tex=>tex.label==='Survey / band slopes')
  const halfBandTex=createdTextures.find(tex=>tex.label==='Survey / halfBand slopes')
  const halfTex=createdTextures.find(tex=>tex.label==='Survey / half slopes')
  const topoTex=createdTextures.find(tex=>tex.label==='Survey / topo')
  assert.equal(bandTex.height,stripRows)
  assert.equal(bandTex.destroyed,true)
  assert.equal(halfBandTex.width,width>>1)
  assert.equal(halfBandTex.height,stripRows>>1)
  assert.equal(halfBandTex.destroyed,true)
  assert.equal(halfTex.width,width>>1)
  assert.equal(halfTex.height,height>>1)
  assert.equal(halfTex.destroyed,true)
  assert.equal(topoTex.format,'r8unorm')
  assert.equal(topoTex.destroyed,false)
  assert.ok(fences>=3&&paces>=4)

  // 2. Horizon consumes slopes.topo with strip.z = y>>2 and strip.w = 1 on mip 0.
  ranges.length=0
  const horizon=await streamPressSurvey(renderer,'horizon',new Blob([]),new AbortController().signal,{pace,topo:slopes.topo})
  assert.ok(horizon.map.isCompressedTexture)
  assert.deepEqual(ranges[0],[0,stripRows>>2,0,1])
  assert.deepEqual(ranges[1],[0,stripRows>>2,stripRows>>2,1])
  // Mip 1 uses topoY=0, topoRed=1
  assert.equal(ranges[2][2],0)
  assert.equal(ranges[2][3],1)

  slopes.topo.dispose()
  assert.equal(topoTex.destroyed,true)

  // 3. Abort mid-stream cleans up scratch and topo textures cleanly.
  const ac=new AbortController()
  let calls=0
  await assert.rejects(
    streamPressSurvey(renderer,'ice',new Blob([]),ac.signal,{
      pace:async()=>{if(++calls===2)ac.abort(new DOMException('cancel','AbortError'))}
    }),
    {name:'AbortError'}
  )
  assert.ok(createdTextures.filter(tex=>tex.label.includes('ice')).every(tex=>tex.destroyed))
  // Verify surfaceRange default reset remains [0,0,0,0]
  assert.deepEqual([...surfaceRange(new Uint32Array(4))],[0,0,0,0])
})
