// Detect Imagination PowerVR D-series GPUs (Pixel 10 / Tensor G5, DXT-48-1536)
// across both WebGPU GPUAdapterInfo and WebGL UNMASKED_RENDERER strings, while
// leaving PowerVR C-series (Pixel 11 / Tensor G6, CXTP-48-1536) on WebGPU.

const dSeriesRenderer=/PowerVR\s+D-Series|\bDXT-\d/i
const imgVendor=/^(?:img[-_]?tec|imgtec|imagination)\b/i
const dSeriesArch=/^d[-_]?series\b/i

export class PowerVRFallbackError extends Error {
  constructor(reason='PowerVR D-series WebGPU self-test failed.'){
    super(reason)
    this.name='PowerVRFallbackError'
  }
}

export function isPowerVRDSeries({adapterInfo,rendererString}={}){
  if(adapterInfo){
    const vendor=String(adapterInfo.vendor||'')
    const arch=String(adapterInfo.architecture||'')
    const label=String(adapterInfo.description||'')+' '+String(adapterInfo.device||'')
    if(imgVendor.test(vendor)&&dSeriesArch.test(arch))return true
    if(dSeriesRenderer.test(label))return true
  }
  if(rendererString&&dSeriesRenderer.test(String(rendererString)))return true
  return false
}

export async function adapterInfoOf(adapter){
  if(!adapter)return null
  const info=adapter.info
  if(info&&(info.vendor||info.architecture||info.device||info.description)){
    return {
      vendor:info.vendor||'',
      architecture:info.architecture||'',
      device:info.device||'',
      description:info.description||''
    }
  }
  if(typeof adapter.requestAdapterInfo==='function'){
    try{
      const requested=await adapter.requestAdapterInfo()
      if(requested)return {
        vendor:requested.vendor||'',
        architecture:requested.architecture||'',
        device:requested.device||'',
        description:requested.description||''
      }
    }catch{}
  }
  return info?{
    vendor:info.vendor||'',
    architecture:info.architecture||'',
    device:info.device||'',
    description:info.description||''
  }:null
}

export function readWebGLRenderer(gl){
  if(!gl)return ''
  try{
    if(gl.isContextLost?.())return ''
    const debug=gl.getExtension?.('WEBGL_debug_renderer_info')
    const unmasked=debug&&gl.getParameter?.(debug.UNMASKED_RENDERER_WEBGL)
    if(typeof unmasked==='string'&&unmasked)return unmasked
    const basic=gl.getParameter?.(gl.RENDERER)
    return typeof basic==='string'?basic:''
  }catch{
    return ''
  }
}

let cachedProbeRenderer
export function resetProbedRenderer(){
  cachedProbeRenderer=undefined
}

export function probeWebGLRenderer(doc=globalThis.document,skip=false){
  if(skip)return ''
  if(cachedProbeRenderer!==undefined)return cachedProbeRenderer
  if(!doc?.createElement)return ''
  let canvas,gl
  try{
    canvas=doc.createElement('canvas')
    canvas.width=canvas.height=1
    gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'})
    cachedProbeRenderer=readWebGLRenderer(gl)
  }catch{
    cachedProbeRenderer=''
  }finally{
    try{gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.()}catch{}
  }
  return cachedProbeRenderer
}

