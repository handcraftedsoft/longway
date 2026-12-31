import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three/webgpu'
import {STEP} from '../src/drive.js'
import {PlayerDrive} from '../src/player-drive.js'
import {bareGround,groundContact} from '../src/offroad.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {path} from '../src/turnoffs.js'
import {TILE,LENGTH} from '../src/route.js'
import {corridor} from '../src/webgl/budget.js'

test('Drone follows a turn through the back of its orbit without swapping sides at the verge',()=>{
  const drive=new PlayerDrive(3880),v=drive.state
  drive.terrain=bareGround
  Object.assign(v,{offset:-3.5,steer:Math.PI-.31,speed:6,longitudinal:6,parked:false,origin:3780})
  groundContact(v,drive.road,STEP,drive.terrain)
  const camera=new PerspectiveCamera(45,16/9),director=new Director(6)
  let previous,changes=0,field=!!v.ground
  for(let i=0;i<68;i++){
    const {shot}=director.frame(v,1/24,16/9)
    frameCar(camera,v,shot)
    if(previous){
      const delta=camera.position.distanceTo(previous)
      assert.ok(delta<12,'frame '+i+' displaced by '+delta+' m')
    }
    if(field!==!!v.ground)changes++
    field=!!v.ground
    previous=camera.position.clone()
    for(let j=0;j<10;j++)drive.step({steering:-.55,throttle:.22})
  }
  assert.ok(changes>0)
})

test('Far recovery requests load the last paved leg first and preserve the trip and pedal lock',()=>{
  for(const s of [74.9752,-713.11,LENGTH*12+97.605]){
    const d=new PlayerDrive(s,undefined,{automatic:true}),v=d.state
    d.terrain=()=>d.road.h-.4
    const {u,s:station}=path('pass',s).at(1360)
    d.parkHere({offset:126,steer:-1.32,home:{branch:'pass',s:station,u}})
    assert.ok(v.ground)
    assert.ok(!corridor(s).includes(Math.floor(station/TILE)))
    const {time,travel}=v
    assert.equal(d.recoveryStream(),station)
    assert.equal(v.s,s)
    assert.equal(v.recoveries,0)
    d.recover(true)
    assert.equal(v.time,time)
    assert.equal(v.travel,travel)
    assert.equal(v.gear,1)
    assert.equal(v.automatic,true)
    assert.equal(v.branch,'pass')
    assert.equal(v.u,u)
    assert.equal(v.recoveries,1)
    for(let i=0;i<10;i++)d.step({throttle:1})
    assert.equal(v.speed,0)
    assert.equal(v.awaitRelease,true)
    assert.equal(d.recoveryStream(),undefined)
    for(const sign of [-1,1]){
      d.lastPavement={s:v.s+sign*TILE}
      assert.equal(d.recoveryStream(),undefined)
    }
  }
})

test('Touring and Portrait travel across both ends of a fork with the chassis',()=>{
  for(const [s,steer,gear,lens,id] of [[5482,.16,-1,4,'harbour'],[14418,-.16,1,5,'pass']]){
    const d=new PlayerDrive(s),v=d.state
    Object.assign(v,{offset:3.2,steer,origin:TILE*Math.floor(s/TILE),speed:6,parked:false,
      longitudinal:gear*6,gear,shiftTo:gear,shiftFrom:gear})
    const camera=new PerspectiveCamera(45,16/9),director=new Director(lens)
    let previous,joined=false
    for(let i=0;i<28;i++){
      const {shot}=director.frame(v,1/24,camera.aspect)
      frameCar(camera,v,shot)
      if(previous){
        const delta=camera.position.distanceTo(previous)
        assert.ok(delta<1.25,id+' frame '+i+' moved by '+delta+' m')
      }
      previous=camera.position.clone()
      if(v.branch===id)joined=true
      d.tick(1/24,{throttle:.25})
    }
    assert.ok(joined,'entered '+id)
  }
})

test('Stale parking heights cannot strand a detached car below the ground on a renderer switch',()=>{
  const d=new PlayerDrive(74.9752)
  const home={s:46,u:0,branch:null}
  d.terrain=(x,s,ceiling=Infinity)=>6.8>ceiling?-Infinity:6.8
  d.parkHere({offset:126,steer:-1.32,level:0,home})
  const v=d.state
  assert.ok(Math.abs(v.ground.base-6.797)<.001)
  assert.equal(v.offset,126)
  assert.equal(v.steer,-1.32)
  assert.equal(v.recoveries,0)
  assert.deepEqual(d.lastPavement,home)
  for(let i=0;i<50;i++)d.tick(1/24,{throttle:.6})
  assert.ok(v.speed>1&&v.offset>126)
  assert.equal(v.recoveries,0)
})

test('A saved position is a cut from the loading view, even in the first paused frame',()=>{
  for(const view of [0,1,4,5,6]){
    const drive=new PlayerDrive(74.9752),v=drive.state
    drive.terrain=()=>6.8
    const director=new Director(view),camera=new PerspectiveCamera(45,16/9)
    frameCar(camera,{...v},director.frame(v,0,16/9).shot)
    drive.parkHere({offset:126,steer:-1.32,level:6.8,home:{s:74}})
    assert.ok(v.ground)
    director.reset()
    const shot=director.frame(v,0,16/9).shot
    const direct=new PerspectiveCamera(45,16/9)
    frameCar(direct,v,shot)
    for(let i=0;i<4;i++){
      frameCar(camera,v,shot)
      assert.ok(camera.position.distanceTo(direct.position)<.001,
        'camera '+view+' still aims from the loading road')
      assert.ok(camera.quaternion.angleTo(direct.quaternion)<1e-5)
    }
  }
})
