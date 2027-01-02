import {RedFormat} from 'three/webgpu'
import {reserveDetail} from './gpu.js'

// Yield background GPU work to the inter-frame idle window after a clean
// frame finishes. Under GPU or memory pressure (slow frames or an in-flight
// frame), back off with an escalating calm-frame cooldown so background
// survey uploads/compression can never compound into a driving stall.
export function backgroundPacer({
  now=()=>performance.now(),
  schedule=(fn,ms)=>setTimeout(fn,ms),
  cancel=id=>clearTimeout(id),
  getPending=()=>0,
  getLastExposure=()=>0,
  idleMs=145,
  idleStepMs=12,
  minGapMs=75,
  windowMs=29,
  gpuBudgetMs=28,
  msBudgetMs=34,
  cpuBudgetMs=18,
  slowGpuMs=34,
  slowMs=39,
  starveMs=340
}={}){
  const waiters=[]
  let lastGrant=-Infinity,calm=0,cooldown=0
  let lastGpu=0,lastMs=0,lastCpu=0

  function grantOne(t){
    const entry=waiters.shift()
    if(!entry)return false
    entry.done()
    lastGrant=t
    return true
  }

  function onFrame({gpu,ms,cpu}={}){
    const t=now()
    const g=Number.isFinite(gpu)?gpu:(Number.isFinite(ms)?ms:0)
    const m=Number.isFinite(ms)?ms:g
    const c=Number.isFinite(cpu)?cpu:0
    lastGpu=g;lastMs=m;lastCpu=c
    const heavy=g>gpuBudgetMs||m>msBudgetMs||c>cpuBudgetMs
    if(heavy){
      calm=0
      cooldown=Math.min(8,Math.max(2,cooldown+2))
      return
    }
    calm++
    if(calm>=cooldown)cooldown=0
    if(!waiters.length||getPending()>0)return
    if(t-lastGrant<minGapMs)return
    const elapsed=t-getLastExposure()
    if(cooldown===0&&elapsed<windowMs){
      grantOne(t)
    }else if(t-waiters[0].since>=starveMs&&g<slowGpuMs&&m<slowMs&&elapsed<windowMs+2){
      grantOne(t)
    }
  }

  function wait(signal){
    if(signal?.aborted)return Promise.reject(signal.reason)
    const t0=now()
    // When paused or between driving sessions, refine promptly without
    // stalling UI input.
    if(!getPending()&&t0-getLastExposure()>idleMs){
      return new Promise((resolve,reject)=>{
        const onAbort=()=>{cancel(timer);reject(signal.reason)}
        const timer=schedule(()=>{
          signal?.removeEventListener('abort',onAbort)
          lastGrant=now()
          resolve()
        },idleStepMs)
        signal?.addEventListener('abort',onAbort,{once:true})
      })
    }
    return new Promise((resolve,reject)=>{
      let timer=null
      const entry={
        since:t0,
        done(){
          if(timer!==null){cancel(timer);timer=null}
          signal?.removeEventListener('abort',onAbort)
          resolve()
        }
      }
      const remove=()=>{
        const i=waiters.indexOf(entry)
        if(i>=0)waiters.splice(i,1)
      }
      const onAbort=()=>{
        remove()
        if(timer!==null){cancel(timer);timer=null}
        reject(signal.reason)
      }
      const poll=()=>{
        timer=null
        if(signal?.aborted)return
        const t=now()
        const pending=getPending()
        const idle=t-getLastExposure()>idleMs
        if(!pending&&idle&&waiters[0]===entry){
          grantOne(t)
          return
        }
        // Starvation guard for GPUs running steadily at 31-35 ms (holding 24 fps):
        // still never collide with pendingFrames > 0 or frames exceeding 41 ms.
        if(!pending&&waiters[0]===entry&&t-entry.since>=starveMs&&t-lastGrant>=minGapMs&&
          lastGpu<slowGpuMs&&lastMs<slowMs&&t-getLastExposure()<windowMs+2){
          grantOne(t)
          return
        }
        timer=schedule(poll,idleMs)
      }
      signal?.addEventListener('abort',onAbort,{once:true})
      waiters.push(entry)
      timer=schedule(poll,idleMs)
    })
  }

  return {onFrame,wait,get pending(){return waiters.length},get cooldown(){return cooldown}}
}

