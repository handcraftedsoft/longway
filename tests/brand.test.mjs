import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {BRAND_ASSETS,unmarked} from '../tools/brand-assets.mjs'
import {webGLCar} from '../tools/compact-model.mjs'

test('The two unbadged WebGL bodies have their own checked exports',async()=>{
  for(const name of ['targa.glb','valdora.glb']){
    const source=readFileSync(new URL('../public/models/'+name,import.meta.url))
    const path='media/version/models/webgl/'+name
    const packed=Buffer.from(await webGLCar(source))
    assert.equal(unmarked(path,packed),'models/webgl/'+name)
    assert.throws(()=>unmarked(path,source),/Review changed/)
    assert.throws(()=>unmarked(name,packed),/Review changed/)
    packed[packed.length-1]^=1
    assert.throws(()=>unmarked(path,packed),/Review changed/)
  }
})

test('The release has no brand override or branded route artwork',()=>{
  assert.equal(BRAND_ASSETS,false)
  for(const path of ['public/models/targa.glb','src/intro/touring.bin','public/CREDITS.txt','public/cover.webp','README.md','index.html'])
    unmarked(path,readFileSync(path))
  for(const make of ['PoRsChe','MASERATI','Ghibli'])
    assert.throws(()=>unmarked('index.html','<meta content="'+make+'">'))
  for(const file of ['hood-crest.svg','badges.glb','trident.webp','emblem-01.bin'])
    assert.throws(()=>unmarked(file,''))
  assert.throws(()=>unmarked('targa.glb','a different mesh'))
  assert.throws(()=>unmarked('touring-AbC1xyz8.bin','a different mesh'))
  assert.throws(()=>unmarked('assets.js','const a="wheel-badge.webp"'))
  assert.doesNotThrow(()=>unmarked('shore.js','let crest=height*wave'))
})
