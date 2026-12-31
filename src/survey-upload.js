import {RedFormat} from 'three/webgpu'
import {reserveDetail} from './gpu.js'

const mipShaders=new WeakMap()
async function getMipBlitter(device,format){
  let cache=mipShaders.get(device)
  if(!cache){
    const module=device.createShaderModule({
      label:'Survey / paced mip blit',
      code:`
        @group(0) @binding(0) var srcTex:texture_2d<f32>;
        @group(0) @binding(1) var samp:sampler;
        struct Out{@builtin(position) pos:vec4f,@location(0) uv:vec2f};
        @vertex fn vs(@builtin(vertex_index) i:u32)->Out{
          let x=f32((i<<1u)&2u);
          let y=f32(i&2u);
          return Out(vec4f(x*2.-1.,1.-y*2.,0.,1.),vec2f(x,y));
        }
        @fragment fn fs(in:Out)->@location(0) vec4f{
          return textureSampleLevel(srcTex,samp,in.uv,0.);
        }
      `
    })
    const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'})
    cache={module,sampler,pipes:new Map()}
    mipShaders.set(device,cache)
  }
  let pipePromise=cache.pipes.get(format)
  if(!pipePromise){
    const desc={
      label:'Survey / mip '+format,
      layout:'auto',
      vertex:{module:cache.module,entryPoint:'vs'},
      fragment:{module:cache.module,entryPoint:'fs',targets:[{format}]}
    }
    pipePromise=device.createRenderPipelineAsync?device.createRenderPipelineAsync(desc):Promise.resolve(device.createRenderPipeline(desc))
    cache.pipes.set(format,pipePromise)
  }
  const pipe=await pipePromise
  return {pipe,layout:pipe.getBindGroupLayout(0),sampler:cache.sampler}
}

// Generate the mip pyramid one level at a time for large background surveys so
// 3072x6144 / 4096x6144 / 8192x8192 mip creation never spikes a live frame.
async function pacedMipmaps(renderer,map,signal){
  const {device}=renderer.backend
  const gpuTex=renderer.backend.get(map)?.texture
  if(!gpuTex||gpuTex.mipLevelCount<=1||(!device?.createRenderPipelineAsync&&!device?.createRenderPipeline)){
    renderer.backend.generateMipmaps(map)
    return device.queue.onSubmittedWorkDone()
  }
  const {pipe,layout,sampler}=await getMipBlitter(device,gpuTex.format)
  signal.throwIfAborted()
  if(gpuTex.width*gpuTex.height>=262144){
    await device.queue.onSubmittedWorkDone()
    signal.throwIfAborted()
  }
  let w=gpuTex.width,h=gpuTex.height
  for(let mip=1;mip<gpuTex.mipLevelCount;mip++){
    signal.throwIfAborted()
    w=Math.max(1,w>>1);h=Math.max(1,h>>1)
    const bg=device.createBindGroup({
      layout,
      entries:[
        {binding:0,resource:gpuTex.createView({baseMipLevel:mip-1,mipLevelCount:1})},
        {binding:1,resource:sampler}
      ]
    })
    const enc=device.createCommandEncoder({label:'Survey / mip '+mip})
    const pass=enc.beginRenderPass({
      colorAttachments:[{
        view:gpuTex.createView({baseMipLevel:mip,mipLevelCount:1}),
        loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}
      }]
    })
    pass.setPipeline(pipe)
    pass.setBindGroup(0,bg)
    pass.draw(3)
    pass.end()
    device.queue.submit([enc.finish()])
    if(w*h>=524288){
      await device.queue.onSubmittedWorkDone()
      signal.throwIfAborted()
      await new Promise(resolve=>setTimeout(resolve,44))
    }
  }
  return device.queue.onSubmittedWorkDone()
}

// Keep one decoder for the lifetime of a drive. Only reuse it once the
// final strip has been acknowledged and the mip chain has been submitted.
// Concurrent uploads never share a message channel.
const decoder=()=>new Worker(new URL('./survey.worker.js',import.meta.url),{type:'module'})
export function surveyDecoder(lifetime){
  let idle
  lifetime.addEventListener('abort',()=>{
    idle?.terminate()
    idle=null
  },{once:true})
  return {
    take(){
      lifetime.throwIfAborted()
      const worker=idle??decoder()
      idle=null
      return worker
    },
    release(worker){
      if(idle||lifetime.aborted)worker.terminate()
      else idle=worker
    }
  }
}


// Pull one strip at a time. This bounds both CPU copies in flight and
// GPU queue pressure on slow devices. Never publish a partially filled
// texture or replace the old survey until its mip chain is complete.
export async function uploadSurvey(renderer,map,blob,signal,pool){
  signal.throwIfAborted()
  const worker=pool?.take()??decoder()
  const {device}=renderer.backend
  const mask=map.name==='horizon'
  const done=Promise.withResolvers()
  const abort=()=>done.reject(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
  let timer,strips=0,ready=false
  try{
    worker.onerror=e=>done.reject(new Error(e.message))
    worker.onmessageerror=()=>done.reject(new Error('Invalid terrain strip'))
    worker.onmessage=async({data})=>{
      try{
        const {width,height,y,rows,pixels,error}=data
        if(error)throw new Error(error)
        if(!y){
          if(mask)map.format=RedFormat
          map.image={width,height}
          map.source.dataReady=false
          map.mipmapsAutoUpdate=false
          map.needsUpdate=true
          await reserveDetail(device,()=>renderer.initTexture(map))
          signal.throwIfAborted()
        }
        const {texture}=renderer.backend.get(map)
        device.queue.writeTexture({texture,origin:[0,y]},pixels,{bytesPerRow:mask?width:4*width},[width,rows])
        strips++
        if(y+rows===height){
          await new Promise(resolve=>setTimeout(resolve,32))
          signal.throwIfAborted()
          done.resolve(await pacedMipmaps(renderer,map,signal))
        }else{
          if((strips&7)===0&&width*height>=262144)await device.queue.onSubmittedWorkDone()
          signal.throwIfAborted()
          timer=setTimeout(()=>worker.postMessage(null),44)
        }
      }catch(error){done.reject(error)}
    }
    worker.postMessage({blob,mask})
    await done.promise
    ready=true
  }catch(error){
    map.dispose()
    throw error
  }finally{
    clearTimeout(timer)
    signal.removeEventListener('abort',abort)
    worker.onmessage=worker.onerror=worker.onmessageerror=null
    if(pool&&ready)pool.release(worker)
    else worker.terminate()
  }
}
