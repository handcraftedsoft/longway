import test from 'node:test'
import assert from 'node:assert/strict'
import {
  acousticEnvironment,buildImpulseResponse,createRealismAudio,summarizeSurfaceAudio
} from '../src/engine-synth.js'
import {engine} from '../src/engine.js'
import cuts from '../src/engine-cuts.json' with {type:'json'}
import eightCuts from '../src/eight-cuts.json' with {type:'json'}

function makeMockAudioContext(){
  const oscs=[],sources=[],convolvers=[],filters=[],gains=[],delays=[]
  function param(v=0){
    const p={value:v,targets:[],
      setTargetAtTime(val,t,tau){this.value=val;this.targets.push({val,t,tau})},
      setValueAtTime(val){this.value=val},
      linearRampToValueAtTime(val){this.value=val},
      exponentialRampToValueAtTime(val){this.value=val},
      cancelAndHoldAtTime(){}
    }
    return p
  }
  const ctx={
    sampleRate:48000,currentTime:0,
    createBuffer(channels,length,sampleRate){
      const data=Array.from({length:channels},()=>new Float32Array(length))
      return {numberOfChannels:channels,length,sampleRate,duration:length/sampleRate,getChannelData:i=>data[i]}
    },
    createGain(){const g={gain:param(1),connect(){},disconnect(){}};gains.push(g);return g},
    createBiquadFilter(){const f={type:'lowpass',frequency:param(1000),Q:param(1),gain:param(0),connect(){}};filters.push(f);return f},
    createStereoPanner(){return {pan:param(0),connect(){}}},
    createDelay(){const d={delayTime:param(0),connect(){}};delays.push(d);return d},
    createWaveShaper(){return {curve:null,connect(){}}},
    createPeriodicWave(r,i){return {r,i}},
    createConvolver(){const c={buffer:null,connect(){}};convolvers.push(c);return c},
    createOscillator(){
      const o={type:'sine',frequency:param(440),started:false,stopped:false,
        setPeriodicWave(w){this.wave=w},connect(){},
        start(){this.started=true},stop(){this.stopped=true}
      }
      oscs.push(o);return o
    },
    createBufferSource(){
      const s={buffer:null,loop:false,playbackRate:param(1),started:0,stopped:0,
        connect(){},start(t){this.started=t??0},stop(t){this.stopped=t??0}
      }
      sources.push(s);return s
    },
    _log:{oscs,sources,convolvers,filters,gains,delays}
  }
  return ctx
}

function makeSampleBank(ctx,index){
  const parts={}
  for(const [k,[,dur]] of Object.entries(index)){
    parts[k]=ctx.createBuffer(1,Math.round(dur*48000),48000)
  }
  Object.defineProperty(parts,'cuts',{value:index})
  return parts
}

test('Acoustic environment classifier distinguishes tunnel, village (Porto Lario / refuge / bridge), and open road',()=>{
  const open=acousticEnvironment({u:0},{tunnel:0,branch:null,bridge:0,notch:0,escarpment:0,left:0,right:0})
  assert.equal(open.tunnel,0)
  assert.equal(open.village,0)
  assert.equal(open.open,1)

  const village=acousticEnvironment({u:520},{tunnel:0,branch:'harbour',u:520,bridge:0})
  assert.ok(village.village>0.85&&village.tunnel===0&&village.open<0.25)

  const refuge=acousticEnvironment({u:1360},{tunnel:0,branch:'pass',u:1360,bridge:0})
  assert.ok(refuge.village>0.4&&refuge.tunnel===0)

  const bridge=acousticEnvironment({u:0},{tunnel:0,branch:null,bridge:0.9})
  assert.ok(bridge.village>0.3)

  const tunnel=acousticEnvironment({u:0},{tunnel:0.95,branch:null,bridge:0})
  assert.ok(tunnel.tunnel>0.9&&tunnel.open<0.1)
})

test('Procedural stereo impulse responses have distinct durations and decaying acoustic energy for tunnel, village, and open road',()=>{
  const ctx=makeMockAudioContext()
  const energy=buf=>{
    let sum=0
    for(let ch=0;ch<2;ch++){
      const d=buf.getChannelData(ch)
      for(let i=0;i<d.length;i++)sum+=d[i]*d[i]
    }
    return sum
  }
  const irTunnel=buildImpulseResponse(ctx,'tunnel')
  const irVillage=buildImpulseResponse(ctx,'village')
  const irOpen=buildImpulseResponse(ctx,'open')
  assert.ok(irTunnel.duration>irVillage.duration&&irVillage.duration>irOpen.duration)
  assert.ok(energy(irTunnel)>energy(irVillage)&&energy(irVillage)>energy(irOpen))
  // Left & right channels are decorrelated stereo
  const l=irVillage.getChannelData(0),r=irVillage.getChannelData(1)
  let diff=0
  for(let i=0;i<2000;i++)diff+=Math.abs(l[i]-r[i])
  assert.ok(diff>0.5,'stereo impulse responses must differ between left and right channels')
})

