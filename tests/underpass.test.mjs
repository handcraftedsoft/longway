import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PlayerDrive} from '../src/player-drive.js'
import {STEP} from '../src/drive.js'
import {groundContact} from '../src/offroad.js'
import {terrainContact,groundMesh} from '../src/terrain-contact.js'
import {makeTile} from '../src/tiles.js'
import {placements} from '../src/placement.js'
import {fieldProps} from '../src/field-props.js'
import {TILE,LENGTH} from '../src/route.js'
import spyder from '../src/valdora.json' with {type:'json'}

const data=readFileSync(new URL('../public/terrain/massif.bin',import.meta.url))
const terrain=new Map()
const ground=terrainContact(terrain,new Uint16Array(data.buffer,data.byteOffset,data.byteLength/2),1)
function summary({driver,...result}){return JSON.stringify(result)}
function run(s,sign,heading,{gear=2,spec,ticks=261,level,back=false}={}){
  const id=Math.floor(s/TILE)
  if(!terrain.has(id)){
    const tile=makeTile(id,true)
    tile.placements=placements(tile)
    terrain.set(id,{field:groundMesh(id,tile.ground),obstacles:fieldProps(tile)})
  }
  const d=new PlayerDrive(s,spec)
  d.terrain=ground
  const v=Object.assign(d.state,{offset:level?1.36:sign<0?-6.5:7,
    steer:heading-d.road.yaw+(gear<0?Math.PI:0),
    gear,shiftFrom:gear,shiftTo:gear,speed:10,longitudinal:gear<0?-10:10,parked:false})
  assert.ok(groundContact(v,d.road,STEP,ground,undefined,level?{level}:undefined))
  let peak=0,nearest=-Infinity,jump=0
  for(let i=0;i<ticks;i++){
    const g=v.ground
    d.step({throttle:.5})
    peak=Math.max(peak,v.impact)
    assert.ok(v.ground,'entered the road from underneath at '+v.s)
    jump=Math.max(jump,v.ground.base-g.base)
    nearest=Math.max(nearest,(1.36-v.offset)*sign)
  }
  assert.equal(v.recoveries,0)
  let away=0
  if(back){
    for(let i=0;i<450;i++)d.step({brake:1,handbrake:1})
    const start=v.offset
    assert.ok(d.select(gear>0?-1:1),JSON.stringify({s,spec:spec?.height,speed:v.speed,gear:v.gear,shift:v.shift,offset:v.offset,long:v.longitudinal,side:v.lateral}))
    for(let i=0;i<653;i++){
      d.step({throttle:.58})
      assert.ok(v.ground)
    }
    assert.equal(v.recoveries,0)
    away=(v.offset-start)*sign
  }
  return {s:v.s,offset:v.offset,peak,nearest,jump,height:v.ground.base,away,driver:d}
}

test('A rising gravel bank under a bridge never lifts the car onto the traffic deck',()=>{
  for(const side of [-1,1])for(const gear of [2,-1]){
    const t=run(2754,side,side<0?.7-Math.PI:Math.PI-.63,{gear})
    assert.ok(t.jump<.12&&t.peak>1&&t.nearest<-.95,summary(t))
  }
})
test('Fast side entries hit the low girders where the gravel rises under the abutment',()=>{
  for(const spec of [undefined,spyder])for(const side of [-1,1]){
    const t=run(2750,side,side*Math.PI/2,{spec})
    assert.ok(t.jump<.12&&t.peak>1&&t.nearest<-.95,summary(t))
  }
})
test('Open dry gravel under the central span remains traversable from either bank',()=>{
  for(const spec of [undefined,spyder])for(const side of [-1,1]){
    const t=run(2790,side,side*Math.PI/2,{spec,ticks:375})
    assert.ok(t.nearest>4&&t.peak===0,summary(t))
  }
})
test('Low stone arch haunches block the roof outside the cutwater on consecutive laps',()=>{
  for(const lap of [0,-1,1]){
    const t=run(2075+lap*LENGTH,-1,-Math.PI/2)
    assert.ok(t.jump<.12&&t.peak>1&&t.nearest<-.95,summary(t))
  }
})

test('A player can back out from the beam or the arch without using recovery',()=>{
  for(const [s,side] of [[2075,-1],[2750,-1],[2750,1]])for(const spec of [undefined,spyder]){
    const t=run(s,side,side*Math.PI/2,{spec,back:true})
    assert.ok(t.peak>1&&t.away>1.5,summary(t))
  }
})

test('A saved position under a low beam does not hop onto an abutment in either direction',()=>{
  for(const lap of [0,-1,1])for(const [s,angle] of [[2750,Math.PI],[2866,0]]){
    const t=run(lap*LENGTH+s,-1,angle,{level:3.74})
    assert.ok(t.peak>1&&t.height<5.3&&t.jump<.12,summary(t))
  }
})

test('Both tyre sets hold on dry gravel while steep scree overcomes static friction',()=>{
  for(const spec of [undefined,spyder])for(const side of [-1,1]){
    for(const deg of [29,49]){
      const d=new PlayerDrive(80,spec),v=d.state
      const {x,h,yaw}=d.road
      const X=x+side*34
      d.terrain=x=>h+side*(x-X)*Math.tan(deg*Math.PI/180)
      d.parkHere({offset:side*34,steer:-yaw,level:h})
      for(let i=0;i<240;i++)d.step({brake:1})
      const slide=(X-v.ground.x)*side
      if(deg===29)assert.ok(Math.abs(slide)<.001,slide)
      else assert.ok(slide>.65,slide)
      assert.equal(v.recoveries,0)
    }
  }
})

test('A different wheelbase and loaded roof must fit before a garage swap under a girder',()=>{
  const {driver}=run(2760.5,-1,-Math.PI/2,{gear:1,spec:spyder,ticks:169})
  assert.ok(driver.state.ground.below)
  const before=structuredClone(driver.state)
  assert.equal(driver.roomFor(undefined),false)
  assert.equal(driver.roomFor(spyder),true)
  assert.deepEqual(structuredClone(driver.state),before)
  const crossing=run(2790,-1,-Math.PI/2,{gear:1,spec:spyder,ticks:169})
  assert.ok(crossing.driver.state.ground.below)
  assert.equal(crossing.driver.roomFor(undefined),true)
  assert.equal(new PlayerDrive(2760.5).roomFor(spyder),true)
})
