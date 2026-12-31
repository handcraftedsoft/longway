import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three/webgpu'
import {cast} from '../src/encounters/cast.js'
import {nearVisit,sites,Visits} from '../src/encounters/visits.js'
import {LENGTH} from '../src/route.js'

test('Start loading when a covered arrival is near the encounter, without bringing forward the crossing',()=>{
  for(const lap of [-1,0,1,7]){
    const {crossing,meeting}=sites(lap)
    assert.equal(nearVisit(lap*LENGTH),undefined)
    assert.equal(nearVisit(crossing-364),'flock')
    assert.equal(nearVisit(crossing-74),undefined)
    assert.equal(nearVisit(meeting-538),'other')
    assert.equal(nearVisit(meeting-66),undefined)
    const station=crossing-364
    const visits=new Visits(station)
    const car={speed:14,s:station,offset:1.2}
    visits.advance(car,{},0,1/240)
    assert.equal(visits.flock,null)
    car.s=crossing-120
    visits.advance(car,{},0,1/240)
    assert.equal(visits.flock.station,crossing)
  }
})

function actor(){
  const world={auto:{},scene:new Group()}
  const calls=[],asset=Promise.withResolvers()
  const loaded={group:new Group(),pose:()=>calls.push('pose')}
  const modules={flock:async()=>{
    calls.push('requested')
    return {create:()=>asset.promise}
  }}
  const ready=cast(world,async()=>calls.push('in motion'),modules)
  const approach=world.auto.visitors.approach
  const resolve=async()=>{
    asset.resolve(loaded)
    await new Promise(resolve=>setImmediate(resolve))
  }
  const cover=async()=>calls.push('covered')
  return {world,loaded,calls,ready,approach,resolve,cover}
}

test('A resident flock prepares once behind the cut and stays invisible until the event',async()=>{
  const {world,loaded,calls,ready,approach,resolve,cover}=actor()
  assert.equal(approach(undefined),undefined)
  assert.equal(calls.length,0)
  const a=approach('flock'),b=approach('flock')
  await resolve()
  await Promise.all([a(cover),b(cover)])
  assert.equal(ready('flock'),true)
  assert.deepEqual(calls,['requested','covered'])
  assert.equal(loaded.group.visible,false)
  world.auto.visitors.update({s:2140,visits:{flock:{station:2214}}})
  assert.equal(loaded.group.visible,true)
  assert.equal(calls.at(-1),'pose')
})

test('An unfinished visitor never blocks first light, and keeps its later preparation path',async()=>{
  const {calls,ready,approach,resolve,cover}=actor()
  const arriving=approach('flock')
  assert.equal(arriving(cover),undefined)
  assert.equal(ready('flock'),false)
  assert.equal(ready('flock'),false)
  await resolve()
  assert.equal(ready('flock'),true)
  assert.deepEqual(calls,['requested','in motion'])
})
