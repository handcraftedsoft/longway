import test from 'node:test'
import assert from 'node:assert/strict'
import {createDropZoneSimulation,SIM_DT} from '../src/dropzone/core/simulation.js'
import {parseDropZoneParams,wantsDropZone,dropZoneShareQuery,parseChallenge,challengeSeed} from '../src/dropzone/core/params.js'
import {telemetryAt,sampleTimeline,TIMELINE,JUMP_ALTITUDE} from '../src/dropzone/core/physics.js'
import {machNumber,atmosphereAt} from '../src/dropzone/core/atmosphere-model.js'
import {parkingPose,destinationById,DROPZONE_DESTINATIONS} from '../src/dropzone/core/destinations.js'
import {sunMoonAt,dateTimeFor,horizonVector} from '../src/dropzone/core/astronomy.js'
import {patchAtmosphereSource,patchGeospatialSource} from '../tools/patch-takram-r188.mjs'
import {placeDriveAtLot,swapDrivingCar,worldRenderPosition} from '../src/dropzone/core/handoff.js'
import {wantsIntro} from '../src/intro/timeline.js'
import {openingModels,coachTextures} from '../src/assets.js'
import {originAt} from '../src/route.js'

function runUntil(sim,predicate,limit=140){
  sim.markReady('capsule')
  const start=sim.getState().time
  while(sim.getState().time-start<limit&&!predicate(sim.getState()))sim.step(SIM_DT)
  return sim.getState()
}

test('Drop Zone URL parsing validates share links and ignores malformed values',()=>{
  const params=new URLSearchParams('chapter=dropzone&quality=high&dzSpot=lakes&dzCar=spyder&dzTime=sunset&dzWeather=rain&dzChallenge=2026-12-31&dzSeek=12.5')
  assert.equal(wantsDropZone(params),true)
  const parsed=parseDropZoneParams(params)
  assert.equal(parsed.destination,'lakes')
  assert.equal(parsed.car,'spyder')
  assert.equal(parsed.timeOfDay,'sunset')
  assert.equal(parsed.weather,'rain')
  assert.equal(parsed.challenge,'2026-12-31')
  assert.equal(parsed.seek,12.5)
  const bad=parseDropZoneParams(new URLSearchParams('chapter=dropzone&dzSpot=mars&dzCar=porsche&dzTime=noon&dzWeather=hail&dzChallenge=2026-13-40'))
  assert.equal(bad.destination,null)
  assert.equal(bad.car,null)
  assert.equal(bad.timeOfDay,'day')
  assert.equal(bad.weather,'clear')
  assert.equal(bad.challenge,null)
  assert.equal(parseChallenge('2026-02-31'),null)
  assert.equal(wantsIntro(new URLSearchParams('chapter=dropzone')),false)
  assert.match(dropZoneShareQuery({destination:'nz',car:'targa',timeOfDay:'day',weather:'clear'}),/dzSpot=nz/)
  assert.equal(challengeSeed('2026-12-31'),challengeSeed('2026-12-31'))
})

test('Compressed Stratos telemetry stays monotonic and peaks near Mach 1.25',()=>{
  let previous=JUMP_ALTITUDE+1
  let peak=0
  for(let t=0;t<=114;t+=0.5){
    const sample=sampleTimeline(t)
    assert.ok(sample.altitude<=previous+1e-6)
    previous=sample.altitude
    peak=Math.max(peak,telemetryAt(t).mach)
  }
  const atPeak=telemetryAt(TIMELINE.mach)
  assert.ok(atPeak.mach>1.2&&atPeak.mach<1.3)
  assert.ok(peak>=1.24)
  assert.ok(machNumber(atPeak.speed,atPeak.altitude)>1.2)
  assert.ok(atmosphereAt(27833).sound>280)
})

test('Chapter waits for a destination, then opens the hatch and steps off',()=>{
  const sim=createDropZoneSimulation()
  sim.markReady('capsule')
  assert.equal(sim.getState().phase,'capsule')
  for(let i=0;i<48;i++)sim.step(SIM_DT)
  assert.equal(sim.getState().phase,'capsule')
  assert.equal(sim.input({type:'select-destination',destination:'dolomites'}),true)
  assert.equal(sim.getState().phase,'hatch')
  assert.equal(sim.getState().destination,'dolomites')
  const after=runUntil(sim,state=>state.phase==='freefall')
  assert.equal(after.phase,'freefall')
  assert.ok(after.altitude>30000)
  assert.deepEqual(after.playerPosition.slice(0,1),[0])
})

