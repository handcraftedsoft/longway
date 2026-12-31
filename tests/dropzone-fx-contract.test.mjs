import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  createDropZoneBus,defaultDropZoneState,sampleMockState,createMockDescent,MOCK_DURATION
} from '../src/dropzone/fx/mock-contract.js'
import {createFx} from '../src/dropzone/fx/index.js'

test('The mock bus snapshots, notifies subscribers and dispatches events synchronously',()=>{
  const bus=createDropZoneBus({phase:'capsule',time:0,seed:7})
  const seen=[]
  const stop=bus.subscribe((state,previous)=>seen.push([state.phase,previous.phase,state.time]))
  const events=[]
  const off=bus.on('phase',payload=>events.push(payload))
  bus.setState({phase:'hatch',time:8})
  bus.emit('phase',{from:'capsule',to:'hatch',time:8})
  assert.equal(bus.getState().phase,'hatch')
  assert.equal(bus.getState().time,8)
  assert.deepEqual(seen,[['hatch','capsule',8]])
  assert.deepEqual(events,[{from:'capsule',to:'hatch',time:8}])
  stop();off()
  bus.setState({phase:'freefall',time:10})
  bus.emit('phase',{from:'hatch',to:'freefall',time:10})
  assert.equal(seen.length,1)
  assert.equal(events.length,1)
})

test('Mock descent is deterministic, altitude falls after step-off, and Mach peaks near 1.25',()=>{
  const a=sampleMockState(42,1)
  const b=sampleMockState(42,1)
  assert.deepEqual(a.playerPosition,b.playerPosition)
  assert.equal(a.mach,b.mach)
  const early=sampleMockState(12,1)
  const late=sampleMockState(70,1)
  assert.ok(early.altitude>late.altitude)
  assert.ok(early.altitude>20000)
  assert.equal(sampleMockState(0,1).phase,'loading')
  assert.equal(sampleMockState(9,1).phase,'capsule')
  assert.equal(sampleMockState(11,1).phase,'freefall')
  let peak=0,peakTime=0
  for(let t=10;t<=55;t+=0.25){
    const mach=sampleMockState(t,1).mach
    if(mach>peak){peak=mach;peakTime=t}
  }
  assert.ok(peak>1.2&&peak<1.3,`peak Mach ${peak} at ${peakTime}`)
  assert.ok(sampleMockState(20,1).dynamicPressure>=0)
  const peaks=[]
  const descent=createMockDescent({seed:1})
  descent.bus.on('mach-peak',payload=>peaks.push(payload))
  for(let t=0;t<=45;t+=0.25)descent.seek(t)
  assert.equal(peaks.length,1)
  assert.ok(peaks[0].mach>=1.25)
  assert.equal(sampleMockState(80,1).chute.state,'open')
  assert.equal(sampleMockState(88,1).chute.state,'cutaway')
  assert.ok(Array.isArray(sampleMockState(88,1).chute.position))
  assert.equal(MOCK_DURATION,90)
})

test('createFx runs against the mock bus, seeks deterministically and disposes cleanly',async()=>{
  const descent=createMockDescent({seed:3})
  const scene={children:[],add(object){this.children.push(object);object.parent=this},remove(object){
    this.children=this.children.filter(child=>child!==object)
  }}
  const camera={position:{x:0,y:0,z:0},quaternion:{x:0,y:0,z:1}}
  const fx=await createFx({
    bus:descent.bus,
    renderer:null,
    scene,
    camera,
    container:null,
    input(){},
    toRender(position){return {x:position[0],y:position[1],z:position[2],isVector3:true}},
    getScene:()=>scene,
    getCamera:()=>camera,
    seek:async()=>{},
    step:async()=>{},
    audio:{context:null,effects:null,voice:null,muted:false}
  })
  descent.seek(18)
  fx.update(1/24,descent.bus.getState())
  const first=fx.snapshot()
  descent.seek(18)
  fx.seek(18,descent.bus.getState())
  fx.update(0,descent.bus.getState())
  const second=fx.snapshot()
  assert.equal(first.trafficIds.join(','),second.trafficIds.join(','))
  assert.equal(typeof fx.render,'function')
  fx.render({time:18})
  fx.dispose()
  assert.equal(scene.children.length,0)
})

test('Seeking the FX module restores rocket traffic and a live plume',async()=>{
  const descent=createMockDescent({seed:7})
  const fx=await createFx({
    bus:descent.bus,
    renderer:null,
    scene:{children:[],add(){},remove(){}},
    camera:{position:{x:0,y:0,z:0},quaternion:{x:0,y:0,z:1}},
    container:null,
    input(){},
    toRender(position){return {x:position[0],y:position[1],z:position[2]}},
    getScene(){return this.scene},
    getCamera(){return this.camera},
    seek:async()=>{},
    step:async()=>{},
    audio:{context:null,effects:null,voice:null,muted:false},
    sampleState:time=>sampleMockState(time,7)
  })
  descent.seek(14)
  fx.seek(14,descent.bus.getState())
  const snap=fx.snapshot()
  assert.ok(snap.trafficIds.includes('rocket-0'))
  assert.ok(snap.particles>20,`seek left the plume empty: ${snap.particles}`)
  fx.dispose()
})

test('Default mock state includes every CORE contract field FX consumes',()=>{
  const state=defaultDropZoneState()
  for(const key of [
    'version','phase','paused','time','frame','altitude','altitudeAGL','speed','verticalSpeed',
    'mach','airDensity','dynamicPressure','gForce','heartRate','breath','spin','chute',
    'playerPosition','playerVelocity','playerOrientation','sunDirection','reducedMotion','seed'
  ])assert.ok(key in state,key)
  assert.equal(state.version,1)
  assert.deepEqual(state.playerPosition,[0,0,0])
})
