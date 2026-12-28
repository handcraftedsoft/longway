// Capture-only mesh viewer. Vertex pulling lets a diagnostic draw the
// renderer's own compacted triangle indices, with barycentric edge ink.
// No pixels are traced from screenshots. These colours are diagram keys.
import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {pineModel} from '../../src/pine.js'

const moduleCode=/* wgsl */`
struct Params {vp:mat4x4f, model:mat4x4f, ink:vec4f, opts:vec4f}
struct Out {@builtin(position) clip:vec4f, @location(0) xyz:vec3f,
  @location(1) @interpolate(linear) bary:vec3f }
@group(0) @binding(0) var<uniform> u:Params;
@group(0) @binding(1) var<storage,read> points:array<f32>;
@group(0) @binding(2) var<storage,read> indices:array<u32>;
@vertex fn vert(@builtin(vertex_index) i:u32)->Out{
  let k=indices[i]*3u;
  var p=vec3f(points[k],points[k+1u],points[k+2u]);
  p.y*=u.opts.x;
  let world=u.model*vec4f(p,1.);
  var b=vec3f(0.);
  b[i%3u]=1.;
  return Out(u.vp*world,world.xyz,b);
}
@fragment fn frag(o:Out)->@location(0) vec4f{
  let d=o.bary/max(fwidth(o.bary),vec3f(.00001));
  let edge=1.-smoothstep(.0,u.ink.w,min(d.x,min(d.y,d.z)));
  let n=normalize(cross(dpdx(o.xyz),dpdy(o.xyz)));
  let diffuse=abs(dot(n,normalize(vec3f(-.51,.87,-.3))));
  let tint=u.ink.rgb;
  let base=mix(vec3f(.036,.064,.134),tint,.081+.235*diffuse);
  let clay=mix(vec3f(.12,.16,.25),vec3f(.97,.964,.93),pow(diffuse,1.65));
  let attenuation=clamp(pow(max(.025,o.clip.w)*13.,.16),.39,1.);
  let colour=mix(base,tint,edge*u.opts.y*attenuation);
  return vec4f(mix(colour,clay,u.opts.z),1.);
}`

export function viewer(device,w,h,reversed=false){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const context=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat()
  context.configure({device,format,alphaMode:'premultiplied'})
  const module=device.createShaderModule({code:moduleCode})
  const pipeline=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vert'},
    fragment:{module,entryPoint:'frag',targets:[{format}]},
    multisample:{count:4},depthStencil:{format:'depth32float',depthCompare:reversed?'greater':'less',depthWriteEnabled:true}})
  const tex=format=>device.createTexture({size:[w,h],format,sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT})
  const colour=tex(format),depth=tex('depth32float')
  const data=(array,usage=GPUBufferUsage.STORAGE)=>{
    const buffer=device.createBuffer({size:array.byteLength,usage:usage|GPUBufferUsage.COPY_DST})
    device.queue.writeBuffer(buffer,0,array)
    return buffer
  }
  const items=[]
  function add({pos,idx,matrix=new T.Matrix4(),ink=[.43,.95,.86,.94],count=idx.length,first=0,category='mesh'}){
    if(!count)return
    const coords=data(pos),index=idx instanceof GPUBuffer?idx:data(Uint32Array.from(idx))
    const params=new Float32Array(40)
    matrix.toArray(params,16)
    params.set(ink,32)
    const uni=data(params,GPUBufferUsage.UNIFORM)
    const set=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[uni,coords,index].map((buffer,binding)=>({binding,resource:{buffer}}))})
    items.push({uni,params,set,count,first,category})
  }
  function draw(camera,{gain=.9,importY=1,clay=0,only,solid=false}={}){
    const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    const enc=device.createCommandEncoder()
    const pass=enc.beginRenderPass({
      colorAttachments:[{view:colour.createView(),resolveTarget:context.getCurrentTexture().createView(),
        clearValue:solid?[.036,.051,.109,1]:[0,0,0,0],loadOp:'clear',storeOp:'discard'}],
      depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthClearValue:reversed?0:1,depthStoreOp:'discard'}})
    pass.setPipeline(pipeline)
    for(const item of items){
      const {category,params,uni,set,count,first}=item
      if(only&&!only.includes(category))continue
      vp.toArray(params,0);params.set([importY,gain,clay,0],36)
      device.queue.writeBuffer(uni,0,params)
      pass.setBindGroup(0,set)
      pass.draw(count,1,first)
    }
    pass.end();device.queue.submit([enc.finish()])
    return canvas
  }
  return {add,draw,items}
}

