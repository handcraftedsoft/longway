// Project seed heads into the middle cascade and the taller pine and shrub
// silhouettes into the outer two from the same light-facing root positions.
// GPU compute shadow-caster compaction culls per cascade into a tight index
// buffer drawn via a single drawIndirect() call (with direct draw() fallback
// when invoked standalone without a compute prepass).
const code=`
struct Plant {site:vec4f, extra:vec4f};
struct Sun {projection:mat4x4f, axis:vec4f, bounds:vec4f};
struct Vertex {@builtin(position) clip:vec4f, @location(0) uv:vec2f};
@group(0) @binding(0) var<uniform> sun:Sun;
@group(0) @binding(1) var<storage,read> roots:array<Plant>;
@group(0) @binding(2) var greys:texture_2d<f32>;
@group(0) @binding(3) var leaves:sampler;
@vertex fn project(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Vertex{
  var out:Vertex;
  let item=roots[i];
  let root=item.site.xyz;
  let size=item.extra.x;
  let crown=(item.extra.y>=4.&&item.extra.y<8.)||item.extra.y>=39.5;
  let dx=abs(root.x-sun.bounds.x);
  let dz=abs(root.z-sun.bounds.y);
  let pad=sun.bounds.z+max(size,item.site.w)*1.15;
  let larioFar=item.extra.y>=39.5&&sun.bounds.w>1.5&&(dx*dx+dz*dz)>295.*295.;
  // Standalone shrubs must also cast on the fine map. Paired
  // silhouettes have a real three-dimensional plant in that map.
  let near=sun.bounds.w<1.5;
  let shrub=near&&f32(i)>=sun.axis.z&&f32(i)<sun.axis.w;
  let paired=shrub&&(item.extra.w<0.||item.extra.y!=6.);
  let minHeight=select(1.27,.104,near&&!shrub);
  if(paired||size<minHeight||dx>pad||dz>pad||larioFar){
    out.clip=vec4f(2.,2.,2.,1.);
    out.uv=vec2f(0.);
    return out;
  }
  let st=vec2f(f32(v&1u),f32(v>>1u));
  let isCypress=item.extra.y>42.5;
  let width=item.site.w*select(select(.71+.22*fract(item.extra.z*2.185),.919,crown),.24,isCypress);
  let d=sun.axis.xy*width*(st.x-.5);
  let isGrass=step(15.5,item.extra.y)*(1.-step(39.5,item.extra.y));
  let tilt=isGrass*(.356+.507*(fract(item.extra.z*35.456)-.25));
  let p=root+vec3f(d.x,0.,d.y)+vec3f(tilt,1.-.271*tilt,.387*tilt)*(st.y*size);
  let variety=f32(u32(item.extra.y)%4u);
  out.uv=st*vec2f(.242,.48)+vec2f(.004+variety*.25,select(.51,.01,crown));
  out.clip=sun.projection*vec4f(p,1.);
  return out;
}
@fragment fn cut(v:Vertex){
  if(textureSample(greys,leaves,v.uv).a<.355){discard;}
}`

const indirectCode=`
struct Plant {site:vec4f, extra:vec4f};
struct Sun {projection:mat4x4f, axis:vec4f, bounds:vec4f};
struct Cull {
  planes:array<vec4f,6>,
  bounds:vec4f,  // x: pos.x, y: pos.z, z: r, w: cascade
  bands:vec4u,   // x: meadow, y: shrubEnd, z: trees, w: size
  span:vec4u     // x: first, y: last, z: maxVisible, w: 0
};
struct DrawArgs { verts:u32, instances:atomic<u32>, firstVert:u32, firstInst:u32 };
@group(0) @binding(0) var<uniform> cull:Cull;
@group(0) @binding(1) var<storage,read> roots:array<Plant>;
@group(0) @binding(2) var<storage,read_write> visible:array<u32>;
@group(0) @binding(3) var<storage,read_write> args:DrawArgs;

@compute @workgroup_size(128)
fn compact(@builtin(global_invocation_id) gid:vec3u){
  let i=cull.span.x+gid.x;
  if(i>=cull.span.y){return;}
  let near=cull.bounds.w<1.5;
  // Filter to the cascade's active population bands.
  if(near){
    if(i>=cull.bands.y&&i<cull.bands.z){return;}
  }else{
    if(i<cull.bands.x){return;}
  }
  let item=roots[i];
  let root=item.site.xyz;
  let size=item.extra.x;
  let dx=abs(root.x-cull.bounds.x);
  let dz=abs(root.z-cull.bounds.y);
  let pad=cull.bounds.z+max(size,item.site.w)*1.15;
  let larioFar=item.extra.y>=39.5&&cull.bounds.w>1.5&&(dx*dx+dz*dz)>295.*295.;
  let shrub=near&&i>=cull.bands.x&&i<cull.bands.y;
  let paired=shrub&&(item.extra.w<0.||item.extra.y!=6.);
  let minHeight=select(1.27,.104,near&&!shrub);
  if(paired||size<minHeight||dx>pad||dz>pad||larioFar){return;}
  // Orthographic light frustum sphere test (centre at half-height, radius covers width & tilt).
  let r=max(size,item.site.w)*1.08;
  let centre=vec4f(root.x,root.y+size*.5,root.z,1.);
  for(var p=0u;p<6u;p++){
    if(dot(centre,cull.planes[p])< -r){return;}
  }
  let slot=atomicAdd(&args.instances,1u);
  if(slot<cull.span.z){visible[slot]=i;}
}
`

