// Camera histogram auto-exposure metering and clean specular bloom + warm
// halation diffusion, all in scene-linear light before tonemapping.
// The meter stays on the GPU. The previous reading survives a change of the
// rendering resolution, even while the display resolution stays constant.
import * as T from 'three/webgpu'

export const METER_EV_MIN=-.78
export const METER_EV_MAX=2.35
export const ADAPT_RATE_BRIGHT=.58
export const ADAPT_RATE_DARK=1.32

const film=/* wgsl */`
@group(0) @binding(0) var image:texture_2d<f32>;
@group(0) @binding(1) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(2) var<storage,read_write> iris:array<f32>;
@group(0) @binding(3) var<uniform> frame:vec4f;
@group(0) @binding(4) var filterScene:sampler;
var<workgroup> hist:array<atomic<u32>,64>;
var<workgroup> moments:array<vec3f,128>;

fn read(p:vec2f) -> vec3f{return textureSampleLevel(image,filterScene,p,0.).xyz;}
fn read4(p:vec2f) -> vec4f{return textureSampleLevel(image,filterScene,p,0.);}

@compute @workgroup_size(128) fn meter(@builtin(local_invocation_index) i:u32){
  if(i<64u){atomicStore(&hist[i],0u);}
  workgroupBarrier();
  var sum=vec3f(0.);
  for(var j=0u;j<18u;j++){
    let k=i+j*128u;
    let u=(vec2f(f32(k%64u),f32(k/64u))+.5)/vec2f(64.,36.);
    let d=u-vec2f(.48,.49);
    // Balanced centre-weighting tracks the road & subject while keeping bright
    // sky/windscreen corridors in the meter so dark forest canopy cannot blow sky.
    let w=exp(-dot(d,d)*4.6);
    let value=dot(read(u),vec3f(.211,.717,.072));
    // Clamp top of metered sample at 1.55 so bright sky gaps (forest) and aerial
    // water glare (hillside) cannot drag average log-luma upward & underexpose slopes.
    let lv=log2(clamp(value,.012,1.55));
    let bin=u32(clamp((lv+7.)*(63./7.8),0.,63.));
    let qw=max(1u,u32(round(w*64.)));
    atomicAdd(&hist[bin],qw);
    let bright=min(value,2.65);
    let hot=smoothstep(1.55,2.85,value)*w;
    sum+=vec3f(bright*bright,hot,w);
  }
  moments[i]=sum;
  workgroupBarrier();
  for(var n=64u;n>0u;n/=2u){
    if(i<n){moments[i]+=moments[i+n];}
    workgroupBarrier();
  }
  if(i>0u){return;}
  // Percentile-trimmed log-luminance histogram (discard bottom 3% deep toe and
  // top 10% bright sky/specular tail so neither dark forest nor sunlit sky holes whip EV).
  var total=0.;
  for(var b=0u;b<64u;b++){total+=f32(atomicLoad(&hist[b]));}
  let loCut=total*.03;
  let hiCut=total*.90;
  var acc=0.;
  var logSum=0.;
  var wSum=0.;
  for(var b=0u;b<64u;b++){
    let c=f32(atomicLoad(&hist[b]));
    let a0=max(acc,loCut);
    let a1=min(acc+c,hiCut);
    acc+=c;
    let take=max(0.,a1-a0);
    if(take>0.){
      let binLv=-7.+(f32(b)+.5)*(7.8/64.);
      logSum+=binLv*take;
      wSum+=take;
    }
  }
  let grey=logSum/max(.001,wSum);
  let hotFrac=moments[0].y/max(.001,moments[0].z);
  let protect=.10*smoothstep(.10,.38,hotFrac);
  // Graduated response keeps snow luminous while preserving shade vs sunlit valley.
  let bias=log2(.178)-grey;
  let sunny=.10*smoothstep(.2,.85,bias)*(1.-smoothstep(1.12,1.92,bias));
  let stops=clamp(bias*.59+.88*smoothstep(1.36,3.60,bias)-sunny-protect+frame.z,${METER_EV_MIN},${METER_EV_MAX});
  // Slow asymmetric eye adaptation: faster to dark (opening iris), slower to bright (stopping down).
  let toDark=step(iris[0],stops);
  let adaptRate=mix(${ADAPT_RATE_BRIGHT},${ADAPT_RATE_DARK},toDark);
  let k=select(1.-exp(-frame.x*adaptRate),1.,frame.y>.5);
  var ev=mix(iris[0],stops,k);
  if(frame.w>-90.){ev=clamp(frame.w,${METER_EV_MIN},${METER_EV_MAX});}
  iris[0]=ev;
  // Highlight shoulder tracks scene-space bright tail energy.
  let energy=log2(max(.0001,1.122*sqrt(moments[0].x/2304.)));
  let rate=select(1.-exp(-frame.x*mix(.95,2.10,step(iris[1],energy))),1.,frame.y>.5);
  iris[1]=mix(iris[1],energy,rate);
  let shoulder=clamp(.155*(iris[1]+ev+.48),0.,.36);
  textureStore(result,vec2i(0),vec4f(exp2(ev),grey,ev,shoulder));
}

@compute @workgroup_size(8,8) fn shine(@builtin(global_invocation_id) p:vec3u){
  let dims=textureDimensions(result);
  if(any(p.xy>=dims)){return;}
  let u=(vec2f(p.xy)+.5)/vec2f(dims);
  let sz=.293/vec2f(dims);
  var sum=vec3f(0.);
  var hal=0.;
  for(var i=0;i<4;i++){
    let c=read(u+vec2f(select(-1.,1.,(i&1)==0),select(-1.,1.,i<2))*sz);
    let lum=max(max(c.x,c.y),c.z);
    // Zero constant floor so ordinary sunlit plaster, snow and sky never get milky veil.
    let soft=smoothstep(.92,2.25,lum);
    sum+=c*(.46*soft)*min(1.,6./max(.01,lum));
    // Pack warm specular halation energy into the unused alpha channel (red-weighted
    // so blue sky stays clean while chrome, lamps and sun glints glow warmly).
    let warm=clamp(.30+.70*c.r/max(.01,lum),0.,1.);
    hal+=smoothstep(1.32,3.25,lum)*min(lum,6.)*warm;
  }
  textureStore(result,p.xy,vec4f(sum*.25,hal*.25));
}

@compute @workgroup_size(8,8) fn diffuse(@builtin(global_invocation_id) p:vec3u){
  let dims=textureDimensions(result);
  if(any(p.xy>=dims)){return;}
  let u=(vec2f(p.xy)+.5)/vec2f(dims);
  let step=frame.xy/vec2f(dims);
  let c0=read4(u);
  var halo=c0.rgb*.122;
  var hal=c0.a*.165;
  for(var i=1;i<9;i++){
    let f=f32(i);
    let delta=step*(f*1.87-.67);
    let w=.106*exp(-.063*f*f)+.013;
    let wHal=.148*exp(-.145*f*f)+.003;
    let a=read4(u+delta);
    let b=read4(u-delta);
    halo+=(a.rgb+b.rgb)*w;
    hal+=(a.a+b.a)*wHal;
  }
  textureStore(result,p.xy,vec4f(halo,hal));
}
`
function storage(width,height){
  const t=new T.StorageTexture(width,height)
  t.type=T.HalfFloatType;t.generateMipmaps=false
  t.minFilter=t.magFilter=T.LinearFilter
  return t
}