test('Physics-driven engine synth tracks RPM, throttle load, gear shifts, lift-off crackle, and car firing order for both cars',()=>{
  for(const [car,index,isSpyder] of [['targa',cuts,false],['spyder',eightCuts,true]]){
    const ctx=makeMockAudioContext()
    const samples=makeSampleBank(ctx,index)
    const noise=ctx.createBuffer(2,48000,48000)
    const exhaust=ctx.createGain(),dry=ctx.createGain(),env=ctx.createGain()
    const synth=createRealismAudio(ctx,samples,exhaust,dry,env,noise,isSpyder)

    // Verify 3 distinct convolver IRs (tunnel, village, open) were created
    assert.equal(ctx._log.convolvers.length,3)
    // Verify 3 continuous oscillators (combustion fundamental, sub-harmonic, fan/cam)
    assert.equal(ctx._log.oscs.length,3)
    const [fundOsc]=ctx._log.oscs

    // Hard loaded acceleration at 4500 RPM builds exhaust heat & emits granular pulses
    const rOpen={tunnel:0,branch:null,u:0,bridge:0,falls:0,snow:0}
    for(let i=0;i<24;i++){
      const t=i/24
      synth.update({
        rpm:3000+i*80,load:0.92,throttle:0.95,overrun:0,blip:0,gear:2,shift:1,shiftId:1,
        clutch:1,speed:18,wheelspin:0,cockpit:false,open:true,
        tyres:[{wetness:0,soil:0,snowAmt:0,slipLat:0.05,slipLong:0.1,load:2.5},{wetness:0,soil:0,snowAmt:0,slipLat:0.05,slipLong:0.2,load:2.6},{wetness:0,soil:0,snowAmt:0,slipLat:0.05,slipLong:0.1,load:2.5},{wetness:0,soil:0,snowAmt:0,slipLat:0.05,slipLong:0.2,load:2.6}]
      },rOpen,t,false,true,1)
    }
    const expectedF0=isSpyder?(3000+23*80)/15:(3000+23*80)/30
    assert.ok(Math.abs(fundOsc.frequency.value-expectedF0)<12,`${car} firing freq ${fundOsc.frequency.value} vs ${expectedF0}`)
    assert.ok(synth.telemetry.exhaustHeat>0.45,'loaded run must build exhaust heat')
    assert.ok(synth.telemetry.grains>=6,'granular combustion scheduler must fire under load')

    // Lift-off overrun triggers physics-driven exhaust pops/crackle
    for(let i=24;i<60;i++){
      const t=i/24
      synth.update({
        rpm:4600-(i-24)*55,load:0.02,throttle:0,overrun:0.92,blip:0,gear:2,shift:1,shiftId:1,
        clutch:1,speed:18,wheelspin:0,cockpit:false,open:true,particleCarHits:i>40?2:0,
        tyres:[{wetness:0.8,soil:0.4,snowAmt:0,slipLat:0.25,slipLong:0,load:2.4},{wetness:0.8,soil:0.4,snowAmt:0,slipLat:0.25,slipLong:0,load:2.4},{wetness:0.8,soil:0.4,snowAmt:0,slipLat:0.25,slipLong:0,load:2.4},{wetness:0.8,soil:0.4,snowAmt:0,slipLat:0.25,slipLong:0,load:2.4}]
      },{tunnel:0,branch:'harbour',u:500,bridge:0,falls:0.6,snow:0},t,false,true,1)
    }
    assert.ok(synth.telemetry.crackles>=3,`${car} overrun must trigger lift-off crackle/pops (got ${synth.telemetry.crackles})`)
    assert.ok(synth.telemetry.pings>=2,'stone impacts on body must trigger metallic pings')
    assert.ok(synth.telemetry.env.village>0.8)

    // Gear shift transient schedules a drivetrain thump oscillator
    const oscBeforeShift=ctx._log.oscs.length
    synth.update({
      rpm:4200,load:0.8,throttle:0.8,overrun:0,blip:0,gear:2,shift:0.1,shiftFrom:2,shiftTo:3,shiftId:2,
      clutch:0,speed:20,wheelspin:0,cockpit:false,open:true
    },rOpen,3.0,false,true,1)
    assert.ok(ctx._log.oscs.length>oscBeforeShift,'gear shift under load triggers shift thump transient')

    // Disabling realism audio silences the enhanced layer cleanly for A/B comparison
    synth.update({rpm:2500,load:0.5,overrun:0,gear:3,shift:1,clutch:1,speed:15},rOpen,3.2,false,false,1)
    assert.equal(synth.telemetry.enabled,false)
  }
})

test('Integrated engine() graph runs cleanly with realism audio toggled ON and OFF',()=>{
  const ctx=makeMockAudioContext()
  const samples=makeSampleBank(ctx,cuts)
  const noise=ctx.createBuffer(2,48000,48000)
  const env=ctx.createGain()
  let enabled=true
  const drive=engine(ctx,samples,env,noise,{realism:()=>enabled,car:'targa'})
  const v={
    time:1,rpm:3200,load:0.75,throttle:0.8,overrun:0,gear:3,shift:1,shiftId:0,
    clutch:1,throwout:0,speed:18,rearSpeed:18,ignition:5,brake:0,wheelspin:0,
    loose:0,cockpit:false,open:true,player:true,assistance:false
  }
  const r={tunnel:0.8,branch:null,u:0,falls:0,snow:0}
  drive(v,r,1.0,false)
  enabled=false
  drive(v,r,1.1,false)
  const surf=summarizeSurfaceAudio({...v,tyres:[{wetness:0.9,soil:0,snowAmt:0,slipLat:0.2,slipLong:0.1,load:2.4},{wetness:0.9,soil:0,snowAmt:0,slipLat:0.2,slipLong:0.1,load:2.4},{wetness:0.9,soil:0,snowAmt:0,slipLat:0.2,slipLong:0.1,load:2.4},{wetness:0.9,soil:0,snowAmt:0,slipLat:0.2,slipLong:0.1,load:2.4}]},r)
  assert.ok(surf.wet>0.85&&surf.slip>0.2)
})
