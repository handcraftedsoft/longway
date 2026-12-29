import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sound,playlist} from '../src/audio.js'

function radio(){
  const sound=new Sound()
  const param={setTargetAtTime(){},cancelAndHoldAtTime(){},linearRampToValueAtTime(){}}
  sound.ctx={
    currentTime:0,
    createBufferSource:()=>({connect(){},start(){},stop(){}}),
    createGain:()=>({connect(){},gain:param})
  }
  sound.enabled=true
  const decoded=[]
  sound.decode=async name=>{decoded.push(name);return {duration:120}}
  sound.env={drive(){}}
  sound.speaker=sound.bus={frequency:param}
  return {sound,decoded,tick(time){sound.ctx.currentTime=time;sound.update({},{})}}
}

test('Audio retains one decoded song until the next crossfade approaches',async()=>{
  const {sound,decoded,tick}=radio()
  await sound.play(4)
  tick(2);tick(98)
  assert.deepEqual(decoded,[playlist[4][0]])
  tick(103);tick(104)
  await sound.tracks.get(0)
  assert.deepEqual(decoded,[playlist[4][0],playlist[0][0]])
  tick(115)
  await Promise.resolve()
  assert.equal(sound.index,0)
  assert.equal(sound.tracks.size,1)
  assert.equal(decoded.length,2)
})
test('Muting or pausing the radio never preloads music and a manual skip still starts immediately',async()=>{
  const {sound,decoded,tick}=radio()
  await sound.play(0)
  sound.enabled=false;tick(105)
  sound.enabled=true;sound.stopped=true;tick(106)
  sound.stopped=false;sound.musicToggle();tick(109)
  assert.equal(decoded.length,1)
  sound.next(-1)
  await sound.tracks.get(4)
  assert.deepEqual(decoded,[playlist[0][0],playlist[4][0]])
  assert.equal(sound.tracks.size,1)
  assert.equal(sound.live.since,109)
})

test('The loading radio can crossfade without an engine and continue into the first drive update',async()=>{
  const {sound,decoded,tick}=radio()
  const road=sound.env
  sound.env=null
  await sound.play(0)
  sound.ctx.currentTime=116
  sound.advanceRadio()
  await sound.tracks.get(1)
  assert.equal(sound.title,'Slow Water')
  const playing=sound.live
  sound.env=road
  tick(117)
  assert.equal(sound.live,playing)
  assert.deepEqual(decoded,['daybreak','drift'])
})

test('The extra detent is manual, loops, and remembers its position across radio pauses',async()=>{
  const {sound,decoded,tick}=radio()
  await sound.play(4)
  await sound.next()
  assert.equal(sound.title,'First Light · 1984')
  assert.equal(sound.retro,true)
  assert.equal(sound.live.source.loop,true)
  tick(111);tick(242)
  assert.deepEqual(decoded,['ebb','1984'])
  sound.musicToggle()
  assert.equal(sound.offset,2)
  assert.equal(sound.retro,true)
  tick(292);sound.musicToggle()
  await sound.tracks.get(5)
  assert.equal(sound.live.since,290)
  await sound.next(-1)
  assert.equal(sound.title,'Afterglow')
  assert.equal(sound.retro,false)
  assert.equal(sound.live.source.loop,false)
  await sound.next();await sound.next()
  assert.equal(sound.title,'First Light')
  assert.equal(sound.retro,false)
})

test('The image follows the audible station even when tuning is interrupted',async()=>{
  const {sound}=radio()
  await sound.play(4)
  let complete
  sound.decode=async name=>name==='1984'?new Promise(r=>{complete=r}):{duration:120}
  const waiting=sound.next()
  assert.equal(sound.retro,false)
  await sound.next()
  complete({duration:96})
  await waiting
  assert.equal(sound.title,'First Light')
  assert.equal(sound.retro,false)
  let errors=0
  sound.error=()=>errors++
  await sound.play(4)
  sound.decode=async()=>{throw Error('Offline')}
  await sound.next()
  assert.equal(errors,1)
  assert.equal(sound.title,'Afterglow')
  assert.equal(sound.retro,false)
})

test('Muting a replay before its first handoff still prepares the drive on subsequent unmute',()=>{
  const {sound,decoded,tick}=radio()
  const mixer=sound.env
  sound.env=null
  sound.radio=false
  sound.ctx.state='running'
  sound.adjust=()=>{}
  sound.open=()=>{sound.env=mixer}
  sound.titles(true)
  sound.toggle(true)
  sound.toggle(false)
  assert.equal(sound.env,null)
  sound.titles(false)
  assert.equal(sound.enabled,false)
  assert.deepEqual(decoded,[])
  sound.toggle(true)
  tick(1)
  assert.equal(sound.env,mixer)
})