// Exercise the specific Dawn/Vulkan paths known to fail on PowerVR D-series:
// 1. Workgroup-memory zero-initialization across consecutive compute dispatches.
// 2. Reverse-Z depth32float render pass + fragment textureLoad shadow lookup.
// 3. Swapchain surface configure/unconfigure and error-scope cleanliness.
export async function selfTestWebGPU(adapter,{timeoutMs=1500,doc=globalThis.document,device:existingDevice=null,keepDevice=false}={}){
  if(!adapter&&!existingDevice)return {ok:false,reason:'No WebGPU adapter available.'}
  const sampledLimit=adapter?.limits?.maxSampledTexturesPerShaderStage??16
  if(sampledLimit<16){
    return {ok:false,reason:'Adapter supports only '+sampledLimit+' sampled textures per stage.'}
  }
  let device=existingDevice,timer=null,passed=false
  const timeout=new Promise(resolve=>{
    timer=setTimeout(()=>resolve({ok:false,reason:'WebGPU self-test timed out.'}),timeoutMs)
  })
  const check=(async()=>{
    try{
      if(!device)device=await adapter.requestDevice()
      if(!device)return {ok:false,reason:'Browser returned no WebGPU device.'}
      const lostOnArrival=await Promise.race([device.lost,null])
      if(lostOnArrival)return {ok:false,reason:'WebGPU device was lost on creation.'}

      const scopes=[]
      for(const filter of ['validation','out-of-memory','internal']){
        try{
          device.pushErrorScope(filter)
          scopes.push(filter)
        }catch{}
      }

      const usage=globalThis.GPUBufferUsage
      const texUsage=globalThis.GPUTextureUsage
      const mapMode=globalThis.GPUMapMode
      if(!usage||!texUsage||!mapMode){
        return {ok:false,reason:'WebGPU buffer/texture constants are unavailable.'}
      }

      const words=64
      const storage=device.createBuffer({
        size:words*4,
        usage:usage.STORAGE|usage.COPY_SRC|usage.COPY_DST
      })
      const readback=device.createBuffer({
        size:words*4+1024,
        usage:usage.COPY_DST|usage.MAP_READ
      })

      // Seed workgroup memory with non-zero pattern first, then verify a second
      // kernel that relies on mandatory WGSL workgroup zero-initialization reads 0.
      const computeModule=device.createShaderModule({
        label:'SelfTest / workgroup zero-init',
        code:`
@group(0) @binding(0) var<storage,read_write> outData: array<u32, ${words}>;
var<workgroup> dirty: array<u32, ${words}>;
@compute @workgroup_size(${words})
fn seed(@builtin(local_invocation_index) idx: u32) {
  dirty[idx] = 0x5a5a5a5au ^ idx;
  workgroupBarrier();
  outData[idx] = dirty[(idx + 1u) & ${words-1}u];
}
var<workgroup> clean: array<u32, ${words}>;
@compute @workgroup_size(${words})
fn verify(@builtin(local_invocation_index) idx: u32) {
  workgroupBarrier();
  outData[idx] = clean[idx] + 19u;
}`
      })
      if(typeof computeModule.getCompilationInfo==='function'){
        const info=await computeModule.getCompilationInfo()
        if(info?.messages?.some(m=>m.type==='error')){
          return {ok:false,reason:'Compute shader failed compilation.'}
        }
      }
      const seedPipe=await device.createComputePipelineAsync({
        layout:'auto',
        compute:{module:computeModule,entryPoint:'seed'}
      })
      const verifyPipe=await device.createComputePipelineAsync({
        layout:'auto',
        compute:{module:computeModule,entryPoint:'verify'}
      })
      const seedGroup=device.createBindGroup({
        layout:seedPipe.getBindGroupLayout(0),
        entries:[{binding:0,resource:{buffer:storage}}]
      })
      const verifyGroup=device.createBindGroup({
        layout:verifyPipe.getBindGroupLayout(0),
        entries:[{binding:0,resource:{buffer:storage}}]
      })

      // Render pipeline + reverse-Z depth32float textureLoad check.
      const depthTex=device.createTexture({
        size:[4,4,1],
        format:'depth32float',
        usage:texUsage.RENDER_ATTACHMENT|texUsage.TEXTURE_BINDING
      })
      const colorTex=device.createTexture({
        size:[4,4,1],
        format:'rgba8unorm',
        usage:texUsage.RENDER_ATTACHMENT|texUsage.COPY_SRC
      })
      const verts=new Float32Array([-1,-1, 3,-1, -1,3])
      const vbo=device.createBuffer({
        size:verts.byteLength,
        usage:usage.VERTEX,
        mappedAtCreation:true
      })
      new Float32Array(vbo.getMappedRange()).set(verts)
      vbo.unmap()

      const renderModule=device.createShaderModule({
        label:'SelfTest / shadow depth load',
        code:`
@group(0) @binding(0) var shadowDepth: texture_depth_2d;
@vertex fn vs(@location(0) p: vec2f) -> @builtin(position) vec4f {
  return vec4f(p, 0.5, 1.0);
}
@fragment fn fs() -> @location(0) vec4f {
  let d = textureLoad(shadowDepth, vec2i(1, 1), 0);
  let ok = select(0.0, 1.0, abs(d - 0.25) < 0.02);
  return vec4f(0.25 * ok, 0.5 * ok, 0.75 * ok, 1.0);
}`
      })
      const renderPipe=await device.createRenderPipelineAsync({
        layout:'auto',
        vertex:{
          module:renderModule,
          entryPoint:'vs',
          buffers:[{arrayStride:8,attributes:[{format:'float32x2',offset:0,shaderLocation:0}]}]
        },
        fragment:{
          module:renderModule,
          entryPoint:'fs',
          targets:[{format:'rgba8unorm'}]
        },
        primitive:{topology:'triangle-list'}
      })
      const renderGroup=device.createBindGroup({
        layout:renderPipe.getBindGroupLayout(0),
        entries:[{binding:0,resource:depthTex.createView()}]
      })

      if(doc?.createElement&&globalThis.navigator?.gpu?.getPreferredCanvasFormat){
        const scratch=doc.createElement('canvas')
        scratch.width=scratch.height=4
        const ctx=scratch.getContext('webgpu')
        if(!ctx)return {ok:false,reason:'WebGPU canvas context unavailable.'}
        ctx.configure({device,format:navigator.gpu.getPreferredCanvasFormat(),alphaMode:'opaque'})
        ctx.unconfigure()
      }

      const enc=device.createCommandEncoder({label:'SelfTest / commands'})
      const c1=enc.beginComputePass()
      c1.setPipeline(seedPipe)
      c1.setBindGroup(0,seedGroup)
      c1.dispatchWorkgroups(1)
      c1.end()

      const c2=enc.beginComputePass()
      c2.setPipeline(verifyPipe)
      c2.setBindGroup(0,verifyGroup)
      c2.dispatchWorkgroups(1)
      c2.end()

      const dPass=enc.beginRenderPass({
        colorAttachments:[],
        depthStencilAttachment:{
          view:depthTex.createView(),
          depthLoadOp:'clear',
          depthClearValue:0.25,
          depthStoreOp:'store'
        }
      })
      dPass.end()

      const rPass=enc.beginRenderPass({
        colorAttachments:[{
          view:colorTex.createView(),
          loadOp:'clear',
          clearValue:{r:0,g:0,b:0,a:1},
          storeOp:'store'
        }]
      })
      rPass.setPipeline(renderPipe)
      rPass.setBindGroup(0,renderGroup)
      rPass.setVertexBuffer(0,vbo)
      rPass.draw(3)
      rPass.end()

      enc.copyBufferToBuffer(storage,0,readback,0,words*4)
      enc.copyTextureToBuffer(
        {texture:colorTex},
        {buffer:readback,offset:words*4,bytesPerRow:256,rowsPerImage:4},
        {width:4,height:4,depthOrArrayLayers:1}
      )
      device.queue.submit([enc.finish()])

      for(let i=scopes.length-1;i>=0;i--){
        const err=await device.popErrorScope()
        if(err)return {ok:false,reason:err.message||scopes[i]+' error during WebGPU self-test.'}
      }

      await readback.mapAsync(mapMode.READ)
      const range=readback.getMappedRange()
      const computeOut=new Uint32Array(range,0,words)
      for(let i=0;i<words;i++){
        if(computeOut[i]!==19){
          readback.unmap()
          return {ok:false,reason:'Workgroup zero-init failed at index '+i+' ('+computeOut[i]+').'}
        }
      }
      const pixel=new Uint8Array(range,words*4+256+4,4)
      const validPixel=Math.abs(pixel[0]-64)<=4&&Math.abs(pixel[1]-128)<=4&&Math.abs(pixel[2]-191)<=4&&pixel[3]===255
      readback.unmap()
      vbo.destroy()
      storage.destroy()
      readback.destroy()
      depthTex.destroy()
      colorTex.destroy()
      if(!validPixel){
        return {ok:false,reason:'Depth textureLoad render verification failed ('+[...pixel].join(',')+').'}
      }
      const lostAfter=await Promise.race([device.lost,null])
      if(lostAfter)return {ok:false,reason:'WebGPU device lost during self-test.'}
      passed=true
      return {ok:true}
    }catch(error){
      return {ok:false,reason:error?.message||String(error)}
    }
  })()

  try{
    return await Promise.race([check,timeout])
  }finally{
    clearTimeout(timer)
    if(!keepDevice||!passed){
      try{device?.destroy?.()}catch{}
    }
  }
}
