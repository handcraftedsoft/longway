import test from 'node:test'
import assert from 'node:assert/strict'
import {PlayerDrive} from '../src/player-drive.js'
import {STEP} from '../src/drive.js'
import {Director,lenses} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {PerspectiveCamera,Vector3} from 'three/webgpu'
import {LANE,LENGTH,frame} from '../src/route.js'
import {path,lanePosition,turns} from '../src/turnoffs.js'
import {atRest} from '../src/intro/take.js'
import {length as runtime} from '../src/intro/timeline.js'
import {Visits} from '../src/encounters/visits.js'
import spyder from '../src/valdora.json' with {type:'json'}

function run(d,seconds,input={},hz=24){
  for(let i=0;i<Math.round(seconds*hz);i++)d.tick(1/hz,input)
  return d.state
}
const roll=(s=40,spec)=>new PlayerDrive(s,spec,{rolling:true})
const pose=d=>lanePosition(d.road,d.state.offset)
const angle=d=>d.road.yaw+d.state.steer

test('The live car waits in first, including after ignition, intro, route jumps and the garage',()=>{
  for(const spec of [undefined,spyder]){
    const d=new PlayerDrive(0,spec),v=d.state
    for(const enter of [()=>{},()=>d.ignite(),()=>atRest(d,runtime),()=>d.seek(18220),()=>d.place('pass',603)]){
      enter()
      const point=pose(d)
      run(d,9)
      assert.deepEqual(pose(d),point)
      assert.equal(v.speed,0)
      assert.equal(v.gear,1)
      assert.ok(!v.cruise&&!v.assistance&&!v.automatic)
      run(d,1.4,{throttle:.9})
      assert.ok(v.speed>1&&v.gear===1)
    }
  }
})

test('Zero rack input holds an inertial heading across bends, without lane return or cruise',()=>{
  for(const id of ['pass','harbour']){
    const d=roll(),v=d.state
    d.place(id,id==='pass'?477:758)
    const before=angle(d),yaw=d.road.yaw
    run(d,.7)
    assert.ok(Math.abs(d.road.yaw-yaw)>.01)
    assert.ok(Math.abs(angle(d)-before)<1e-8)
    assert.equal(v.rack,0)
    assert.ok(Math.abs(v.offset-LANE)>.03)
    run(d,7,{brake:1})
    run(d,7)
    assert.ok(!v.cruise&&!v.assistance)
    assert.equal(v.speed,0)
  }
})

test('Player controls are progressive, cadence independent, and never re-enable Scenic Cruise',()=>{
  const frames=[24,30,60,120,240].map(hz=>{
    const d=new PlayerDrive(),v=d.state
    run(d,2,{throttle:.74},hz)
    run(d,.5,{throttle:.46,steering:.54},hz)
    run(d,.5,{steering:-.6,brake:.54},hz)
    run(d,4,{brake:1},hz)
    return v
  })
  for(const frame of frames)assert.deepEqual(frame,frames[0])
  const d=new PlayerDrive(),v=d.tick(STEP,{throttle:1,brake:1,steering:1,handbrake:1})
  for(const key of ['throttle','brake','steering','handbrake'])assert.ok(v[key]>0&&v[key]<.15,key)
  run(d,5)
  assert.ok(!v.cruise&&Math.abs(v.steering)<.001)
  d.pilot(true)
  assert.ok(v.cruise&&v.assistance)
  run(d,4)
  assert.ok(v.speed>3)
  d.pilot(false)
  run(d,4)
  assert.ok(!v.cruise&&!v.assistance)
})

test('The 5-speed, reverse lockout and automatic are independent of the steering controller',()=>{
  for(const spec of [undefined,spyder]){
    const d=new PlayerDrive(0,spec),v=d.state
    run(d,1.75,{throttle:1})
    assert.equal(v.gear,1)
    assert.ok(d.shift(1))
    run(d,1.5,{throttle:1})
    assert.ok(v.gear===2&&v.clutch>.9&&!v.cruise)
    assert.ok(!d.select(-1))
    run(d,4,{brake:1})
    assert.ok(d.select(0))
    run(d,1.3)
    assert.ok(d.shift(-1))
    run(d,1.4)
    const s=v.s,travel=v.travel,rotation=v.rolling
    run(d,1.7,{throttle:.8})
    assert.ok(v.gear===-1&&v.s<s-1&&v.rolling<rotation&&v.travel>travel&&v.speed>0)
    assert.ok(!d.select(1))
    run(d,3,{brake:1})
    assert.ok(d.shift(1))
    run(d,1.3)
    assert.ok(v.gear===0)
    d.setAutomatic(true)
    run(d,5.5,{throttle:.88})
    assert.ok(v.gear>=2||v.shiftTo>=2)
    assert.ok(!v.cruise&&!v.assistance&&v.automatic)
    run(d,1,{brake:.2})
    assert.ok(d.select(0)&&!v.automatic)
  }
})

