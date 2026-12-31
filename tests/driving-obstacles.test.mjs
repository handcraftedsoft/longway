import {Group} from 'three/webgpu'
import {chassis} from '../src/automobile.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PlayerDrive} from '../src/player-drive.js'
import {STEP} from '../src/drive.js'
import {lanePosition,path,roadFrame,vehicleFrame} from '../src/turnoffs.js'
import {roadLip} from '../src/road-contact.js'
import {groundContact} from '../src/offroad.js'
import {stance} from '../src/stance.js'
import {groundMesh,terrainContact} from '../src/terrain-contact.js'
import {waterLevel,deltaBounds} from '../src/water-bounds.js'
import {earthworks} from '../src/italy/earthworks.js'
import {quayWidth} from '../src/italy/berths.js'
import {makeTile} from '../src/tiles.js'
import {route,crossings,bend,TILE,LENGTH} from '../src/route.js'
import spyder from '../src/valdora.json' with {type:'json'}

const bytes=readFileSync(new URL('../public/terrain/massif.bin',import.meta.url))
const heights=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2)
const terrain=new Map()
function resident(s,compact=false){
  const id=Math.floor(s/TILE),key=id*2+Number(compact)
  if(!terrain.has(key)){
    const grade=earthworks(id,compact)
    const tile=makeTile(id,true,undefined,compact,grade)
    const fields=new Map([[id,{field:groundMesh(id,tile.ground)}]])
    terrain.set(key,terrainContact(fields,heights,compact?2:1))
  }
  return terrain.get(key)
}

function launch(d,offset,steer,speed){
  return Object.assign(d.state,{offset,steer,longitudinal:speed,speed:Math.abs(speed),
    parked:false,gear:speed<0?-1:speed>10?3:2})
}

test('Approaching a steel terminal either way never relocates the car by the width of its body',()=>{
  for(const [leg,u,off,steer,speed] of [
    ['harbour',95,3.99,.06,14],['pass',905,3.99,-.06,-7],
    [null,4852,3.72,.01,13],[null,5413,3.71,-.01,-6],
    [null,4848,3.72,.01,13],[null,5419,3.71,-.01,-6]
  ]){
    const d=new PlayerDrive(leg?0:u,spyder,{rolling:true})
    if(leg)d.place(leg,u)
    const v=launch(d,off,steer,speed)
    let peak=0
    for(let i=0;i<260;i++){
      const a=lanePosition(d.road,v.offset),limit=v.speed*STEP+.006
      d.step({throttle:.15})
      const b=lanePosition(d.road,v.offset)
      const motion=Math.hypot(b.x-a.x,b.s-a.s)
      assert.ok(motion<limit,`${leg??'main'} ${u} tick ${i} moved ${motion} m vs ${limit}`)
      peak=Math.max(v.impact,peak)
    }
    assert.ok(peak>.3,`No impact at ${leg} ${u}`)
    assert.equal(v.recoveries,0)
  }
})

test('The same moving car crosses the whole Porto Lario pavement before dropping into open water',()=>{
  for(const compact of [false,true]){
    const d=new PlayerDrive(0,spyder)
    d.place('harbour',compact?510:475)
    d.terrain=resident(d.state.s,compact)
    const v=launch(d,1.63,-Math.PI/2,7)
    let width=0,air=0
    for(let i=0;i<540;i++){
      const h=v.ground?.base??d.road.h
      d.step({throttle:.45})
      width=Math.max(width,v.offset)
      if(v.ground){
        assert.ok(v.ground.base>h-.081,`drop at ${v.u} off ${v.offset} from ${h} to ${v.ground.base}`)
        if(v.offset>4&&v.offset<quayWidth(v.u)-1.6)assert.ok(v.ground.base>d.road.h+.077)
        air=Math.max(air,v.ground.air)
      }
    }
    assert.ok(width>9)
    assert.ok(air>.4)
    assert.equal(v.recoveries,0)
  }
})
test('The compact balustrade closes a gap occupied by an open landing on High',()=>{
  const d=new PlayerDrive(0,spyder)
  d.place('harbour',475)
  d.terrain=resident(d.state.s,true)
  const v=launch(d,1.63,-Math.PI/2,7)
  let peak=0
  for(let i=0;i<540;i++){
    d.step({throttle:.45})
    peak=Math.max(peak,v.impact)
    assert.ok(v.offset<quayWidth(v.u))
    if(v.offset>4)assert.ok(v.ground.base>d.road.h+.077)

    assert.equal(v.recoveries,0)
  }
  assert.ok(v.offset>7.9&&peak>6&&v.speed<.05)
})

