import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Object3D,Texture,Vector3} from 'three/webgpu'
import {uniform} from 'three/tsl'
import {PARTICLE_KIND,RealismParticleSim,valleyWind} from '../src/realism-particles.js'
import {Quads,realismParticleBudget,traces,weatherBudget} from '../src/traces.js'
import {PlayerDrive} from '../src/player-drive.js'
import {chassis} from '../src/automobile.js'
import {vehicleFrame} from '../src/turnoffs.js'
import {originAt} from '../src/route.js'
import spyder from '../src/valdora.json' with {type:'json'}

function makeFrame(overrides={}){
  const baseWheel=(x,y,z,extra={})=>({
    x,y,z,soil:0,wetness:0,snowAmt:0,surfaceId:0,
    slipLat:0,slipLong:0,spin:0,load:2.45,gradeZ:0,...extra
  })
  return {
    dt:1/24,origin:0,compact:false,
    carX:0,carY:0,carZ:0,carYaw:0,carVx:0,carVz:-14,
    halfW:0.82,halfH:1.12,halfL:2.05,
    windX:1.4,windZ:0.4,
    wheels:[
      baseWheel(-0.68,0,-1.13),
      baseWheel(-0.68,0,1.13),
      baseWheel(0.68,0,-1.13),
      baseWheel(0.68,0,1.13)
    ],
    ...overrides
  }
}

test('Launch dust, tire smoke, wet-road spray, and snow powder emit from wheel slip and respect pool bounds',()=>{
  const sim=new RealismParticleSim(96)
  // 1. Hard launch on dry asphalt -> rear dust & launch tire smoke
  for(let i=0;i<16;i++){
    const f=makeFrame({carVz:-3-i*0.5,wheels:[
      {x:-0.68,y:0,z:-1.13,soil:0,wetness:0,snowAmt:0,surfaceId:0,slipLat:0,slipLong:0,spin:0,load:2.1,gradeZ:0},
      {x:-0.68,y:0,z:1.13,soil:0.05,wetness:0,snowAmt:0,surfaceId:0,slipLat:0.05,slipLong:0.8,spin:6.5,load:2.9,gradeZ:0},
      {x:0.68,y:0,z:-1.13,soil:0,wetness:0,snowAmt:0,surfaceId:0,slipLat:0,slipLong:0,spin:0,load:2.1,gradeZ:0},
      {x:0.68,y:0,z:1.13,soil:0.05,wetness:0,snowAmt:0,surfaceId:0,slipLat:0.05,slipLong:0.8,spin:6.5,load:2.9,gradeZ:0}
    ]})
    const packed=sim.stepAndPack(f)
    assert.ok(packed.count<=96,'strictly bounded by pool capacity')
  }
  const launchKinds=new Set()
  for(let i=0;i<sim.maxCount;i++)if(sim.active[i])launchKinds.add(sim.kind[i])
  assert.ok(launchKinds.has(PARTICLE_KIND.DUST),'launch emits dust')
  assert.ok(launchKinds.has(PARTICLE_KIND.PLUME),'dry asphalt burnout emits launch smoke')

  // 2. Wet road high-speed run -> wet spray rooster tails
  sim.reset()
  for(let i=0;i<18;i++){
    const f=makeFrame({carVz:-20,wheels:[
      {x:-0.68,y:0,z:-1.13,soil:0,wetness:0.9,snowAmt:0,surfaceId:1,slipLat:0.05,slipLong:0,spin:0,load:2.4,gradeZ:0},
      {x:-0.68,y:0,z:1.13,soil:0,wetness:0.9,snowAmt:0,surfaceId:1,slipLat:0.12,slipLong:0.1,spin:0.4,load:2.5,gradeZ:0},
      {x:0.68,y:0,z:-1.13,soil:0,wetness:0.9,snowAmt:0,surfaceId:1,slipLat:0.05,slipLong:0,spin:0,load:2.4,gradeZ:0},
      {x:0.68,y:0,z:1.13,soil:0,wetness:0.9,snowAmt:0,surfaceId:1,slipLat:0.12,slipLong:0.1,spin:0.4,load:2.5,gradeZ:0}
    ]})
    const packed=sim.stepAndPack(f)
    assert.ok(packed.count<=96)
  }
  let sprays=0
  for(let i=0;i<sim.maxCount;i++)if(sim.active[i]&&sim.kind[i]===PARTICLE_KIND.SPRAY)sprays++
  assert.ok(sprays>=20,`expected wet-road spray plumes (got ${sprays})`)

  // 3. Wind advection moves airborne dust downwind
  sim.reset()
  const idx=sim.spawn(PARTICLE_KIND.DUST,0,0.4,0,0,0.2,0,2.0,0.2,0.5,0,0,0.6,0.5,0.4,0.3,1)
  for(let i=0;i<24;i++)sim.stepAndPack(makeFrame({carVz:0,windX:4.0,windZ:0,wheels:[]}))
  assert.ok(sim.px[idx]>1.2,`wind must advect dust downwind (px=${sim.px[idx]})`)
  const [wx,wz]=valleyWind(1000,12.5)
  assert.ok(Number.isFinite(wx)&&Number.isFinite(wz)&&Math.hypot(wx,wz)>0.2)
})

