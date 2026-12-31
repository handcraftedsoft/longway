import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {float,uniform,vec3,vec4} from 'three/tsl'
import {cubeMipmaps} from '../src/cube-mips.js'
import {radiance} from '../src/irradiance.js'
import {probes} from '../src/probes.js'

function recorder(t){
  const globals={navigator:{userAgent:'desktop'},location:{search:''},
    GPUShaderStage:{VERTEX:1,FRAGMENT:2},GPUTextureUsage:{COPY_SRC:1,TEXTURE_BINDING:4,STORAGE_BINDING:16},
    GPUBufferUsage:{UNIFORM:64,STORAGE:128,COPY_SRC:4,COPY_DST:8}}
  for(const [name,value] of Object.entries(globals)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name])
  }
  const renderer=new T.WebGPURenderer({canvas:{width:1920,height:1080}})
  renderer._initialized=true
  renderer._bindings={getSharedBindGroup:g=>g}
  renderer.backend.renderer=renderer
  const submitted=[],sent=[],copies=[]
  const build=desc=>({...desc,getBindGroupLayout:()=>({})})
  const allocate=desc=>({...desc,createView:opts=>({opts,desc}),destroy(){}})
  function createCommandEncoder(){
    const log=[]
    function begin(name){
      log.push(name)
      return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(){log.push('run')},end(){log.push('end')}}
    }
    return {log,
      beginRenderPass:({label})=>begin(label),
      beginComputePass:({label}={})=>begin(label||'projection'),
      copyTextureToTexture:(src,dest)=>{log.push('copy');copies.push(dest)},
      finish(){log.push('finish');return log}}
  }
  const device={features:new Set(['core-features-and-limits']),
    queue:{writeBuffer(buf,offset,data){if(data instanceof Uint32Array)sent.push(Array.from(data))},
      submit(batch){submitted.push(batch)}},
    createShaderModule:build,createBuffer:build,createTexture:allocate,createBindGroup:build,
    createBindGroupLayout:build,createRenderPipeline:build,createSampler:build,
    createPipelineLayout:build,createComputePipeline:build,createCommandEncoder}
  renderer.backend.device=device
  renderer.initTexture=m=>{renderer.backend.get(m).texture=allocate({})}
  const scene=new T.Scene()
  const light={shade:float(0),dir:uniform(new T.Vector3(.55,.46,-.61).normalize()),chart:float(0),work:0,
    sun:new T.DirectionalLight(),sunColor:uniform(new T.Vector3(1,1,1)),axle:uniform(new T.Vector3()),
    direct:()=>float(1),shadows:float(1),axes:vec4(0),grade:float(0),fixture:vec4(0),lining:vec4(0),
    highland:float(0),gold:float(0),snowReturn:.5,wind:uniform(new T.Vector2()),
    lut:new T.Texture(),clouds:new T.Texture(),indirect:()=>vec3(1)}
  return {renderer,submitted,sent,copies,device,light,scene,allocate}
}

test('Filtered probe faces reach irradiance in order with exactly one caller-owned submission',t=>{
  const {renderer,device,light,scene,allocate,submitted,sent,copies}=recorder(t)
  const cube={texture:new T.Texture(),depthTexture:new T.Texture()}
  renderer.initTexture(cube.depthTexture)
  const replace=(width,format='rgba16float')=>{
    renderer.backend.get(cube.texture).texture=allocate({width,height:width,mipLevelCount:1+Math.log2(width),format})
  }
  replace(512)
  const mips=cubeMipmaps(renderer,cube),bounce=radiance(renderer,scene,light,cube)
  for(const face of [-1,-1,3,0]){
    const enc=device.createCommandEncoder()
    const n=submitted.length
    copies.length=0
    mips.update(face,enc)
    bounce.project(face<0,enc)
    assert.equal(submitted.length,n)
    assert.equal(copies.length,face<0?54:9)
    assert.deepEqual(copies.map(x=>x.origin[2]),Array.from({length:copies.length},(_,i)=>face<0?Math.floor(i/9):face))
    assert.deepEqual(enc.log.slice(-4),['copy','projection','run','end'])
    assert.deepEqual(sent.at(-1),[n%4,+(face<0),512,0])
    device.queue.submit([enc.finish()])
    assert.equal(submitted.length,n+1)
  }
  replace(256)
  mips.update(-1)
  bounce.project(true)
  assert.equal(submitted.length,6)
  assert.equal(submitted[4][0].filter(x=>x==='copy').length,48)
  assert.deepEqual(submitted[5][0],['projection','run','end','finish'])
  replace(256,'rgba8unorm')
  let fallback=0
  renderer.backend.generateMipmaps=()=>{fallback++}
  const enc=device.createCommandEncoder()
  mips.update(1,enc)
  assert.equal(fallback,1)
  assert.deepEqual(enc.log,[])
  mips.dispose()
})

