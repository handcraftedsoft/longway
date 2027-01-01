import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {vec3,float,uniform} from 'three/tsl'
import {district} from '../src/italy/district.js'
function builder(pass,compact=false){
  const r=new T.WebGPURenderer({canvas:{width:1920,height:1080}})
  r._initialized=true
  r._bindings={getSharedBindGroup:g=>g}
  r.backend.renderer=r
  r.backend.device={features:new Set(['core-features-and-limits']),queue:{writeBuffer(){}}}
  r.initTexture=m=>{r.backend.get(m).texture={createView(){}}}
  const l={ridgePoint:p=>p,dir:vec3(.31,.62,.5),sunColor:vec3(2),axle:uniform(new T.Vector3()),gold:float(.5),specular:float(1),lario:float(0)}
  const keys=['borghi','intonaco','intonaco-n',...(pass?['albergo','powder','powder-n','drift','drift-n','beds','shale']:['botteghe','ormeggi'])]
  const maps=Object.fromEntries(keys.map(name=>[name,new T.Texture()]))
  maps.compact=compact
  const place=district(maps,l,new T.CubeTexture())
  return layer=>{
    const mesh=place({layer,data:{p:new Float32Array(12),ink:new Uint8Array(16),n:new Int16Array(16),uv:new Float32Array(8),idx:new Uint16Array([0,1,2])}})
    const builder=r.backend.createNodeBuilder(mesh,r)
    builder.scene=new T.Scene()
    builder.camera=new T.PerspectiveCamera()
    builder.build()
    return builder.fragmentShader
  }
}

// Compile the real material, including TSL selection and derivative
// placement. A reused expression inside .select() can emit multiple
// texture reads in non-uniform control flow even with one JS call.
for(const [name,pass,compact,counts] of [
  ['quay',false,false,[4,3,4]],
  ['pass',true,false,[2,2,2]],
  ['compact village',false,true,[4,4,4]]
])test(name+' evaluates each finish once, before per-pixel rejection',()=>{
  const compile=builder(pass,compact)
  for(const [i,layer] of ['structure','trim','detail'].entries()){
    const shader=compile(layer)
    const header=shader.indexOf('fn finishSample')
    const sample=shader.indexOf('textureSampleGrad',header)
    assert.ok(header>=0&&sample>header)
    assert.match(shader.slice(header,sample),/dpdx\b[^]*dpdy\b[^]*if\s*\(\s*!used\s*\)\s*\{\s*return/)
    const body=shader.slice(shader.indexOf('@fragment'))
    const reads=Array.from(body.matchAll(/^([\t ]*).*?= finishSample\(.*$/gm))
    assert.equal(reads.length,counts[i],layer)
    assert.equal((body.match(/finishSample\(/g)||[]).length,reads.length)
    for(const read of reads){
      assert.equal(read[1],'\t',layer+' finish in conditional')
      assert.ok(!body.slice(0,read.index).includes('discard;'))
    }
    const maps=reads.map(r=>r[0].match(/(\w+)_sampler\s*\);/)[1])
    assert.equal(new Set(maps).size,reads.length)
  }
})
