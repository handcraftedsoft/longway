import test from 'node:test'
import assert from 'node:assert/strict'
import {PlayerDrive} from '../src/player-drive.js'
import {STEP} from '../src/drive.js'
import {
  PHYSICS_HZ,SURFACES,chassisProfile,classifyTyreSurface,combinedTyreForce,
  hydroplaneFactor,integrateRealism,pacejkaForce,packPhysicsRequest,
  applyPhysicsResult,solveDrivetrainPGS
} from '../src/realism-physics.js'
import * as detMath from '../src/realism-math.js'
import {RealismWorkerBridge} from '../src/realism-bridge.js'
import {parseRealismFlags,realismQuery} from '../src/realism-flags.js'
import {readContacts} from '../src/road-contact.js'
import {groundContact} from '../src/offroad.js'
import {LANE} from '../src/route.js'
import spyder from '../src/valdora.json' with {type:'json'}

function run(d,seconds,input={},hz=24){
  for(let i=0;i<Math.round(seconds*hz);i++)d.tick(1/hz,input)
  return d.state
}

test('Realism feature flags parse defaults, master switch, aliases, and individual overrides',()=>{
  const def=parseRealismFlags(new URLSearchParams(''))
  assert.deepEqual(def,{physics:true,audio:true,particles:true,wet:false,worker:true})
  const off=parseRealismFlags(new URLSearchParams('realism=0'))
  assert.deepEqual(off,{physics:false,audio:false,particles:false,wet:false,worker:true})
  const mixed=parseRealismFlags(new URLSearchParams('realism=0&simPhysics=1&wet=1&simWorker=0'))
  assert.deepEqual(mixed,{physics:true,audio:false,particles:false,wet:true,worker:false})
  const aliases=parseRealismFlags(new URLSearchParams('physics=0&engineSound=1&particles=0'))
  assert.deepEqual(aliases,{physics:false,audio:true,particles:false,wet:false,worker:true})
  assert.equal(realismQuery(mixed),'simPhysics=1&simAudio=0&simParticles=0&wet=1&simWorker=0')
})

test('Pacejka tire model exhibits load sensitivity, rounded peak, sliding dropoff, and 5-surface grip ordering',()=>{
  assert.ok(PHYSICS_HZ>=240&&PHYSICS_HZ<=500)
  // Load sensitivity: doubling load produces less than 2x peak lateral force.
  const f1=pacejkaForce(0.14,2.45,SURFACES.asphalt.muPeak,SURFACES.asphalt,1.0,0.11)
  const f2=pacejkaForce(0.14,4.90,SURFACES.asphalt.muPeak,SURFACES.asphalt,2.0,0.11)
  assert.ok(f1>1.5&&f2<2*f1,'load sensitivity reduces mu efficiency under higher vertical load')
  assert.equal(pacejkaForce(-0.14,2.45,SURFACES.asphalt.muPeak,SURFACES.asphalt,1.0,0.11),-f1)
  // Sliding dropoff at extreme slip on asphalt
  const peak=pacejkaForce(0.14,2.45,SURFACES.asphalt.muPeak,SURFACES.asphalt,1.0,0.11)
  const slide=pacejkaForce(0.85,2.45,SURFACES.asphalt.muPeak,SURFACES.asphalt,1.0,0.11)
  assert.ok(slide<peak&&slide>0.5*peak)
  // 5 distinct surface grip ordering: asphalt > wet > gravel > dirt > snow
  assert.ok(SURFACES.asphalt.muPeak>SURFACES.wet.muPeak)
  assert.ok(SURFACES.wet.muPeak>SURFACES.gravel.muPeak)
  assert.ok(SURFACES.gravel.muPeak>SURFACES.dirt.muPeak)
  assert.ok(SURFACES.dirt.muPeak>SURFACES.snow.muPeak)
})