test('The 49 m sun map uses the full preset at startup and after resizing',async t=>{
  const {renderer,light}=recorder(t)
  const {sunMaps}=await import('../src/sun.js')
  const sun=sunMaps(renderer,light,'high')
  const world=sun.levels.find(l=>l.r===49)
  function verify(size){
    const {width,height}=world.node.value.image
    assert.deepEqual([width,height],[size,size])
  }
  verify(4096)
  sun.preset('medium')
  verify(3072)
  sun.preset('high')
  verify(4096)
})

test('The sun finishes the depth passes before the grid reads the new shadows',async t=>{
  const {renderer,device,light,scene,submitted}=recorder(t)
  const {sunMaps}=await import('../src/sun.js')
  const sun=sunMaps(renderer,light,'high')
  const volume=probes(renderer,light,sun)
  const population={light(){},draw(){return 0}}
  const vehicle={car:new T.Group(),coachwork:new Set()}
  const args=[population,{shadow(){return 0}},{cull(){},parts:[]}]
  for(const deferred of [false,true]){
    const enc=device.createCommandEncoder(),n=submitted.length
    sun.render(scene,vehicle,!deferred,...args,deferred,enc)
    const passes=enc.log.filter(x=>x.startsWith('Sun / '))
    const layers=sun.levels.map(l=>'Sun / '+l.r+' m')
    assert.equal(layers.length,3)
    assert.deepEqual(passes,deferred?[layers[0]]:['Sun / valley',...layers])
    assert.equal(enc.log.at(-1),'end')
    const last=enc.log.length
    volume.update(0,new Map(),true,enc)
    assert.equal(enc.log[last],'Light grid')
    assert.ok(enc.log.slice(last).filter(x=>x==='run').length>=3)
    assert.equal(enc.log.at(-1),'end')
    assert.equal(submitted.length,n)
    device.queue.submit([enc.finish()])
  }
  sun.render(scene,vehicle,true,...args)
  volume.update(0,new Map(),false)
  assert.equal(submitted.length,4)
})

test('Opaque blockers precede both kinds of leaf cutouts in each sun map',async t=>{
  const {renderer,device,light,scene}=recorder(t)
  const {sunMaps}=await import('../src/sun.js')
  const sun=sunMaps(renderer,light,'high')
  renderer._geometries={has:()=>true}
  renderer._attributes={disposeVersion:0,update(a){renderer.backend.get(a).buffer??={}}}
  const leaf=new T.MeshBasicMaterial({map:new T.Texture(),alphaTest:.3})
  const rock=new T.MeshBasicMaterial()
  const meshes=[]
  for(const [material,layer] of [[leaf,'detail'],[rock,'stone'],[leaf,'canopy'],[rock,'wall']]){
    const mesh=new T.Mesh(new T.BoxGeometry(1,3,2),material)
    mesh.userData.layer=layer
    mesh.castShadow=true
    meshes.push(mesh)
    scene.add(mesh)
  }
  const events=[]
  const enc=device.createCommandEncoder()
  const begin=enc.beginRenderPass
  let pipeline,group,level
  const indirect={}
  enc.beginRenderPass=desc=>{
    const pass=begin(desc)
    if(level===undefined)return pass
    pass.setPipeline=next=>{pipeline=next}
    pass.setBindGroup=(k,v)=>{if(k===0)group=v}
    pass.setVertexBuffer=pass.setIndexBuffer=()=>{}
    pass.drawIndexed=(_,n)=>{
      assert.notEqual(group,indirect,'direct draws must rebind their own transforms')
      assert.equal(n,1)
      events.push([level,pipeline.label])
    }
    return pass
  }
  const populations={
    light(_,i){level=i},
    draw(pass,ctx,leaves){
      pass.setPipeline(leaves?ctx.leaves:ctx.opaque)
      pass.setBindGroup(0,indirect)
      events.push([level,leaves?'trees':'rocks'])
      return 1
    }
  }
  const vehicle={car:new T.Group(),coachwork:new Set()}
  const meadow={shadow(){events.push([level,'grass']);return 1}}
  const expected=detail=>[1,2].flatMap(i=>['Sun / opaque','Sun / opaque','rocks',
    ...Array(i===1&&detail?2:1).fill('Sun / foliage'),'trees','grass'].map(label=>[i,label]))
  for(const detail of [true,false,true]){
    events.length=0
    level=undefined
    meshes[0].visible=detail
    sun.render(scene,vehicle,true,populations,meadow,{cull(){},parts:[]},false,enc)
    assert.deepEqual(events,expected(detail))
  }
})


