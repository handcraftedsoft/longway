// Single-pass WGSL compute mipmap pyramid for the 6-face half-float cube probe.
// Replaces Three's 9 separate render passes per updated cube face (each incurring
// full TBDR render-pass load/store overhead on Apple Silicon) with one compute
// pass (<= 4 storage textures per dispatch, core WebGPU) + copyTextureToTexture.
const code=`
@group(0) @binding(0) var srcTex:texture_2d<f32>;
@group(0) @binding(1) var dst0:texture_storage_2d<rgba16float,write>;
@group(0) @binding(2) var dst1:texture_storage_2d<rgba16float,write>;
@group(0) @binding(3) var dst2:texture_storage_2d<rgba16float,write>;
@group(0) @binding(4) var dst3:texture_storage_2d<rgba16float,write>;
@group(0) @binding(5) var samp:sampler;

var<workgroup> sh:array<vec4f,64>;

fn box4(a:vec4f,b:vec4f,c:vec4f,d:vec4f)->vec4f{
  return (a+b+c+d)*.25;
}

@compute @workgroup_size(8,8,1)
fn down4(
  @builtin(global_invocation_id) gid:vec3u,
  @builtin(local_invocation_id) lid:vec3u,
  @builtin(workgroup_id) wid:vec3u
){
  let sDim=textureDimensions(srcTex);
  let d0Dim=textureDimensions(dst0);
  var val=vec4f(0.);
  if(gid.x<d0Dim.x&&gid.y<d0Dim.y){
    let p=min(gid.xy*2u,sDim-vec2u(1u));
    let p1=min(p+vec2u(1u,0u),sDim-vec2u(1u));
    let p2=min(p+vec2u(0u,1u),sDim-vec2u(1u));
    let p3=min(p+vec2u(1u,1u),sDim-vec2u(1u));
    val=box4(
      textureLoad(srcTex,vec2i(p),0),
      textureLoad(srcTex,vec2i(p1),0),
      textureLoad(srcTex,vec2i(p2),0),
      textureLoad(srcTex,vec2i(p3),0)
    );
    textureStore(dst0,vec2i(gid.xy),val);
  }
  let idx=lid.y*8u+lid.x;
  sh[idx]=val;
  workgroupBarrier();

  if((lid.x&1u)==0u&&(lid.y&1u)==0u){
    let c=box4(sh[idx],sh[idx+1u],sh[idx+8u],sh[idx+9u]);
    sh[idx]=c;
    let q=wid.xy*4u+(lid.xy>>vec2u(1u));
    let d1Dim=textureDimensions(dst1);
    if(q.x<d1Dim.x&&q.y<d1Dim.y){
      textureStore(dst1,vec2i(q),c);
    }
  }
  workgroupBarrier();

  if((lid.x&3u)==0u&&(lid.y&3u)==0u){
    let c=box4(sh[idx],sh[idx+2u],sh[idx+16u],sh[idx+18u]);
    sh[idx]=c;
    let q=wid.xy*2u+(lid.xy>>vec2u(2u));
    let d2Dim=textureDimensions(dst2);
    if(q.x<d2Dim.x&&q.y<d2Dim.y){
      textureStore(dst2,vec2i(q),c);
    }
  }
  workgroupBarrier();

  if(lid.x==0u&&lid.y==0u){
    let c=box4(sh[0],sh[4],sh[32],sh[36]);
    let d3Dim=textureDimensions(dst3);
    if(wid.x<d3Dim.x&&wid.y<d3Dim.y){
      textureStore(dst3,vec2i(wid.xy),c);
    }
  }
}

@compute @workgroup_size(8,8,1)
fn down1(@builtin(global_invocation_id) gid:vec3u){
  let d0Dim=textureDimensions(dst0);
  if(gid.x>=d0Dim.x||gid.y>=d0Dim.y){return;}
  let uv=(vec2f(gid.xy)+vec2f(.5))/vec2f(d0Dim);
  let val=textureSampleLevel(srcTex,samp,uv,0.);
  textureStore(dst0,vec2i(gid.xy),val);
}
`