test('An unavailable track leaves the playing song and title intact without per-frame retries',async()=>{
  const {sound,tick}=radio()
  let errors=0
  sound.error=()=>errors++
  await sound.play(1)
  const playing=sound.live
  sound.decode=async()=>{throw Error('Offline')}
  sound.ctx.currentTime=115
  sound.next()
  await sound.tracks.get(2).catch(()=>{})
  tick(116);tick(117)
  assert.equal(errors,1)
  assert.equal(sound.live,playing)
  assert.equal(sound.title,'Slow Water')
  assert.equal(sound.loading,false)
  assert.equal(sound.tracks.size,1)
})

test('A deliberate turn stages exactly one local score, returns to the old groove and responds to the dial',async()=>{
  const {sound,decoded,tick}=radio()
  await sound.play(0)
  const drive=(t,branch,choice)=>{
    sound.ctx.currentTime=t
    sound.update({branch,choice,s:5900},{h:7})
  }
  drive(13,null,'harbour')
  drive(14,null,'harbour')
  await sound.tracks.get('harbour')
  assert.deepEqual(decoded,['daybreak','lario'])
  assert.equal(sound.title,'First Light')
  drive(15,'harbour')
  await sound.tracks.get('harbour')
  assert.equal(sound.title,'Caffè sul lago')
  assert.ok(sound.live.source.loop)
  assert.equal(sound.tracks.size,1)
  drive(258,'harbour')
  assert.equal(sound.title,'Caffè sul lago')
  drive(259,null)
  await sound.tracks.get(0)
  assert.equal(sound.title,'First Light')
  assert.equal(sound.live.since,244)
  assert.equal(sound.tracks.size,1)
  drive(260,'harbour')
  await sound.tracks.get('harbour')
  await sound.next()
  drive(276,'harbour')
  assert.equal(sound.title,'Slow Water')
  assert.equal(sound.tracks.size,1)
  tick(285)
})
test('Rapid course changes never start abandoned music or fetch it for a muted or secret station',async()=>{
  const {sound}=radio()
  await sound.play(3)
  const requests=[]
  let release
  sound.decode=(name,signal)=>{
    requests.push([name,signal])
    return name==='lario'?new Promise(done=>release=done):Promise.resolve({duration:90})
  }
  const enter=()=>sound.update({branch:'harbour'},{h:8})
  sound.enabled=false;enter()
  sound.enabled=true;sound.level=0;enter()
  sound.level=.5;sound.radio=false;enter()
  assert.deepEqual(requests,[])
  sound.radio=true;enter()
  assert.equal(requests.length,1)
  const cancelled=sound.tracks.get('harbour')
  sound.update({},{})
  assert.ok(requests[0][1].aborted)
  release({duration:90})
  await cancelled
  assert.equal(sound.index,3)
  assert.equal(sound.title,'Through the Pines')
  await sound.play(5)
  enter()
  assert.equal(sound.title,'First Light · 1984')
  assert.equal(requests.length,2)
})
test('The summit cue gains body and opens its treble toward the refuge, then recedes on the descent',async()=>{
  const {sound}=radio()
  const filters=[]
  function record(){
    return {setTargetAtTime(value){this.value=value}}
  }
  sound.ctx.createBiquadFilter=()=>{
    const filter={frequency:record(),gain:record(),Q:{},connect(){}}
    filters.push(filter)
    return filter
  }
  const climb=h=>sound.update({s:13960,branch:'pass'},{h})
  await sound.play(2)
  climb(135)
  await sound.tracks.get('pass')
  assert.equal(sound.title,'Le Torri')
  const response=()=>[filters[0].gain.value,filters[1].gain.value,filters[2].frequency.value]
  climb(136)
  const start=response()
  climb(177)
  const middle=response()
  climb(243)
  assert.ok(response().every((v,i)=>v>middle[i]&&middle[i]>start[i]))
  climb(136)
  assert.deepEqual(response(),start)
  assert.equal(sound.tracks.size,1)
})

test('Manual tuning retains the live source until the new record is decoded and the fingertip reaches the knob',async()=>{
  const {sound}=radio()
  await sound.play(0)
  const original=sound.live
  const {promise,resolve}=Promise.withResolvers()
  let touched
  sound.beforeTune=dir=>{touched=dir;return promise}
  const next=sound.next()
  assert.equal(touched,undefined)
  await sound.tracks.get(1)
  assert.equal(touched,1)
  assert.equal(sound.live,original)
  assert.equal(sound.index,0)
  resolve()
  await next
  assert.notEqual(sound.live,original)
  assert.equal(sound.index,1)
  const pending=Promise.withResolvers()
  sound.beforeTune=()=>pending.promise
  const first=sound.next(-1)
  await sound.tracks.get(0)
  sound.musicToggle()
  pending.resolve()
  await first
  assert.equal(sound.live,null)
  assert.equal(sound.index,1)
})