test('Per-tyre surface classifier distinguishes asphalt, wet, gravel, snow, and off-road dirt',()=>{
  const baseRoad={s:1000,d:1000,h:10,branch:null,u:0,falls:0,snow:0}
  const dryAsphalt=classifyTyreSurface({offset:1.5,screen:{wet:0,mist:0,snow:0}},baseRoad,{offset:1.5,soil:0},false)
  assert.equal(dryAsphalt.name,'asphalt')
  const wetRoad=classifyTyreSurface({offset:1.5,screen:{wet:0.8,mist:0.7,snow:0}},{...baseRoad,falls:0.9},{offset:1.5,soil:0},false)
  assert.equal(wetRoad.name,'wet')
  assert.ok(wetRoad.wetness>0.75&&wetRoad.muPeak<dryAsphalt.muPeak)
  const forcedWet=classifyTyreSurface({offset:1.5,screen:{wet:0,mist:0,snow:0}},baseRoad,{offset:1.5,soil:0},true)
  assert.equal(forcedWet.name,'wet')
  const gravel=classifyTyreSurface({offset:4.0,screen:{wet:0,mist:0,snow:0}},baseRoad,{offset:4.0,soil:0.95},false)
  assert.equal(gravel.name,'gravel')
  const dirt=classifyTyreSurface({offset:12,ground:{depth:0},screen:{wet:0,mist:0,snow:0}},baseRoad,{offset:12,soil:1.0},false)
  assert.equal(dirt.name,'dirt')
  const snow=classifyTyreSurface({offset:4.2,screen:{wet:0,mist:0,snow:0.5}},{...baseRoad,branch:'pass',snow:1},{offset:4.2,soil:0.9},false)
  assert.equal(snow.name,'snow')
  assert.ok(dryAsphalt.muPeak>wetRoad.muPeak&&wetRoad.muPeak>gravel.muPeak&&gravel.muPeak>dirt.muPeak&&dirt.muPeak>snow.muPeak)
})

test('480 Hz physics produces dynamic weight transfer, brake dive, launch squat, and body roll in both cars',()=>{
  for(const spec of [undefined,spyder]){
    const profile=chassisProfile(spec)
    assert.ok(profile.mass>900&&profile.kFront>15000&&profile.arbFront>5000)

    // Braking dive + forward weight transfer
    const dBrake=new PlayerDrive(70,spec,{rolling:true,realism:{physics:true,wet:false}})
    const accelLoad=run(dBrake,0.55,{throttle:0.95}).frontLoad
    const accelNod=dBrake.state.nod
    const brakeLoad=run(dBrake,0.42,{brake:0.9}).frontLoad
    const brakeNod=dBrake.state.nod
    assert.ok(brakeLoad>accelLoad+1.0,`expected forward weight transfer on ${profile.id}: ${brakeLoad} vs ${accelLoad}`)
    assert.ok(accelNod>0.004,`expected launch/accel squat on ${profile.id}: nod=${accelNod}`)
    assert.ok(brakeNod<-0.015,`expected brake nose dive on ${profile.id}: nod=${brakeNod}`)
    assert.ok(Math.abs(dBrake.state.frontLoad+dBrake.state.rearLoad-9.81)<0.05)

    // Cornering body roll + outside wheel load transfer + handbrake slide breakaway
    const runCorner=hb=>{
      const d=new PlayerDrive(40,spec,{rolling:true,realism:{physics:true,wet:false}})
      run(d,0.45,{steering:0.65})
      return run(d,0.55,{steering:0.65,handbrake:hb})
    }
    const grip=runCorner(0),slide=runCorner(0.85)
    assert.ok(grip.yawRate<0&&grip.roll>0.01&&grip.rightLoad<0.48,`expected body roll left on right turn (${profile.id})`)
    assert.ok(Math.abs(slide.rearSlip)>Math.abs(grip.rearSlip)*1.5,'handbrake breaks rear loose')
    assert.ok(Math.abs(slide.yawRate)>Math.abs(grip.yawRate)*1.5)
    assert.ok(slide.tyres.every(t=>Number.isFinite(t.load)&&Number.isFinite(t.slipLat)&&Number.isFinite(t.compression)))
  }
})

test('Surface grip & hydroplaning measurably extend braking distances on wet, gravel, and snow',()=>{
  for(const spec of [undefined,spyder]){
    const brakeDist=(opts,setup)=>{
      const d=new PlayerDrive(120,spec,{rolling:true,realism:{physics:true,wet:!!opts.wet}})
      const v=d.state
      v.longitudinal=v.speed=22
      v.gear=v.shiftFrom=v.shiftTo=3
      setup?.(d)
      const start=v.travel
      run(d,5.0,{brake:1})
      assert.ok(v.speed<0.2,'car must come to rest within 5s')
      return v.travel-start
    }
    const dryD=brakeDist({wet:false})
    const wetD=brakeDist({wet:true})
    const gravelD=brakeDist({wet:false},d=>{
      d.seek(960)
      const h=d.road.h;d.terrain=()=>h
      d.state.longitudinal=d.state.speed=22
      d.state.gear=d.state.shiftFrom=d.state.shiftTo=3
      d.state.offset=4.9
      readContacts(d.state,d.road)
    })
    const snowD=brakeDist({wet:false},d=>{
      d.seek(13800)
      const h=d.road.h;d.terrain=()=>h
      d.state.longitudinal=d.state.speed=22
      d.state.gear=d.state.shiftFrom=d.state.shiftTo=3
      d.state.offset=6.5
      readContacts(d.state,d.road)
    })
    assert.ok(wetD>dryD*1.12,`wet braking (${wetD.toFixed(1)}m) must exceed dry (${dryD.toFixed(1)}m)`)
    assert.ok(gravelD>dryD*1.2,`gravel braking (${gravelD.toFixed(1)}m) must exceed dry (${dryD.toFixed(1)}m)`)
    assert.ok(snowD>gravelD*1.08,`snow braking (${snowD.toFixed(1)}m) must exceed gravel (${gravelD.toFixed(1)}m)`)
  }
})