test('All seven lenses remain selected and finite while steering, also with a narrow aspect',()=>{
  for(const spec of [undefined,spyder]){
    const d=roll(16600,spec),v=run(d,.4,{steering:.6})
    const dir=new Director(),camera=new PerspectiveCamera()
    const seen=new Set()
    for(let i=0;i<lenses.length;i++){
      seen.add(dir.active(v))
      for(const aspect of [16/9,.48]){
        camera.aspect=aspect
        const {shot}=dir.frame(v,1/24,aspect)
        assert.equal(shot.view,i)
        frameCar(camera,v,shot)
        assert.ok(camera.matrixWorld.elements.every(Number.isFinite))
        const {x,s}=pose(d)
        const p=new Vector3(x,d.road.h+.81,-s).project(camera)
        if(!shot.cockpit&&!shot.forward)assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1,lenses[i])
      }
      dir.set(dir.next(v))
    }
    assert.equal(seen.size,7)
    assert.ok(!v.assistance)
  }
})

test('Indicators and horn remain operational in manual, even with optional encounters off',()=>{
  const d=new PlayerDrive(),v=d.state
  v.visits=new Visits(v.s,false)
  d.signal(-1)
  run(d,.45)
  assert.equal(v.hands.lamp,-1)
  d.signal(-1)
  run(d,.65)
  assert.equal(v.hands.want,0)
  d.signal(1)
  run(d,.48)
  assert.equal(v.hands.lamp,1)
  assert.ok(v.visits.honk(v))
  assert.ok(!v.visits.honk(v))
  assert.equal(v.visits.honked,v.time)
  assert.ok(!v.assistance&&!v.speed)
})

test('A sign or signal is only an intention. The physical front of the fork does not steer the player',()=>{
  for(const {id,from} of turns){
    const a=roll(from-4),b=roll(from-4)
    a.choose(id)
    run(a,.56)
    run(b,.56)
    assert.equal(a.state.branch,null)
    assert.deepEqual(pose(a),pose(b))
    assert.equal(angle(a),angle(b))
    assert.ok(a.state.s>from)
    const d=roll(from+LENGTH+22),v=d.state
    v.offset=3.41
    v.steer=-.16
    const at=pose(d),heading=angle(d)
    d.tick(1/24)
    const next=pose(d)
    assert.equal(v.branch,id)
    assert.ok(v.u>17&&v.u<39)
    assert.ok(Math.hypot(next.x-at.x,next.s-at.s)<1)
    assert.ok(Math.abs(angle(d)-heading)<.001)
    d.place(id,path(id,v.s).length-.04)
    d.tick(1/24)
    assert.equal(v.branch,null)
    assert.ok(Math.abs(angle(d)-frame(v.s).yaw)<.03)
  }
})

test('Reset restores a safe stationary pose on the same southerly pass leg and lap',()=>{
  const d=roll(2*LENGTH+13500)
  d.place('pass',606)
  const v=run(d,.24,{steering:-1,handbrake:.76})
  const {s,u}=v
  d.recover()
  assert.equal(v.branch,'pass')
  assert.equal(v.s,s)
  assert.equal(v.u,u)
  assert.equal(v.offset,LANE)
  for(const k of ['speed','longitudinal','lateral','yawRate','handbrake','steer','rack','roll','bob'])assert.equal(v[k],0,k)
  assert.ok(v.gear===1&&!v.cruise)
  assert.ok(Math.cos(angle(d))<0)
})

test('A manual launch can catch the first firing and control the car through station zero in reverse',()=>{
  const d=new PlayerDrive(),v=d.state
  d.ignite()
  run(d,1,{throttle:1})
  assert.equal(v.speed,0)
  run(d,1,{throttle:1})
  assert.ok(v.speed>1)
  d.recover()
  assert.ok(d.select(-1))
  run(d,1.5)
  run(d,2,{throttle:.8})
  assert.ok(v.s<0&&v.longitudinal<-2)
  assert.equal(d.setAutomatic(true),false)
  assert.ok(d.select(0))
  run(d,1.25)
  assert.ok(!d.select(1)&&!v.automatic)
  run(d,2,{brake:1})
  assert.ok(d.setAutomatic(true))
  run(d,1.5)
  assert.ok(v.gear===1&&v.speed===0&&!v.assistance)
})