const indirectRenderCode=`
struct Plant {site:vec4f, extra:vec4f};
struct Sun {projection:mat4x4f, axis:vec4f, bounds:vec4f};
struct Vertex {@builtin(position) clip:vec4f, @location(0) uv:vec2f};
@group(0) @binding(0) var<uniform> sun:Sun;
@group(0) @binding(1) var<storage,read> roots:array<Plant>;
@group(0) @binding(2) var greys:texture_2d<f32>;
@group(0) @binding(3) var leaves:sampler;
@group(0) @binding(4) var<storage,read> visible:array<u32>;
@vertex fn projectIndirect(@builtin(vertex_index) v:u32,@builtin(instance_index) inst:u32)->Vertex{
  var out:Vertex;
  let i=visible[inst];
  let item=roots[i];
  let root=item.site.xyz;
  let size=item.extra.x;
  let crown=(item.extra.y>=4.&&item.extra.y<8.)||item.extra.y>=39.5;
  let st=vec2f(f32(v&1u),f32(v>>1u));
  let isCypress=item.extra.y>42.5;
  let width=item.site.w*select(select(.71+.22*fract(item.extra.z*2.185),.919,crown),.24,isCypress);
  let d=sun.axis.xy*width*(st.x-.5);
  let isGrass=step(15.5,item.extra.y)*(1.-step(39.5,item.extra.y));
  let tilt=isGrass*(.356+.507*(fract(item.extra.z*35.456)-.25));
  let p=root+vec3f(d.x,0.,d.y)+vec3f(tilt,1.-.271*tilt,.387*tilt)*(st.y*size);
  let variety=f32(u32(item.extra.y)%4u);
  out.uv=st*vec2f(.242,.48)+vec2f(.004+variety*.25,select(.51,.01,crown));
  out.clip=sun.projection*vec4f(p,1.);
  return out;
}
@fragment fn cut(v:Vertex){
  if(textureSample(greys,leaves,v.uv).a<.355){discard;}
}`

// A shadow pass clips the same roots in the vertex shader. Drop only
// entire padded intervals outside its z test. Keep the original instance
// IDs and a single continuous draw per band, including holes in between.
function spanRange(spans,z,r,from,to){
  let first=to,last=from
  for(const span of spans){
    if(span.first>=to)break
    if(span.last<=from||span.hi<z-r||span.lo>z+r)continue
    first=Math.min(first,span.first)
    last=Math.max(last,span.last)
  }
  return [first,last]
}
function emit(pass,spans,z,r,from,to){
  const [first,last]=spanRange(spans,z,r,from,to)
  if(first>=last)return 0
  pass.draw(4,last-first,0,first)
  return 1
}

