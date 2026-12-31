import test from 'node:test'
import assert from 'node:assert/strict'
import {PlayerDrive} from '../src/player-drive.js'
import {transmission} from '../src/gearbox.js'
import spyder from '../src/valdora.json' with {type:'json'}

function neutral(spec){
  const d=new PlayerDrive(40,spec)
  assert.ok(d.shift(-1))
  assert.equal(d.shift(-1),false)
  for(let i=0;i<21;i++)d.tick(1/24,{})
  assert.equal(d.state.gear,0)
  assert.ok(d.state.shift<1)
  return d
}

test('A second downshift after neutral engages selects reverse while the hand is still returning',()=>{
  for(const chassis of [undefined,spyder]){
    const d=neutral(chassis),v=d.state
    assert.ok(d.shift(-1))
    assert.equal(d.shift(-1),false)
    assert.equal(d.shift(1),false)
    for(let i=0;i<40;i++)d.tick(1/24,{})
    assert.equal(v.gear,-1)
    assert.equal(v.shiftId,2)
    assert.equal(v.speed,0)
    assert.equal(v.assistance,false)
  }
})

test('Reverse is cancelled on a direction change, reset or control handover',()=>{
  for(const action of ['moving','selection','engagement','reset','cruise','automatic']){
    const d=neutral(),v=d.state
    if(action==='moving'){
      v.speed=v.longitudinal=.6
      assert.equal(d.shift(-1),false)
      continue
    }
    assert.ok(d.shift(-1))
    if(action==='reset')d.recover()
    else if(action==='cruise')assert.ok(d.pilot(true))
    else if(action==='automatic')assert.ok(d.setAutomatic(true))
    else{
      if(action==='engagement'){
        for(let i=0;i<37;i++)transmission(v,1/120,0,0,0,0,true)
        assert.equal(v.shiftTo,-1)
      }
      v.speed=v.longitudinal=1
      for(let i=0;i<181;i++)transmission(v,1/120,0,0,0,0,true)
      assert.equal(v.gear,0)
    }
    assert.ok(!v.reversePending)
    assert.notEqual(v.gear,-1)
  }
})
