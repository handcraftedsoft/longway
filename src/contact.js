// Short-range horizon occlusion complements the static body bake. Two
// opposite half-rays per slice, with the same rotated pattern in a film
// exposure and a moving frame. Linear depth guards every upsampling tap.
// Half-res (amount, linearDepth) is packed into r32uint (pack2x16float) and
// fused directly into Cinema / accumulate on the real-time path, eliminating
// a full 1920x1080 rgba16float intermediate buffer and soften pass.
import * as T from 'three/webgpu'

export function contactSoftenWGSL(binding){
  return /* wgsl */`
@group(0) @binding(${binding}) var contactTex:texture_2d<u32>;
fn contactColor(p:vec2i,raw:vec3f)->vec3f{
  let zVal=textureLoad(depth,p,0);
  if(zVal<=lens.near/96.){return raw;}
  let d=lens.near/mix(lens.near/lens.far,1.,zVal);
  if(d>=96.){return raw;}
  let base=p/2;
  let delta=p-base*2;
  let cMax=vec2i(textureDimensions(contactTex))-1;
  var sum=0.;
  var weights=.001;
  for(var i=0;i<4;i++){
    let step=vec2i(i&1,i/2);
    let tap=unpack2x16float(textureLoad(contactTex,min(base+step,cMax),0).x);
    let screen=vec2f(step*2-delta);
    let diff=abs(d-tap.y)/max(.042*d,.008);
    let w=(1.-smoothstep(.17,1.45,diff))/(.54+dot(screen,screen));
    sum+=tap.x*w;
    weights+=w;
  }
  let v=sum/weights;
  // Retain grounded contact occlusion on sunlit stone/plaster/snow crevices while
  // guarding the low-luminance shadow toe and letting direct specular glints shine through.
  let lum=dot(raw,vec3f(.21,.71,.08));
  let shadowGuard=smoothstep(.003,.028,lum);
  let correction=1.-v*shadowGuard*(.76-.36*smoothstep(.16,1.65,lum));
  return raw*correction;
}
`
}

const program=/* wgsl */`
struct Camera{near:f32,far:f32,focus:f32,jitter:f32}
@group(0) @binding(0) var z:texture_depth_2d;
@group(0) @binding(1) var<uniform> camera:Camera;
@group(0) @binding(2) var scratchOut:texture_storage_2d<r32uint,write>;
@group(0) @binding(3) var colour:texture_2d<f32>;
@group(0) @binding(4) var contact:texture_2d<u32>;
@group(0) @binding(5) var result:texture_storage_2d<rgba16float,write>;

fn depth(p:vec2i)->f32{
  let value=textureLoad(z,p,0);
  return camera.near/mix(camera.near/camera.far,1.,value);
}
fn vectorP(p:vec2i,size:vec2f,d:f32)->vec3f{
  return vec3f(((vec2f(p)+.5)-size*.5)*vec2f(1.,-1.)*camera.focus,-1.)*d;
}
fn tangent(p:vec2i,axis:vec2i,centre:vec3f,size:vec2f)->vec3f{
  let plus=depth(p+axis);let minus=depth(p-axis);
  let back=abs(plus+centre.z)>abs(minus+centre.z);
  let tap=select(p+axis,p-axis,back);
  let side=vectorP(tap,size,select(plus,minus,back));
  return select(side-centre,centre-side,back);
}
@compute @workgroup_size(8,8) fn horizons(@builtin(global_invocation_id)id:vec3u){
  if(any(id.xy>=textureDimensions(scratchOut))){return;}
  let size=vec2f(textureDimensions(z));
  let p=vec2i(id.xy)*2;
  let d=depth(p);
  if(d>96.){
    textureStore(scratchOut,id.xy,vec4u(pack2x16float(vec2f(0.,d)),0u,0u,0u));
    return;
  }
  let centre=vectorP(p,size,d);
  let across=tangent(p,vec2i(1,0),centre,size);
  let up=tangent(p,vec2i(0,-1),centre,size);
  let nn=cross(across,up);
  let n=nn*inverseSqrt(max(1.e-26,dot(nn,nn)));
  let radius=clamp(d*.092,.052,1.72);
  let invR2=1./(radius*radius);
  let screenRadius=clamp(radius/(camera.focus*d),6.,117.);
  let seed=fract(52.982*fract(dot(vec2f(id.xy)+camera.jitter*18.973,vec2f(.0671106,.0058371))));
  let angle=seed*1.0472;
  let steps=array<f32,5>(.015,.056,.168,.402,.798);
  var rSteps:array<f32,5>;
  for(var i=0;i<5;i++){
    rSteps[i]=1.+steps[i]*(.73+.50*fract(seed+f32(i)*.61))*screenRadius;
  }
  var line=vec2f(cos(angle),sin(angle));
  var occ=0.;
  for(var j=0;j<3;j++){
    for(var k=0;k<2;k++){
      var height=0.;
      let dir=select(-line,line,k==0);
      for(var i=0;i<5;i++){
        let q=p+vec2i(round(dir*rSteps[i]));
        let t=vectorP(q,size,depth(q))-centre;
        let r2=dot(t,t);
        let along=(dot(n,t)-.0007)*inverseSqrt(max(1.e-8,r2));
        let range=saturate(1.-r2*invR2);
        height=max(height,(along-.063)*range);
      }
      occ+=height;
    }
    line=vec2f(.5*line.x-.866025404*line.y,.866025404*line.x+.5*line.y);
  }
  let amount=min(.71,occ*.210)*(1.-smoothstep(54.,96.,d));
  textureStore(scratchOut,id.xy,vec4u(pack2x16float(vec2f(amount,d)),0u,0u,0u));
}

@compute @workgroup_size(8,8) fn soften(@builtin(global_invocation_id)id:vec3u){
  if(any(id.xy>=textureDimensions(result))){return;}
  let p=vec2i(id.xy);
  let d=depth(p);
  let c=textureLoad(colour,p,0).rgb;
  var v=0.;
  if(d<96.){
    let base=p/2;
    let delta=p-base*2;
    let cMax=vec2i(textureDimensions(contact))-1;
    var sum=0.;
    var weights=.001;
    for(var i=0;i<4;i++){
      let step=vec2i(i&1,i/2);
      let tap=unpack2x16float(textureLoad(contact,min(base+step,cMax),0).x);
      let screen=vec2f(step*2-delta);
      let diff=abs(d-tap.y)/max(.042*d,.008);
      let w=(1.-smoothstep(.17,1.45,diff))/(.54+dot(screen,screen));
      sum+=tap.x*w;
      weights+=w;
    }
    v=sum/weights;
  }
  // Retain grounded contact occlusion on sunlit stone/plaster/snow crevices while
  // guarding the low-luminance shadow toe and letting direct specular glints shine through.
  let lum=dot(c,vec3f(.21,.71,.08));
  let shadowGuard=smoothstep(.003,.028,lum);
  let correction=1.-v*shadowGuard*(.76-.36*smoothstep(.16,1.65,lum));
  textureStore(result,p,vec4f(c*correction,1.));
}
`

