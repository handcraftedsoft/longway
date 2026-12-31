import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareRiverbanks,warmup} from '../src/warmup.js'
import {regionsAt,streamLead} from '../src/route-assets.js'
import {LENGTH,crossings} from '../src/route.js'

test('The first live tile cannot trigger another regional model download on a desktop bridge departure',()=>{
  for(const lap of [0,1,123]){
    const origin=LENGTH*lap
    assert.deepEqual(regionsAt(origin,streamLead),[])
    assert.deepEqual(regionsAt(origin+2360,streamLead),['cirque'])
    for(const {from,to} of crossings){
      const s=origin+from-200
      const start=regionsAt(s,streamLead)
      for(let d=s;d<=origin+to;d+=6)for(const key of regionsAt(d))assert.ok(start.includes(key))
    }
  }
})

test('Riverbank preflight compiles each cut stone once on the actual mirror and leaves the road visible',async()=>{
  const opaque={},sliced={},other={}
  const shape=(id,cap)=>({shape:{sliced:cap},levels:[{mesh:{id,isMesh:true,visible:true,material:opaque}}]})
  const pools=[shape(0,null),shape(1,sliced),shape(2,sliced),shape(3,other)]
  const passes=[]
  const signal=new AbortController()
  const preflight=warmup(async(root,mode)=>{
    passes.push([mode,...root.children.map(m=>[m.id,m.material])])
  },signal.signal,assert.fail)
  const world={approach(s,enqueue){prepareRiverbanks(pools,enqueue)}}
  await preflight.arrival(world,2360)
  await preflight.arrival(world,2370)
  assert.deepEqual(passes,[[2,[1,sliced],[3,other]]])
  assert.ok(pools.every(p=>p.levels.every(l=>l.mesh.visible&&l.mesh.material===opaque)))
  signal.abort()
})
