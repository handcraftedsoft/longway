import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {
  windGain,dopplerRatio,duckAmount,heartbeatPeriod,breathGain,flybyGain,createFxAudio,playsSonicBoom
} from '../src/dropzone/fx/audio.js'
import {sampleMockState} from '../src/dropzone/fx/mock-contract.js'

test('Wind rises from silence with dynamic pressure and stays quiet in vacuum',()=>{
  const space=sampleMockState(11,1)
  const thick=sampleMockState(60,1)
  assert.ok(space.dynamicPressure<thick.dynamicPressure)
  assert.equal(windGain(0),0)
  assert.ok(windGain(space.dynamicPressure)<0.08)
  assert.ok(windGain(thick.dynamicPressure)>windGain(space.dynamicPressure))
  assert.ok(windGain(8000)<=1)
})

test('Doppler raises pitch on approach, ducking follows the voice bus, and Mach has no boom',()=>{
  const approach=dopplerRatio({
    listener:[0,0,0],listenerVel:[0,0,0],
    source:[0,0,-400],sourceVel:[0,0,180],speedOfSound:340
  })
  const recede=dopplerRatio({
    listener:[0,0,0],listenerVel:[0,0,0],
    source:[0,0,-400],sourceVel:[0,0,-180],speedOfSound:340
  })
  assert.ok(approach>1)
  assert.ok(recede<1)
  assert.equal(duckAmount(false),1)
  assert.ok(duckAmount(true)<0.4)
  assert.equal(playsSonicBoom(),false)
  assert.ok(Math.abs(heartbeatPeriod(120)-0.5)<1e-9)
  assert.ok(breathGain(0.5,0.2)>breathGain(0.5,0))
})

test('The wind worklet writes silence at zero gain and noise once pressure arrives',()=>{
  const worklet=readFileSync(new URL('../src/dropzone/fx/wind.worklet.js',import.meta.url),'utf8')
  let Processor
  const context={
    sampleRate:48000,
    AudioWorkletProcessor:class{
      constructor(){this.port={onmessage:null,postMessage(){}}}
    },
    registerProcessor(name,ctor){
      assert.equal(name,'dz-fx-wind')
      Processor=ctor
    }
  }
  runInNewContext(worklet,context)
  const node=new Processor()
  const silent=new Float32Array(128)
  node.port.onmessage({data:{gain:0}})
  node.process([],[[silent]])
  assert.ok(silent.every(sample=>sample===0))
  const windy=new Float32Array(128)
  node.port.onmessage({data:{gain:0.8}})
  for(let i=0;i<8;i++)node.process([],[[windy]])
  assert.ok(windy.some(sample=>Math.abs(sample)>0.001))
})

test('FX audio tolerates a missing context and never schedules a sonic boom on Mach peak',async()=>{
  const audio=createFxAudio({context:null,effects:null,voice:null,muted:false})
  audio.update(1/24,sampleMockState(42,1),[])
  audio.onEvent('mach-peak',{mach:1.25,time:42})
  audio.onEvent('voice',{active:true,lineId:'mach',text:'Mach 1.25'})
  audio.onEvent('chute',{state:'open',time:78})
  assert.equal(audio.boomCount(),0)
  audio.dispose()
})

test('Flybys stay silent in thin air, grow nearer the listener, and a late context can start',async()=>{
  assert.equal(flybyGain({distance:200,density:0.004,type:'airliner'}),0)
  const near=flybyGain({distance:180,density:0.7,type:'fighter'})
  const far=flybyGain({distance:1200,density:0.7,type:'fighter'})
  assert.ok(near>far)
  assert.ok(near>0)
  const bag={context:null,effects:null,voice:null,muted:false}
  const audio=createFxAudio(bag)
  await audio.start()
  audio.update(1/24,sampleMockState(20,1),[])
  bag.context=null
  audio.onEvent('audio-ready',{audio:bag})
  assert.equal(audio.boomCount(),0)
  audio.dispose()
})