test('Cross-country water follows the full graded mouth and standalone bends on every lap',()=>{
  for(const lap of [-3,0,5]){
    for(const c of crossings){
      const [start,end]=deltaBounds(c)
      const delta=c.water===4.1||c.estuary
      for(const off of [-c.span*.9,0,c.span*.85]){
        const mid=(c.from+c.to)*.5+bend(off*c.flow,c.from)
        for(const s of delta?[start+.001,end-.001]:[mid-10,mid+10]){
          assert.equal(waterLevel(route(lap*LENGTH+s),off),c.water)
        }
      }
    }
  }
  const d=new PlayerDrive(25464.25,spyder)
  const v=launch(d,185,0,1)
  d.terrain=resident(v.s)
  assert.ok(groundContact(v,d.road,STEP,d.terrain))
  for(let k=0;k<120;k++)d.step({throttle:1})
  assert.equal(v.ground.tread,0)
  assert.equal(v.recoveries,0)
  assert.ok(v.speed<.1)
})

test('A landing that extends the tyre footprint cannot stick the rear axle to the bank',()=>{
  const d=new PlayerDrive(1000,spyder),x=d.road.x+20,h=d.road.h
  d.terrain=tx=>h+Math.max(0,2.8-1.5*(tx-x))
  const v=launch(d,20,-Math.PI/2-d.road.yaw,7)
  assert.ok(groundContact(v,d.road,STEP,d.terrain))
  let landing=0
  for(let i=0;i<482;i++){
    d.step({throttle:i<182?.48:1})
    landing=Math.max(landing,v.ground.landing)
  }
  assert.ok(landing>.5&&v.ground.x-x>10&&v.speed>7)
  assert.equal(v.ground.air,0)
  assert.equal(v.recoveries,0)
})

test('Drivers can cross dry bars beneath open spans but not columns or stone cutwaters',()=>{
  for(const [s,wall] of [[2092,-4.5],[2824,-2.5],[2790,null]]){
    const d=new PlayerDrive(s,spyder)
    const v=launch(d,-8,-Math.PI/2-d.road.yaw,8)
    d.terrain=resident(v.s)
    assert.ok(groundContact(v,d.road,STEP,d.terrain))
    let peak=0
    for(let i=0;i<380;i++){
      d.step({throttle:.5})
      peak=Math.max(peak,v.impact)
      assert.ok(v.ground.base<d.road.h-1.45)
      if(wall!==null)assert.ok(v.offset<wall)
    }
    if(wall===null)assert.ok(v.offset>4&&peak===0)
    else assert.ok(peak>6.8&&v.speed<1)
    assert.equal(v.recoveries,0)
  }
})

test('Roadside collisions follow the exact trees and boulders submitted by each renderer',async()=>{
  const {fieldProps}=await import('../src/field-props.js')
  const {placements}=await import('../src/placement.js')
  const {scenery}=await import('../src/webgl/scenery.js')
  const id=109
  for(const fallback of [false,true]){
    const data=fallback?scenery(id):makeTile(id,true)
    if(!fallback)data.placements=placements(data)
    const field=groundMesh(id,data.ground)
    const tiles=new Map([[id,{field,obstacles:fieldProps(data)}]])
    const floor=terrainContact(tiles,heights,1)
    function at(x,s,y=field(x,s)){
      let radius=0
      floor.obstacles({x,s,y,height:1.16},(cx,cs,r)=>{
        if(Math.hypot(cx-x,cs-s)<.25)radius=Math.max(r,radius)
      })
      return radius
    }
    assert.ok(at(1372.782,19634.386)>1.3)
    assert.equal(at(1372.782,19634.386,62),0)
    // One modelled pine in the detailed stand, one retained billboard
    // from the smaller phone population. Only visible stems are solid.
    assert.equal(at(1353.446,19645.36)>.2,!fallback)
    assert.equal(at(1303.047,19785.702)>.06,fallback)
    tiles.clear()
    assert.equal(at(1372.782,19634.386),0)
  }
})

