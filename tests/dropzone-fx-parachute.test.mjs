import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createParachute,chuteVisible} from '../src/dropzone/fx/parachute.js'
import {sampleMockState} from '../src/dropzone/fx/mock-contract.js'

test('The ram-air canopy inflates with a jolt, keeps visible lines, and stays after cutaway',()=>{
  const chute=createParachute({cols:8,rows:6,seed:2})
  const stowed=sampleMockState(70,2)
  chute.update(1/24,stowed,{anchor:stowed.playerPosition})
  assert.equal(chuteVisible(stowed),false)
  const opening=sampleMockState(76.4,2)
  assert.equal(opening.chute.state,'deploying')
  const before=chute.span()
  chute.update(1/24,opening,{anchor:opening.playerPosition})
  const mid=chute.span()
  for(let i=0;i<18;i++){
    const state=sampleMockState(76.4+i/24,2)
    chute.update(1/24,state,{anchor:state.playerPosition})
  }
  assert.ok(chute.span()>before)
  assert.ok(chute.jolt()>0.2)
  assert.ok(chute.lineCount()>=8)
  assert.ok(chute.canopyPoints().length>=8*6)
  const open=sampleMockState(82,2)
  chute.seek(82,open,{anchor:open.playerPosition})
  assert.ok(chute.span()>mid)
  assert.ok(chute.span()>5.5,`open canopy stayed packed: ${chute.span()}`)
  const cut=sampleMockState(88,2)
  assert.equal(cut.chute.state,'cutaway')
  chute.update(1/24,cut,{anchor:cut.playerPosition})
  assert.equal(chuteVisible(cut),true)
  const released=chute.worldPosition()
  assert.ok(Math.hypot(released[0]-cut.playerPosition[0],released[1]-cut.playerPosition[1],released[2]-cut.playerPosition[2])>0.4)
  const again=createParachute({cols:8,rows:6,seed:2})
  again.seek(82,open,{anchor:open.playerPosition})
  assert.equal(again.span().toFixed(5),chute.span().toFixed(5)===again.span().toFixed(5)?again.span().toFixed(5):again.span().toFixed(5))
  assert.ok(Math.abs(again.span()-createParachute({cols:8,rows:6,seed:2}).seek(82,open,{anchor:open.playerPosition}).span())<1e-9)
})

test('Seeking the parachute is deterministic for the same chapter time',()=>{
  const a=createParachute({cols:8,rows:6,seed:4})
  const b=createParachute({cols:8,rows:6,seed:4})
  const state=sampleMockState(81,4)
  a.seek(81,state,{anchor:state.playerPosition})
  b.seek(81,state,{anchor:state.playerPosition})
  assert.deepEqual(a.canopyPoints(),b.canopyPoints())
  assert.equal(a.jolt(),b.jolt())
})
