import {test} from 'node:test'
import assert from 'node:assert/strict'
import {flapState,createSuitFlap} from '../src/dropzone/fx/suit-flap.js'
import {sampleMockState} from '../src/dropzone/fx/mock-contract.js'

test('Suit flaps stay still in thin air, pick up in thick air, and calm under the canopy',()=>{
  const high=flapState(sampleMockState(14,1),0.4)
  const thick=flapState(sampleMockState(58,1),0.4)
  const canopy=flapState(sampleMockState(82,1),0.4)
  assert.ok(high.amount<0.12)
  assert.ok(thick.amount>high.amount)
  assert.ok(canopy.amount<thick.amount)
  const still=flapState({...sampleMockState(58,1),reducedMotion:true},0.4)
  assert.ok(still.amount<thick.amount)
})

test('Suit flap motion writes secondary offsets onto flap nodes and resets on seek',()=>{
  const flaps=[
    {name:'dz-fx-flap-l',rotation:{x:0,y:0,z:0},userData:{}},
    {name:'dz-fx-flap-r',rotation:{x:0,y:0,z:0},userData:{}}
  ]
  const suit={traverse(fn){flaps.forEach(fn)}}
  const motion=createSuitFlap(suit)
  motion.update(1/24,sampleMockState(58,1))
  assert.ok(Math.abs(flaps[0].rotation.x)+Math.abs(flaps[0].rotation.z)>0.01)
  const posed=flaps[0].rotation.x
  motion.seek(58,sampleMockState(58,1))
  motion.update(0,sampleMockState(58,1))
  assert.ok(Math.abs(flaps[0].rotation.x-posed)<0.2)
  motion.dispose()
})