test('A hit on the shoulder boulder stops the nose with no recovery',async()=>{
  const {fieldProps}=await import('../src/field-props.js')
  const {placements}=await import('../src/placement.js')
  const tile=makeTile(0,true)
  const field=groundMesh(0,tile.ground)
  const obstacles=fieldProps({...tile,placements:placements(tile)})
  for(const car of [undefined,spyder]){
    const d=new PlayerDrive(42,car),v=d.state
    d.terrain=terrainContact(new Map([[0,{field,obstacles}]]),heights,1)
    let peak=0,steering=1
    for(let i=0;i<1100;i++){
      if(v.steer<-.69)steering=0
      d.step({throttle:1,steering})
      peak=Math.max(v.impact,peak)
    }
    assert.ok(peak>5&&v.speed<.12)
    assert.ok(v.offset>8&&v.offset<9.8)
    assert.equal(v.recoveries,0)
  }
})

test('Rejoining across the quay bank and pass layby preserves tyre height through landing and road acquisition',()=>{
  const banks=[['harbour',475,-14],['pass',1360,11],['pass',1360,-11],['pass',1396,-11],['pass',1396,11]]
  for(const [name,u,offset] of banks)for(const spec of [spyder,undefined])for(const direction of [1,-1]){
    const r=path(name,0).at(u),at=lanePosition(r,offset)
    const d=new PlayerDrive(at.s,spec)
    d.terrain=resident(at.s)
    const v=launch(d,at.x-d.road.x,r.yaw+Math.sign(offset)*direction*Math.PI/2-d.road.yaw,direction*7)
    assert.ok(groundContact(v,d.road,STEP,d.terrain))
    let prior=v.ground,air=0
    for(let i=0;i<560;i++){
      d.step({throttle:direction>0?.48:.35})
      const pose=stance(vehicleFrame(v),v.offset,v.steer,v.chassis)
      const rise=pose.base-prior.base,turn=pose.pitch-prior.pitch
      assert.ok(Math.abs(rise)<.046,`${name} height jump ${rise} at ${i}`)
      assert.ok(Math.abs(turn)<.065,`${name} pitch jump ${turn} at ${i}`)
      air=Math.max(air,pose.air||0)
      prior=pose
      if(v.branch===name&&Math.abs(v.offset)<1.9)break
    }
    if(name==='harbour')assert.ok(air>.65)
    assert.equal(v.branch,name)
    assert.ok(Math.abs(v.offset)<1.9)
    assert.equal(v.ground,null)
    assert.equal(v.recoveries,0)
  }
})