export function contactPass(renderer){
  const {device}=renderer.backend
  const module=device.createShaderModule({label:'Ground contact',code:program})
  const pipeline=entryPoint=>device.createComputePipeline({label:entryPoint,layout:'auto',compute:{module,entryPoint}})
  const trace=pipeline('horizons'),expand=pipeline('soften')
  const camera=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  const data=new Float32Array(4)
  function makeTarget(w,h){
    const t=new T.StorageTexture(w,h)
    t.type=T.HalfFloatType
    t.generateMipmaps=false
    renderer.initTexture(t)
    return t
  }
  const cache=new WeakMap()
  function create(target,horizonsOnly=false){
    if(cache.has(target))return cache.get(target)
    const {width:w,height:h}=target
    const out=horizonsOnly?null:makeTarget(w,h)
    const scratch=device.createTexture({
      label:'Ground contact / horizons packed',
      size:[Math.ceil(w/2),Math.ceil(h/2),1],
      format:'r32uint',
      usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING
    })
    const scratchView=scratch.createView()
    let steps
    function prepare(){
      const view=t=>renderer.backend.get(t).texture.createView({mipLevelCount:1})
      const depth=view(target.depthTexture)
      const group=(pipe,entries)=>device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries})
      const a=group(trace,[
        {binding:0,resource:depth},
        {binding:1,resource:{buffer:camera}},
        {binding:2,resource:scratchView}
      ])
      if(horizonsOnly)return [[trace,a,16,'Ground contact / horizons']]
      const b=group(expand,[
        {binding:0,resource:depth},
        {binding:1,resource:{buffer:camera}},
        {binding:3,resource:view(target.texture)},
        {binding:4,resource:scratchView},
        {binding:5,resource:view(out)}
      ])
      return [[trace,a,16,'Ground contact / horizons'],[expand,b,8,'Ground contact / soften']]
    }
    function draw(lens,frame,resolveHeight=0,encoder=null){
      steps??=prepare()
      data.set([lens.near,lens.far,2/((resolveHeight||h)*lens.projectionMatrix.elements[5]),frame%16])
      device.queue.writeBuffer(camera,0,data)
      const batch=encoder||device.createCommandEncoder({label:'Ground contact'})
      for(const [pipe,bind,span,label] of steps){
        const pass=batch.beginComputePass({label})
        pass.setPipeline(pipe);pass.setBindGroup(0,bind)
        pass.dispatchWorkgroups(Math.ceil(w/span),Math.ceil(h/span));pass.end()
      }
      // A centred insert viewport can feed another lens. Keep its
      // original texture binding intact for the screen and the GPU cache.
      if(resolveHeight&&out){
        batch.copyTextureToTexture({texture:renderer.backend.get(out).texture},
          {texture:renderer.backend.get(target.texture).texture},[w,h])
      }
      if(!encoder)device.queue.submit([batch.finish()])
      return out
    }
    const layer={texture:out,scratchView,draw}
    cache.set(target,layer)
    target.addEventListener('dispose',()=>{
      out?.dispose();scratch.destroy()
      cache.delete(target)
    })
    return layer
  }
  return {create,dispose(){camera.destroy()}}
}
