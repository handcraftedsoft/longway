// GPU Compute Reverse-Z Hierarchical-Z (Hi-Z) Occlusion Pyramid.
// 3-stage coalesced builder inside the existing post-processing command encoder:
//   1) reduce4x4: reads 1920x1080 depth ONCE (coalesced 2x2/thread, skipping flowTex
//      reads on sky & far pixels >3 m in Driver / >40 m in Chase) and builds both
//      world (layer 0) and rigid-cockpit (layer 1) 4x4 min scratch (480x270) in 1 pass.
//   2) buildHead: resamples L2-cached 480x270 scratch -> 512x256..64x32 (mips 0..3).
//   3) buildTail: reduces 64x32 -> 32x16..4x2 (mips 4..7).
//
// Layer 0: Static world occluders only (car pixels masked to 0.0).
//          Queried with prevViewProj + motion-padded AABB (zero disocclusion pop).
// Layer 1: Rigid Driver cockpit occluders only (d >= 0.025 && path.z < -8.0).
//          Queried with currViewProj + generous UV pad (~38 px) so thin rotating
//          spokes/A-pillars never cull while solid dash/hood/roof cull freely.
import * as T from 'three/webgpu'

export const HIZ_WIDTH=512
export const HIZ_HEIGHT=256
export const HIZ_MIPS=8 // 512x256 down to 4x2
export const HIZ_SCRATCH_W=512
export const HIZ_SCRATCH_H=288

// 44 floats = 176 bytes (16-byte aligned)
export const HIZ_UNIFORM_FLOATS=44

const reduceCode=/* wgsl */`
struct ReduceParams { info:vec4u } // x: cockpit (0/1), y: srcW, z: srcH, w: 0
@group(0) @binding(0) var depthTex:texture_depth_2d;
@group(0) @binding(1) var flowTex:texture_2d<f32>;
@group(0) @binding(2) var scratch:texture_storage_2d_array<r32float,write>;
@group(0) @binding(3) var<uniform> params:ReduceParams;

var<workgroup> sh0:array<f32,64>;
var<workgroup> sh1:array<f32,64>;

fn min4(a:f32,b:f32,c:f32,d:f32)->f32{return min(min(a,b),min(c,d));}

@compute @workgroup_size(8,8,1)
fn reduce4x4(
  @builtin(local_invocation_id) lid:vec3u,
  @builtin(workgroup_id) wid:vec3u
){
  let srcDim=vec2i(i32(params.info.y),i32(params.info.z));
  let maxP=srcDim-vec2i(1);
  let base=vec2i(wid.xy*16u+lid.xy*2u);
  let cockpit=params.info.x!=0u;
  // In Driver cockpit, car pixels are <= 2.7 m (d >= 0.020). Beyond 3 m,
  // depth is 100% static world (immune to windscreen blend) -> skip flowTex load!
  // In Chase/exterior, car pixels are <= 40 m (d >= 0.0015). Beyond 40 m -> skip flowTex!
  let flowCut=select(.0015,.020,cockpit);
  var m0=1.;
  var m1=1.;
  for(var dy=0;dy<2;dy++){
    for(var dx=0;dx<2;dx++){
      let p=min(base+vec2i(dx,dy),maxP);
      let d=textureLoad(depthTex,p,0);
      var z0=d;
      var z1=0.;
      if(d>=flowCut){
        let pz=textureLoad(flowTex,p,0).z;
        z0=select(0.,d,pz>0.);
        if(cockpit){z1=select(0.,d,d>=.025&&pz< -8.);}
      }
      m0=min(m0,z0);
      m1=min(m1,z1);
    }
  }
  let idx=lid.y*8u+lid.x;
  sh0[idx]=m0;
  if(cockpit){sh1[idx]=m1;}
  workgroupBarrier();
  if((lid.x&1u)==0u&&(lid.y&1u)==0u){
    let dst=vec2i(wid.xy*4u+(lid.xy>>vec2u(1u)));
    let outDim=vec2i((srcDim.x+3)/4,(srcDim.y+3)/4);
    if(dst.x<outDim.x&&dst.y<outDim.y){
      let c0=min4(sh0[idx],sh0[idx+1u],sh0[idx+8u],sh0[idx+9u]);
      textureStore(scratch,dst,0,vec4f(c0,0.,0.,0.));
      if(cockpit){
        let c1=min4(sh1[idx],sh1[idx+1u],sh1[idx+8u],sh1[idx+9u]);
        textureStore(scratch,dst,1,vec4f(c1,0.,0.,0.));
      }
    }
  }
}
`

