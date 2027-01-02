// GPU Compute Reverse-Z Hierarchical-Z (Hi-Z) Occlusion Pyramid.
// 2-pass, zero-scratch coalesced builder inside the post-processing encoder:
//   1) build01: reads 1920x1080 depth ONCE (coalesced 2x2/thread, skipping flowTex
//      outside the car's reverse-Z depth band), writes 480x270 linear depth for
//      Ground contact far taps, and reduces in workgroup shared memory directly
//      to mip 0 (256x144, exact 8x8 screen blocks) and mip 1 (128x72, 16x16).
//   2) build234: 40 workgroups reduce mip 1 -> mips 2, 3, 4 (64x36, 32x18, 16x9)
//      in a single pass with zero scratch buffer and zero buildTail barrier.
//
// Layer 0: Static world occluders only (car pixels masked to 0.0).
//          Queried with prevViewProj + motion-padded AABB (zero disocclusion pop).
// Layer 1: Rigid Driver cockpit occluders only (d >= 0.025 && path.z < -8.0).
//          Queried with currViewProj + generous UV pad (~38 px) so thin rotating
//          spokes/A-pillars never cull while solid dash/hood/roof cull freely.
import * as T from 'three/webgpu'

export const HIZ_WIDTH=256
export const HIZ_HEIGHT=144
export const HIZ_MIPS=5 // 256x144 -> 128x72 -> 64x36 -> 32x18 -> 16x9
export const HIZ_LIN_W=512
export const HIZ_LIN_H=288

// 48 floats = 192 bytes (16-byte aligned)
export const HIZ_UNIFORM_FLOATS=48

const pass01Code=/* wgsl */`
struct Build01Params {
  info:vec4u, // x: cockpit (0/1), y: srcW, z: srcH, w: 0
  clip:vec4f  // x: near, y: far, z: flowMinZ, w: flowMaxZ
}
@group(0) @binding(0) var depthTex:texture_depth_2d;
@group(0) @binding(1) var flowTex:texture_2d<f32>;
@group(0) @binding(2) var dst0:texture_storage_2d_array<r32float,write>;
@group(0) @binding(3) var dst1:texture_storage_2d_array<r32float,write>;
@group(0) @binding(4) var linOut:texture_storage_2d<r32float,write>;
@group(0) @binding(5) var<uniform> params:Build01Params;

var<workgroup> sh0:array<f32,64>;
var<workgroup> sh1:array<f32,64>;

fn min4(a:f32,b:f32,c:f32,d:f32)->f32{return min(min(a,b),min(c,d));}

@compute @workgroup_size(8,8,1)
fn build01(
  @builtin(local_invocation_id) lid:vec3u,
  @builtin(workgroup_id) wid:vec3u
){
  let srcDim=vec2i(i32(params.info.y),i32(params.info.z));
  let maxP=srcDim-vec2i(1);
  let base=vec2i(wid.xy*16u+lid.xy*2u);
  let cockpit=params.info.x!=0u;
  let flowLo=params.clip.z;
  let flowHi=params.clip.w;
  var m0=1.;
  var m1=1.;
  var d00=0.;
  for(var dy=0;dy<2;dy++){
    for(var dx=0;dx<2;dx++){
      let p=min(base+vec2i(dx,dy),maxP);
      let d=textureLoad(depthTex,p,0);
      if(dx==0&&dy==0){d00=d;}
      var z0=d;
      var z1=0.;
      if(d>=flowLo&&d<=flowHi){
        let pz=textureLoad(flowTex,p,0).z;
        z0=select(0.,d,pz>0.);
        if(cockpit){z1=select(0.,d,d>=.025&&pz< -8.);}
      }
      m0=min(m0,z0);
      m1=min(m1,z1);
    }
  }
  // Write 4x4 point linear depth at exact screen pixel base (lx*4, ly*4) for Ground contact far taps.
  if((lid.x&1u)==0u&&(lid.y&1u)==0u){
    let lq=vec2i(wid.xy*4u+(lid.xy>>vec2u(1u)));
    let linDim=vec2i((srcDim.x+3)/4,(srcDim.y+3)/4);
    if(lq.x<linDim.x&&lq.y<linDim.y){
      let lin=params.clip.x/mix(params.clip.x/params.clip.y,1.,d00);
      textureStore(linOut,lq,vec4f(lin,0.,0.,0.));
    }
  }
  let idx=lid.y*8u+lid.x;
  sh0[idx]=m0;
  if(cockpit){sh1[idx]=m1;}
  workgroupBarrier();
  // 2x2 -> 4x4
  if((lid.x&1u)==0u&&(lid.y&1u)==0u){
    sh0[idx]=min4(sh0[idx],sh0[idx+1u],sh0[idx+8u],sh0[idx+9u]);
    if(cockpit){sh1[idx]=min4(sh1[idx],sh1[idx+1u],sh1[idx+8u],sh1[idx+9u]);}
  }
  workgroupBarrier();
  // 4x4 -> 8x8 -> Mip 0 (256x144)
  if((lid.x&3u)==0u&&(lid.y&3u)==0u){
    let c0=min4(sh0[idx],sh0[idx+2u],sh0[idx+16u],sh0[idx+18u]);
    sh0[idx]=c0;
    let p0=vec2i(wid.xy*2u+(lid.xy>>vec2u(2u)));
    if(p0.x<${HIZ_WIDTH}&&p0.y<${HIZ_HEIGHT}){
      textureStore(dst0,p0,0,vec4f(c0,0.,0.,0.));
    }
    if(cockpit){
      let c1=min4(sh1[idx],sh1[idx+2u],sh1[idx+16u],sh1[idx+18u]);
      sh1[idx]=c1;
      if(p0.x<${HIZ_WIDTH}&&p0.y<${HIZ_HEIGHT}){
        textureStore(dst0,p0,1,vec4f(c1,0.,0.,0.));
      }
    }
  }
  workgroupBarrier();
  // 8x8 -> 16x16 -> Mip 1 (128x72)
  if(lid.x==0u&&lid.y==0u){
    let p1=vec2i(wid.xy);
    if(p1.x<${HIZ_WIDTH>>1}&&p1.y<${HIZ_HEIGHT>>1}){
      let v0=min4(sh0[0],sh0[4],sh0[32],sh0[36]);
      textureStore(dst1,p1,0,vec4f(v0,0.,0.,0.));
      if(cockpit){
        let v1=min4(sh1[0],sh1[4],sh1[32],sh1[36]);
        textureStore(dst1,p1,1,vec4f(v1,0.,0.,0.));
      }
    }
  }
}
`

