import test from 'node:test'
import assert from 'node:assert/strict'
import {PlayerDrive} from '../src/player-drive.js'
import {tyreForce} from '../src/handling.js'
import {STEP} from '../src/drive.js'
import {skidPower} from '../src/tyre-trails.js'
import {wheelAngle} from '../src/steering.js'
import {bridgeCentre,parapet} from '../src/bridge-profile.js'
import {collide,readContacts,localPoint} from '../src/road-contact.js'
import {lanePosition,path} from '../src/turnoffs.js'
import {LANE,crossings,LENGTH} from '../src/route.js'
import spyder from '../src/valdora.json' with {type:'json'}

function run(d,n,input){
  for(let i=0;i<Math.round(n/STEP);i++)d.tick(STEP,input)
  return d.state
}

test('A loaded front axle gains grip under braking, with friction shared between braking and cornering',()=>{
  const free=tyreForce(.145,5,.95,0,10.15)
  assert.ok(free>3&&free<4.75)
  assert.equal(tyreForce(-.145,5,.95,0,10.15),-free)
  assert.ok(tyreForce(.145,5,.95,3,10.15)<free)
  assert.equal(tyreForce(.145,5,.95,5,10.15),0)
  assert.ok(tyreForce(.145,5,.45,0,10.15)<free*.55)
  assert.ok(tyreForce(.65,5,.95,0,10.15)<free)
  for(const spec of [undefined,spyder]){
    const d=new PlayerDrive(70,spec,{rolling:true}),v=d.state
    const accelerate=run(d,.45,{throttle:.9}).frontLoad
    const brake=run(d,.38,{brake:.85}).frontLoad
    assert.ok(brake>accelerate+1)
    assert.ok(v.nod<-.014)
    assert.ok(Math.abs(v.frontLoad+v.rearLoad-9.81)<.02)
    assert.ok(v.rearLoad>0)
  }
})

test('Normal cornering pushes wide at speed, while a handbrake slide breaks the rear away',()=>{
  for(const spec of [undefined,spyder]){
    const drive=brake=>{
      const d=new PlayerDrive(40,spec,{rolling:true})
      run(d,.4,{steering:.6})
      return run(d,.5,{steering:.6,handbrake:brake})
    }
    const dry=drive(0),slide=drive(.88)
    assert.ok(dry.yawRate<0&&dry.roll>.009&&dry.rightLoad<.5)
    assert.ok(Math.abs(dry.frontSlip)>Math.abs(dry.rearSlip))
    assert.ok(Math.abs(slide.rearSlip)>Math.abs(slide.frontSlip))
    assert.ok(Math.abs(slide.yawRate)>2*Math.abs(dry.yawRate))
    assert.ok(slide.speed<dry.speed&&skidPower(slide)>skidPower(dry))
    assert.ok(slide.longitudinal<dry.longitudinal&&slide.lateral>dry.lateral)
  }
})

test('Parking lock is available at the knuckles without yawing the stationary body',()=>{
  const d=new PlayerDrive(300),v=run(d,1,{steering:1})
  assert.equal(v.steer,0)
  assert.equal(v.s,300)
  const inner=wheelAngle(v.rack,.68),outer=wheelAngle(v.rack,-.68)
  assert.ok(inner<outer&&outer<-.35&&Math.abs(v.wheel)<=1.13)
})

test('Tyres climb real raised kerbs and leave the open road without an invisible guide rail',()=>{
  const d=new PlayerDrive(),v=d.state
  d.place('harbour',471)
  v.offset=3
  run(d,.37,{})
  assert.equal(v.kerb,.5)
  assert.ok(v.tyres[2].bump>.125&&v.tyres[0].bump===0)
  assert.ok(v.roll>.032&&v.bob>.039)
  d.seek(74)
  v.offset=4.85
  readContacts(v,d.road)
  assert.equal(v.loose,1)
  assert.ok(v.tyres.every(t=>t.grip<.6))
  collide(v,d.road)
  assert.equal(v.offset,4.85)
  v.offset=11
  run(d,3,{})
  assert.equal(v.offset,11)
  assert.equal(v.recoveries,0)
  assert.ok(v.ground)
  d.recover()
  assert.equal(v.offset,LANE)
  assert.equal(v.speed,0)
  assert.equal(v.recoveries,1)
  assert.ok(!v.assistance)
})