export function stock(image,w,h){
  const light=storage(1,1), W=Math.ceil(w/4), H=Math.ceil(h/4)
  const glow=storage(W,H), temp=storage(W,H)
  const buffers=[]
  let jobs,params
  function prepare(renderer) {
    if(jobs)return
    const device=renderer.backend.device
    const buffer=(usage=GPUBufferUsage.UNIFORM)=>{
      const b=device.createBuffer({size:16,usage:usage|GPUBufferUsage.COPY_DST})
      buffers.push(b)
      return b
    }
    const iris=buffer(GPUBufferUsage.STORAGE)
    const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'})
    const program=device.createShaderModule({label:'Negative / emulsion',code:film})
    const texture=t=>renderer.backend.get(t).texture.createView({mipLevelCount:1})
    for(const t of [light,glow,temp])renderer.initTexture(t)
    params=buffer()
    const x=buffer(),y=buffer()
    device.queue.writeBuffer(x,0,new Float32Array([1,0,0,0]))
    device.queue.writeBuffer(y,0,new Float32Array([0,1,0,0]))
    const build=(entryPoint,input,output,param)=>{
      const pipeline=device.createComputePipeline({label:entryPoint,layout:'auto',compute:{module:program,entryPoint}})
      const entries=[texture(input),texture(output),entryPoint==='meter'?{buffer:iris}:null,param?{buffer:param}:null,sampler]
        .map((resource,binding)=>({binding,resource})).filter(e=>e.resource)
      const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries})
      return {pipeline,group,entryPoint}
    }
    const mJob=build('meter',image,light,params)
    const sJob=build('shine',image,glow)
    const dX=build('diffuse',glow,temp,x)
    const dY=build('diffuse',temp,glow,y)
    const gx=Math.ceil(W/8),gy=Math.ceil(H/8)
    jobs=encoder=>{
      // Co-dispatch meter (1 wg) + shine (disjoint outputs) inside one compute pass.
      const p0=encoder.beginComputePass({label:'Stock / meter and shine'})
      p0.setPipeline(mJob.pipeline);p0.setBindGroup(0,mJob.group);p0.dispatchWorkgroups(1)
      p0.setPipeline(sJob.pipeline);p0.setBindGroup(0,sJob.group);p0.dispatchWorkgroups(gx,gy)
      p0.end()
      for(const j of [dX,dY]){
        const p=encoder.beginComputePass({label:'Stock / diffuse'})
        p.setPipeline(j.pipeline);p.setBindGroup(0,j.group);p.dispatchWorkgroups(gx,gy)
        p.end()
      }
    }
  }
  const data=new Float32Array(4)
  return {glow,light,warm(renderer){prepare(renderer)},dispose(){
    temp.dispose();glow.dispose();light.dispose()
    for(const b of buffers)b.destroy()
    buffers.length=0
  },render(renderer,dt,cut,evBias=0,pinEv=-100,encoder=null){
    if(!jobs)prepare(renderer)
    const device=renderer.backend.device
    data[0]=dt;data[1]=cut?1:0;data[2]=evBias;data[3]=pinEv
    device.queue.writeBuffer(params,0,data)
    if(encoder){
      jobs(encoder)
      return
    }
    const batch=device.createCommandEncoder({label:'Stock / meter and bloom'})
    jobs(batch)
    device.queue.submit([batch.finish()])
  }}
}