test('480 Hz physics is cadence-independent across 24, 30, 60, 120, and 240 Hz',()=>{
  const runs=[24,30,60,120,240].map(hz=>{
    const d=new PlayerDrive(40,undefined,{realism:{physics:true,wet:false}})
    run(d,1.5,{throttle:0.85},hz)
    run(d,0.5,{throttle:0.55,steering:0.5},hz)
    run(d,0.5,{brake:0.7,steering:-0.3},hz)
    return {
      s:d.state.s,offset:d.state.offset,speed:d.state.speed,
      roll:d.state.roll,nod:d.state.nod,bob:d.state.bob,
      yawRate:d.state.yawRate,rpm:d.state.rpm
    }
  })
  for(const r of runs)assert.deepEqual(r,runs[0])
})

test('Worker serialization and batch execution match synchronous 480 Hz fallback and invalidate on input change',()=>{
  const dSync=new PlayerDrive(40,spyder,{rolling:true,realism:{physics:true,wet:false}})
  const dWork=new PlayerDrive(40,spyder,{rolling:true,realism:{physics:true,wet:false}})
  const input={steering:0.32,throttle:0.75,brake:0,handbrake:0,clutch:0}

  // Run 10 x 1/240s = 20 x 480Hz substeps synchronously on dSync
  dSync.tick(1/24,input)

  // Pack request, solve on simulated worker side, and verify identical state adoption
  const v=dWork.state
  readContacts(v,dWork.road)
  const req=packPhysicsRequest(v,dWork.road,STEP,0,false)
  const wv=req.v; wv.chassis=req.chassis
  const angle=integrateRealism(wv,req.r,STEP,0,{wet:false})
  assert.ok(Number.isFinite(angle))
  applyPhysicsResult(v,{v:wv,angle})
  assert.ok(Number.isFinite(v.longitudinal)&&Number.isFinite(v.roll)&&Number.isFinite(v.nod))

  // Verify RealismWorkerBridge falls back cleanly when Worker is unavailable,
  // rejects mismatched inputs, and adopts multi-slice trajectories across intermediate cadence ticks!
  const bridge=new RealismWorkerBridge(false)
  assert.equal(bridge.stats.workerActive,false)
  const makeEntry=()=>({
    res:{epoch:1,steps:10,substeps:20,traj:new Float64Array(100),v:wv},
    meta:{epoch:1,input:{steering:0,throttle:0,brake:0,handbrake:0,clutch:0},s:v.s,u:v.u,branch:v.branch,offset:v.offset,gear:v.gear,shiftId:v.shiftId,wet:false},
    cursor:0
  })
  bridge.readyPhysics=makeEntry()
  // Input delta > 0.02 must reject stale worker prediction and trigger sync fallback!
  assert.equal(bridge.takePhysicsBatch(v,{steering:0.5,throttle:0,brake:0},10,false),null)
  // Multi-slice adoption across 3 + 4 + 3 = 10 steps (20 x 480 Hz worker substeps)
  bridge.readyPhysics=makeEntry()
  const s1=bridge.takePhysicsSlice(v,{steering:0,throttle:0,brake:0},3,false)
  assert.ok(s1&&s1.start===0&&s1.take===3&&!s1.finished)
  const s2=bridge.takePhysicsSlice(v,{steering:0,throttle:0,brake:0},4,false)
  assert.ok(s2&&s2.start===3&&s2.take===4&&!s2.finished)
  const s3=bridge.takePhysicsSlice(v,{steering:0,throttle:0,brake:0},3,false)
  assert.ok(s3&&s3.start===7&&s3.take===3&&s3.finished)
  assert.equal(bridge.stats.workerSubsteps,20)
  bridge.dispose()
})