test('Steering changes the freefall path and a flat spin recovers automatically',()=>{
  const sim=createDropZoneSimulation({destination:'nz'})
  sim.markReady('capsule')
  runUntil(sim,state=>state.phase==='freefall')
  const before=sim.getState().playerPosition[0]
  sim.input({type:'steer',x:1,y:0})
  for(let i=0;i<24;i++)sim.step(SIM_DT)
  assert.ok(sim.getState().playerPosition[0]>before)
  const events=[]
  sim.bus.on('spin-start',()=>events.push('start'))
  sim.bus.on('spin-end',()=>events.push('end'))
  sim.bus.on('mach-peak',payload=>events.push(payload.mach))
  runUntil(sim,state=>state.spin.active||state.time>TIMELINE.spin+1)
  assert.equal(sim.getState().spin.active,true)
  assert.match(sim.getState().spin.recoveryHint,/Steer/)
  sim.input({type:'steer',x:-1,y:0})
  runUntil(sim,state=>!state.spin.active&&state.time>TIMELINE.spin)
  assert.ok(events.includes('start'))
  assert.ok(events.includes('end'))
  runUntil(sim,state=>state.mach>=1.24||state.time>TIMELINE.mach+1)
  assert.ok(events.includes(1.25))
})

test('Clouds hold until the world is ready, then the chute opens automatically',()=>{
  const sim=createDropZoneSimulation({destination:'lakes'})
  sim.markReady('capsule')
  sim.setWorldReady(false)
  runUntil(sim,state=>state.phase==='clouds')
  assert.equal(sim.getState().phase,'clouds')
  for(let i=0;i<48;i++)sim.step(SIM_DT)
  assert.equal(sim.getState().phase,'clouds')
  assert.equal(sim.getState().sceneMode,'planet')
  sim.setWorldReady(true)
  const canopy=runUntil(sim,state=>state.phase==='canopy')
  assert.equal(canopy.sceneMode,'terrain')
  assert.equal(canopy.cloud.passed,true)
  const opened=runUntil(sim,state=>state.chute.state==='open'||state.chute.state==='landed')
  assert.ok(['deploying','open','landed'].includes(opened.chute.state)||opened.chute.state==='open')
  const landed=runUntil(sim,state=>state.phase==='cutaway'||state.phase==='handoff'||state.phase==='driving',50)
  assert.ok(['cutaway','handoff','driving'].includes(landed.phase))
  assert.ok(landed.chosenCar==='targa'||landed.chosenCar==='spyder')
})

test('Canopy steering can choose either car and both parking lots exist',()=>{
  for(const id of Object.keys(DROPZONE_DESTINATIONS)){
    const pose=parkingPose(id)
    assert.ok(pose.cars.targa)
    assert.ok(pose.cars.spyder)
    assert.notEqual(pose.cars.targa.x,pose.cars.spyder.x)
    assert.equal(destinationById(id).id,id)
  }
  const sim=createDropZoneSimulation({destination:'nz',car:'spyder'})
  sim.markReady('capsule')
  sim.setWorldReady(true)
  runUntil(sim,state=>state.phase==='canopy')
  const spyder=sim.getState().carRings.find(ring=>ring.car==='spyder')
  assert.ok(spyder)
  // Steer toward the spyder ring in local/world X.
  for(let i=0;i<90;i++){
    const state=sim.getState()
    const dx=spyder.position[0]-state.playerPosition[0]
    sim.input({type:'steer',x:Math.max(-1,Math.min(1,dx/8)),y:0})
    sim.step(SIM_DT)
    if(state.phase!=='canopy')break
  }
  const landed=runUntil(sim,state=>state.chosenCar,40)
  assert.equal(landed.chosenCar,'spyder')
})

test('World-stream failure enters the error phase and retry is a discrete event',()=>{
  const sim=createDropZoneSimulation({destination:'nz'})
  sim.markReady('capsule')
  const events=[]
  sim.bus.on('retry',()=>events.push('retry'))
  sim.bus.on('replay',()=>events.push('replay'))
  sim.fail('terrain worker stopped')
  assert.equal(sim.getState().phase,'error')
  assert.equal(sim.getState().loading.error,'terrain worker stopped')
  sim.step(SIM_DT)
  assert.equal(sim.getState().phase,'error')
  assert.equal(sim.input({type:'retry'}),true)
  assert.equal(sim.input({type:'replay'}),true)
  assert.deepEqual(events,['retry','replay'])
})

test('Seek advances chapter time even while the chapter is paused',async()=>{
  const {spawnSync}=await import('node:child_process')
  const result=spawnSync(process.execPath,['--input-type=module','-e',`
    import {createDropZoneSimulation,SIM_DT} from ${JSON.stringify(new URL('../src/dropzone/core/simulation.js', import.meta.url).href)}
    const sim=createDropZoneSimulation({destination:'nz',worldReady:true})
    sim.markReady('capsule')
    sim.input({type:'pause',paused:true})
    const state=sim.seek(12)
    if(!(state.time>=12-SIM_DT)||state.paused!==true||state.phase!=='freefall'){
      console.error(JSON.stringify({time:state.time,paused:state.paused,phase:state.phase}))
      process.exit(2)
    }
  `],{timeout:2000,encoding:'utf8'})
  assert.equal(result.status,0,result.stderr||result.stdout||`seek hung or failed: ${result.error||result.signal}`)
})

