import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {vec2,vec3,vec4,float,uniform} from 'three/tsl'
import {surfaceMaterials,groundSamples,groundVariant} from '../src/materials.js'
import {shade} from '../src/shade.js'
import {TILE,LENGTH,mod,route} from '../src/route.js'

test('Every live terrain blend retains its texture on both sides of each tile and lap',()=>{
  const lap=LENGTH/TILE
  const uses=[]
  for(let tile=0;tile<lap;tile++){
    const reads=groundSamples(tile)
    assert.ok(reads>=0&&reads<=7)
    for(const k of [-21,-2,-1,1,3,120])assert.equal(groundSamples(k*lap+tile),reads)
    for(let s=tile*TILE-1;s<=(tile+1)*TILE+1;s+=.5){
      const at=mod(s,LENGTH)
      const flat=at<=5380||at>=31938
      if(flat)assert.ok(reads&1,'grass crown '+s)
      if(at>=9568&&at<=10749)assert.ok(reads&2,'river bar '+s)
      if(flat||route(s).wood||at>=5450&&at<=5580||at>=6340&&at<=6462){
        assert.ok(reads&4,'leaf litter '+s)
      }
    }
    if(tile>=30&&tile<=52)assert.equal(reads&3,0)
    if(tile>=60&&tile<=78)assert.equal(reads,0)
    if(groundVariant({id:tile})==='coast')assert.equal(reads,0)
    uses.push(reads)
  }
  assert.equal(uses[30],4)
  assert.equal(uses[33],0)
})

function gridBuilder(valdora=true){
  const r=new T.WebGPURenderer({canvas:{width:1920,height:1080}})
  r._initialized=true
  r._bindings={getSharedBindGroup:g=>g}
  r.backend.renderer=r
  r.backend.device={features:new Set(['core-features-and-limits']),queue:{writeBuffer(){}}}
  r.initTexture=m=>{r.backend.get(m).texture={createView(){}}}
  const l={
    dir:vec3(.31,.62,.5),sunColor:vec3(2),axle:uniform(new T.Vector3()),gold:float(.5),
    chart:uniform(0),axes:vec2(1,0),grade:vec2(1,0),lamps:float(0),fixture:vec4(0),lining:vec4(0),
    sampleBias:float(0),sealBlur:float(0),carShade:float(0),ocean:float(0),
    mapPoint:p=>p,visibility:()=>float(1),local:()=>vec3(1)
  }
  shade(r,l)
  const maps=new Proxy({},{get:(a,k)=>k==='valdora'&&!valdora?undefined:a[k]??=new T.Texture()})
  const mats=surfaceMaterials(maps,l,new T.CubeTexture())
  return key=>{
    const mesh=new T.Mesh(new T.BoxGeometry(),mats[key])
    for(const [name,channels] of Object.entries({state:4,pasture:4,shelter:1,verge:1,flood:1})){
      mesh.geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count*channels),channels))
    }
    const builder=r.backend.createNodeBuilder(mesh,r)
    builder.scene=new T.Scene()
    builder.camera=new T.PerspectiveCamera()
    builder.build()
    return builder.fragmentShader
  }
}

test('Dry and wet pavement shelter the longer overhang only when the open tourer is loaded',()=>{
  const targa=gridBuilder(false),spyder=gridBuilder(true)
  for(const finish of ['road','damp']){
    const a=targa(finish),b=spyder(finish)
    assert.ok(a.includes('fn highway')&&b.includes('fn highway'))
    assert.doesNotMatch(a,/smoothstep\(\s*0\.18,\s*0\.71,/)
    assert.match(b,/smoothstep\(\s*0\.18,\s*0\.71,/)
    assert.equal(a.match(/textureSample/g).length,b.match(/textureSample/g).length)
  }
})

test('The WGSL builder keeps optional reads behind uniform branches in the open basin',()=>{
  const build=gridBuilder()
  const code=build('open')
  for(const [key,expected] of Object.entries({open:[4,2,1],ground:[4,2],wood:[4],coast:[4]})){
    const shader=key==='open'?code:build(key)
    // The texture instruction itself must be inside the branch. A
    // selector applied after the fetch cannot save an anisotropic tap.
    const blocks=[...shader.matchAll(/if [^\n]*object\.\w+ & (\d)u[^\n]*\{([^}]*)\}/g)]
    assert.deepEqual(blocks.map(m=>Number(m[1])),expected)
    for(const [,bit,body] of blocks)assert.match(body,bit==='1'?/textureSampleLevel\(/:/textureSampleBias\(/)
    const contact=shader.slice(shader.indexOf('fn contacts'),shader.indexOf('\n}',shader.indexOf('fn contacts')))
    assert.ok(contact.includes('return vec2f(0.)'))
    assert.equal(contact.match(/textureSampleLevel/g).length,2)
    assert.ok(contact.indexOf('return vec2f(0.)')<contact.indexOf('textureSampleLevel'))
  }
})