const headCode=/* wgsl */`
struct HeadParams { info:vec4u } // x: scratchW, y: scratchH, z: cockpit (0/1), w: 0
@group(0) @binding(0) var srcTex:texture_2d_array<f32>;
@group(0) @binding(1) var dst0:texture_storage_2d_array<r32float,write>;
@group(0) @binding(2) var dst1:texture_storage_2d_array<r32float,write>;
@group(0) @binding(3) var dst2:texture_storage_2d_array<r32float,write>;
@group(0) @binding(4) var dst3:texture_storage_2d_array<r32float,write>;
@group(0) @binding(5) var<uniform> params:HeadParams;

var<workgroup> sh:array<f32,64>;

fn min4(a:f32,b:f32,c:f32,d:f32)->f32{return min(min(a,b),min(c,d));}

fn reduceLayer(gid:vec2u,lid:vec2u,wid:vec2u,layer:i32){
  let sw=params.info.x;
  let shDim=params.info.y;
  let x0=(gid.x*sw)/${HIZ_WIDTH}u;
  let x1=min(sw,((gid.x+1u)*sw+${HIZ_WIDTH-1}u)/${HIZ_WIDTH}u);
  let y0=(gid.y*shDim)/${HIZ_HEIGHT}u;
  let y1=min(shDim,((gid.y+1u)*shDim+${HIZ_HEIGHT-1}u)/${HIZ_HEIGHT}u);
  var val=1.;
  for(var sy=y0;sy<y1;sy++){
    for(var sx=x0;sx<x1;sx++){
      val=min(val,textureLoad(srcTex,vec2i(i32(sx),i32(sy)),layer,0).x);
    }
  }
  textureStore(dst0,vec2i(gid),layer,vec4f(val,0.,0.,0.));
  let idx=lid.y*8u+lid.x;
  sh[idx]=val;
  workgroupBarrier();
  if((lid.x&1u)==0u&&(lid.y&1u)==0u){
    let c=min4(sh[idx],sh[idx+1u],sh[idx+8u],sh[idx+9u]);
    sh[idx]=c;
    textureStore(dst1,vec2i(wid*4u+(lid>>vec2u(1u))),layer,vec4f(c,0.,0.,0.));
  }
  workgroupBarrier();
  if((lid.x&3u)==0u&&(lid.y&3u)==0u){
    let c=min4(sh[idx],sh[idx+2u],sh[idx+16u],sh[idx+18u]);
    sh[idx]=c;
    textureStore(dst2,vec2i(wid*2u+(lid>>vec2u(2u))),layer,vec4f(c,0.,0.,0.));
  }
  workgroupBarrier();
  if(lid.x==0u&&lid.y==0u){
    let c=min4(sh[0],sh[4],sh[32],sh[36]);
    textureStore(dst3,vec2i(wid),layer,vec4f(c,0.,0.,0.));
  }
  workgroupBarrier();
}

@compute @workgroup_size(8,8,1)
fn buildHead(
  @builtin(global_invocation_id) gid:vec3u,
  @builtin(local_invocation_id) lid:vec3u,
  @builtin(workgroup_id) wid:vec3u
){
  reduceLayer(gid.xy,lid.xy,wid.xy,0);
  if(params.info.z!=0u){
    reduceLayer(gid.xy,lid.xy,wid.xy,1);
  }
}
`

