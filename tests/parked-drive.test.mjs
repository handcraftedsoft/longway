import {test} from 'node:test'
import assert from 'node:assert/strict'
import {garageLink,startingPoint} from '../src/garage.js'
import {lowRetryURL} from '../src/graphics.js'
import {LENGTH,crossings} from '../src/route.js'
import {PlayerDrive} from '../src/player-drive.js'
import {lanePosition,path} from '../src/turnoffs.js'
import {bridgeCentre} from '../src/bridge-profile.js'
import spyder from '../src/valdora.json' with {type:'json'}

const stale='https://road.invalid/?s=5000&branch=harbour&u=475&cruise=1&rolling&auto=1&gpuRetry=1&park=0,0'
function replace(d,restart=false){
  const v=d.state
  const link=garageLink(stale,v.chassis?'targa':'spyder',v,5,'high',true,d.lastPavement)
  const url=restart?lowRetryURL(link,v.s,'default'):new URL(link)
  const p=url.searchParams
  const {start,point,parked}=startingPoint(p)
  assert.equal(p.get('quality'),restart?'low':'high')
  assert.equal(p.has('gpuRetry'),restart)
  assert.equal(p.get('view'),'5')
  assert.ok(p.has('paused'))
  assert.equal(p.get('auto'),String(+v.automatic))
  const back=new PlayerDrive(start,v.chassis?undefined:spyder,{
    automatic:p.get('auto')==='1',cruise:p.get('cruise')==='1',rolling:p.has('rolling')
  })
  if(point)back.place(point.branch,point.u)
  back.terrain=d.terrain
  if(parked)back.parkHere(parked)
  assert.equal(back.state.assistance,v.assistance)
  assert.equal(back.state.branch,v.branch)
  if(v.assistance)return back
  assert.equal(back.state.speed,0)
  assert.equal(back.state.parked,true)
  assert.equal(back.state.recoveries,0)
  const at=lanePosition(d.road,v.offset),land=lanePosition(back.road,back.state.offset)
  assert.ok(Math.hypot(at.x-land.x,at.s-land.s)<1e-5)
  assert.ok(Math.abs(back.road.yaw+back.state.steer-d.road.yaw-v.steer)<1e-6)
  return back
}

test('A car change, parked tab or graphics retry preserves a detached car and its explicit recovery leg',()=>{
  for(const s of [74.9752,-713.11,LENGTH*12+97.605])for(const rev of [false,true]){
    const d=new PlayerDrive(s,rev?spyder:undefined,{cruise:true,rolling:true})
    d.pilot(false)
    d.terrain=()=>d.road.h-.4
    const home=path('pass',s).at(1360)
    d.parkHere({offset:rev?-154.93:125,steer:rev?2.19:-1.32,home:{branch:'pass',s:home.s,u:home.u}})
    assert.ok(d.state.ground)
    const r=replace(d,rev)
    assert.ok(r.state.ground)
    assert.deepEqual(r.lastPavement,d.lastPavement)
    r.recover()
    assert.equal(r.state.branch,'pass')
    assert.ok(Math.abs(r.state.s-home.s)<1e-5)
    assert.equal(r.state.recoveries,1)
  }
})

test('Parked return distinguishes a river floor from the deck at the same station',()=>{
  for(const deck of [false,true]){
    const d=new PlayerDrive(crossings[0].from+28.211,spyder)
    d.terrain=()=>d.road.h-3
    d.parkHere({offset:bridgeCentre,steer:.05,level:d.road.h-(deck?0:3)})
    assert.equal(!!d.state.ground,!deck)
    const r=replace(d,true)
    assert.equal(!!r.state.ground,!deck)
    if(!deck)assert.ok(r.state.ground.base<d.road.h-2)
  }
})