function sleepAbort(ms,signal){
  if(signal?.aborted)return Promise.reject(signal.reason)
  return new Promise((resolve,reject)=>{
    const onAbort=()=>{clearTimeout(timer);reject(signal.reason)}
    const timer=setTimeout(()=>{
      signal?.removeEventListener('abort',onAbort)
      resolve()
    },ms)
    signal?.addEventListener('abort',onAbort,{once:true})
  })
}

const mipShaders=new WeakMap()
async function getMipBlitter(device,format){
  let cache=mipShaders.get(device)
  if(!cache){
    const module=device.createShaderModule({
      label:'Survey / paced mip blit',
      code:`
        @group(0) @binding(0) var srcTex:texture_2d<f32>;
        @group(0) @binding(1) var samp:sampler;
        @group(0) @binding(2) var<uniform> uvScale:vec4f;
        struct Out{@builtin(position) pos:vec4f,@location(0) uv:vec2f};
        @vertex fn vs(@builtin(vertex_index) i:u32)->Out{
          let x=f32((i<<1u)&2u);
          let y=f32(i&2u);
          return Out(vec4f(x*2.-1.,1.-y*2.,0.,1.),vec2f(x,y));
        }
        @fragment fn fs(in:Out)->@location(0) vec4f{
          return textureSampleLevel(srcTex,samp,in.uv*uvScale.xy,0.);
        }
      `
    })
    const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'})
    const fullBuf=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    device.queue.writeBuffer(fullBuf,0,new Float32Array([1,1,0,0]))
    const bandBuf=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    cache={module,sampler,fullBuf,bandBuf,bandData:new Float32Array([1,1,0,0]),pipes:new Map()}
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
  return {pipe,layout:pipe.getBindGroupLayout(0),sampler:cache.sampler,fullBuf:cache.fullBuf,bandBuf:cache.bandBuf,bandData:cache.bandData}
}

// Warm the async mip-blit pipeline ahead of time so per-strip band encoding
// inside a quiet inter-frame window stays synchronous with zero drift.
export async function prepareMipBlitter(device,format){
  return getMipBlitter(device,format)
}

// Downsample one strip from bandTex (width x bandH) into a tiny scratch
// halfBandTex (width/2 x bandH/2) with loadOp:'clear', then DMA-copy only
// the [rows/2] band into dstTex mip 0 (avoiding a full-target loadOp:'load'
// across all 18 MiB of dstTex on every strip).
export function encodeMipBand(device,blitter,enc,srcTex,halfBandTex,dstTex,y,rows,bandH){
  const {pipe,layout,sampler,bandBuf,bandData}=blitter
  bandData[0]=1
  bandData[1]=rows/bandH
  device.queue.writeBuffer(bandBuf,0,bandData)
  const bg=device.createBindGroup({
    layout,
    entries:[
      {binding:0,resource:srcTex.createView({baseMipLevel:0,mipLevelCount:1})},
      {binding:1,resource:sampler},
      {binding:2,resource:{buffer:bandBuf}}
    ]
  })
  const dstW=dstTex.width,dstY=y>>1,dstH=rows>>1
  const pass=enc.beginRenderPass({
    colorAttachments:[{
      view:halfBandTex.createView({baseMipLevel:0,mipLevelCount:1}),
      loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}
    }]
  })
  pass.setPipeline(pipe)
  pass.setBindGroup(0,bg)
  pass.setViewport(0,0,dstW,dstH,0,1)
  pass.setScissorRect(0,0,dstW,dstH)
  pass.draw(3)
  pass.end()
  enc.copyTextureToTexture(
    {texture:halfBandTex,mipLevel:0,origin:[0,0,0]},
    {texture:dstTex,mipLevel:0,origin:[0,dstY,0]},
    [dstW,dstH,1]
  )
}

