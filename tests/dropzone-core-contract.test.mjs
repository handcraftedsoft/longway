import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDropZoneBus,defaultDropZoneState,normalizeDropZoneState,
  isDropZoneDestination,isDropZoneCar,PHASES,DESTINATIONS,CARS
} from '../src/dropzone/contract.js'

test('Drop Zone bus starts from a versioned snapshot and isolates mutations',()=>{
  const bus=createDropZoneBus({phase:'capsule',destination:'nz',seed:7})
  const first=bus.getState()
  assert.equal(first.version,1)
  assert.equal(first.phase,'capsule')
  assert.equal(first.destination,'nz')
  assert.equal(first.seed,7)
  assert.deepEqual(first.playerPosition,[0,0,0])
  assert.equal(first.chute.state,'stowed')
  assert.throws(()=>{first.phase='driving'})
  assert.throws(()=>{first.playerPosition[0]=99})
  assert.equal(bus.getState().playerPosition[0],0)
  assert.equal(defaultDropZoneState().phase,'loading')
  assert.ok(PHASES.includes('handoff'))
  assert.deepEqual(DESTINATIONS,['nz','lakes','dolomites'])
  assert.deepEqual(CARS,['targa','spyder'])
})

test('Drop Zone bus notifies subscribers with previous state and supports unsubscribe',()=>{
  const bus=createDropZoneBus()
  const seen=[]
  const stop=bus.subscribe((state,previous)=>seen.push([state.phase,previous.phase,state.altitude]))
  bus.patch({phase:'capsule',altitude:39000})
  bus.patch({phase:'hatch'})
  stop()
  bus.patch({phase:'freefall'})
  assert.deepEqual(seen,[['capsule','loading',39000],['hatch','capsule',39000]])
  assert.equal(bus.getState().phase,'freefall')
})

test('Drop Zone bus emits discrete events synchronously and can detach listeners',()=>{
  const bus=createDropZoneBus({phase:'capsule'})
  const order=[]
  const stop=bus.on('destination',payload=>order.push(payload.destination))
  bus.on('phase',payload=>order.push(payload.to))
  bus.emit('destination',{destination:'lakes'})
  bus.emit('phase',{from:'capsule',to:'hatch',time:0})
  stop()
  bus.emit('destination',{destination:'nz'})
  bus.emit('missing',{})
  assert.deepEqual(order,['lakes','hatch'])
})

test('Drop Zone state normalizes vectors, enums and nested chute fields',()=>{
  const state=normalizeDropZoneState({
    phase:'warp',
    destination:'mars',
    chosenCar:'porsche',
    playerPosition:[1,2],
    playerOrientation:[0,0,0],
    steer:[4,-3],
    chute:{state:'open',progress:1.4,position:[10,20,30]},
    carRings:[{car:'spyder',position:[1,2,3],reachable:false}],
    cloud:{coverage:2,passed:1},
    fade:-1,
    timeOfDay:'noon',
    weather:'hail'
  })
  assert.equal(state.phase,'loading')
  assert.equal(state.destination,null)
  assert.equal(state.chosenCar,null)
  assert.deepEqual(state.playerPosition,[1,2,0])
  assert.deepEqual(state.playerOrientation,[0,0,0,1])
  assert.deepEqual(state.steer,[1,-1])
  assert.equal(state.chute.state,'open')
  assert.equal(state.chute.progress,1)
  assert.deepEqual(state.chute.position,[10,20,30])
  assert.equal(state.carRings[0].car,'spyder')
  assert.equal(state.carRings[0].reachable,false)
  assert.equal(state.cloud.coverage,1)
  assert.equal(state.cloud.passed,true)
  assert.equal(state.fade,0)
  assert.equal(state.timeOfDay,'day')
  assert.equal(state.weather,'clear')
  assert.equal(isDropZoneDestination('dolomites'),true)
  assert.equal(isDropZoneCar('targa'),true)
  assert.equal(isDropZoneCar('spyder'),true)
})
