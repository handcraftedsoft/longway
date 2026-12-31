import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive} from '../src/drive.js'
import {cataracts,LENGTH} from '../src/route.js'

test('The first paused picture gets the destination weather without advancing time',()=>{
  for(const lap of [0,1,7]){
    const d=new Drive(lap*LENGTH+14200)
    const check=(snow,mist)=>{
      const {screen}=d.state
      assert.deepEqual([screen.snow,screen.mist],[snow,mist])
      assert.deepEqual([screen.wet,screen.deposit,screen.count,screen.angle],[0,0,0,0])
      assert.equal(d.residual,0)
    }
    check(1,0)
    for(const {s} of cataracts){
      d.seek(lap*LENGTH+s+9)
      check(0,1)
    }
    assert.ok(d.place('harbour',758))
    check(0,0)
    assert.ok(d.place('pass',1150))
    check(1,0)
    assert.ok(d.place('pass',10))
    check(0,0)
    d.seek(lap*LENGTH+14200)
    check(1,0)
  }
})
