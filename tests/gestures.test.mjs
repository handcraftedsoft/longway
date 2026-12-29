import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive,STEP} from '../src/drive.js'
import {Gestures,halfFlash,reachTime,tunerContact} from '../src/gestures.js'
import {flasher,clickRate} from '../src/relay.js'
import {path,turns} from '../src/turnoffs.js'

const tick=(d,time)=>{
  for(let i=0;i<Math.round(time/STEP);i++)d.step({})
}

test('The column latches at fingertip contact, blinks, and self-cancels on a straight',()=>{
  const d=new Drive(1715),h=d.state.hands
  d.signal(-1)
  assert.equal(h.stalk.press,-1)
  tick(d,.32)
  assert.ok(h.lever<0&&h.lever>-1)
  assert.equal(h.lamp,0)
  tick(d,.06)
  assert.equal(h.lamp,-1)
  assert.equal(h.indicator,-1)
  tick(d,halfFlash)
  assert.equal(h.lamp,0)
  assert.equal(h.indicator,-1)
  tick(d,halfFlash)
  assert.equal(h.lamp,-1)
  tick(d,9)
  assert.equal(h.indicator,0)
  assert.equal(h.want,0)
  d.signal(1);tick(d,1.13)
  assert.equal(h.indicator,1)
  d.signal(1);tick(d,.8)
  assert.equal(h.indicator,0)
  assert.equal(h.lever,0)
})

test('Right signal selects and cancels a turn, left signals the return without re-arming',()=>{
  for(const t of turns){
    const d=new Drive(t.from-250),v=d.state,h=v.hands
    d.signal(1)
    assert.equal(v.choice,t.id)
    d.signal(1)
    assert.equal(v.choice,null)
    d.choose(t.id)
    tick(d,11)
    assert.equal(h.indicator,1)
    tick(d,10)
    assert.equal(v.branch,t.id)
    assert.equal(h.indicator,0)
    d.place(t.id,path(t.id,t.from).length-52)
    tick(d,.8)
    assert.equal(v.hands.indicator,-1)
    tick(d,8)
    assert.equal(v.hands.indicator,0)
    assert.equal(v.branch,null)
  }
})

test('Only a returning wave, a manual greeting or a scenic view lifts a hand',()=>{
  const h=new Gestures(),other={gap:35,reply:null}
  const v={visits:{other},wheel:0,shift:1,brake:0}
  h.step(v,.05)
  assert.equal(h.wave,null)
  other.reply=0
  h.step(v,.05)
  assert.ok(h.wave)
  for(let i=0;i<160;i++)h.step(v,.02)
  assert.equal(h.wave,null)
  Object.assign(v,{branch:'pass',u:1170,cruise:true,wishes:true})
  h.step(v,.02)
  assert.equal(h.point.side,-1)
  for(let i=0;i<160;i++)h.step(v,.02)
  assert.equal(h.point,null)
  v.u=1190
  h.step(v,.02)
  assert.equal(h.point,null)
})

test('A queued radio press frees the right arm for an intervening shift and any cut',async()=>{
  const d=new Drive(1715),v=d.state,h=v.hands
  let changed=false
  const press=h.radio(-1).then(()=>{changed=true})
  tick(d,.145)
  assert.ok(h.tune)
  assert.ok(d.shift(-1))
  tick(d,.37)
  await Promise.resolve()
  assert.ok(!h.tune&&!changed)
  tick(d,1.41)
  await press
  assert.equal(changed,true)
  assert.ok(reachTime('tune',tunerContact)===1)
  const again=h.radio(1)
  d.seek(42)
  await again
  assert.ok(!v.hands.tune&&!v.hands.lamp)
})

test('The relay makes distinct closed/open contacts exactly once per edge and never catches up on unmute',()=>{
  const clips=[clickRate(48000,true),clickRate(48000,false)]
  assert.notDeepEqual(...clips)
  for(const clip of clips){
    assert.ok(clip.length<.1*48000&&clip.every(x=>Math.abs(x)<1))
    assert.ok(Math.abs(clip.at(-1))<.001)
  }
  let plays=0,allocations=0
  const ctx={
    sampleRate:48000,
    createBuffer(ch,n,rate){assert.equal(ch,1);allocations++;return {getChannelData(){return new Float32Array(n)}}},
    createBufferSource(){return {connect(){},start(){plays++}}},
    createGain(){return {connect(){},gain:{}}}
  }
  const sound={ctx,enabled:false,nature:.6}
  const tick=flasher(sound)
  const next=lamp=>tick({hands:{lamp}})
  next(1)
  sound.enabled=true;next(1)
  assert.equal(plays,0)
  for(const v of [0,0,1,1,0,0,-1])next(v)
  assert.equal(plays,4)
  assert.equal(allocations,2)
})