const tailCode=/* wgsl */`
struct TailParams { info:vec4u } // x: cockpit (0/1)
@group(0) @binding(0) var srcTex:texture_2d_array<f32>;
@group(0) @binding(1) var dst0:texture_storage_2d_array<r32float,write>;
@group(0) @binding(2) var dst1:texture_storage_2d_array<r32float,write>;
@group(0) @binding(3) var dst2:texture_storage_2d_array<r32float,write>;
@group(0) @binding(4) var dst3:texture_storage_2d_array<r32float,write>;
@group(0) @binding(5) var<uniform> params:TailParams;

var<workgroup> sh:array<f32,64>;

fn min4(a:f32,b:f32,c:f32,d:f32)->f32{return min(min(a,b),min(c,d));}

fn reduceTail(gid:vec2u,lid:vec2u,wid:vec2u,layer:i32){
  let p=vec2i(gid*2u);
  let a=textureLoad(srcTex,p,layer,0).x;
  let b=textureLoad(srcTex,p+vec2i(1,0),layer,0).x;
  let c=textureLoad(srcTex,p+vec2i(0,1),layer,0).x;
  let d=textureLoad(srcTex,p+vec2i(1,1),layer,0).x;
  let val=min4(a,b,c,d);
  textureStore(dst0,vec2i(gid),layer,vec4f(val,0.,0.,0.));
  let idx=lid.y*8u+lid.x;
  sh[idx]=val;
  workgroupBarrier();
  if((lid.x&1u)==0u&&(lid.y&1u)==0u){
    let v=min4(sh[idx],sh[idx+1u],sh[idx+8u],sh[idx+9u]);
    sh[idx]=v;
    textureStore(dst1,vec2i(wid*4u+(lid>>vec2u(1u))),layer,vec4f(v,0.,0.,0.));
  }
  workgroupBarrier();
  if((lid.x&3u)==0u&&(lid.y&3u)==0u){
    let v=min4(sh[idx],sh[idx+2u],sh[idx+16u],sh[idx+18u]);
    sh[idx]=v;
    textureStore(dst2,vec2i(wid*2u+(lid>>vec2u(2u))),layer,vec4f(v,0.,0.,0.));
  }
  workgroupBarrier();
  if(lid.x==0u&&lid.y==0u){
    let v=min4(sh[0],sh[4],sh[32],sh[36]);
    textureStore(dst3,vec2i(wid),layer,vec4f(v,0.,0.,0.));
  }
  workgroupBarrier();
}

@compute @workgroup_size(8,8,1)
fn buildTail(
  @builtin(global_invocation_id) gid:vec3u,
  @builtin(local_invocation_id) lid:vec3u,
  @builtin(workgroup_id) wid:vec3u
){
  reduceTail(gid.xy,lid.xy,wid.xy,0);
  if(params.info.x!=0u){
    reduceTail(gid.xy,lid.xy,wid.xy,1);
  }
}
`

