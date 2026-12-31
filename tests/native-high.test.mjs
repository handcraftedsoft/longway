import test from 'node:test'
import assert from 'node:assert/strict'
import {take} from '../src/intro/take.js'
import {modern,fps} from '../src/intro/timeline.js'
import {pixels} from '../src/cadence.js'
import {waves} from '../src/waves.js'
import {desktopCadence} from '../tools/check-high-cadence.mjs'

test('The trace distinguishes native exposures from steady cadence between checkpoints',()=>{
  const samples=Array.from({length:480},(_,i)=>({
    width:1920,height:1080,scale:1,cube:512,quality:'high',t:1000*(i+.5)/24,gpu:23
  }))
  const trace={width:1920,height:1080,quality:'high',samples,duration:20000,acquired:480,
    seconds:[{dropped:0,w:1920}],overwrites:0}
  assert.equal(desktopCadence(trace).holds,true)
  for(const dim of [{width:1280},{width:1472},{height:720},{scale:.87},{cube:256},{quality:'medium'}]){
    const changed=samples.with(71,{...samples[71],...dim})
    const result=desktopCadence({...trace,samples:changed})
    assert.equal(result.native,479)
    assert.equal(result.holds,false)
  }
  for(const change of [{overwrites:1},{duration:21500},{seconds:[{dropped:1}]},
      {samples:samples.with(11,{...samples[11],t:samples[11].t+33})}]){
    const result=desktopCadence({...trace,...change})
    assert.equal(result.nativePct,100)
    assert.equal(result.holds,false)
  }
})

test('A slow lead-in keeps every Desktop High sample native and reports pressure to the view budget',async()=>{
  const size=()=>pixels(1920,1080,1,'high',false)
  const profile=size(),samples=[],costs=[]
  const world={auto:{dash:{}},light:{specular:{},shadows:{},aerial:{}}}
  const movie=take({world,profile,temporal:{stock:{grade:{}}},
    budget:{sample(ms){costs.push(ms)}},
    scale(q){profile.scale=q},
    async render(){
      samples.push(profile.width*profile.scale)
      return {ms:110,cpu:8,gpu:82}
    }
  },{size,nativeHigh:()=>true})
  await movie.roll(()=>false)
  for(let i=0;i<95;i++)await movie.paint(modern,1/fps,false)
  assert.equal(samples.length,100)
  assert.ok(samples.every(w=>w===1920))
  assert.ok(costs.length>=95&&costs.every(ms=>ms===82))
})

test('A frozen lake reuses the spectrum until simulated time moves, including backwards on seek',()=>{
  const usage=globalThis.GPUBufferUsage
  globalThis.GPUBufferUsage??={STORAGE:128,UNIFORM:64,COPY_DST:8}
  try{
    const phases=[],dispatches=[]
    const device={
      queue:{
        writeBuffer(buffer,offset,data){if(data.length===28)phases.push(data.slice())},
        submit(){}
      },
      createBuffer:options=>options,createShaderModule:options=>options,
      createComputePipeline:()=>({getBindGroupLayout(){}}),createBindGroup:options=>options,
      createCommandEncoder:()=>({finish(){},beginComputePass:()=>({
        setPipeline(){},setBindGroup(){},end(){},dispatchWorkgroups(x,y){dispatches.push([x,y])}
      })})
    }
    const renderer={initTexture(){},backend:{device,get:()=>({texture:{createView(){}}})}}
    const lake=waves(renderer)
    for(let i=0;i<16;i++)lake.update(0)
    lake.update(1/24)
    lake.update(1/24)
    lake.update(0)
    waves(renderer).update(0)
    assert.deepEqual(dispatches,Array(4).fill([48,48]))
    assert.equal(phases.length,4)
    assert.notDeepEqual(phases[1],phases[0])
    assert.deepEqual(phases[2],phases[0])
    assert.deepEqual(phases[3],phases[0])
  }finally{
    if(usage===undefined)delete globalThis.GPUBufferUsage
    else globalThis.GPUBufferUsage=usage
  }
})
