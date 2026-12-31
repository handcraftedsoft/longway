import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three/webgpu'
import {PlayerDrive} from '../src/player-drive.js'
import {chassis} from '../src/automobile.js'
import {vehicleFrame} from '../src/turnoffs.js'
import {originAt} from '../src/route.js'
import {Tracks,spinPower,skidLife} from '../src/tyre-trails.js'
import {Quads,weatherBudget} from '../src/traces.js'
import standard from '../src/coachwork.json' with {type:'json'}
import spyder from '../src/valdora.json' with {type:'json'}

function launch(spec,gas=1,dirt=false,compact=false){
  const d=new PlayerDrive(40,spec),v=d.state
  const shell=new Group()
  for(const name of ['wheel','upright'])for(const corner of ['LF','LB','RF','RB']){
    const child=new Group()
    child.name=name+corner
    shell.add(child)
  }
  const car=chassis(new Group(),shell,spec)
  const budget=weatherBudget(compact?'low':'high',compact),g=new Quads(budget)
  const fx=new Tracks(budget),pool=fx.puffs
  const geometry=g.geometry
  if(dirt){
    const h=d.road.h
    d.terrain=()=>h
    v.offset=44
  }
  if(gas){
    assert.ok(d.select(0))
    for(let i=0;i<68;i++)d.tick(1/24,{throttle:gas})
    assert.equal(v.gear,0)
    assert.equal(v.wheelspin,0)
    assert.equal(v.speed,0)
    if(gas===1)assert.ok(v.rpm>5700)
    assert.ok(d.select(1))
  }
  let peak=0,tracks=0,smoke=0,dust=0,steps=0
  for(let i=0;i<129;i++){
    d.tick(1/24,{throttle:gas||1})
    const r=vehicleFrame(v)
    v.origin=originAt(v.s)
    car.position(v,r)
    const [lf,lr,rf,rr]=car.wheels.map(w=>w.pivot.rotation.x)
    assert.equal(lf,rf)
    assert.equal(lr,rr)
    const roll=spec??standard
    assert.ok(Math.abs(lr+v.rearTravel/roll.rollingRadius)<1e-5)
    assert.ok(Math.abs(lf+v.rolling/roll.rollingRadius)<1e-5)
    g.begin(budget,v.origin)
    fx.update(v,r,car,v.time,1/24,g)
    if(v.wheelspin>.5){
      steps++
      assert.ok(v.rearSpeed>v.longitudinal+.48&&lr<lf)
    }
    for(const p of pool)if(p.life&&!p.stone){
      if(p.smoke)smoke++
      else dust++
    }
    peak=Math.max(peak,v.wheelspin)
    tracks=Math.max(tracks,fx.n)
    g.submit()
    assert.equal(g.geometry,geometry)
    assert.equal(fx.puffs,pool)
  }
  assert.ok(!v.assistance&&v.recoveries===0&&v.gear===1)
  assert.ok(v.speed>4)
  if(!dirt){
    assert.equal(v.wheelspin,0)
    if(tracks){
      const live=fx.contacts.slice(0,fx.n)
      const length=live.at(-1).left.d
      assert.ok(length>1.2&&length<8)
      assert.ok(live.some(q=>q.strength>.91))
      assert.ok(live.slice(1).every(q=>q.join))
      for(const {left,right} of live){
        const width=Math.hypot(left.x-right.x,left.z-right.z)
        assert.ok(Math.abs(width-(spec??standard).rearTrack)<.01)
      }
      assert.equal(g.submit(),(fx.n-1)*2)
    }
  }
  g.begin(budget,v.origin)
  fx.update(v,vehicleFrame(v),car,v.time+skidLife+1,0,g)
  if(!dirt)assert.equal(fx.n,0)
  return {peak,steps,smoke,dust,tracks}
}

test('A neutral drop breaks both rear tyres loose, stamps two connected marks and emits only a short plume',()=>{
  for(const spec of [undefined,spyder])for(const compact of [false,true]){
    const {peak,steps,smoke,dust,tracks}=launch(spec,1,false,compact)
    assert.ok(peak>6&&peak<13)
    assert.ok(steps>=15&&steps<47)
    assert.ok(tracks>=9)
    assert.ok(smoke>30&&dust===0)
  }
})
test('An ordinary or part-throttle start does not paint a pair of black lines',()=>{
  for(const spec of [undefined,spyder])for(const gas of [0,.5]){
    const {peak,steps,smoke,dust,tracks}=launch(spec,gas)
    assert.equal(peak+steps+smoke+dust+tracks,0)
  }
})
test('Gravel exchanges rubber and smoke for grit, with an effect that rises with slip',()=>{
  for(const spec of [undefined,spyder])for(const compact of [false,true]){
    const {peak,smoke,dust,tracks}=launch(spec,1,true,compact)
    assert.ok(peak>4&&dust>50)
    assert.equal(smoke+tracks,0)
  }
  const levels=[0,.48,1,2,4,6.7,18].map(wheelspin=>spinPower({wheelspin}))
  assert.deepEqual(levels.slice(0,2),[0,0])
  assert.deepEqual(levels.slice(-2),[1,1])
  for(let i=2;i<6;i++)assert.ok(levels[i]>levels[i-1])
  assert.equal(spinPower({wheelspin:9,handbrake:1}),0)
})

test('Revving during the move to neutral cannot release the parking hold on a steep grade',()=>{
  for(const spec of [undefined,spyder])for(const delay of [0,4,8]){
    const d=new PlayerDrive(40,spec)
    d.place('pass',320)
    const v=d.state,at=v.u
    assert.ok(d.select(0))
    for(let i=0;i<delay;i++)d.tick(1/24,{})
    for(let i=0;i<44;i++)d.tick(1/24,{throttle:1})
    assert.equal(v.gear,0)
    assert.ok(v.rpm>5700)
    assert.equal(v.u,at)
    assert.equal(v.speed,0)
    assert.ok(d.select(1))
    let spin=0
    for(let i=0;i<51;i++){
      d.tick(1/24,{throttle:1})
      spin=Math.max(spin,v.wheelspin)
    }
    assert.ok(v.u>at+.3&&spin>4)
  }
})