// Reusable WGSL occlusion test snippet included by massif.js, instances.js,
// grass.js, sward.js, and cushions.js.
// Expects @binding(texSlot) hizTex: texture_2d_array<f32> and @binding(uniSlot) hiz: HiZ.
export function hizOcclusionWGSL(texSlot,uniSlot){
  return /* wgsl */`
struct HiZ {
  prevVP:mat4x4f,
  currVP:mat4x4f,
  info:vec4f, // x: validMask (0=off, 1=world, 3=world+cockpit), y: motionPad, z: invW, w: invH
  extra:vec4f, // x: cockpitPadU, y: cockpitPadV, z: depthBias, w: minCockpitZ
  eye:vec4f
}
@group(0) @binding(${texSlot}) var hizTex:texture_2d_array<f32>;
@group(0) @binding(${uniSlot}) var<uniform> hiz:HiZ;

fn hizSampleMin(uvMin:vec2f,uvMax:vec2f,layer:i32)->f32{
  let span=max((uvMax.x-uvMin.x)*${HIZ_WIDTH}.,(uvMax.y-uvMin.y)*${HIZ_HEIGHT}.);
  let mip=clamp(i32(ceil(log2(max(1.,span)))),0,${HIZ_MIPS-1});
  let dims=vec2i(textureDimensions(hizTex,mip));
  let fDims=vec2f(dims);
  let lo=clamp(vec2i(floor(uvMin*fDims)),vec2i(0),dims-vec2i(1));
  let hi=clamp(vec2i(floor(uvMax*fDims)),vec2i(0),dims-vec2i(1));
  if(hi.x-lo.x<=1&&hi.y-lo.y<=1){
    let z0=textureLoad(hizTex,lo,layer,mip).x;
    let z1=textureLoad(hizTex,vec2i(hi.x,lo.y),layer,mip).x;
    let z2=textureLoad(hizTex,vec2i(lo.x,hi.y),layer,mip).x;
    let z3=textureLoad(hizTex,hi,layer,mip).x;
    return min(min(z0,z1),min(z2,z3));
  }
  var m=1.;
  for(var y=lo.y;y<=hi.y;y++){
    for(var x=lo.x;x<=hi.x;x++){
      m=min(m,textureLoad(hizTex,vec2i(x,y),layer,mip).x);
    }
  }
  return m;
}

fn hizProjectTest(vp:mat4x4f,centre:vec3f,extent:vec3f,layer:i32,padUV:vec2f,requireInside:bool,minFloor:f32)->bool{
  var uvMin=vec2f(1e9);
  var uvMax=vec2f(-1e9);
  var maxZ=0.;
  for(var i=0u;i<8u;i++){
    let sx=select(-1.,1.,(i&1u)!=0u);
    let sy=select(-1.,1.,(i&2u)!=0u);
    let sz=select(-1.,1.,(i&4u)!=0u);
    let corner=centre+extent*vec3f(sx,sy,sz);
    let clip=vp*vec4f(corner,1.);
    if(clip.w<=.08){return false;}
    let invW=1./clip.w;
    let u=clip.x*invW*.5+.5;
    let v=.5-clip.y*invW*.5;
    uvMin=min(uvMin,vec2f(u,v));
    uvMax=max(uvMax,vec2f(u,v));
    maxZ=max(maxZ,clip.z*invW);
  }
  if(requireInside&&(uvMin.x<=.004||uvMax.x>=.996||uvMin.y<=.004||uvMax.y>=.996)){return false;}
  let lo=clamp(uvMin-padUV,vec2f(0.),vec2f(1.));
  let hi=clamp(uvMax+padUV,vec2f(0.),vec2f(1.));
  if(hi.x<=lo.x||hi.y<=lo.y){return false;}
  let minZ=hizSampleMin(lo,hi,layer);
  if(minZ<=minFloor){return false;}
  return maxZ<minZ-hiz.extra.z;
}

fn hizOccludedBox(centre:vec3f,extent:vec3f)->bool{
  let mode=u32(hiz.info.x);
  if(mode==0u){return false;}
  // 1) Rigid Driver cockpit occlusion in current frame (Layer 1).
  if((mode&2u)!=0u){
    if(hizProjectTest(hiz.currVP,centre,extent,1,hiz.extra.xy,false,hiz.extra.w)){return true;}
  }
  // 2) Static world occlusion in previous frame with conservative motion-padded AABB (Layer 0).
  let worldExt=extent+vec3f(hiz.info.y);
  return hizProjectTest(hiz.prevVP,centre,worldExt,0,hiz.info.zw,true,0.);
}

fn hizOccludedSphere(centre:vec3f,radius:f32)->bool{
  return hizOccludedBox(centre,vec3f(radius));
}
`
}

export function hizMipDimensions(level){
  return [Math.max(1,HIZ_WIDTH>>level),Math.max(1,HIZ_HEIGHT>>level)]
}

export function packHiZUniforms(out,{prevVP,currVP,validMask,motionPad,eye}){
  if(prevVP)prevVP.toArray(out,0)
  if(currVP)currVP.toArray(out,16)
  out[32]=validMask
  out[33]=motionPad
  out[34]=1.5/HIZ_WIDTH
  out[35]=1.5/HIZ_HEIGHT
  // ~38 px X / ~34 px Y cockpit safety pad (erosion against steering/shake)
  out[36]=10/HIZ_WIDTH
  out[37]=8/HIZ_HEIGHT
  out[38]=2e-6 // conservative reverse-Z depth epsilon
  out[39]=.015 // minimum cockpit reverse-Z (< 4 m)
  if(eye)eye.toArray(out,40)
  return out
}