// Check the rendered wheel centres as well as the fitted plane. A switch
// between height models can leave the chassis steady but pop a hub.
function crossingMotion(spec,u,offset,yaw,speed,ticks,probe=false){
  const d=new PlayerDrive(0,spec)
  d.place('harbour',u)
  const v=launch(d,offset,yaw,speed)
  d.terrain=resident(v.s)
  groundContact(v,d.road,STEP,d.terrain)
  const shell=new Group()
  for(const prefix of ['wheel','upright'])for(const corner of ['LF','LB','RF','RB']){
    const part=new Group()
    part.name=prefix+corner
    shell.add(part)
  }
  const rig=chassis(new Group(),shell,spec)
  let prev,heave=0,bank=0,hub=0
  for(let i=0;i<ticks;i++){
    if(probe){
      v.u+=speed*STEP
      const r=roadFrame(v)
      v.s=r.s
      assert.ok(groundContact(v,r,STEP,d.terrain))
    }else d.step({throttle:.39})
    const pose=rig.position(v,vehicleFrame(v))
    rig.car.updateMatrixWorld(true)
    const wheels=rig.wheels.map(w=>w.steering.matrixWorld.elements[13])
    if(prev){
      heave=Math.max(heave,Math.abs(prev.base-pose.base))
      bank=Math.max(bank,Math.abs(prev.bank-pose.bank))
      for(let j=0;j<4;j++)hub=Math.max(hub,Math.abs(wheels[j]-prev.wheels[j]))
    }
    prev={base:pose.base,bank:pose.bank,wheels}
  }
  return {heave,bank,hub,u:v.u,offset:v.offset}
}

test('Kerb mounted obliquely keeps both axles on the same tyre arc, entering or leaving',()=>{
  for(const spec of [undefined,spyder])for(const side of [-1,1])for(const rev of [-1,1]){
    for(const deg of [5,16,30,38,65,90])for(const out of [-1,1]){
      const angle=deg*Math.PI/180
      const start=out===1?(deg===5?3.44:1.63):(deg===5?3.67:5.4)
      const t=crossingMotion(spec,475,side*start,-rev*side*out*angle,rev*7,deg===5?105:Math.ceil(85/Math.sin(angle)))
      assert.ok(out*(side*t.offset-start)>.1)
      assert.ok(t.heave<.023&&t.bank<.019&&t.hub<.046,JSON.stringify({side,rev,deg,out,...t}))
    }
  }
})
test('First and last paving panels do not step a wheel up or down on adjoining verge',()=>{
  for(const spec of [undefined,spyder])for(const side of [-1,1])for(const rev of [-1,1]){
    for(const end of [359,791])for(const probe of [false,true]){
      // At 791 m the retaining wall occupies the outer part of the
      // shoulder. Probe its paving directly as well as driving inside it.
      const offset=side*(end===791&&!probe?3.03:3.8)
      const t=crossingMotion(spec,end-2.3*rev,offset,0,rev*7,181,probe)
      assert.ok((t.u-end)*rev>1.3,JSON.stringify({side,rev,end,...t}))
      assert.ok(t.heave<.023&&t.bank<.019&&t.hub<.046,JSON.stringify({side,rev,end,...t}))
    }
  }
})

test('A wider car re-samples the dry harbour bank on the previous footprint after a garage visit',async()=>{
  const {garageLink,startingPoint}=await import('../src/garage.js')
  const r=path('harbour',0).at(475)
  const p=lanePosition(r,-14.3)
  const d=new PlayerDrive(p.s)
  d.terrain=resident(p.s)
  d.parkHere({offset:p.x-d.road.x,steer:r.yaw-Math.PI/2-d.road.yaw,home:{s:r.s,u:475,branch:'harbour'}})
  for(let i=0;i<8;i++)d.step({})
  const ground=d.state.ground
  assert.equal(ground.tread,1)
  const url=garageLink('https://road.invalid','spyder',d.state,1,'high',false,d.lastPavement)
  const {start,parked}=startingPoint(new URL(url).searchParams)
  const next=new PlayerDrive(start,spyder)
  next.terrain=d.terrain
  next.parkHere(parked)
  for(let i=0;i<24;i++){
    const g=next.state.ground
    assert.equal(g.tread,1)
    assert.ok(Math.abs(g.base-ground.base)<.18)
    assert.ok(next.state.tyres.every(t=>t.height>7))
    next.step({})
  }
  // On this 59° bank the tyres then slip. Even in motion they must
  // remain on the bank itself, with no sudden fall through the mesh.
  let previous=next.state.ground
  let hillside=0,onWalk=0
  for(let i=0;i<360;i++){
    next.step({})
    const g=next.state.ground
    assert.ok(Math.abs(g.base-previous.base)<.04)
    // At the toe the front wheels ride raised paving while the rear
    // still rests on the hill. The floor below the midpoint then lies
    // below both axles. Verify the contact plane across that joint.
    const wheels=next.state.tyres
    const road=next.road
    const far=road.branch!=='harbour'||wheels.every(t=>Math.abs(t.offset)>roadLip(road,t.offset)+.46)
    if(far){
      assert.ok(Math.abs(g.base-next.terrain(g.x,g.s))<.12)
      hillside++
    }else if(wheels.every(t=>Math.abs(t.offset)<roadLip(road,t.offset)-.23)){
      assert.ok(Math.abs(g.base-road.h-.126)<.035)
      onWalk++
    }
    const centre=wheels.reduce((sum,t)=>sum+t.height,0)*.25
    assert.ok(Math.abs(g.base-centre)<.004)
    assert.equal(g.tread,1)
    assert.ok(next.state.tyres.every(t=>Math.abs(t.height-g.base)<1.4))
    previous=g
  }
  assert.ok(hillside>150&&onWalk>30)
  assert.ok(next.state.speed>4)
  assert.equal(next.state.recoveries,0)
})