test('Horizontal foliage gathers only the three nonzero SH terms from both lighting grids',async t=>{
  const {renderer,light,scene,allocate}=recorder(t)
  const cube={texture:new T.Texture(),depthTexture:new T.Texture()}
  renderer.initTexture(cube.depthTexture)
  renderer.backend.get(cube.texture).texture=allocate({width:512,height:512,mipLevelCount:10,format:'rgba16float'})
  radiance(renderer,scene,light,cube)
  const {sunMaps}=await import('../src/sun.js')
  probes(renderer,light,sunMaps(renderer,light,'high'))
  const p=vec3(-2,1,4),n=vec3(.6,.8,0)
  const leaf=light.local(undefined,p),slope=light.local(n,p)
  for(const [node,normal,slots] of [[leaf,undefined,[0,2,8]],[slope,n,[0,1,2,3,4,5,6,7,8]]]){
    const args=node.parameters,far=args.at(-1)
    assert.equal(args[2],p)
    assert.equal(args[3],light.axle)
    if(normal)assert.equal(args[4],normal)
    assert.equal(far.functionNode,light.indirect(normal).functionNode)
    assert.equal(far.parameters[1],normal)
    const texels=Array.from(far.functionNode.code.matchAll(/textureLoad\(sh,vec2i\((\d+),/g),m=>Number(m[1]))
    assert.deepEqual(texels,slots)
    const taps=Array.from(node.functionNode.code.matchAll(/textureSampleLevel\(tex,linear,uv([^,]*),/g),
      m=>m[1]?parseInt(m[1])||1:0)
    assert.deepEqual(taps,slots)
  }
})

test('Water work never postpones a sun projection into the new coordinate frame',async t=>{
  const {renderer,device,light,scene}=recorder(t)
  const {originAt}=await import('../src/route.js')
  const {sunMaps}=await import('../src/sun.js')
  light.origin=uniform(0)
  const sun=sunMaps(renderer,light,'high')
  const vehicle={car:new T.Group(),coachwork:new Set()}
  const args=[{light(){},draw(){return 0}},{shadow(){return 0}},{cull(){},parts:[]}]
  function update(s,defer,integrated=false){
    const enc=device.createCommandEncoder()
    light.origin.value=originAt(s)
    vehicle.car.position.z=light.origin.value-s
    sun.render(scene,vehicle,integrated,...args,defer,enc,integrated)
    return enc.log.filter(label=>label.endsWith(' m'))
  }
  const labels=sun.levels.map(l=>'Sun / '+l.r+' m')
  for(const lap of [-1,0,1]){
    const boundary=lap*32400+6300
    assert.deepEqual(update(boundary-.01,false),labels)
    assert.deepEqual(update(boundary-.005,true),[labels[0]])
    assert.deepEqual(update(boundary+.01,true),labels)
    for(const layer of sun.levels)assert.ok(layer.pos.distanceTo(vehicle.car.position)<1e-5)
    assert.deepEqual(update(boundary+.015,true),[labels[0]])
    assert.deepEqual(update(boundary-.02,true),labels)
    assert.deepEqual(update(boundary-.02,false,true),labels)
    assert.deepEqual(update(boundary-.02,true),labels)
    assert.deepEqual(update(boundary-.02,true),[labels[0]])
    sun.preset('medium')
    assert.deepEqual(update(boundary-.02,true),labels)
    sun.preset('high')
    assert.deepEqual(update(boundary-.02,true),labels)
  }
})