const sharedPipelines=new WeakMap()
function getPipelines(device){
  let p=sharedPipelines.get(device)
  if(p)return p
  const module=device.createShaderModule({label:'Probe / mipmap pyramid',code})
  const pipe4=device.createComputePipeline({label:'Probe / mip down4',layout:'auto',compute:{module,entryPoint:'down4'}})
  const pipe1=device.createComputePipeline({label:'Probe / mip down1',layout:'auto',compute:{module,entryPoint:'down1'}})
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'})
  p={pipe4,pipe1,layout4:pipe4.getBindGroupLayout(0),layout1:pipe1.getBindGroupLayout(0),sampler}
  sharedPipelines.set(device,p)
  return p
}

export function cubeMipmaps(renderer,cube){
  const device=renderer.backend?.device
  if(!device?.createComputePipeline){
    return {update(){},dispose(){}}
  }
  cube.texture.mipmapsAutoUpdate=false
  const {pipe4,pipe1,layout4,layout1,sampler}=getPipelines(device)

  let cachedTex=null,scratch=null,plan=null

  function build(gpuTex){
    scratch?.destroy()
    cachedTex=gpuTex
    const mips=gpuTex.mipLevelCount
    const halfW=Math.max(1,gpuTex.width>>1)
    const halfH=Math.max(1,gpuTex.height>>1)
    scratch=device.createTexture({
      label:'Probe / mip scratch',
      size:[halfW,halfH,1],
      mipLevelCount:mips-1,
      format:'rgba16float',
      usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC
    })
    const scratchViews=Array.from({length:mips-1},(_,i)=>scratch.createView({
      dimension:'2d',baseMipLevel:i,mipLevelCount:1
    }))
    // Build tail stages (reading scratch mips into subsequent scratch mips) shared by all 6 faces,
    // plus per-face head stage (reading cube face mip 0 into scratch mips 0..3 or 0).
    const stagesForFace=face=>{
      const steps=[]
      let dstMip=1
      while(dstMip<mips){
        const rem=mips-dstMip
        const srcView=dstMip===1
          ?gpuTex.createView({dimension:'2d',baseMipLevel:0,mipLevelCount:1,baseArrayLayer:face,arrayLayerCount:1})
          :scratchViews[dstMip-2]
        const outW=Math.max(1,gpuTex.width>>dstMip)
        const outH=Math.max(1,gpuTex.height>>dstMip)
        const gx=Math.ceil(outW/8),gy=Math.ceil(outH/8)
        if(rem>=4){
          const bg=device.createBindGroup({
            layout:layout4,
            entries:[
              {binding:0,resource:srcView},
              {binding:1,resource:scratchViews[dstMip-1]},
              {binding:2,resource:scratchViews[dstMip]},
              {binding:3,resource:scratchViews[dstMip+1]},
              {binding:4,resource:scratchViews[dstMip+2]}
            ]
          })
          steps.push({pipe:pipe4,bg,gx,gy})
          dstMip+=4
        }else{
          const bg=device.createBindGroup({
            layout:layout1,
            entries:[
              {binding:0,resource:srcView},
              {binding:1,resource:scratchViews[dstMip-1]},
              {binding:5,resource:sampler}
            ]
          })
          steps.push({pipe:pipe1,bg,gx,gy})
          dstMip+=1
        }
      }
      return steps
    }
    const copies=Array.from({length:mips-1},(_,i)=>({
      srcMip:i,
      dstMip:i+1,
      w:Math.max(1,gpuTex.width>>(i+1)),
      h:Math.max(1,gpuTex.height>>(i+1))
    }))
    plan={
      faces:Array.from({length:6},(_,f)=>stagesForFace(f)),
      copies
    }
  }

  function update(face=-1,encoder){
    const gpuTex=renderer.backend.get(cube.texture)?.texture
    if(!gpuTex||gpuTex.mipLevelCount<=1)return
    if(gpuTex.format!=='rgba16float'){
      renderer.backend.generateMipmaps(cube.texture)
      return
    }
    if(gpuTex!==cachedTex)build(gpuTex)
    const enc=encoder??device.createCommandEncoder({label:'Probe / mipmaps'})
    const list=face<0?[0,1,2,3,4,5]:[face]
    for(const f of list){
      const pass=enc.beginComputePass({label:'Probe / mip downsample'})
      let last=null
      for(const step of plan.faces[f]){
        if(step.pipe!==last){pass.setPipeline(step.pipe);last=step.pipe}
        pass.setBindGroup(0,step.bg)
        pass.dispatchWorkgroups(step.gx,step.gy)
      }
      pass.end()
      for(const {srcMip,dstMip,w,h} of plan.copies){
        enc.copyTextureToTexture(
          {texture:scratch,mipLevel:srcMip},
          {texture:gpuTex,mipLevel:dstMip,origin:[0,0,f]},
          [w,h,1]
        )
      }
    }
    if(!encoder)device.queue.submit([enc.finish()])
  }

  function dispose(){
    scratch?.destroy()
    scratch=null
    cachedTex=null
    plan=null
  }
  cube.addEventListener?.('dispose',dispose)

  return {update,dispose}
}

