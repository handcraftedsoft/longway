import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import sharp from 'sharp'
import * as T from 'three/webgpu'
import {uniform,vec3} from 'three/tsl'
import {octahedralImpostor,impostorMeta,impostorPackMeta} from '../src/impostor.js'
import {impostorMat} from '../src/nature.js'
import {gardens} from '../src/italy/gardens.js'
import {earthworks} from '../src/italy/earthworks.js'
import {masonry} from '../src/italy/kit.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'

test('TreeGen Studio 64-view impostor packs have valid metadata, 2048px RGBA sheets, and straight-alpha edges',async()=>{
  assert.equal(typeof octahedralImpostor,'function')
  assert.deepEqual(Object.keys(impostorMeta).sort(),['impostor','lario-impostor'])
  const expectedQuads=['0,0','0,1','1,0','1,1']
  for(const [pack,filePrefix] of [['alpine','impostor'],['lario','lario-impostor']]){
    const entries=impostorPackMeta(pack)
    assert.equal(entries.length,4)
    assert.deepEqual(entries.map(e=>e.q.join(',')).sort(),expectedQuads)
    for(const e of entries){
      assert.ok(e.radius>0&&Number.isFinite(e.radius))
      assert.ok(e.height>0&&Number.isFinite(e.height))
      assert.equal(e.center.length,3)
    }
    const albedo=await sharp(readFileSync(new URL(`../public/textures/${filePrefix}-albedo.webp`,import.meta.url)))
      .ensureAlpha().raw().toBuffer({resolveWithObject:true})
    const surface=await sharp(readFileSync(new URL(`../public/textures/${filePrefix}-surface.webp`,import.meta.url)))
      .ensureAlpha().raw().toBuffer({resolveWithObject:true})
    assert.equal(albedo.info.width,2048)
    assert.equal(albedo.info.height,2048)
    assert.equal(albedo.info.channels,4)
    assert.equal(surface.info.width,2048)
    assert.equal(surface.info.height,2048)
    assert.equal(surface.info.channels,4)
    // Verify un-premultiplied straight-alpha edges do not blow up white/grey.
    let eSum=0,eN=0,oSum=0,oN=0
    for(let i=0;i<albedo.data.length;i+=4){
      const a=albedo.data[i+3],g=albedo.data[i+1]
      if(a>=40&&a<=200){eSum+=g;eN++}
      else if(a>=245){oSum+=g;oN++}
    }
    assert.ok(eN>1000&&oN>10000)
    const ratio=(eSum/eN)/(oSum/oN)
    assert.ok(ratio>=0.65&&ratio<=1.35,`${filePrefix} edge/opaque G ratio ${ratio.toFixed(2)} out of [0.65,1.35]`)
  }
  assert.throws(()=>impostorPackMeta('nonexistent'),RangeError)
  const credits=readFileSync(new URL('../public/CREDITS.txt',import.meta.url),'utf8')
  assert.match(credits,/TreeGen Studio/)
  assert.match(credits,/MIT/)
})

test('Porto Lario gardens wire all 4 TreeGen species including cypress impostors matching metadata ratios',()=>{
  const grade=earthworks(32,false)
  assert.ok(grade)
  const tile=makeTile(32,true,undefined,false,grade)
  const baseConifers=tile.conifers.length
  const m=masonry(grade,false)
  const seat=footing(tile.ground,32)
  gardens(m,grade.line,seat,tile)
  const added=tile.conifers.subarray(baseConifers)
  assert.ok(added.length/8>1000,'Expected >1000 Lario impostor trees on tile 32')
  const expectedRatios=impostorPackMeta('lario').map(e=>+(2*e.radius/e.height*1.032).toFixed(2))
  const seen=new Set()
  for(let i=0;i<added.length;i+=8){
    const w=added[i+3],h=added[i+4],sp=added[i+5]
    assert.ok(sp>=40&&sp<=43,`Unexpected Lario species id ${sp}`)
    seen.add(sp)
    assert.ok(h>4&&h<110,`Out-of-range tree height ${h}`)
    const ratio=w/h
    assert.ok(Math.abs(ratio-expectedRatios[sp-40])<0.05,`Species ${sp} ratio ${ratio.toFixed(3)} != ${expectedRatios[sp-40]}`)
  }
  assert.deepEqual([...seen].sort(),[40,41,42,43])
  const gardensSrc=readFileSync(new URL('../src/italy/gardens.js',import.meta.url),'utf8')
  assert.equal(/foliage\([^)]*,\s*true\s*,\s*true\s*\)/.test(gardensSrc),false,'No toy spindle cypress shortcut')
})

test('impostorMat compiles valid straight-alpha WGSL with helper uniform and guarded foliage lighting',()=>{
  const r=new T.WebGPURenderer({canvas:{width:200,height:200}})
  r._initialized=true
  r._bindings={getSharedBindGroup:g=>g}
  r.backend.renderer=r
  r.backend.device={
    features:new Set(['core-features-and-limits']),queue:{writeBuffer(){},submit(){}},
    createShaderModule(){},createBindGroupLayout(){},createBuffer(){},createBindGroup(){},
    createPipelineLayout(){},createSampler(){},createRenderPipeline(){return {getBindGroupLayout(){}}},
    createCommandEncoder:()=>({beginRenderPass:()=>({setPipeline(){},setBindGroup(){},end(){}}),finish(){}})
  }
  const tex=new T.Texture()
  const assets={'impostor-albedo':tex,'impostor-surface':tex,'lario-impostor-albedo':tex,'lario-impostor-surface':tex}
  let foliageCalls=0
  const light={
    t:uniform(0),reeds:uniform(new T.Vector4()),highland:uniform(0),
    dir:uniform(vec3(0,1,0)),sunColor:uniform(vec3(1,1,1)),gold:uniform(0),
    local:()=>vec3(.2,.2,.2),
    foliage:()=>{foliageCalls++;return uniform(1)}
  }
  const alpine=impostorMat(assets,light,'impostor-albedo','impostor-surface','Alpine test')
  const lario=impostorMat(assets,light,'lario-impostor-albedo','lario-impostor-surface','Lario test')
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  for(const [mat,isLario] of [[alpine,false],[lario,true]]){
    assert.ok(mat.isMeshBasicNodeMaterial)
    assert.ok(mat.alphaTest>0)
    assert.ok(mat.userData.helper?.isUniformNode)
    const geo=new T.InstancedBufferGeometry()
    const plane=new T.PlaneGeometry(1,1)
    geo.index=plane.index
    for(const name of ['position','normal','uv'])geo.setAttribute(name,plane.attributes[name])
    geo.setAttribute('place',new T.InstancedBufferAttribute(new Float32Array(4),4))
    geo.setAttribute('species',new T.InstancedBufferAttribute(new Float32Array(4),4))
    const mesh=new T.Mesh(geo,mat)
    const builder=r.backend.createNodeBuilder(mesh,r)
    builder.scene=scene;builder.camera=camera
    builder.build()
    const frag=builder.fragmentShader
    assert.match(frag,/fn impostorShade\b/)
    assert.match(frag,/fn octCoord\b/)
    assert.match(frag,/textureSampleLevel/)
    assert.doesNotMatch(frag,/1\.\/max\(\.008/)
    if(isLario)assert.match(frag,/308\.0/)
  }
  assert.equal(foliageCalls,2)
})