// Return the indexed draw counters *after* WebGPU visibility and before
// making any changes to the camera. The material renderer retains ownership.
async function command(device,buffer){
  const result=device.createBuffer({size:20,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
  const enc=device.createCommandEncoder()
  if(buffer.usage&GPUBufferUsage.COPY_SRC)enc.copyBufferToBuffer(buffer,0,result,0,20)
  else{
    const staging=device.createBuffer({size:20,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
    const pipeline=device.createComputePipeline({layout:'auto',compute:{entryPoint:'main',
      module:device.createShaderModule({code:`
      @group(0) @binding(0) var<storage,read> a:array<u32>;
      @group(0) @binding(1) var<storage,read_write> b:array<u32>;
      @compute @workgroup_size(5) fn main(@builtin(local_invocation_index) i:u32){b[i]=a[i];}`})}})
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[buffer,staging].map((buffer,binding)=>({binding,resource:{buffer}}))})
    const pass=enc.beginComputePass()
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end()
    enc.copyBufferToBuffer(staging,0,result,0,20)
  }
  device.queue.submit([enc.finish()])
  await result.mapAsync(GPUMapMode.READ)
  const values=Array.from(new Uint32Array(result.getMappedRange()))
  result.unmap();result.destroy()
  return values
}
function objectParts(group,view,category,ink){
  let count=0
  group.traverseVisible(o=>{
    if(!o.isMesh||o.isSkinnedMesh||!o.geometry.index||o.material.arm||o.material.lastPoseNode)return
    const {position}=o.geometry.attributes
    const pos=new Float32Array(position.count*3)
    const v=new T.Vector3()
    for(let i=0;i<position.count;i++)v.fromBufferAttribute(position,i).toArray(pos,i*3)
    const idx=o.geometry.index.array
    view.add({pos,idx,matrix:o.matrixWorld,ink,category})
    count+=idx.length/3
  })
  return count
}
export async function diagram(lab){
  const {renderer,camera,auto,corridor,peaks,light}=lab.world
  const {device}=renderer.backend
  const view=viewer(device,1920,1080,true)
  async function layer(mesh,category,ink){
    const g=mesh.geometry
    let pos=g.attributes.position.array
    if(category==='relief'){
      const z=g.attributes.sector.array
      pos=pos.slice()
      for(let i=0;i<z.length;i++){
        const chart=light.chart.value
        pos[i*3+2]+=chart-32400*Math.floor((z[i]+chart-light.axle.value.z)/32400+.5)
      }
    }
    if(g.indirect){
      const [count,,first]=await command(device,renderer.backend.get(g.indirect).buffer)
      view.add({pos,idx:renderer.backend.get(g.index).buffer,count,first,matrix:mesh.matrixWorld,category,ink})
    }else view.add({pos,idx:g.index.array,matrix:mesh.matrixWorld,category,ink})
  }
  await layer(peaks.mesh,'relief',[.50,.79,1,.71])
  for(const {road,ground,group} of corridor.values())if(group.visible){
    if(ground.visible)await layer(ground,'ground',[.39,.79,.81,1.13])
    if(road.visible)await layer(road,'road',[1,.73,.34,1.42])
  }
  objectParts(auto.car,view,'car',[.34,.96,.85,.73])
  const snap=only=>view.draw(camera,{only,solid:true}).toDataURL('image/png')
  const result={wire:snap(),land:snap(['ground','relief']),ribbon:snap(['ground','relief','road'])}
  await device.queue.onSubmittedWorkDone()
  return result
}

// Isolated asset studies. Retain the GLB's node matrices and the two
// unmodified pine index arrays. Lighting here is a diagram aid only.
export async function studies(){
  const adapter=await navigator.gpu.requestAdapter()
  const device=await adapter.requestDevice()
  device.addEventListener('uncapturederror',e=>console.error(e.error.message))
  const view=viewer(device,1920,1080)
  const gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const car=(await gltf.loadAsync('/public/models/targa.glb')).scene
  car.updateMatrixWorld(true)
  const tris=objectParts(car,view,'car',[.46,.90,1,.83])
  const pine=pineModel(2)
  for(const [category,idx,ink] of [['near',pine.index,[.45,.98,.8,1.22]],['far',pine.far,[1,.73,.42,1.26]]]){
    view.add({pos:new Float32Array(pine.pos),idx,category,ink})
  }
  function project(category,azimuth,elev,span,{clay=0,gain=.85}={}){
    const tree=category!=='car'
    const r=span*9/32
    const cam=new T.OrthographicCamera(-span/2,span/2,r,-r,.01,80)
    cam.coordinateSystem=T.WebGPUCoordinateSystem
    const y=tree?.5:.66,z=tree?0:.07
    cam.position.set(-10*Math.cos(azimuth)*Math.cos(elev),y+10*Math.sin(elev),z-10*Math.sin(azimuth)*Math.cos(elev))
    cam.lookAt(0,y,z)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld(true)
    return view.draw(cam,{only:[category],clay,gain})
  }
  return {project,tris,near:pine.index.length/3,far:pine.far.length/3}
}