test('Pause freezes chapter time until the player resumes',()=>{
  const sim=createDropZoneSimulation({destination:'nz'})
  sim.markReady('capsule')
  runUntil(sim,state=>state.phase==='freefall')
  const before=sim.getState().time
  sim.input({type:'pause',paused:true})
  for(let i=0;i<12;i++)sim.step(SIM_DT)
  assert.equal(sim.getState().time,before)
  assert.equal(sim.getState().paused,true)
  sim.input({type:'pause',paused:false})
  sim.step(SIM_DT)
  assert.ok(sim.getState().time>before)
})

test('Astronomy returns unit sun and moon directions for each destination',()=>{
  for(const id of ['nz','lakes','dolomites']){
    const date=dateTimeFor(id,'day')
    const sky=sunMoonAt(date,id,38969)
    const sunLen=Math.hypot(...sky.sun)
    const moonLen=Math.hypot(...sky.moon)
    assert.ok(Math.abs(sunLen-1)<1e-6)
    assert.ok(Math.abs(moonLen-1)<1e-6)
    assert.ok(sky.sunAltitude>10)
  }
  const zenith=horizonVector(0,90)
  assert.ok(Math.abs(zenith[0])<1e-12)
  assert.ok(Math.abs(zenith[1]-1)<1e-12)
  assert.ok(Math.abs(zenith[2])<1e-12)
})

test('Takram r188 patch rewrites struct layout reads and geospatial FnLayout',()=>{
  const atmosphere=patchAtmosphereSource('const n = DensityProfile.layout.name')
  assert.equal(atmosphere,'const n = (DensityProfile.name??DensityProfile.layout?.name)')
  const geospatial=`function Je(s) {
  if (typeof s == "string")
    return s;
  if ("layout" in s && s.layout instanceof Os) {
    if (s.layout.name == null)
      throw new Error("Struct name is required.");
    return s.layout.name;
  }
  throw new Error(\`Unsupported layout type: \${s}\`);
}`
  const patched=patchGeospatialSource(geospatial)
  assert.match(patched,/Drop Zone r188 struct layout/)
  assert.match(patched,/nodeType === "struct"/)
})

test('Takram WebGPU atmosphere imports on Three r188 after the compatibility patch',async()=>{
  const atmosphere=await import('@takram/three-atmosphere/webgpu')
  assert.equal(typeof atmosphere.AtmosphereContext,'function')
  assert.equal(typeof atmosphere.skyBackground,'function')
})

test('Car handoff helpers park in neutral and can adopt either body',async()=>{
  const drive={
    state:{gear:1,shiftFrom:1,shiftTo:1,clutch:1,open:false,parked:false,speed:4,longitudinal:4,chassis:null,color:2},
    seek(s){this.state.s=s},
    parkHere(){this.state.parked=true},
    ignite(){this.state.gear=1}
  }
  const pose=placeDriveAtLot(drive,'nz')
  assert.equal(drive.state.gear,0)
  assert.equal(drive.state.open,true)
  assert.equal(drive.state.color,0)
  assert.equal(drive.state.s,pose.station)
  const world={auto:{bags:{}},adopted:null,async adoptVehicle(id){this.adopted=id;this.auto=id==='spyder'?{bags:null}:{bags:{}}}}
  await swapDrivingCar({world,car:'spyder',loading:{}})
  assert.equal(world.adopted,'spyder')
  await swapDrivingCar({world,car:'targa',loading:{}})
  assert.equal(world.adopted,'targa')
  const render=worldRenderPosition([10,20,-140],140)
  assert.equal(render[0],10)
  assert.equal(render[1],20)
  const lakes=parkingPose('lakes')
  const lot=worldRenderPosition([lakes.lot.x,lakes.lot.y,lakes.lot.z],lakes.station)
  assert.equal(lot[2],originAt(lakes.station)+lakes.lot.z)
  const spyder=worldRenderPosition([lakes.cars.spyder.x,lakes.cars.spyder.y,lakes.cars.spyder.z],lakes.station)
  assert.equal(spyder[2],originAt(lakes.station)+lakes.cars.spyder.z)
})

test('Drop Zone loads both car bodies without changing the normal garage lists',()=>{
  assert.ok(openingModels(false).includes('targa'))
  assert.ok(!openingModels(false).includes('valdora'))
  assert.ok(openingModels(true,true).includes('targa'))
  assert.ok(openingModels(true,true).includes('valdora'))
  assert.deepEqual(coachTextures(false,true),['valdora-walnut','valdora-saddle'])
})
