import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  createParticlePool,plumeRadius,machDiamondFade,chooseParticleBackend,softParticleAlpha,
  createComputeParticleKernelSource
} from '../src/dropzone/fx/particles.js'

test('Rocket plumes widen with altitude and Mach diamonds fade as pressure drops',()=>{
  const sea=plumeRadius(200,101325)
  const high=plumeRadius(32000,1100)
  assert.ok(high>sea*1.8,`plume ${high} vs ${sea}`)
  assert.ok(machDiamondFade(200,101325)>0.7)
  assert.ok(machDiamondFade(32000,1100)<0.15)
})

test('The particle pool spawns, integrates, recycles and resets deterministically',()=>{
  const pool=createParticlePool({capacity:64,seed:9})
  pool.burst('plume',[0,100,0],[0,-40,0],{count:12,altitude:30000,pressure:1200,life:1.2})
  pool.burst('contrail',[10,11000,0],[-80,0,0],{count:8,altitude:11000,pressure:22000,life:4})
  pool.burst('vapor',[0,8000,20],[0,0,-90],{count:6,altitude:8000,pressure:35000,life:0.8})
  pool.burst('smoke',[0,400,0],[1,2,0],{count:5,altitude:400,pressure:90000,life:2})
  pool.burst('dust',[2,380,1],[0,1,0],{count:4,altitude:380,pressure:95000,life:1.5})
  assert.equal(pool.liveCount(),35)
  const before=pool.snapshot()
  pool.step(1/24,{airDensity:0.4,wind:[4,0,0]})
  const mid=pool.snapshot()
  assert.notEqual(mid.positions[1],before.positions[1])
  pool.reset()
  pool.burst('plume',[0,100,0],[0,-40,0],{count:12,altitude:30000,pressure:1200,life:1.2})
  pool.burst('contrail',[10,11000,0],[-80,0,0],{count:8,altitude:11000,pressure:22000,life:4})
  pool.burst('vapor',[0,8000,20],[0,0,-90],{count:6,altitude:8000,pressure:35000,life:0.8})
  pool.burst('smoke',[0,400,0],[1,2,0],{count:5,altitude:400,pressure:90000,life:2})
  pool.burst('dust',[2,380,1],[0,1,0],{count:4,altitude:380,pressure:95000,life:1.5})
  pool.step(1/24,{airDensity:0.4,wind:[4,0,0]})
  assert.deepEqual([...pool.snapshot().positions],[...mid.positions])
  for(let i=0;i<180;i++)pool.step(1/24,{airDensity:0.4,wind:[0,0,0]})
  assert.equal(pool.liveCount(),0)
})

test('Soft particles fade at contact and the pool picks a WebGL2 CPU fallback without compute',()=>{
  assert.equal(softParticleAlpha(0.02,1),0)
  assert.ok(softParticleAlpha(4,1)>0.9)
  assert.equal(chooseParticleBackend({compute:true,webgpu:true}),'compute')
  assert.equal(chooseParticleBackend({compute:false,webgpu:false}),'cpu')
  assert.equal(chooseParticleBackend({compute:false,webgpu:true}),'cpu')
  const kernel=createComputeParticleKernelSource()
  assert.match(kernel,/@compute/)
  assert.match(kernel,/array<Particle>/)
})

test('High-altitude plumes spawn wider and longer-lived than sea-level exhaust',()=>{
  const high=createParticlePool({capacity:32,seed:3})
  const low=createParticlePool({capacity:32,seed:3})
  high.burst('plume',[0,34000,0],[0,-20,0],{count:8,altitude:34000,pressure:900,life:1.4,size:plumeRadius(34000,900)})
  low.burst('plume',[0,200,0],[0,-20,0],{count:8,altitude:200,pressure:101325,life:1.4,size:plumeRadius(200,101325)})
  const highSnap=high.snapshot()
  const lowSnap=low.snapshot()
  const avg=snap=>{
    let sum=0,n=0
    for(let i=0;i<snap.capacity;i++)if(snap.alive[i]){sum+=snap.size[i];n++}
    return sum/n
  }
  assert.ok(avg(highSnap)>avg(lowSnap)*1.4)
})