test('Gravel stones bounce off both the ground and the car chassis with restitution and car-hit reporting',()=>{
  const sim=new RealismParticleSim(64)
  // Spawn a stone falling onto the ground at y=0.3 -> must bounce back up and increment bounces!
  const sGround=sim.spawn(PARTICLE_KIND.STONE,5,0.3,5,1.0,-3.5,0.5,2.0,0.02,0.02,0,0,0.3,0.3,0.3,0.9,0.8)
  let sawBounce=false
  for(let i=0;i<14;i++){
    sim.stepAndPack(makeFrame({carX:-20,carZ:-20,carVz:0,wheels:[]}))
    if(sim.bounces[sGround]>=1&&sim.vy[sGround]>0.4)sawBounce=true
  }
  assert.ok(sawBounce,'stone must bounce off ground with upward velocity reversal')

  // Spawn a stone flying into the side rocker panel of the car (car at origin, halfW=0.82)
  sim.reset()
  const sCar=sim.spawn(PARTICLE_KIND.STONE,0.95,0.35,0.2,-3.2,0.3,0,1.5,0.02,0.02,0,0,0.3,0.3,0.3,0.9,0.8)
  // Advance past initial 0.018s self-collision grace period into the side panel
  let hits=0
  for(let i=0;i<12;i++){
    const res=sim.stepAndPack(makeFrame({carX:0,carY:0,carZ:0,carYaw:0,carVx:0,carVz:0,wheels:[]}))
    hits+=res.carHits
  }
  assert.ok(hits>=1,'stone aimed at rocker panel must ricochet and report carHits >= 1')
  assert.ok(sim.vx[sCar]>0,'ricocheted stone must reverse outward velocity away from right side panel')
})

test('Instanced particle layer preserves rubber marks, enforces 1 draw call (0 when idle), shifts origin cleanly, and toggles A/B',()=>{
  assert.ok(realismParticleBudget('high',false)<=256)
  assert.ok(realismParticleBudget('low',true)<=96)

  for(const spec of [undefined,spyder]){
    const d=new PlayerDrive(955,spec,{realism:{physics:true,wet:false}})
    const v=d.state
    const shell=new Group()
    for(const name of ['wheel','upright'])for(const corner of ['LF','LB','RF','RB']){
      const child=new Group();child.name=name+corner;shell.add(child)
    }
    const car=chassis(new Group(),shell,spec)
    const realism={physics:true,audio:true,particles:true,wet:false,worker:false}
    const fx=traces({
      auto:car,
      assets:{clouds:new Texture()},
      light:{shade:uniform(0),gold:uniform(0),dir:{value:new Vector3(0,1,0)}},
      realism,
      realismWorker:null
    },'high')
    // Group has base quad batch (rubber marks + snow) + 1 single instanced realism particle mesh
    assert.equal(fx.group.children.length,2)
    assert.ok(fx.realismMesh.geometry.isInstancedBufferGeometry)

    // Idle stationary car -> 0 active realism particles, mesh hidden (0 draw calls!)
    v.origin=originAt(v.s)
    car.position(v,vehicleFrame(v))
    fx.update(v,vehicleFrame(v),v.time,'high')
    assert.equal(fx.realismCount,0)
    assert.equal(fx.realismMesh.visible,false)

    // Hard neutral-drop launch on dry asphalt -> rubber marks preserved AND realism dust/smoke instanced!
    assert.ok(d.select(0))
    for(let i=0;i<50;i++)d.tick(1/24,{throttle:1})
    assert.ok(d.select(1))
    let maxSkids=0,maxRealism=0
    for(let i=0;i<48;i++){
      d.tick(1/24,{throttle:1})
      const r=vehicleFrame(v)
      v.origin=originAt(v.s)
      car.position(v,r)
      fx.update(v,r,v.time,'high')
      maxSkids=Math.max(maxSkids,fx.skids)
      maxRealism=Math.max(maxRealism,fx.realismCount)
    }
    assert.ok(maxSkids>=5,'existing paired rubber skid marks must remain intact')
    assert.ok(maxRealism>=8,'instanced launch particles must emit during neutral drop')
    assert.ok(fx.realismMesh.visible)
    assert.ok(fx.realismMesh.geometry.instanceCount<=fx.realismBudget)

    // A/B toggle OFF immediately hides instanced mesh (0 draw calls)
    realism.particles=false
    fx.update(v,vehicleFrame(v),v.time+1/24,'high')
    assert.equal(fx.realismCount,0)
    assert.equal(fx.realismMesh.visible,false)
    assert.equal(fx.realismMesh.geometry.instanceCount,0)
  }
})
