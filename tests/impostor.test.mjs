import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import meta from '../src/impostor-meta.json' with {type:'json'}

test('TreeGen Studio 64-view octahedral impostor atlases and credits are present',()=>{
  for(const name of ['impostor-albedo.webp','impostor-surface.webp','lario-impostor-albedo.webp','lario-impostor-surface.webp']){
    assert.ok(existsSync('public/textures/'+name),'Missing '+name)
  }
  assert.equal(meta.impostor.length,4)
  assert.equal(meta['lario-impostor'].length,4)
  const credits=readFileSync('public/CREDITS.txt','utf8')
  assert.match(credits,/TreeGen Studio/)
  assert.match(credits,/MIT/)
})
