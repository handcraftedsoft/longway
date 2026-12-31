// Leave the coarser levels at the tail of the index buffer. The dense
// foreground and water grids are rebuilt directly into the head for
// the current lens. The shadow pass retains its own static index copy.
import * as T from 'three/webgpu'
import {compactGraphics} from './picture.js'
import {changedPatches,patchList} from './patch-list.js'
import {stripRange} from './strip-range.js'
import {countIndirect,gpuAttribute,indirect,makeBuffer} from './gpu.js'
import {waterRows} from './water-visibility.js'

export const gridShader=/* wgsl */`
struct Box{ centre:vec4f, span:vec4f }
struct Clip{planes:array<vec4f,6>,pairs:vec4f,rowY:vec4f,rowW:vec4f}
@group(0) @binding(0) var<uniform> view:Clip;
@group(0) @binding(1) var<storage,read> boxes:array<Box>;
@group(0) @binding(2) var<storage,read_write> index:array<u32>;
@group(0) @binding(3) var<storage,read_write> args:array<atomic<u32>>;
${waterRows}
var<workgroup> cursor:u32;
// One SIMD group tests a patch. On a 32-lane GPU the old 128-thread
// group left three waves idle for the entire visibility test, even
// when a patch was behind the camera. Walk visible cells in rows.
@compute @workgroup_size(32)
fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
  let box=boxes[group.x];
  let shape=u32(box.span.w);
  let nx=1u+(shape&7u);
  let ny=1u+((shape>>3u)&15u);
  let cells=nx*ny;
  if(lane==0u){
    var keep=true;
    for(var j=0u;j<6u;j++){
      let p=view.planes[j];
      if(dot(p.xyz,box.centre.xyz)+p.w+dot(abs(p.xyz),box.span.xyz)<0.){keep=false;}
    }
    if(keep&&view.pairs.y>0.&&!waterCoversRow(box)){keep=false;}
    cursor=0xffffffffu;
    if(keep){cursor=atomicAdd(&args[0],cells*6u);}
  }
  workgroupBarrier();
  if(cursor==0xffffffffu){return;}
  let stride=shape>>7u;
  let start=u32(box.centre.w);
  for(var i=lane;i<cells;i+=32u){
    let row=i/nx;
    let a=start+i+row*(stride-nx);
    let b=a+stride;
    let dest=cursor+i*6u;
    if(view.pairs.x>0.){
      // The indirect count and cursor are still in indices, not words.
      let word=dest/2u;
      index[word]=a|((a+1u)<<16u);
      index[word+1u]=b|(b<<16u);
      index[word+2u]=(a+1u)|((b+1u)<<16u);
    }else{
      index[dest]=a; index[dest+1]=a+1u; index[dest+2]=b;
      index[dest+3]=b; index[dest+4]=a+1u; index[dest+5]=b+1u;
    }
  }
}`


// One descriptor per surviving patch. Unlike atomic reservations these
// destinations stay fixed when a draw repeats, even across the seam
// where neighbouring triangles can share depth. Width 8 is the common
// case and has a cheap shift. Every last sliver keeps its actual stride.
export const emitGrid=/* wgsl */`
@group(0) @binding(0) var<storage,read> patches:array<u32>;
@group(0) @binding(1) var<storage,read_write> index:array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
  let slot=3u*group.x;
  let start=patches[slot];
  let shape=patches[slot+1u];
  let first=patches[slot+2u];
  let nx=1u+(shape&7u);
  let cells=nx*(1u+((shape>>3u)&15u));
  let stride=(shape&0x7fffffffu)>>7u;
  for(var i=lane;i<cells;i+=64u){
    let row=select(i/nx,i>>3u,nx==8u);
    let a=start+i+row*(stride-nx);
    let b=a+stride;
    if((shape&0x80000000u)!=0u){
      let word=3u*(first+i);
      index[word]=a|((a+1u)<<16u);
      index[word+1u]=b|(b<<16u);
      index[word+2u]=(a+1u)|((b+1u)<<16u);
    }else{
      let dest=6u*(first+i);
      index[dest]=a; index[dest+1u]=a+1u; index[dest+2u]=b;
      index[dest+3u]=b; index[dest+4u]=a+1u; index[dest+5u]=b+1u;
    }
  }
}`