test('The outer verge of a through lane keeps its road at both ends of each fork',()=>{
  for(const [s,speed] of [[5471,4],[6429,-4],[13401,4],[14419,-4]])for(const compact of [false,true]){
    const d=new PlayerDrive(s)
    const v=launch(d,-5.2,0,speed)
    d.terrain=resident(s,compact)
    assert.ok(groundContact(v,d.road,STEP,d.terrain))
    for(let i=0;i<100;i++){
      d.step({})
      assert.equal(v.branch,null,'outer verge at '+s+' tick '+i)
      assert.ok(v.ground&&v.offset< -4&&!v.assistance&&!v.recoveries)
    }
    assert.ok(Math.sign(v.s-s)===Math.sign(speed))
  }
})

test('Neither side of a graded verge kicks the body as a tyre takes weight',()=>{
  for(const [s,side] of [[13145,1],[13159,-1]])for(const speed of [9,-6])for(const angle of [.16,Math.PI/2]){
    const d=new PlayerDrive(s)
    d.terrain=resident(s)
    const v=launch(d,3.29*side,-angle*side*Math.sign(speed),speed)
    let prior=stance(d.road,v.offset,v.steer),worst=0,tilt=0
    for(let i=0;i<220;i++){
      d.step({})
      const p=stance(vehicleFrame(v),v.offset,v.steer,v.chassis)
      worst=Math.max(worst,Math.abs(p.base-prior.base))
      tilt=Math.max(tilt,Math.abs(p.bank-prior.bank))
      prior=p
      if(side*v.offset>4.67)break
    }
    const result=JSON.stringify({s,side,speed,angle,offset:v.offset,worst,tilt})
    assert.ok(v.ground&&side*v.offset>3.84,result)
    assert.ok(worst<.06&&tilt<.07,result)
    assert.equal(v.recoveries,0)
  }
})