export function createHiZ(renderer,enabled=true){
  const {device}=renderer.backend
  const w=enabled?HIZ_WIDTH:1,h=enabled?HIZ_HEIGHT:1,mips=enabled?HIZ_MIPS:1
  const pyramid=device.createTexture({
    label:'HiZ / reverse-Z min pyramid',
    size:[w,h,2],
    mipLevelCount:mips,
    format:'r32float',
    usage:enabled?(GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING):GPUTextureUsage.TEXTURE_BINDING
  })
  const view=pyramid.createView({dimension:'2d-array',baseMipLevel:0,mipLevelCount:mips,baseArrayLayer:0,arrayLayerCount:2})
  const uniformData=new Float32Array(HIZ_UNIFORM_FLOATS)
  const uniform=device.createBuffer({
    label:'HiZ / view uniforms',
    size:uniformData.byteLength,
    usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST
  })
  device.queue.writeBuffer(uniform,0,uniformData)

  let scratch=null,reducePipe=null,headPipe=null,tailPipe=null
  let reduceParamBuf=null,headParamBuf=null,tailParamBuf=null
  let headGroup=null,tailGroup=null,scratchView=null
  const reduceCache=new WeakMap()
  const reduceParamData=new Uint32Array(4)
  const headParamData=new Uint32Array(4)
  const tailParamData=new Uint32Array(4)

  if(enabled){
    scratch=device.createTexture({
      label:'HiZ / 4x4 min scratch',
      size:[HIZ_SCRATCH_W,HIZ_SCRATCH_H,2],
      mipLevelCount:1,
      format:'r32float',
      usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING
    })
    scratchView=scratch.createView({dimension:'2d-array',baseMipLevel:0,mipLevelCount:1,baseArrayLayer:0,arrayLayerCount:2})
    const reduceMod=device.createShaderModule({label:'HiZ / reduce 4x4',code:reduceCode})
    const headMod=device.createShaderModule({label:'HiZ / build head',code:headCode})
    const tailMod=device.createShaderModule({label:'HiZ / build tail',code:tailCode})
    reducePipe=device.createComputePipeline({label:'HiZ / reduce 4x4',layout:'auto',compute:{module:reduceMod,entryPoint:'reduce4x4'}})
    headPipe=device.createComputePipeline({label:'HiZ / head',layout:'auto',compute:{module:headMod,entryPoint:'buildHead'}})
    tailPipe=device.createComputePipeline({label:'HiZ / tail',layout:'auto',compute:{module:tailMod,entryPoint:'buildTail'}})
    reduceParamBuf=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    headParamBuf=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    tailParamBuf=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    const mipView=m=>pyramid.createView({dimension:'2d-array',baseMipLevel:m,mipLevelCount:1,baseArrayLayer:0,arrayLayerCount:2})
    headGroup=device.createBindGroup({
      layout:headPipe.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:scratchView},
        {binding:1,resource:mipView(0)},
        {binding:2,resource:mipView(1)},
        {binding:3,resource:mipView(2)},
        {binding:4,resource:mipView(3)},
        {binding:5,resource:{buffer:headParamBuf}},
      ]
    })
    tailGroup=device.createBindGroup({
      layout:tailPipe.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:mipView(3)},
        {binding:1,resource:mipView(4)},
        {binding:2,resource:mipView(5)},
        {binding:3,resource:mipView(6)},
        {binding:4,resource:mipView(7)},
        {binding:5,resource:{buffer:tailParamBuf}},
      ]
    })
  }

  function getReduceGroup(target){
    let grp=reduceCache.get(target)
    if(grp)return grp
    const depthView=renderer.backend.get(target.depthTexture).texture.createView({mipLevelCount:1})
    const flowView=renderer.backend.get(target.textures[1]).texture.createView({mipLevelCount:1})
    grp=device.createBindGroup({
      layout:reducePipe.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:depthView},
        {binding:1,resource:flowView},
        {binding:2,resource:scratchView},
        {binding:3,resource:{buffer:reduceParamBuf}},
      ]
    })
    reduceCache.set(target,grp)
    return grp
  }

  const prevVP=new T.Matrix4(),currVP=new T.Matrix4()
  const prevEye=new T.Vector3(),currEye=new T.Vector3()
  const prevBodyFwd=new T.Vector3(),currBodyFwd=new T.Vector3(),invQuat=new T.Quaternion()
  let hasData=false,prevOrigin=NaN,prevCockpit=false,prevFov=0,activeMode=0,cutPending=true

  function invalidate(){
    hasData=false
    activeMode=0
  }
  function nextFrame(cut){
    cutPending=!!cut
    if(cut)hasData=false
  }
  function relativeForward(out,camera,bodyQuat){
    camera.getWorldDirection(out)
    if(bodyQuat){
      invQuat.copy(bodyQuat).invert()
      out.applyQuaternion(invQuat)
    }
    return out
  }
  function beginView(camera,primary,origin,cockpit,bodyQuat=null){
    if(!enabled||!primary||!hasData||cutPending||origin!==prevOrigin||cockpit!==prevCockpit){
      if(activeMode!==0){
        activeMode=0
        uniformData[32]=0
        device.queue.writeBuffer(uniform,32*4,uniformData,32,4)
      }
      return 0
    }
    currVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    camera.getWorldPosition(currEye)
    const move=currEye.distanceTo(prevEye)
    // Disable static-world Hi-Z on sudden jumps/teleport (> 4 m/frame); allow smooth driving.
    if(move>4){
      activeMode=0
      uniformData[32]=0
      device.queue.writeBuffer(uniform,32*4,uniformData,32,4)
      return 0
    }
    const motionPad=Math.min(4.0,Math.max(0.35,move*2.5+0.35))
    let cockpitOk=!!cockpit&&Math.abs(camera.fov-prevFov)<0.1
    if(cockpitOk&&bodyQuat){
      relativeForward(currBodyFwd,camera,bodyQuat)
      if(currBodyFwd.dot(prevBodyFwd)<0.999)cockpitOk=false
    }
    const mode=cockpitOk?3:1
    activeMode=mode
    packHiZUniforms(uniformData,{prevVP,currVP,validMask:mode,motionPad,eye:currEye})
    device.queue.writeBuffer(uniform,0,uniformData)
    return mode
  }
  function build(encoder,target,camera,origin,cockpit,bodyQuat=null){
    if(!enabled||!reducePipe)return
    const sw=Math.min(HIZ_SCRATCH_W,Math.ceil(target.width/4))
    const sh=Math.min(HIZ_SCRATCH_H,Math.ceil(target.height/4))
    const cabBit=cockpit?1:0
    reduceParamData.set([cabBit,target.width,target.height,0])
    headParamData.set([sw,sh,cabBit,0])
    tailParamData.set([cabBit,0,0,0])
    device.queue.writeBuffer(reduceParamBuf,0,reduceParamData)
    device.queue.writeBuffer(headParamBuf,0,headParamData)
    device.queue.writeBuffer(tailParamBuf,0,tailParamData)
    const reducePass=encoder.beginComputePass({label:'HiZ / reduce 4x4'})
    reducePass.setPipeline(reducePipe)
    reducePass.setBindGroup(0,getReduceGroup(target))
    reducePass.dispatchWorkgroups(Math.ceil(target.width/16),Math.ceil(target.height/16))
    reducePass.end()
    const headPass=encoder.beginComputePass({label:'HiZ / build head'})
    headPass.setPipeline(headPipe)
    headPass.setBindGroup(0,headGroup)
    headPass.dispatchWorkgroups(HIZ_WIDTH/8,HIZ_HEIGHT/8)
    headPass.end()
    const tailPass=encoder.beginComputePass({label:'HiZ / build tail'})
    tailPass.setPipeline(tailPipe)
    tailPass.setBindGroup(0,tailGroup)
    tailPass.dispatchWorkgroups(HIZ_WIDTH/16/8,HIZ_HEIGHT/16/8)
    tailPass.end()
    prevVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    camera.getWorldPosition(prevEye)
    relativeForward(prevBodyFwd,camera,bodyQuat)
    prevOrigin=origin
    prevCockpit=!!cockpit
    prevFov=camera.fov
    hasData=true
    cutPending=false
  }
  function dispose(){
    pyramid.destroy()
    scratch?.destroy()
    uniform.destroy()
    reduceParamBuf?.destroy()
    headParamBuf?.destroy()
    tailParamBuf?.destroy()
  }
  return {view,uniform,enabled,invalidate,nextFrame,beginView,build,dispose}
}
