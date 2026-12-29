import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Estimate,downloadProgress,viewProgress} from '../src/load-progress.js'

test('The halfway mark needs every byte and every decode',()=>{
  const progress=(loaded,decoded)=>downloadProgress({loaded,total:100,decoded,count:10})
  assert.equal(progress(0,0),2)
  assert.ok(progress(20,9)<progress(80,1))
  assert.ok(progress(100,9)<50)
  assert.equal(progress(100,10),50)
})

test('Terrain, probes, mirrors, main pipelines and warmup frames share one monotone scale',()=>{
  for(const cabin of [false,true]){
    let previous=67
    for(const phase of ['chunks','probe',...cabin?['rear','wing']:[],'shaders','frame']){
      for(const n of [0,1,4]){
        const value=viewProgress(cabin,phase,n,4)
        assert.ok(value>=previous&&value<=98)
        previous=value
      }
    }
    assert.equal(previous,98)
  }
})

test('Cached bytes count toward completion without inflating throughput',()=>{
  const eta=new Estimate(20)
  eta.measure(2,0)
  eta.download({loaded:0,total:100,cached:0},0)
  eta.download({loaded:70,total:100,cached:70},1)
  assert.equal(eta.label(1),'Estimating…')
  eta.download({loaded:75,total:100,cached:70},1)
  eta.download({loaded:80,total:100,cached:70},2)
  // 5 transferred in 1s, 20 still outstanding plus 20s of warmup.
  assert.equal(eta.remaining(2),24)
  eta.download({loaded:95,total:100,cached:70},3)
  assert.ok(eta.remaining(3)>21&&eta.remaining(3)<24)
  assert.equal(eta.label(12),'12s elapsed')
})

test('A slow first packet and a stalled connection cannot produce a spurious multi-hour ETA',()=>{
  const eta=new Estimate(20)
  eta.measure(2,0)
  eta.download({loaded:0,total:1000000,cached:0},0)
  eta.download({loaded:1,total:1000000,cached:0},5)
  assert.equal(eta.label(5),'Estimating…')
  eta.download({loaded:100001,total:1000000,cached:0},6)
  eta.measure(6,6)
  assert.equal(eta.label(6),'~30s left')
  assert.equal(eta.label(14),'14s elapsed')
  eta.download({loaded:100005,total:1000000,cached:0},15)
  eta.measure(6.01,15)
  assert.equal(eta.label(15),'Estimating…')
})

test('Warmup learns the current pace, drops stale guesses and waits for the first frame',()=>{
  const eta=new Estimate(40)
  eta.measure(50,0)
  assert.equal(eta.label(0),'~40s left')
  for(let i=1;i<=15;i++){
    eta.measure(50+i*2.5,i)
    eta.label(i)
  }
  assert.ok(Math.abs(eta.remaining(15)-5)<1)
  assert.equal(eta.label(23),'23s elapsed')
  eta.measure(99,24)
  assert.equal(eta.label(24),'Almost ready')
  eta.measure(100,25)
  assert.equal(eta.label(25),'Ready')
})
