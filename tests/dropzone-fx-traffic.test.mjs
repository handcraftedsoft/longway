import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sampleMockState} from '../src/dropzone/fx/mock-contract.js'
import {
  TRAFFIC_TYPES,createTrafficDirector,bandForAltitude,safeDistance,trafficActive
} from '../src/dropzone/fx/traffic.js'

test('Traffic bands cover every required flyer and stay ordered by altitude',()=>{
  const required=['rocket','stratospheric-balloon','supersonic','airliner','fighter','helicopter','hot-air-balloon','eagle']
  for(const type of required)assert.ok(TRAFFIC_TYPES.includes(type),type)
  assert.equal(bandForAltitude(36000),'rocket')
  assert.equal(bandForAltitude(24000),'stratospheric-balloon')
  assert.equal(bandForAltitude(18000),'supersonic')
  assert.equal(bandForAltitude(11000),'airliner')
  assert.equal(bandForAltitude(7500),'fighter')
  assert.equal(bandForAltitude(2200),'helicopter')
  assert.equal(bandForAltitude(1200),'hot-air-balloon')
  assert.equal(bandForAltitude(600),'eagle')
})

test('The director spawns two rockets, two fighters and the rest of the cast without hitting the player',()=>{
  const events=[]
  const bus={emit(name,payload){events.push([name,payload])},on(){return()=>{}}}
  const director=createTrafficDirector({seed:11,bus})
  const seen=new Map()
  let minClearance=Infinity
  for(let t=10;t<=86;t+=1/24){
    const state=sampleMockState(t,11)
    director.update(1/24,state)
    for(const actor of director.actors()){
      seen.set(actor.type,(seen.get(actor.type)||0)+1)
      const dx=actor.position[0]-state.playerPosition[0]
      const dy=actor.position[1]-state.playerPosition[1]
      const dz=actor.position[2]-state.playerPosition[2]
      const dist=Math.hypot(dx,dy,dz)
      minClearance=Math.min(minClearance,dist)
      assert.ok(dist>=safeDistance(actor.type)-1e-6,`${actor.id} too close: ${dist}`)
    }
  }
  const types=[...new Set(director.history().map(item=>item.type))]
  for(const type of TRAFFIC_TYPES)assert.ok(types.includes(type),`missing ${type}`)
  assert.equal(director.history().filter(item=>item.type==='rocket').length,2)
  assert.equal(director.history().filter(item=>item.type==='fighter').length,2)
  assert.ok(events.some(([name,payload])=>name==='traffic'&&payload.status==='start'&&payload.type==='rocket'))
  assert.ok(events.some(([name,payload])=>name==='traffic'&&payload.status==='end'))
  assert.ok(minClearance>50)
})

test('Paused freefall keeps live traffic instead of clearing the flybys',()=>{
  const director=createTrafficDirector({seed:5})
  director.seek(14,sampleMockState(14,5))
  const live=director.actors().map(actor=>actor.id).sort().join(',')
  assert.ok(live.length>0)
  const paused={...sampleMockState(14,5),paused:true}
  director.update(0,paused)
  assert.equal(director.actors().map(actor=>actor.id).sort().join(','),live)
})

test('Paused traffic stays locked to the current player pose',()=>{
  const director=createTrafficDirector({seed:5})
  const flying=sampleMockState(54,5)
  director.seek(54,flying)
  const actor=director.actors().find(item=>item.type==='fighter')
  assert.ok(actor,'fighter should be live at t=54')
  const fallen={
    ...flying,
    paused:true,
    playerPosition:[flying.playerPosition[0],flying.playerPosition[1]-36,flying.playerPosition[2]]
  }
  director.update(0,fallen)
  const locked=director.actors().find(item=>item.id===actor.id)
  assert.ok(locked,'pause must keep the fighter')
  assert.equal(locked.position[1],fallen.playerPosition[1]+locked.rel[1])
  assert.equal(locked.position[0],fallen.playerPosition[0]+locked.rel[0])
  assert.equal(locked.position[2],fallen.playerPosition[2]+locked.rel[2])
})

test('Traffic shuts off after the canopy opens and seek rebuilds the same flybys',()=>{
  const director=createTrafficDirector({seed:5})
  director.seek(20,sampleMockState(20,5))
  const at20=director.actors().map(actor=>actor.id).sort().join(',')
  director.seek(20,sampleMockState(20,5))
  assert.equal(director.actors().map(actor=>actor.id).sort().join(','),at20)
  const canopy=sampleMockState(80,5)
  assert.equal(canopy.chute.state,'open')
  assert.equal(trafficActive(canopy),false)
  director.update(1/24,canopy)
  assert.equal(director.actors().length,0)
})

test('Seeking with a state sampler matches a live flyby and keeps rockets readable',()=>{
  const live=createTrafficDirector({seed:7})
  for(let t=10;t<=14;t+=1/24)live.update(1/24,sampleMockState(t,7))
  const seeked=createTrafficDirector({seed:7})
  seeked.seek(14,sampleMockState(14,7),t=>sampleMockState(t,7))
  assert.equal(
    seeked.actors().map(actor=>actor.id).sort().join(','),
    live.actors().map(actor=>actor.id).sort().join(',')
  )
  const rocket=seeked.actors().find(actor=>actor.type==='rocket')
  assert.ok(rocket)
  const state=sampleMockState(14,7)
  const dist=Math.hypot(
    rocket.position[0]-state.playerPosition[0],
    rocket.position[1]-state.playerPosition[1],
    rocket.position[2]-state.playerPosition[2]
  )
  assert.ok(dist>=safeDistance('rocket')-1e-6)
  assert.ok(dist<360,`rocket still too far to read: ${dist}`)
})