const pass234Code=/* wgsl */`
struct Build234Params { info:vec4u } // x: cockpit (0/1), y: activeM1W, z: activeM1H, w: 0
@group(0) @binding(0) var srcTex:texture_2d_array<f32>;
@group(0) @binding(1) var dst2:texture_storage_2d_array<r32float,write>;
@group(0) @binding(2) var dst3:texture_storage_2d_array<r32float,write>;
@group(0) @binding(3) var dst4:texture_storage_2d_array<r32float,write>;
@group(0) @binding(4) var<uniform> params:Build234Params;

var<workgroup> sh:array<f32,64>;

fn min4(a:f32,b:f32,c:f32,d:f32)->f32{return min(min(a,b),min(c,d));}

fn loadM1(p:vec2i,layer:i32,lim:vec2i)->f32{
  if(p.x>=lim.x||p.y>=lim.y){return 0.;}
  return textureLoad(srcTex,p,layer,0).x;
}

fn reduceLayer(gid:vec2u,lid:vec2u,wid:vec2u,layer:i32){
  let lim=vec2i(i32(params.info.y),i32(params.info.z));
  var val=0.;
  if(gid.x<${HIZ_WIDTH>>2}u&&gid.y<${HIZ_HEIGHT>>2}u){
    let p=vec2i(gid*2u);
    val=min4(
      loadM1(p,layer,lim),
      loadM1(p+vec2i(1,0),layer,lim),
      loadM1(p+vec2i(0,1),layer,lim),
      loadM1(p+vec2i(1,1),layer,lim)
    );
    textureStore(dst2,vec2i(gid),layer,vec4f(val,0.,0.,0.));
  }
  let idx=lid.y*8u+lid.x;
  sh[idx]=val;
  workgroupBarrier();
  if((lid.x&1u)==0u&&(lid.y&1u)==0u){
    let c=min4(sh[idx],sh[idx+1u],sh[idx+8u],sh[idx+9u]);
    sh[idx]=c;
    let p3=vec2i(wid*4u+(lid>>vec2u(1u)));
    if(p3.x<${HIZ_WIDTH>>3}&&p3.y<${HIZ_HEIGHT>>3}){
      textureStore(dst3,p3,layer,vec4f(c,0.,0.,0.));
    }
  }
  workgroupBarrier();
  if((lid.x&3u)==0u&&(lid.y&3u)==0u){
    let c=min4(sh[idx],sh[idx+2u],sh[idx+16u],sh[idx+18u]);
    let p4=vec2i(wid*2u+(lid>>vec2u(2u)));
    if(p4.x<${HIZ_WIDTH>>4}&&p4.y<${HIZ_HEIGHT>>4}){
      textureStore(dst4,p4,layer,vec4f(c,0.,0.,0.));
    }
  }
  workgroupBarrier();
}

@compute @workgroup_size(8,8,1)
fn build234(
  @builtin(global_invocation_id) gid:vec3u,
  @builtin(local_invocation_id) lid:vec3u,
  @builtin(workgroup_id) wid:vec3u
){
  reduceLayer(gid.xy,lid.xy,wid.xy,0);
  if(params.info.x!=0u){
    reduceLayer(gid.xy,lid.xy,wid.xy,1);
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
  info:vec4f,  // x: validMask (0=off, 1=world, 3=world+cockpit), y: motionPad, z: invW, w: invH
  extra:vec4f, // x: cockpitPadU, y: cockpitPadV, z: depthBias, w: minCockpitZ
  eye:vec4f,
  scale:vec4f  // x: activeU, y: activeV, z: activeTexW, w: activeTexH
}
@group(0) @binding(${texSlot}) var hizTex:texture_2d_array<f32>;
@group(0) @binding(${uniSlot}) var<uniform> hiz:HiZ;

fn hizSampleMin(uvMin:vec2f,uvMax:vec2f,layer:i32)->f32{
  let span=max((uvMax.x-uvMin.x)*hiz.scale.z,(uvMax.y-uvMin.y)*hiz.scale.w);
  let mip=clamp(i32(ceil(log2(max(1.,span)))),0,${HIZ_MIPS-1});
  let dims=vec2i(textureDimensions(hizTex,mip));
  let maxC=min(dims-vec2i(1),max(vec2i(0),vec2i(ceil(hiz.scale.zw/f32(1u<<u32(mip))))-vec2i(1)));
  let fDims=vec2f(dims);
  let lo=clamp(vec2i(floor(uvMin*hiz.scale.xy*fDims)),vec2i(0),maxC);
  let hi=clamp(vec2i(floor(uvMax*hiz.scale.xy*fDims)),vec2i(0),maxC);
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

export function packHiZUniforms(out,{prevVP,currVP,validMask,motionPad,eye,srcW=1920,srcH=1080}){
  if(prevVP)prevVP.toArray(out,0)
  if(currVP)currVP.toArray(out,16)
  const texW=Math.min(HIZ_WIDTH,srcW/8)
  const texH=Math.min(HIZ_HEIGHT,srcH/8)
  out[32]=validMask
  out[33]=motionPad
  out[34]=1.25/Math.max(1,texW)
  out[35]=1.25/Math.max(1,texH)
  // ~38 px X / ~34 px Y cockpit safety pad (erosion against steering/shake)
  out[36]=38/Math.max(1,srcW)
  out[37]=34/Math.max(1,srcH)
  out[38]=2e-6 // conservative reverse-Z depth epsilon
  out[39]=.015 // minimum cockpit reverse-Z (< 4 m)
  if(eye)eye.toArray(out,40)
  out[44]=texW/HIZ_WIDTH
  out[45]=texH/HIZ_HEIGHT
  out[46]=texW
  out[47]=texH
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

  let linTex=null,linView=null,pass01Pipe=null,pass234Pipe=null
  let p01Buf=null,p234Buf=null,group234=null,mip0View=null,mip1View=null
  const p01Cache=new WeakMap()
  const p01Data=new ArrayBuffer(32)
  const p01U32=new Uint32Array(p01Data,0,4)
  const p01F32=new Float32Array(p01Data,16,4)
  const p234U32=new Uint32Array(4)

  if(enabled){
    linTex=device.createTexture({
      label:'HiZ / 4x4 linear depth',
      size:[HIZ_LIN_W,HIZ_LIN_H,1],
      mipLevelCount:1,
      format:'r32float',
      usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING
    })
    linView=linTex.createView()
    const mod01=device.createShaderModule({label:'HiZ / build 0-1',code:pass01Code})
    const mod234=device.createShaderModule({label:'HiZ / build 2-4',code:pass234Code})
    pass01Pipe=device.createComputePipeline({label:'HiZ / build 0-1',layout:'auto',compute:{module:mod01,entryPoint:'build01'}})
    pass234Pipe=device.createComputePipeline({label:'HiZ / build 2-4',layout:'auto',compute:{module:mod234,entryPoint:'build234'}})
    p01Buf=device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    p234Buf=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    const mipView=m=>pyramid.createView({dimension:'2d-array',baseMipLevel:m,mipLevelCount:1,baseArrayLayer:0,arrayLayerCount:2})
    mip0View=mipView(0)
    mip1View=mipView(1)
    group234=device.createBindGroup({
      layout:pass234Pipe.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:mip1View},
        {binding:1,resource:mipView(2)},
        {binding:2,resource:mipView(3)},
        {binding:3,resource:mipView(4)},
        {binding:4,resource:{buffer:p234Buf}},
      ]
    })
  }

  function getPass01Group(target){
    let grp=p01Cache.get(target)
    if(grp)return grp
    const depthView=renderer.backend.get(target.depthTexture).texture.createView({mipLevelCount:1})
    const flowView=renderer.backend.get(target.textures[1]).texture.createView({mipLevelCount:1})
    grp=device.createBindGroup({
      layout:pass01Pipe.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:depthView},
        {binding:1,resource:flowView},
        {binding:2,resource:mip0View},
        {binding:3,resource:mip1View},
        {binding:4,resource:linView},
        {binding:5,resource:{buffer:p01Buf}},
      ]
    })
    p01Cache.set(target,grp)
    return grp
  }

  const prevVP=new T.Matrix4(),currVP=new T.Matrix4()
  const prevEye=new T.Vector3(),currEye=new T.Vector3()
  const prevBodyFwd=new T.Vector3(),currBodyFwd=new T.Vector3(),invQuat=new T.Quaternion()
  let hasData=false,prevOrigin=NaN,prevCockpit=false,prevFov=0,prevW=1920,prevH=1080,activeMode=0,cutPending=true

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
    packHiZUniforms(uniformData,{prevVP,currVP,validMask:mode,motionPad,eye:currEye,srcW:prevW,srcH:prevH})
    device.queue.writeBuffer(uniform,0,uniformData)
    return mode
  }
  function build(encoder,target,camera,origin,cockpit,bodyQuat=null,carPos=null){
    if(!enabled||!pass01Pipe)return
    const cabBit=cockpit?1:0
    const near=camera.near||.06,far=camera.far||41000
    camera.getWorldPosition(prevEye)
    let flowLo=.020,flowHi=1.0
    if(!cockpit){
      const dCar=carPos?prevEye.distanceTo(carPos):0
      if(dCar>1.5){
        flowLo=near/(dCar+4.5)
        flowHi=near/Math.max(near,dCar-4.5)
      }else{
        flowLo=.0015;flowHi=1.0
      }
    }
    const g01X=Math.min(HIZ_WIDTH>>1,Math.ceil(target.width/16))
    const g01Y=Math.min(HIZ_HEIGHT>>1,Math.ceil(target.height/16))
    p01U32.set([cabBit,target.width,target.height,0])
    p01F32.set([near,far,flowLo,flowHi])
    p234U32.set([cabBit,g01X,g01Y,0])
    device.queue.writeBuffer(p01Buf,0,p01Data)
    device.queue.writeBuffer(p234Buf,0,p234U32)
    const p1=encoder.beginComputePass({label:'HiZ / build 0-1'})
    p1.setPipeline(pass01Pipe)
    p1.setBindGroup(0,getPass01Group(target))
    p1.dispatchWorkgroups(g01X,g01Y)
    p1.end()
    const p2=encoder.beginComputePass({label:'HiZ / build 2-4'})
    p2.setPipeline(pass234Pipe)
    p2.setBindGroup(0,group234)
    p2.dispatchWorkgroups(Math.ceil((HIZ_WIDTH>>2)/8),Math.ceil((HIZ_HEIGHT>>2)/8))
    p2.end()
    prevVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    relativeForward(prevBodyFwd,camera,bodyQuat)
    prevOrigin=origin
    prevCockpit=!!cockpit
    prevFov=camera.fov
    prevW=target.width
    prevH=target.height
    hasData=true
    cutPending=false
  }
  function dispose(){
    pyramid.destroy()
    linTex?.destroy()
    uniform.destroy()
    p01Buf?.destroy()
    p234Buf?.destroy()
  }
  return {view,linView,uniform,enabled,invalidate,nextFrame,beginView,build,dispose}
}