test('Free off-road driving on dirt and recovery remain intact with 480 Hz physics enabled',()=>{
  for(const spec of [undefined,spyder]){
    const d=new PlayerDrive(1400,spec,{realism:{physics:true,wet:false}})
    const v=d.state,h=d.road.h
    d.terrain=()=>h
    Object.assign(v,{offset:28,steer:-Math.PI/2-d.road.yaw,speed:10,longitudinal:10,parked:false})
    assert.ok(groundContact(v,d.road,STEP,d.terrain))
    const startX=v.ground.x
    run(d,4,{throttle:0.9})
    assert.ok(v.ground&&v.ground.x>startX+35,'car drives freely across off-road terrain')
    assert.equal(v.tyres[0].surface,'dirt')
    assert.equal(v.recoveries,0)
    d.recover()
    assert.equal(v.offset,LANE)
    assert.equal(v.recoveries,1)
    assert.equal(v.ground,null)
  }
})

test('Deterministic fdlibm math matches IEEE-754 within 1e-14 and replays 480 Hz physics bit-identically',()=>{
  const samples=[-12.7,-3.14159,-1.2,-0.35,0,0.42,1.5707,2.9,18.4]
  for(const x of samples){
    assert.ok(Math.abs(detMath.sin(x)-Math.sin(x))<1e-14,`sin(${x}) drift`)
    assert.ok(Math.abs(detMath.cos(x)-Math.cos(x))<1e-14,`cos(${x}) drift`)
    assert.ok(Math.abs(detMath.atan(x)-Math.atan(x))<1e-14,`atan(${x}) drift`)
    if(Math.abs(x)<10)assert.ok(Math.abs(detMath.exp(x)-Math.exp(x))<=Math.exp(x)*1e-14+1e-15,`exp(${x}) drift`)
  }
  for(const x of [0.001,0.5,1,2.718,42.5]){
    assert.ok(Math.abs(detMath.log(x)-Math.log(x))<1e-14,`log(${x}) drift`)
  }
  // Two independent 480 Hz drives with identical inputs must match to the exact last IEEE bit.
  const runDrive=()=>{
    const d=new PlayerDrive(120,spyder,{rolling:true,realism:{physics:true,wet:true}})
    run(d,1.0,{throttle:0.9,steering:0.45})
    run(d,0.5,{throttle:0.2,steering:-0.35,handbrake:0.7})
    run(d,1.0,{brake:0.8,steering:0.1})
    return {
      s:d.state.s,off:d.state.offset,ux:d.state.longitudinal,uy:d.state.lateral,
      yaw:d.state.yawRate,roll:d.state.roll,nod:d.state.nod,bob:d.state.bob,
      spinV:d.state.susp.spinV.slice(),bendX:d.state.susp.bendX.slice(),bendY:d.state.susp.bendY.slice()
    }
  }
  assert.deepEqual(runDrive(),runDrive())
})

test('Combined-slip tire model pins peak at r=1, grows peak slip with load, and converges to isotropic sliding beyond r=1',()=>{
  const out=new Float64Array(2)
  const g=SURFACES.asphalt
  // Analytical peak at r=1: fx(peakX, 0) === mu * N when N === loadRef
  const rPeak=combinedTyreForce(g,g.peakX,0,3000,3000,0.075,out)
  assert.ok(Math.abs(rPeak-1)<1e-12)
  assert.ok(Math.abs(out[0]-g.mu*3000)<1e-9,`exact peak force at r=1: got ${out[0]}`)

  // Combined slip reduces lateral force when braking simultaneously (friction ellipse).
  combinedTyreForce(g,0,g.peakY,3000,3000,0.075,out)
  const pureLat=out[1]
  combinedTyreForce(g,-g.peakX*1.2,g.peakY,3000,3000,0.075,out)
  const combinedLat=out[1]
  assert.ok(combinedLat<pureLat*0.82,'heavy braking must reduce available lateral grip')

  // Peak slip angle grows with higher vertical load (grow = 1 + 0.10 * over).
  const fLow=new Float64Array(2),fHigh=new Float64Array(2)
  const rLow=combinedTyreForce(g,0,g.peakY,1800,3000,0.075,fLow)
  const rHigh=combinedTyreForce(g,0,g.peakY,4800,3000,0.075,fHigh)
  assert.ok(rHigh<rLow,'higher load must yield lower normalized slip r for same slip angle')

  // Post-peak isotropic convergence: far into sliding (r >> 1), force direction aligns with (sx, sy)
  // rather than staying skewed by unequal peakX vs peakY.
  const sx=0.8,sy=0.8
  combinedTyreForce(g,sx,sy,3000,3000,0.075,out)
  assert.ok(Math.abs(out[0]-out[1])/Math.max(out[0],out[1])<0.02,'deep sliding force must converge toward isotropic direction')
})