// Single-pass WGSL compute mipmap pyramid for a 2D half-float render target
// (e.g., the 1120x630 Still water planar reflection). Uses bilinear down1
// dispatches inside ONE compute pass so odd non-POT mip dimensions stay exact
// without opening 10 separate TBDR render passes per water update.
export function planarMipmaps(renderer,target){
  const device=renderer.backend?.device
  if(!device?.createComputePipeline){
    return {update(){},dispose(){}}
  }
  target.texture.mipmapsAutoUpdate=false
  const {pipe1,layout1,sampler}=getPipelines(device)
  let cachedTex=null,scratch=null,plan=null

  function build(gpuTex){
    scratch?.destroy()
    cachedTex=gpuTex
    const mips=gpuTex.mipLevelCount
    const halfW=Math.max(1,gpuTex.width>>1)
    const halfH=Math.max(1,gpuTex.height>>1)
    scratch=device.createTexture({
      label:'Mirror / mip scratch',
      size:[halfW,halfH,1],
      mipLevelCount:mips-1,
      format:'rgba16float',
      usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC
    })
    const scratchViews=Array.from({length:mips-1},(_,i)=>scratch.createView({
      dimension:'2d',baseMipLevel:i,mipLevelCount:1
    }))
    const steps=[],copies=[]
    let w=gpuTex.width,h=gpuTex.height
    for(let dstMip=1;dstMip<mips;dstMip++){
      w=Math.max(1,w>>1)
      h=Math.max(1,h>>1)
      const srcView=dstMip===1
        ?gpuTex.createView({dimension:'2d',baseMipLevel:0,mipLevelCount:1})
        :scratchViews[dstMip-2]
      const bg=device.createBindGroup({
        layout:layout1,
        entries:[
          {binding:0,resource:srcView},
          {binding:1,resource:scratchViews[dstMip-1]},
          {binding:5,resource:sampler}
        ]
      })
      steps.push({bg,gx:Math.ceil(w/8),gy:Math.ceil(h/8)})
      copies.push({srcMip:dstMip-1,dstMip,w,h})
    }
    plan={steps,copies}
  }

  function update(){
    const gpuTex=renderer.backend.get(target.texture)?.texture
    if(!gpuTex||gpuTex.mipLevelCount<=1)return
    if(gpuTex.format!=='rgba16float'){
      renderer.backend.generateMipmaps(target.texture)
      return
    }
    if(gpuTex!==cachedTex)build(gpuTex)
    const enc=device.createCommandEncoder({label:'Mirror / mipmaps'})
    const pass=enc.beginComputePass({label:'Mirror / mip downsample'})
    pass.setPipeline(pipe1)
    for(const step of plan.steps){
      pass.setBindGroup(0,step.bg)
      pass.dispatchWorkgroups(step.gx,step.gy)
    }
    pass.end()
    for(const {srcMip,dstMip,w,h} of plan.copies){
      enc.copyTextureToTexture(
        {texture:scratch,mipLevel:srcMip},
        {texture:gpuTex,mipLevel:dstMip},
        [w,h,1]
      )
    }
    device.queue.submit([enc.finish()])
  }

  function dispose(){
    scratch?.destroy()
    scratch=null
    cachedTex=null
    plan=null
  }
  target.addEventListener?.('dispose',dispose)
  return {update,dispose}
}