// Generate mip levels 1..N-1 on a GPU texture one level at a time, fenced
// and paced through quiet inter-frame slots so mip blits never spike frames.
export async function generatePacedMips(device,gpuTex,signal,pace){
  if(!gpuTex||gpuTex.mipLevelCount<=1)return
  const {pipe,layout,sampler,fullBuf}=await getMipBlitter(device,gpuTex.format)
  signal.throwIfAborted()
  if(gpuTex.width*gpuTex.height>=262144){
    await device.queue.onSubmittedWorkDone()
    signal.throwIfAborted()
  }
  let w=gpuTex.width,h=gpuTex.height
  for(let mip=1;mip<gpuTex.mipLevelCount;mip++){
    signal.throwIfAborted()
    w=Math.max(1,w>>1);h=Math.max(1,h>>1)
    if(w*h>=131072&&pace){
      await pace(signal)
      signal.throwIfAborted()
    }
    const bg=device.createBindGroup({
      layout,
      entries:[
        {binding:0,resource:gpuTex.createView({baseMipLevel:mip-1,mipLevelCount:1})},
        {binding:1,resource:sampler},
        {binding:2,resource:{buffer:fullBuf}}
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
    if(w*h>=131072){
      await device.queue.onSubmittedWorkDone()
      signal.throwIfAborted()
      if(!pace)await sleepAbort(44,signal)
    }
  }
  return device.queue.onSubmittedWorkDone()
}

// Generate the mip pyramid one level at a time for large background surveys so
// 3072x6144 / 4096x6144 / 8192x8192 mip creation never spikes a live frame.
async function pacedMipmaps(renderer,map,signal,pace){
  const {device}=renderer.backend
  const gpuTex=renderer.backend.get(map)?.texture
  if(!gpuTex||gpuTex.mipLevelCount<=1||(!device?.createRenderPipelineAsync&&!device?.createRenderPipeline)){
    renderer.backend.generateMipmaps(map)
    return device.queue.onSubmittedWorkDone()
  }
  return generatePacedMips(device,gpuTex,signal,pace)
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

// Pull one strip at a time from the survey decoder worker, invoking onStrip
// sequentially and reusing the worker only on clean completion.
export async function streamSurveyStrips(blob,options,signal,pool,onStrip){
  signal.throwIfAborted()
  const worker=pool?.take()??decoder()
  const done=Promise.withResolvers()
  const abort=()=>done.reject(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
  let ready=false
  try{
    worker.onerror=e=>done.reject(new Error(e.message))
    worker.onmessageerror=()=>done.reject(new Error('Invalid terrain strip'))
    worker.onmessage=async({data})=>{
      try{
        if(data.error)throw new Error(data.error)
        const last=data.y+data.rows===data.height
        await onStrip(data,last)
        signal.throwIfAborted()
        if(last)done.resolve()
        else worker.postMessage(null)
      }catch(error){done.reject(error)}
    }
    worker.postMessage({blob,...options})
    await done.promise
    ready=true
  }finally{
    signal.removeEventListener('abort',abort)
    worker.onmessage=worker.onerror=worker.onmessageerror=null
    if(pool&&ready)pool.release(worker)
    else worker.terminate()
  }
}

// Pull one strip at a time. This bounds both CPU copies in flight and
// GPU queue pressure on slow devices. Never publish a partially filled
// texture or replace the old survey until its mip chain is complete.
export async function uploadSurvey(renderer,map,blob,signal,pool,pace){
  signal.throwIfAborted()
  const {device}=renderer.backend
  const mask=map.name==='horizon'
  try{
    await streamSurveyStrips(blob,{mask},signal,pool,async(data,last)=>{
      const {width,height,y,rows,pixels}=data
      const large=width*height>=262144
      if(!y){
        if(large&&pace){
          await pace(signal)
          signal.throwIfAborted()
        }
        if(mask)map.format=RedFormat
        map.image={width,height}
        map.source.dataReady=false
        map.mipmapsAutoUpdate=false
        map.needsUpdate=true
        await reserveDetail(device,()=>renderer.initTexture(map))
        signal.throwIfAborted()
      }
      // Pace AFTER receiving the decoded strip from the worker so worker
      // IPC latency never pushes writeTexture into the next active frame.
      if(large){
        if(pace){
          await pace(signal)
          signal.throwIfAborted()
        }else if(y){
          await sleepAbort(44,signal)
          signal.throwIfAborted()
        }
      }
      const {texture}=renderer.backend.get(map)
      device.queue.writeTexture({texture,origin:[0,y]},pixels,{bytesPerRow:mask?width:4*width},[width,rows])
      if(last){
        if(large){
          await device.queue.onSubmittedWorkDone()
          signal.throwIfAborted()
          if(pace)await pace(signal)
          else await sleepAbort(32,signal)
          signal.throwIfAborted()
        }
        await pacedMipmaps(renderer,map,signal,pace)
      }else if(large){
        await device.queue.onSubmittedWorkDone()
        signal.throwIfAborted()
      }
    })
  }catch(error){
    map.dispose()
    throw error
  }
}