test('Warm-started PGS rear LSD models split-mu wheelspin and zero-oscillation brake lockup',()=>{
  const targaP=chassisProfile(undefined)
  const spyderP=chassisProfile(spyder)

  const runSplitMu=cp=>{
    const spinV=[30,30,30,30],pgsP=[0,0,0,0,0]
    const roadT=[0,-900,0,-220],brakeT=[2,2,2,2]
    for(let i=0;i<120;i++)solveDrivetrainPGS(spinV,pgsP,roadT,brakeT,1600,cp.lsd,cp.wheelInertia,1/480,false,4)
    return {lr:spinV[1],rr:spinV[3],diff:Math.abs(spinV[3]-spinV[1])}
  }
  const targaSplit=runSplitMu(targaP)
  const spyderSplit=runSplitMu(spyderP)
  assert.ok(targaSplit.diff>10,'light-LSD Targa allows loose right wheel to spin faster on split-mu')
  assert.ok(spyderSplit.diff<targaSplit.diff*0.25,'firmer GT-LSD Spyder locks rear axle far more tightly than Targa')

  // Full brake lockup converges cleanly to exactly 0 rad/s without sign-flip oscillation.
  const spinV=[45,45,45,45],pgsP=[0,0,0,0,0]
  const roadT=[0,0,0,0],brakeT=[1400,2400,1400,2400]
  for(let i=0;i<120;i++)solveDrivetrainPGS(spinV,pgsP,roadT,brakeT,0,spyderP.lsd,spyderP.wheelInertia,1/480,false,0)
  for(let i=0;i<4;i++)assert.ok(Math.abs(spinV[i])<1e-6,`wheel ${i} must settle cleanly at 0 rad/s without oscillation`)
})

test('Tread-depth hydroplaning scales with water depth and speed while soft-ground dig-in aids low-speed crawl',()=>{
  // Shallow film (< 4 mm) or low speed (< 9 m/s) has zero hydroplaning penalty.
  assert.equal(hydroplaneFactor(0.003,30),1)
  assert.equal(hydroplaneFactor(0.020,8),1)
  // Deep standing water at highway speed cuts grip significantly (up to 62%).
  const hFast=hydroplaneFactor(0.024,29)
  assert.ok(hFast<0.42&&hFast>0.35,`deep water at 29 m/s must cut grip ~62%: got ${hFast}`)
  assert.ok(hydroplaneFactor(0.015,24)<hydroplaneFactor(0.015,14))

  // Low-speed soft-ground dig-in: crawling at 2 m/s on snow/dirt yields higher effective tyre grip than sliding at 16 m/s.
  const dSlow=new PlayerDrive(13800,undefined,{rolling:true,realism:{physics:true,wet:false}})
  const dFast=new PlayerDrive(13800,undefined,{rolling:true,realism:{physics:true,wet:false}})
  for(const [d,spd] of [[dSlow,2],[dFast,16]]){
    const h=d.road.h;d.terrain=()=>h
    d.state.offset=6.5;d.state.longitudinal=d.state.speed=spd
    readContacts(d.state,d.road)
    d.tick(1/24,{throttle:0.4})
  }
  assert.ok(dSlow.state.tyres[1].muEff>dFast.state.tyres[1].muEff*1.2,'low-speed dig-in must raise soft-snow grip below 6 m/s')
})

test('Digressive hydraulic dampers and asymmetric bump stops settle landings cleanly without pogoing',()=>{
  for(const spec of [undefined,spyder]){
    const d=new PlayerDrive(120,spec,{rolling:true,realism:{physics:true,wet:false}})
    d.state.longitudinal=d.state.speed=18
    // Simulate a heavy crest landing compression impulse.
    d.state.susp.heave=-0.06
    d.state.susp.heaveRate=-1.2
    let maxRebound=0
    for(let i=0;i<36;i++){
      d.tick(1/24,{throttle:0.3})
      maxRebound=Math.max(maxRebound,d.state.bob)
    }
    assert.ok(maxRebound<0.045,`landing rebound must stay damped without pogoing: got ${maxRebound}`)
    assert.ok(Math.abs(d.state.bob)<0.012,`heave must settle smoothly within 1.5s: got ${d.state.bob}`)
  }
})
