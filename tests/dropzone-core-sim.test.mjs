import test from 'node:test'
import assert from 'node:assert/strict'
import {createDropZoneSimulation,SIM_DT} from '../src/dropzone/core/simulation.js'
import {parseDropZoneParams,wantsDropZone,dropZoneShareQuery,parseChallenge,challengeSeed} from '../src/dropzone/core/params.js'
import {telemetryAt,sampleTimeline,TIMELINE,JUMP_ALTITUDE} from '../src/dropzone/core/physics.js'
import {machNumber,atmosphereAt} from '../src/dropzone/core/atmosphere-model.js'
import {parkingPose,destinationById,DROPZONE_DESTINATIONS} from '../src/dropzone/core/destinations.js'
import {frame} from '../src/route.js'
import {sunMoonAt,dateTimeFor,horizonVector} from '../src/dropzone/core/astronomy.js'
import {patchAtmosphereSource,patchGeospatialSource} from '../tools/patch-takram-r188.mjs'
import {placeDriveAtLot,swapDrivingCar,worldRenderPosition} from '../src/dropzone/core/handoff.js'
import {wantsIntro} from '../src/intro/timeline.js'
import {openingModels,coachTextures} from '../src/assets.js'
import {originAt} from '../src/route.js'
import {cameraRelativeSpherePositions,planetImpostor,earthTexturePoint,screenFacingQuaternion,EARTH_PATCHES,patchGeometry} from '../src/dropzone/core/globe.js'
import {configureChapterCamera,terrainFov,nadirInFrame,DRIVE_FOV,CANOPY_FOV} from '../src/dropzone/core/camera.js'
import {fallbackHint} from '../src/dropzone/core/overlay.js'
import {Quaternion,Vector3,PerspectiveCamera} from 'three/webgpu'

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

test('Capsule camera starts above the globe and faces the globe screen',()=>{
  const sim=createDropZoneSimulation()
  sim.markReady('capsule')
  const state=sim.getState()
  assert.equal(state.phase,'capsule')
  assert.ok(state.playerPosition[1]>38000)
  assert.ok(Math.abs(state.look[1])<0.35)
  assert.ok(state.look[1]>-0.05)
  assert.ok(Math.hypot(state.look[0],0)>0.05)
  assert.ok(state.altitude>38000)
})

test('Hatch looks out toward Earth and freefall looks down',()=>{
  const sim=createDropZoneSimulation()
  sim.markReady('capsule')
  sim.input({type:'select-destination',destination:'nz'})
  assert.equal(sim.getState().phase,'hatch')
  assert.ok(sim.getState().look[1]< -0.2)
  assert.ok(sim.getState().destination==='nz')
  assert.ok(Math.hypot(...sim.getState().sunDirection)>0.9)
  assert.ok(sim.getState().sunDirection[1]>0.2)
  const fall=runUntil(sim,state=>state.phase==='freefall')
  assert.equal(fall.phase,'freefall')
  assert.ok(fall.look[1]<-0.5)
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
  assert.ok(canopy.look[1]<-1)
  const opened=runUntil(sim,state=>state.chute.state==='open'||state.chute.state==='landed')
  assert.ok(['deploying','open','landed'].includes(opened.chute.state)||opened.chute.state==='open')
  const landed=runUntil(sim,state=>state.phase==='cutaway'||state.phase==='handoff'||state.phase==='driving',50)
  assert.ok(['cutaway','handoff','driving'].includes(landed.phase))
  assert.ok(landed.chosenCar==='targa'||landed.chosenCar==='spyder')
  if(landed.phase==='cutaway')assert.ok(landed.look[1]>-0.5)
})

test('Cloud deck stays dense through the globe-to-terrain swap',()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true})
  sim.markReady('capsule')
  const before=runUntil(sim,state=>state.phase==='clouds'&&state.time>=TIMELINE.cloudExit-.15)
  assert.equal(before.phase,'clouds')
  assert.ok(before.cloud.coverage>.85,'deck should still hide the planet at the swap')
  const canopy=runUntil(sim,state=>state.phase==='canopy')
  assert.equal(canopy.sceneMode,'terrain')
  assert.equal(canopy.cloud.passed,true)
})