export function tuftShadow(renderer,map,roots,capacity=131072){
  const {device}=renderer.backend
  const shader=device.createShaderModule({label:'Tussock / shadow',code})
  const pipe=device.createRenderPipeline({
    label:'Tussock / light-space silhouette',layout:'auto',
    vertex:{module:shader,entryPoint:'project'},
    fragment:{module:shader,entryPoint:'cut',targets:[]},
    primitive:{topology:'triangle-strip',cullMode:'none'},
    depthStencil:{depthWriteEnabled:true,depthCompare:'greater',format:'depth32float'}
  })
  const data=new Float32Array(24)
  const layers=[1,2].map(()=>device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}))
  renderer.initTexture(map)
  const view=renderer.backend.get(map).texture.createView()
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'})
  const groups=layers.map(sun=>device.createBindGroup({
    layout:pipe.getBindGroupLayout(0),
    entries:[{buffer:sun},{buffer:roots},view,sampler].map((resource,binding)=>({binding,resource}))
  }))

  // Optional GPU compute compaction + drawIndirect path (active on real WebGPU devices).
  let cullPipe=null,indPipe=null,indGroups=null,cullGroups=null,cullBufs=null,argBufs=null
  const maxVisible=Math.max(1024,capacity)
  const cullRaw=new ArrayBuffer(36*4)
  const cullF32=new Float32Array(cullRaw)
  const cullU32=new Uint32Array(cullRaw)
  const compacted=[false,false]
  if(typeof device.createComputePipeline==='function'&&GPUBufferUsage.STORAGE&&GPUBufferUsage.INDIRECT){
    const cMod=device.createShaderModule({label:'Tussock / shadow compact',code:indirectCode})
    cullPipe=device.createComputePipeline({label:'Tussock / shadow compact',layout:'auto',compute:{module:cMod,entryPoint:'compact'}})
    const rMod=device.createShaderModule({label:'Tussock / shadow indirect',code:indirectRenderCode})
    indPipe=device.createRenderPipeline({
      label:'Tussock / light-space indirect',layout:'auto',
      vertex:{module:rMod,entryPoint:'projectIndirect'},
      fragment:{module:rMod,entryPoint:'cut',targets:[]},
      primitive:{topology:'triangle-strip',cullMode:'none'},
      depthStencil:{depthWriteEnabled:true,depthCompare:'greater',format:'depth32float'}
    })
    cullBufs=[0,1].map(()=>device.createBuffer({size:cullRaw.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}))
    const visBufs=[0,1].map(()=>device.createBuffer({label:'Tussock / shadow visible',size:maxVisible*4,usage:GPUBufferUsage.STORAGE}))
    argBufs=[0,1].map(()=>{
      const b=device.createBuffer({label:'Tussock / shadow args',size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST})
      device.queue.writeBuffer(b,0,new Uint32Array([4,0,0,0]))
      return b
    })
    cullGroups=[0,1].map(k=>device.createBindGroup({
      layout:cullPipe.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:{buffer:cullBufs[k]}},
        {binding:1,resource:{buffer:roots}},
        {binding:2,resource:{buffer:visBufs[k]}},
        {binding:3,resource:{buffer:argBufs[k]}},
      ]
    }))
    indGroups=[0,1].map(k=>device.createBindGroup({
      layout:indPipe.getBindGroupLayout(0),
      entries:[{buffer:layers[k]},{buffer:roots},view,sampler,{buffer:visBufs[k]}].map((resource,binding)=>({binding,resource}))
    }))
  }

  function compact(enc,layer,cascade,meadow,trees,size,spans,shrubEnd=meadow){
    const idx=cascade-1
    compacted[idx]=false
    if(!cullPipe||!size||!spans?.length||!layer.frustum)return
    const from=cascade===2?meadow:0
    const [first,last]=spanRange(spans,layer.pos.z,layer.r,from,size)
    enc.clearBuffer(argBufs[idx],4,4)
    compacted[idx]=true
    if(first>=last)return
    const planes=layer.frustum.planes
    for(let p=0;p<6;p++){
      planes[p].normal.toArray(cullF32,p*4)
      cullF32[p*4+3]=planes[p].constant
    }
    cullF32[24]=layer.pos.x;cullF32[25]=layer.pos.z;cullF32[26]=layer.r;cullF32[27]=cascade
    cullU32[28]=meadow;cullU32[29]=shrubEnd;cullU32[30]=trees;cullU32[31]=size
    cullU32[32]=first;cullU32[33]=last;cullU32[34]=maxVisible;cullU32[35]=0
    device.queue.writeBuffer(cullBufs[idx],0,cullRaw)
    const cp=enc.beginComputePass({label:'Tussock / shadow compact'})
    cp.setPipeline(cullPipe)
    cp.setBindGroup(0,cullGroups[idx])
    cp.dispatchWorkgroups(Math.ceil((last-first)/128))
    cp.end()
  }

  const draw=(pass,layer,cascade,meadow,trees,size,spans,shrubEnd=meadow)=>{
    if(!size)return 0
    layer.projected.value.toArray(data)
    const {x,z}=layer.axis,s=Math.hypot(x,z)
    data[16]=z/s;data[17]=-x/s;data[18]=meadow;data[19]=shrubEnd
    data[20]=layer.pos.x;data[21]=layer.pos.z;data[22]=layer.r;data[23]=cascade
    const idx=cascade-1
    device.queue.writeBuffer(layers[idx],0,data)
    if(compacted[idx]&&indPipe&&typeof pass.drawIndirect==='function'){
      compacted[idx]=false
      pass.setPipeline(indPipe)
      pass.setBindGroup(0,indGroups[idx])
      pass.drawIndirect(argBufs[idx],0)
      return 1
    }
    pass.setPipeline(pipe)
    pass.setBindGroup(0,groups[idx])
    if(cascade===2)return emit(pass,spans,data[21],data[22],meadow,size)
    return emit(pass,spans,data[21],data[22],0,meadow)+
      (shrubEnd>meadow?emit(pass,spans,data[21],data[22],meadow,shrubEnd):0)+
      emit(pass,spans,data[21],data[22],trees,size)
  }
  draw.compact=compact
  return draw
}