export function gridView(renderer){
  const ordered=!compactGraphics
  const {device}=renderer.backend
  const pipeline=device.createComputePipeline({label:'Land and water / index visible cells',layout:'auto',
    compute:{module:device.createShaderModule({code:ordered?emitGrid:gridShader}),entryPoint:'main'}})
  const data=new Float32Array(28)
  const direct=new Uint32Array([0,1,0,0,0])
  let records=new Uint32Array(0)
  const input=new WeakMap()
  const pending=[],cut={start:0,count:0}
  const vp=new T.Matrix4(),frustum=new T.Frustum()
  const projected=new Float32Array(36)
  let halfHeight=0
  const waterBounds=new T.Box3()
  function create(mesh){
    const geo=mesh.geometry
    const bounds=geo.userData.cells
    const view=ordered?null:makeBuffer(device,projected.byteLength,GPUBufferUsage.UNIFORM)
    const size=bounds.length/8*3
    const boxes=makeBuffer(device,ordered?4*size:bounds.byteLength)
    if(!ordered)device.queue.writeBuffer(boxes,0,bounds)
    else if(records.length<size)records=new Uint32Array(size)
    const args=indirect(renderer,geo,0,1)
    const vertices=gpuAttribute(renderer,geo.index,'INDEX')
    const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:(ordered?[boxes,vertices]:[view,boxes,vertices,args]).map((buffer,binding)=>({binding,resource:{buffer}}))})
    mesh.onAfterRender=countIndirect
    geo.addEventListener('dispose',()=>{
      view?.destroy();boxes.destroy()
      // r188 releases ordinary attributes and the index, but does not
      // include the separate indirect command when disposing a geometry.
      renderer._attributes.delete(geo.indirect)
    })
    const set={args,view,bind,boxes,groups:bounds.length/8,pairs:geo.index.array instanceof Uint16Array,
      resident:ordered?new Uint32Array(size):null,previous:0}
    input.set(mesh,set)
    return set
  }
  function begin(camera,target){
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    halfHeight=target&&!target.samples&&target.viewport.y===0&&target.viewport.w===target.height?target.height*.5:0
    frustum.setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
    pending.length=0
  }
  const prepare=mesh=>input.get(mesh)||create(mesh)
  function submit(mesh,dz,tier=0,terrain){
    const set=prepare(mesh)
    const {args,view}=set
    let coarse=tier&&mesh.geometry.userData.lod[tier]
    if(coarse?.strips)coarse=stripRange(coarse.strips,frustum,0,dz,cut)
    direct[0]=coarse?coarse.count:0
    direct[2]=coarse?coarse.start:0
    if(!coarse&&mesh.userData.water&&mesh.geometry.boundingBox){
      // Reject the entire basin before testing individual cells, keeping
      // enough space for the tallest crest and clearing the previous draw.
      waterBounds.copy(mesh.geometry.boundingBox)
      waterBounds.min.z+=dz
      waterBounds.max.z+=dz
      waterBounds.expandByScalar(1.48)
      if(!frustum.intersectsBox(waterBounds)){
        device.queue.writeBuffer(args,0,direct)
        return
      }
    }
    const rows=mesh.userData.water&&mesh.userData.rows?halfHeight:0
    if(ordered&&!coarse){
      const count=patchList(mesh.geometry.userData.cells,frustum.planes,dz,records,direct,set.pairs,terrain,vp.elements,rows)
      set.groups=changedPatches(records,count,set.resident,set.previous)
      set.previous=count
      if(set.groups){
        device.queue.writeBuffer(set.boxes,0,records,0,set.groups*3)
        pending.push(set)
      }
    }
    device.queue.writeBuffer(args,0,direct)
    if(coarse||ordered)return
    const clip=rows?projected:data
    for(let i=0;i<6;i++){
      const p=frustum.planes[i]
      p.normal.toArray(clip,i*4)
      clip[i*4+3]=p.constant+p.normal.z*dz
    }
    clip[24]=Number(set.pairs)
    clip[25]=rows
    if(clip[25]){
      const m=vp.elements
      for(let i=0;i<4;i++){
        clip[28+i]=m[4*i+1]
        clip[32+i]=m[4*i+3]
      }
      clip[31]=m[13]+m[9]*dz
      clip[35]=m[15]+m[11]*dz
    }
    device.queue.writeBuffer(view,0,clip)
    pending.push(set)
  }
  function finish(enc){
    if(!pending.length)return
    const pass=enc.beginComputePass({label:'Land and water / visible patches'})
    pass.setPipeline(pipeline)
    for(const set of pending){
      pass.setBindGroup(0,set.bind)
      pass.dispatchWorkgroups(set.groups)
    }
    pass.end()
  }
  return {begin,submit,finish,prepare}
}
