// Project seed heads into the middle cascade and the taller pine and shrub
// silhouettes into the outer two from the same light-facing root positions.
// No readback, matrix expansion or CPU traversal of the individual stems.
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
// A shadow pass clips the same roots in the vertex shader. Drop only
// entire padded intervals outside its z test. Keep the original instance
// IDs and a single continuous draw per band, including holes in between.
function emit(pass,spans,z,r,from,to){
  let first=to,last=from
  for(const span of spans){
    if(span.first>=to)break
    if(span.last<=from||span.hi<z-r||span.lo>z+r)continue
    first=Math.min(first,span.first)
    last=Math.max(last,span.last)
  }
  if(first>=last)return 0
  pass.draw(4,last-first,0,first)
  return 1
}

export function tuftShadow(renderer,map,roots){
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
  return (pass,layer,cascade,meadow,trees,size,spans,shrubEnd=meadow)=>{
    if(!size)return 0
    layer.projected.value.toArray(data)
    const {x,z}=layer.axis,s=Math.hypot(x,z)
    data[16]=z/s;data[17]=-x/s;data[18]=meadow;data[19]=shrubEnd
    data[20]=layer.pos.x;data[21]=layer.pos.z;data[22]=layer.r;data[23]=cascade
    device.queue.writeBuffer(layers[cascade-1],0,data)
    pass.setPipeline(pipe)
    pass.setBindGroup(0,groups[cascade-1])
    if(cascade===2)return emit(pass,spans,data[21],data[22],meadow,size)
    return emit(pass,spans,data[21],data[22],0,meadow)+
      (shrubEnd>meadow?emit(pass,spans,data[21],data[22],meadow,shrubEnd):0)+
      emit(pass,spans,data[21],data[22],trees,size)
  }
}