test('A tyre facing a high rock cannot fall through to the atlas or catapult the opposite axle',async()=>{
  const {fieldProps}=await import('../src/field-props.js')
  const {placements}=await import('../src/placement.js')
  for(const s of [13284,18324]){
    const id=Math.floor(s/TILE)
    const tile=makeTile(id,true,undefined,false,earthworks(id,false))
    const field=groundMesh(id,tile.ground)
    const obstacles=fieldProps({...tile,placements:placements(tile)})
    const d=new PlayerDrive(s)
    const v=launch(d,-3.5,1.19,14)
    d.terrain=terrainContact(new Map([[id,{field,obstacles}]]),heights,1)
    let before=stance(d.road,v.offset,v.steer).base
    for(let i=0;i<420;i++){
      d.step({throttle:.69})
      const now=stance(vehicleFrame(v),v.offset,v.steer).base
      assert.ok(Math.abs(now-before)<.09,`${s} tick ${i} from ${before} to ${now}`)
      assert.ok(!v.ground||v.ground.air<2)
      before=now
    }
    assert.ok(!v.assistance&&!v.recoveries&&v.offset< -4)
    for(let i=0;i<820;i++)d.step({brake:1})
    // A steep bank can rotate the car as it slides under braking.
    // Require an actual stop, then measure back along the final yaw.
    for(let i=0;i<1180&&v.speed>.1;i++)d.step({brake:1})
    assert.ok(v.speed<=.1)
    for(const g of [0,-1]){
      assert.ok(d.select(g))
      for(let i=0;i<320;i++)d.step({brake:1})
    }
    const stopped=lanePosition(d.road,v.offset)
    const yaw=d.road.yaw+v.steer
    for(let i=0;i<445;i++)d.step({throttle:.54})
    const reversed=lanePosition(d.road,v.offset)
    assert.equal(v.gear,-1)
    const back=(reversed.x-stopped.x)*Math.sin(yaw)-(reversed.s-stopped.s)*Math.cos(yaw)
    assert.ok(!v.ground?.air&&back>.27&&v.longitudinal<0)
    assert.equal(v.recoveries,0)
  }
})

test('Both ends of each fork carry the axles across the real seam in either direction',()=>{
  let changes=0
  for(const name of ['pass','harbour'])for(const compact of [false,true]){
    const line=path(name,0)
    for(const u of [42,58,line.length-58])for(const [offset,yaw,speed] of [
      [-1.4,1.25,8],[-3.25,-1.1,-10],[-2.4,.89,8],[-2,-.89,-7]
    ]){
      const d=new PlayerDrive()
      d.place(name,u)
      const v=launch(d,offset,yaw,speed)
      d.terrain=resident(v.s,compact)
      groundContact(v,d.road,STEP,d.terrain)
      let prev=stance(vehicleFrame(v),v.offset,yaw),leg=v.branch
      let jumps=0
      for(let i=0;i<285;i++){
        d.step({throttle:speed<0?.55:.4})
        const next=stance(vehicleFrame(v),v.offset,v.steer,v.chassis)
        if(leg!==v.branch){
          changes++;jumps++
          assert.ok(Math.abs(next.base-prev.base)<.085&&Math.abs(next.pitch-prev.pitch)<.14,
            JSON.stringify({name,compact,u,offset,yaw,speed,i,delta:next.base-prev.base,pitch:next.pitch-prev.pitch}))
        }
        prev=next;leg=v.branch
        assert.ok(jumps<=1&&!v.assistance&&!v.recoveries)
        if(!leg&&v.offset<2.4)break
      }
    }
  }
  assert.ok(changes>23,'expected actual fork crossings, got '+changes)
})

test('Tyre contact survives landing against a steep face outside the approach taper',()=>{
  for(const [s,side] of [[12928,-1],[11488,-1],[11396,1]]){
    const d=new PlayerDrive(s)
    d.terrain=resident(s)
    const v=launch(d,side*3.3,-side*1.13,18)
    let last=stance(d.road,v.offset,v.steer),stuck=0
    for(let i=0;i<1650;i++){
      d.step(i<273?{throttle:.62}:{brake:1})
      const here=stance(vehicleFrame(v),v.offset,v.steer)
      assert.ok(Math.abs(here.base-last.base)<.18,s+' step '+i)
      stuck=here.air>.01&&last.air===here.air&&here.x===last.x&&here.s===last.s?stuck+1:0
      assert.ok(stuck<3,s+' frozen in flight')
      last=here
    }
    assert.ok(!v.assistance&&!v.recoveries&&!v.ground?.air)
  }
})