test('Refusing a high-speed takeover preserves player momentum',()=>{
  const d=roll(60),v=d.state
  v.longitudinal=v.speed=35
  v.gear=v.shiftFrom=v.shiftTo=5
  assert.equal(d.pilot(true),false)
  d.tick(STEP,{throttle:.1})
  assert.ok(!v.assistance&&!v.cruise&&Math.abs(v.speed-35)<.03)
})

test('A change of direction is checked again at clutch bite after coasting across neutral',()=>{
  for(const spec of [undefined,spyder])for(const step of [-1,1]){
    const d=new PlayerDrive(13400,spec),v=d.state
    d.place('pass',step<0?2150:301)
    assert.ok(d.select(0))
    run(d,1.4)
    Object.assign(v,{speed:.4,longitudinal:-.4*step,parked:false})
    assert.ok(d.shift(step))
    run(d,1.4,{throttle:.8})
    assert.ok(v.shift===1&&v.speed>.45)
    assert.equal(v.gear,0)
    assert.equal(v.clutch,0)
  }
})

test('Changing the gearbox preference leaves an explicit Scenic Cruise in control until takeover',()=>{
  const d=new PlayerDrive(150,undefined,{cruise:true})
  const v=d.state
  d.setAutomatic(true)
  run(d,.24)
  assert.ok(v.automatic&&v.assistance&&v.cruise)
  d.tick(.08,{brake:.6})
  assert.ok(!v.cruise&&v.assistance)
  d.pilot(false)
  run(d,4)
  assert.ok(v.automatic&&!v.assistance&&!v.cruise)
})

test('The right signal holds through the physical approach until the wheel enters the chosen fork',()=>{
  for(const {id,from} of turns){
    const d=roll(from-8),v=d.state
    d.signal(1)
    while(v.s<from+19&&v.speed>1)d.tick(1/24)
    assert.ok(v.s>=from+19&&v.branch===null)
    assert.equal(v.choice,id)
    assert.equal(v.hands.want,1)
    v.offset=3.41
    v.steer=-.16
    d.tick(1/24)
    assert.equal(v.branch,id)
    assert.equal(v.hands.want,1)
    while(v.u<=34&&v.speed>1)d.tick(1/24)
    assert.ok(v.u>34)
    assert.equal(v.hands.want,0)
  }
})

test('Approach prompts require the through road and forward travel, even on another lap',async()=>{
  const {junctionAhead}=await import('../src/turnoffs.js')
  for(const turn of turns){
    const d=new PlayerDrive(turn.from+LENGTH-150)
    const v=d.state
    assert.equal(junctionAhead(v),turn)
    for(const patch of [{gear:-1},{longitudinal:-2},{ground:{x:-26000}},{steer:Math.PI}]){
      const prev={...v}
      Object.assign(v,patch)
      assert.equal(junctionAhead(v),undefined)
      assert.equal(d.choose(),false)
      d.signal(1)
      assert.equal(v.choice,null)
      assert.equal(v.hands.want,1)
      d.signal(1)
      Object.assign(v,prev)
    }
    assert.equal(d.choose(),true)
    assert.equal(v.choice,turn.id)
    assert.equal(v.assistance,false)
  }
})

test('Starting a manual drive from a route note leaves the car on the selected side of the fork',async()=>{
  const {turnEntry}=await import('../src/ribbon.js')
  const {junctionAhead}=await import('../src/turnoffs.js')
  for(const turn of turns)for(const lap of [-1,0,2]){
    const d=new PlayerDrive(lap*LENGTH+turn.from)
    const v=d.state
    assert.equal(turnEntry({assistance:true}),0)
    assert.ok(d.place(turn.id,turnEntry(v)))
    const start=v.u
    assert.equal(junctionAhead(v),undefined)
    assert.equal(v.speed,0)
    for(let i=0;i<60;i++){
      d.tick(1/24,{throttle:.52})
      assert.equal(v.branch,turn.id)
      assert.ok(!v.assistance&&v.rack===0&&v.recoveries===0)
    }
    assert.ok(v.u>start+2)
    assert.equal(Math.floor(v.s/LENGTH),lap)
  }
})