test('A fresh route and manual takeover supersede stale cruise, gear, branch and rolling URL flags',()=>{
  for(const branch of ['harbour','pass']){
    const d=new PlayerDrive(0,undefined,{automatic:true})
    d.place(branch,branch==='pass'?1360:475.29)
    d.parkHere({offset:-1.555,steer:-2.57})
    const a=replace(d,true)
    assert.equal(a.state.automatic,true)
    a.recover()
    assert.ok(a.pilot(true))
    assert.ok(replace(a).state.speed>0)
  }
})

test('Bad or stale parking coordinates cannot poison the vehicle transform',()=>{
  for(const park of ['NaN,0','2,Infinity','1,-2,','1,3,2,0,rf,1','1,1,1,1,pass,-30','0,,2','1,1e122','',',']){
    assert.equal(startingPoint(new URLSearchParams({s:'1',park})).parked,undefined)
  }
  for(const flags of [{rolling:'1'},{cruise:'1'}]){
    assert.equal(startingPoint(new URLSearchParams({s:'2',park:'1,.4',...flags})).parked,undefined)
  }
})

test('A deliberate Scenic swap retains the signed lap and never arms a rolling manual start',()=>{
  for(const station of [-12.789,12*LENGTH+117.282,1800])for(const branch of [false,true]){
    const d=new PlayerDrive(station,undefined,{cruise:true})
    if(branch)d.place('pass',1360)
    for(const restart of [false,true]){
      const r=replace(d,restart)
      assert.ok(Math.abs(r.state.s-d.state.s)<1e-6)
      r.pilot(false)
      r.seek(5550)
      assert.equal(r.state.speed,0)
      r.place('harbour',475)
      for(let i=0;i<24;i++)r.tick(1/24,{})
      assert.equal(r.state.u,475)
      assert.equal(r.state.speed,0)
    }
  }
})

test('Switching to a longer body beside a tunnel wall cannot kick the parked car sideways',()=>{
  for(const side of [-1,1])for(const yaw of [.8,1.25]){
    const d=new PlayerDrive(12100)
    d.parkHere({offset:side*2.28,steer:side*yaw})
    const r=replace(d)
    for(let i=0;i<48;i++)r.tick(1/24,{})
    assert.ok(Math.abs(r.state.offset-d.state.offset)<1e-6)
    assert.equal(r.state.speed,0)
    assert.equal(r.state.impact,0)
    for(let i=0;i<48;i++)r.tick(1/24,{throttle:.64})
    assert.ok(side*r.state.offset<2,'able to leave the wall')
  }
})

test('Restoring on a bank does not lose the original recovery leg when a tyre hits a ledge',()=>{
  const d=new PlayerDrive(10200)
  const p=path('pass',d.state.s).at(1360)
  const home={s:p.s,u:1360,branch:'pass'}
  d.terrain=()=>-Infinity
  d.parkHere({offset:53,level:p.h,pitch:.11,bank:-.34,steer:2,home})
  assert.ok(Math.abs(d.state.ground.base-p.h)<1e-5)
  const r=replace(d,true)
  r.recover()
  assert.equal(r.state.branch,'pass')
  assert.equal(r.state.u,1360)
})

test('The wider car must fit between the parapets before a parked swap',()=>{
  for(const lap of [-1,0,3])for(const side of [-1,1]){
    const d=new PlayerDrive(lap*LENGTH+2808)
    const spot=gap=>d.parkHere({offset:bridgeCentre+side*gap,steer:0})
    spot(2.5-bridgeCentre)
    const before=structuredClone(d.state)
    assert.equal(d.roomFor(undefined),true)
    assert.equal(d.roomFor(spyder),false)
    assert.deepEqual(structuredClone(d.state),before)
    spot(2.35-bridgeCentre)
    assert.equal(d.roomFor(spyder),true)
    const p=replace(d)
    for(let i=0;i<240;i++)p.step({throttle:.84})
    assert.ok(p.state.speed>1)
    assert.equal(p.state.impact,0)
  }
})