test('A stopped tyre on a steep rock stays on the same shelf and can drive backwards',async()=>{
  const {fieldProps}=await import('../src/field-props.js')
  const {placements}=await import('../src/placement.js')
  const id=101,s=18274
  for(const compact of [false,true]){
    const grade=earthworks(id,compact)
    const tile=makeTile(id,true,undefined,compact,grade)
    tile.placements=placements(tile,grade)
    const obstacles=fieldProps(tile)
    const d=new PlayerDrive(s,compact?spyder:undefined)
    d.terrain=terrainContact(new Map([[id,{field:groundMesh(id,tile.ground),obstacles}]]),heights,compact?2:1)
    // The compact set has an additional roadside rock before this
    // shelf. Exercise that collision too, then start beyond it to test
    // the same high face on both meshes.
    if(compact){
      const approach=new PlayerDrive(s,spyder)
      approach.terrain=d.terrain
      const stopped=launch(approach,-3.3,1.30,18)
      let impact=0
      for(let i=0;i<1650;i++){
        approach.step(i<273?{throttle:.62}:{brake:1})
        impact=Math.max(impact,stopped.impact)
        if(i>=750)assert.ok(!stopped.ground&&stopped.tyres.every(t=>t.grip>0))
      }
      assert.ok(impact>8&&stopped.speed===0)
      const before=lanePosition(approach.road,stopped.offset)
      assert.ok(approach.select(-1))
      for(let i=0;i<320;i++)approach.step({brake:1})
      for(let i=0;i<360;i++)approach.step({throttle:.55})
      assert.ok(lanePosition(approach.road,stopped.offset).x>before.x+.45&&stopped.longitudinal<0)
      assert.equal(stopped.recoveries,0)
    }
    const v=launch(d,compact?-7:-3.3,1.30,18)
    if(compact)assert.ok(groundContact(v,d.road,STEP,d.terrain))
    for(let i=0;i<1650;i++){
      d.step(i<273?{throttle:.62}:{brake:1})
      if(i>=750)assert.ok(v.ground?.tread===1,'wheel unload at '+i+' compact '+compact)
    }
    assert.equal(v.speed,0)
    const at=v.ground.x
    assert.ok(d.select(-1))
    for(let i=0;i<320;i++)d.step({brake:1})
    for(let i=0;i<240;i++)d.step({throttle:.55})
    assert.ok(lanePosition(d.road,v.offset).x>at+.45&&v.longitudinal<0)
    assert.equal(v.recoveries,0)
  }
})

test('The pass lay-by keeps asphalt grip right across the widened seal',()=>{
  for(const offset of [3.5,5.8,6.8,-5.8]){
    const d=new PlayerDrive(13400)
    d.place('pass',1360)
    const v=d.state
    v.offset=offset
    groundContact(v,d.road,STEP,()=>d.road.h-.13)
    for(const t of v.tyres){
      assert.equal(t.soil,offset<0?1:0)
      assert.ok(offset<0?t.grip<.5:t.grip>.86)
    }
    assert.equal(v.loose,offset<0?1:0)
  }
})

test('Lamp bases, stepped alleys and parked winter cars stop the bumper on their own tier',()=>{
  for(const [branch,u,off,angle,compact] of [
    ['harbour',541,-10.193,0,false],['harbour',489,-10,0,true],
    ['harbour',526.4,4.771,0,false],['harbour',526.4,4.81,0,true],
    ['pass',1332.89,6.2,-Math.PI/2,false]
  ]){
    const d=new PlayerDrive(0)
    d.place(branch,u)
    d.terrain=resident(d.state.s,compact)
    const v=launch(d,off,angle,angle?7:11)
    groundContact(v,d.road,STEP,d.terrain)
    let peak=0
    for(let i=0;i<115;i++){
      d.step({throttle:.25})
      peak=Math.max(v.impact,peak)
    }
    assert.ok(peak>1,'no impact at '+u+' offset '+off)
    assert.equal(v.recoveries,0)
  }
})

test('Repeated resting contact at the quay preserves the exact parked coordinates',()=>{
  const d=new PlayerDrive()
  d.place('harbour',529.4)
  const v=d.state
  v.offset=4.771-.86
  const at=[v.s,v.u,v.offset]
  for(let i=0;i<360;i++)d.step({})
  assert.deepEqual([v.s,v.u,v.offset],at)
  assert.equal(v.impact,0)
  assert.equal(v.recoveries,0)
})
