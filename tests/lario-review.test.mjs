import test from 'node:test'
import assert from 'node:assert/strict'
import {cropStats} from '../tools/v3-detail.mjs'

test('Native crop measurements separate a smooth surface from sparse highlights with equal median',()=>{
  const grey=Buffer.alloc(10*20*3,131)
  const flat=cropStats(grey,20,10)
  const sparkle=Buffer.from(grey)
  for(const i of [5,25,115,125])sparkle.fill(245,i*3,i*3+3)
  const glints=cropStats(sparkle,20,10)
  assert.equal(flat.p50,glints.p50)
  assert.equal(flat.p99,131)
  assert.equal(flat.edgeG,0)
  assert.equal(glints.p99,245)
  assert.equal(glints.edgeG,4.8)
  assert.equal(glints.above242,2)
  const bands=Buffer.from(grey)
  bands.fill(64,0,60)
  assert.equal(cropStats(bands,20,10).edgeG,0)
  assert.equal(cropStats(bands,20,10).p05,64)
})
