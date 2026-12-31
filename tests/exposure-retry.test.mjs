import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Cadence,DT,ExposureQueue} from '../src/cadence.js'
import {PlayerDrive} from '../src/player-drive.js'

test('A late GPU release at full resolution can still expose the due picture without adding a fourth ticket',()=>{
  const queue=new ExposureQueue(),cadence=new Cadence(),drive=new PlayerDrive(50)
  const times=[],release=[]
  function wake(t){
    const retry=queue.retry(t,cadence.deadline)
    if(retry)return retry
    cadence.step(t,drive,{throttle:1},dt=>{
      assert.ok(!queue.full(t))
      assert.equal(dt,DT)
      times.push(t)
      release.push(queue.submit(t))
      assert.ok(queue.length<=3)
    })
    return 0
  }
  for(const t of [0,42,84,125])assert.equal(wake(t),0)
  const timeout=wake(167)
  assert.ok(timeout>167&&timeout<208)
  assert.equal(wake(168),timeout)
  assert.equal(cadence.frames,3)
  release.shift()()
  wake(175)
  release.shift()()
  wake(209)
  assert.deepEqual(times,[42,84,125,175,209])
  assert.equal(cadence.drops,0)
  assert.ok(Math.abs(cadence.deadline-250)<1e-5)
  assert.ok(drive.state.s>50)
})

test('A stalled GPU cannot suspend the simulation indefinitely',()=>{
  const queue=new ExposureQueue()
  for(const t of [0,42,83])queue.submit(t)
  const expiry=queue.retry(125,125)
  assert.ok(expiry>125&&expiry<125+1000*DT)
  assert.equal(queue.retry(expiry,125),0)
  assert.ok(queue.full(expiry))
  assert.equal(queue.retry(expiry,Infinity),0)
})
