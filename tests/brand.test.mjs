import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {BRAND_ASSETS,unmarked} from '../tools/brand-assets.mjs'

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