test('Impact with either parapet removes outward momentum and preserves a glancing tangent',()=>{
  for(const c of crossings)for(const side of [-1,1]){
    const d=new PlayerDrive(LENGTH+(c.from+c.to)*.5,spyder,{rolling:true}),v=d.state
    Object.assign(v,{longitudinal:18,offset:bridgeCentre+(parapet-.29)*side,lateral:-side*3,steer:-.12*side})
    collide(v,d.road)
    assert.ok(v.impact>4)
    assert.ok(Math.abs(v.offset)<3)
    assert.ok(Math.abs(v.offset-bridgeCentre)<parapet-.85)
    assert.ok(v.longitudinal>12&&v.longitudinal<18)
    assert.ok(side*(-v.longitudinal*Math.sin(v.steer)-v.lateral*Math.cos(v.steer))<=0)
    assert.ok(side*v.yawRate>0)
  }
})

test('World-to-road projection round trips through both forks and all reversing tangents',()=>{
  for(const id of ['harbour','pass'])for(const lap of [0,3,199]){
    const line=path(id,lap*LENGTH)
    for(let u=.5;u<line.length;u+=3.31)for(const off of [-3.36,1.63,3.37]){
      const {x,s}=lanePosition(line.at(u),off)
      const q=localPoint(line,x,s,u-.35)
      assert.ok(Math.abs(q.u-u)<.0001&&Math.abs(q.off-off)<.0001)
    }
  }
})

test('A straight side-swipe cannot spin the car, and a locked rear axle stops rotating',()=>{
  const d=new PlayerDrive(2800,undefined,{rolling:true}),v=d.state
  Object.assign(v,{offset:3.3,lateral:-3,steer:0})
  collide(v,d.road)
  assert.ok(v.impact===3&&v.lateral>0&&v.longitudinal>12)
  assert.equal(v.yawRate,0)
  run(d,.33,{handbrake:1})
  const {rolling,rearTravel}=v
  run(d,.23,{handbrake:1})
  assert.ok(v.rolling-rolling>2)
  assert.ok(v.rearTravel-rearTravel<.01)
})

test('A requested recovery waits for throttle release, without losing simulation time',()=>{
  const d=new PlayerDrive(30),v=d.state
  const time=v.time
  v.offset=-12
  run(d,1,{throttle:1})
  assert.equal(v.recoveries,0)
  assert.ok(v.speed>.1&&v.offset<-10&&v.loose===1)
  d.recover(true)
  run(d,1,{throttle:1})
  assert.ok(v.awaitRelease&&v.recoveries===1&&v.speed===0&&v.gear===1)
  assert.ok(Math.abs(v.time-time-2)<1e-9)
  run(d,.1,{})
  run(d,1.35,{throttle:.85})
  assert.ok(v.speed>1&&!v.awaitRelease&&v.recoveries===1)
})

test('A held handbrake stops both cars on a grade and holds them without creeping in either direction',()=>{
  for(const spec of [undefined,spyder])for(const forward of [true,false]){
    const d=new PlayerDrive(13390,spec),v=d.state
    d.place('pass',forward?2150:301)
    if(!forward){assert.ok(d.select(-1));run(d,1.4,{})}
    run(d,1.5,{throttle:.92})
    assert.ok(v.speed>2)
    run(d,4,{handbrake:1})
    assert.equal(v.speed,0)
    assert.ok(v.parked)
    const {u,s}=v
    run(d,10,{handbrake:1})
    assert.equal(v.u,u)
    assert.equal(v.s,s)
  }
})

test('A low snow berm or wide quay has no invisible barricade at the edge of the lane',()=>{
  const d=new PlayerDrive(),v=d.state
  for(const [id,u,off] of [['pass',308,4.55],['pass',607,-4.55],['harbour',471,4.55]]){
    d.place(id,u)
    v.offset=off
    run(d,.25,{})
    assert.equal(v.offset,off)
    assert.equal(v.impact,0)
    assert.ok(v.loose+v.kerb>.5)
  }
})

test('The four patches straddle both slip roads without dropping onto the terrain below',()=>{
  for(const s of [5482,6418,13412,14408])for(const direction of [0,Math.PI]){
    const d=new PlayerDrive(s),v=d.state
    Object.assign(v,{offset:3.41,steer:direction})
    readContacts(v,d.road)
    assert.equal(v.loose+v.kerb,0)
    assert.ok(v.tyres.every(t=>t.grip>.8&&Math.abs(t.bump)<.075))
    run(d,.44,{})
    assert.ok(v.bob<.04&&Math.abs(v.roll)<.045)
  }
})