test('Canopy steering can choose either car and both parking lots exist',()=>{
  for(const id of Object.keys(DROPZONE_DESTINATIONS)){
    const pose=parkingPose(id)
    assert.ok(pose.cars.targa)
    assert.ok(pose.cars.spyder)
    assert.notEqual(pose.cars.targa.x,pose.cars.spyder.x)
    assert.equal(destinationById(id).id,id)
    // A lot far below the road puts the rings in trees or on the lake slope.
    assert.ok(Math.abs(pose.lot.y-frame(pose.station).h)<4, id+' lot should stay beside the road')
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
    assert.ok(sky.moonAltitude>4, id+' day jump should keep the Moon above the horizon')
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

test('Earth impostor matches the planet angular size without planet-scale vertices',()=>{
  const pose=planetImpostor(38969,400,6371000)
  assert.ok(Math.abs(pose.distance/pose.scale-(6371000+38969)/6371000)<1e-6)
  assert.ok(pose.scale<500)
  assert.ok(pose.distance-pose.scale>1)
  const runtime=planetImpostor(38969)
  assert.equal(runtime.scale,8000)
  assert.ok(runtime.distance-runtime.scale>1)
  assert.ok(runtime.scale<6371000)
})

test('Earth texture point puts each destination under the capsule',()=>{
  for(const dest of Object.values(DROPZONE_DESTINATIONS)){
    const point=earthTexturePoint(dest.lat,dest.lon)
    const aligned=point.clone().applyQuaternion(
      new Quaternion().setFromUnitVectors(point,new Vector3(0,1,0))
    )
    assert.ok(aligned.y>0.999, dest.id+' should sit under the capsule')
    assert.ok(Math.hypot(aligned.x,aligned.z)<1e-5)
  }
  const nz=earthTexturePoint(-43.734,170.096)
  const wrong=new Vector3(
    Math.cos(-43.734*Math.PI/180)*Math.sin(170.096*Math.PI/180),
    Math.sin(-43.734*Math.PI/180),
    Math.cos(-43.734*Math.PI/180)*Math.cos(170.096*Math.PI/180)
  )
  assert.ok(nz.distanceTo(wrong)>0.5)
})

test('Chapter cameras use reversed depth before the driving handoff',()=>{
  const camera=configureChapterCamera(new PerspectiveCamera(36,16/9,.06,41000))
  assert.equal(camera._reversedDepth,true)
  assert.ok(camera.coordinateSystem)
})

test('Canopy framing keeps the lot under the player in view',()=>{
  const sim=createDropZoneSimulation({destination:'nz'})
  sim.markReady('capsule')
  sim.setWorldReady(true)
  const canopy=runUntil(sim,state=>state.phase==='canopy')
  assert.equal(terrainFov('canopy'),CANOPY_FOV)
  assert.equal(terrainFov('driving'),DRIVE_FOV)
  assert.equal(DRIVE_FOV,36)
  assert.equal(nadirInFrame(canopy.look[1],terrainFov('canopy')),true)
  assert.equal(nadirInFrame(canopy.look[1],DRIVE_FOV),false)
})

test('Globe screen turns each destination toward the cabin camera',()=>{
  for(const dest of Object.values(DROPZONE_DESTINATIONS)){
    const facing=earthTexturePoint(dest.lat,dest.lon).applyQuaternion(screenFacingQuaternion(dest.lat,dest.lon))
    assert.ok(facing.z>0.999, dest.id+' should face the cabin camera')
    assert.ok(Math.hypot(facing.x,facing.y)<1e-5)
  }
})

test('Planet vertices stay camera-relative so Earth textures can sample',()=>{
  const unit=new Float32Array([0,1,0,0,-1,0])
  const target=new Float32Array(6)
  cameraRelativeSpherePositions(
    unit,
    6371000,
    new Vector3(0,-6371000,0),
    new Vector3(0,38969,0),
    new Quaternion(),
    target
  )
  assert.ok(Math.abs(target[1]+38969)<1e-3)
  assert.ok(Math.abs(target[4]+(6371000+6371000+38969))<1e-2)
  assert.ok(Math.hypot(target[0],target[1],target[2])<40000)
})

test('Destination Earth patches cover each landing site',()=>{
  for(const dest of Object.values(DROPZONE_DESTINATIONS)){
    const patch=EARTH_PATCHES[dest.id]
    assert.ok(patch, dest.id+' needs a regional Earth patch')
    assert.ok(dest.lon>patch.west&&dest.lon<patch.east, dest.id+' longitude sits inside the patch')
    assert.ok(dest.lat>patch.south&&dest.lat<patch.north, dest.id+' latitude sits inside the patch')
    const geometry=patchGeometry(patch,8)
    assert.ok(geometry.attributes.position.count>16)
    geometry.dispose()
  }
})

test('Drop Zone fallback hint stays empty during hatch and freefall',()=>{
  assert.equal(fallbackHint({phase:'capsule',mach:0,spin:{active:false}}),'Choose a destination')
  assert.equal(fallbackHint({phase:'hatch',mach:0,spin:{active:false}}),'')
  assert.equal(fallbackHint({phase:'freefall',mach:.44,spin:{active:false}}),'')
  assert.equal(fallbackHint({phase:'freefall',mach:1.25,spin:{active:false}}),'MACH 1.25')
  assert.equal(fallbackHint({phase:'freefall',mach:1.1,spin:{active:true,recoveryHint:'Counter-steer'}}),'Counter-steer')
  assert.equal(fallbackHint({phase:'canopy',mach:.2,spin:{active:false}}),'Steer into a landing ring')
  assert.equal(fallbackHint({phase:'error',loading:{error:'stream failed'}}),'stream failed')
})

test('Drop Zone loads both car bodies without changing the normal garage lists',()=>{
  assert.ok(openingModels(false).includes('targa'))
  assert.ok(!openingModels(false).includes('valdora'))
  assert.ok(openingModels(true,true).includes('targa'))
  assert.ok(openingModels(true,true).includes('valdora'))
  assert.deepEqual(coachTextures(false,true),['valdora-walnut','valdora-saddle'])
})
