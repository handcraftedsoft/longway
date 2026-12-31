import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3,Ray,Group} from 'three/webgpu'
import {PlayerDrive} from '../src/player-drive.js'
import {STEP} from '../src/drive.js'
import {groundContact} from '../src/offroad.js'
import {mountainFloor,groundMesh,terrainContact} from '../src/terrain-contact.js'
import {outerGround,outerPatch,outskirts,rim} from '../src/hinterland.js'
import {frame,LENGTH,LANE,TILE} from '../src/route.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {BLOCK,U,V} from '../src/mountain-grid.js'
import spyder from '../src/valdora.json' with {type:'json'}

function flat(d,off,speed=0,heading=0){
  const v=d.state
  const h=d.road.h
  d.terrain=()=>h
  Object.assign(v,{offset:off,steer:heading-d.road.yaw,speed,longitudinal:speed,parked:!speed})
  assert.ok(groundContact(v,d.road,STEP,d.terrain))
  return v
}
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} vs ${b}`)

test('A driver can leave in either direction, keep driving cross-country, park and request the only reset',()=>{
  for(const [side,body] of [[-1,spyder],[1,undefined]]){
    const d=new PlayerDrive(1400,body)
    const v=flat(d,side*83,13,-side*Math.PI/2)
    const start=v.ground.x
    assert.equal(d.pilot(true),false)
    for(let i=0;i<24*32;i++){
      d.tick(1/24,{throttle:1})
      assert.ok(v.ground&&!v.assistance&&v.recoveries===0)
      near(v.ground.yaw,-side*Math.PI/2)
      near(v.s,1400)
    }
    assert.ok(side*(v.ground.x-start)>265)
    for(let i=0;i<110;i++)d.tick(1/24,{brake:1})
    const stop=v.ground.x
    for(let i=0;i<48;i++)d.tick(.25,{})
    near(v.ground.x,stop)
    assert.equal(v.recoveries,0)
    assert.equal(v.speed,0)
    d.recover()
    assert.equal(v.offset,LANE)
    assert.equal(v.recoveries,1)
    assert.ok(!v.ground&&!v.assistance)
  }
})

test('Explicit recovery keeps the mountain leg and lap after losing branch coordinates',()=>{
  for(const lap of [0,3]){
    const d=new PlayerDrive(lap*LENGTH+13800)
    d.place('pass',1360)
    const h=d.road.h
    const v=flat(d,9.99,5,d.road.yaw-Math.PI/2)
    d.step({})
    assert.equal(v.branch,null)
    assert.ok(v.ground)
    near(v.ground.base,h-.003,.01)
    assert.ok(Math.abs(v.ground.base-d.road.h)>60)
    d.recover()
    assert.equal(v.branch,'pass')
    assert.equal(v.u,1360)
    assert.equal(Math.floor(v.s/LENGTH),lap)
    near(d.road.h,h)
    assert.equal(v.gear,1)
  }
})

test('A constant two-axis slope does not twist the springs and a loose steep bank cannot hold the car',()=>{
  const d=new PlayerDrive(1000),v=flat(d,25)
  const {x,s}=v.ground
  d.terrain=(u,q)=>d.road.h+.4*(q-s)+.4*(u-x)
  for(let i=0;i<12;i++)assert.ok(groundContact(v,d.road,STEP,d.terrain))
  for(const tyre of v.tyres)near(tyre.bump,0)
  near(Math.tan(v.ground.pitch),.4)
  near(Math.tan(v.ground.bank),.4*Math.cos(v.ground.pitch))
  d.terrain=u=>d.road.h+u-x
  assert.ok(groundContact(v,d.road,STEP,d.terrain))
  for(let i=0;i<75;i++)d.step({})
  assert.ok(v.lateral>.25&&v.ground.x<x-.05)
})

test('Steering in flight applies no yaw, returning above the asphalt does not end that flight',()=>{
  const d=new PlayerDrive(1000)
  const v=flat(d,18,.7)
  const {base,yaw}=v.ground
  d.terrain=()=>base-10
  for(let i=0;i<84;i++)d.step({steering:1})
  assert.ok(v.ground.air>8&&v.ground.vertical<-3)
  near(v.ground.yaw,yaw,.0001)
  v.offset=3.72
  Object.assign(v.ground,{base:d.road.h+.99,air:1,vertical:-2})
  assert.ok(groundContact(v,d.road,STEP,d.terrain))
  assert.ok(v.ground.base>d.road.h+.95&&v.ground.air>.85)
  v.offset=2
  for(let i=0;i<120;i++)groundContact(v,d.road,STEP,d.terrain)
  assert.equal(v.ground,null)
})

test('Deep water stops vertical and horizontal velocity, without a forced recovery',()=>{
  const d=new PlayerDrive(8350),v=flat(d,280)
  d.terrain=()=>-26
  for(let i=0;i<144;i++)d.tick(1/24,{throttle:1})
  assert.ok(v.ground&&v.ground.immersed===1)
  near(v.ground.base,4.1-.68)
  assert.equal(v.ground.vertical,0)
  assert.equal(v.ground.air,0)
  assert.equal(v.ground.tread,0)
  near(v.speed,0)
  assert.equal(v.recoveries,0)
})

test('Grid samples follow displaced triangles, ceilings and the dense mountain diagonal',()=>{
  // Two rising planes with a folded, overhanging cliff between them.
  const p=new Float32Array([0,10,0,4,10,0,0,19,0,4,19,0, 2,12,-180,6,12,-180,2,21,-180,6,21,-180])
  const floor=groundMesh(36,{p})
  near(floor(3,36*TILE+90),20)
  near(floor(3,36*TILE+90,12),11)
  near(floor(5,37*TILE,17),12)
  assert.equal(floor(7,36*TILE+90),-Infinity)
  const elevations=new Uint16Array(BLOCK)
  elevations.set([0,0,1,0]);elevations.fill(2048,4)
  elevations[5]=2048+16*4
  elevations[4+U+1]=2048+16*9
  elevations[4+U+2]=2048+16
  assert.ok(V>=2)
  const sample=mountainFloor(elevations)
  for(const lap of [-1,0,27]){
    const x=-rim+.5*21600/12288,s=lap*LENGTH-8100+.5*LENGTH/24576
    near(sample(x,s),.5)
    near(sample(x+.25*21600/12288,s-.25*LENGTH/24576),2.25)
    near(sample(x-.25*21600/12288,s+.25*LENGTH/24576),4.75)
  }
})

test('The rolling terrain beyond the survey has no side wall, and physics matches its visible triangles',()=>{
  let released=0
  const scene=new Group()
  const land=outskirts(scene,buf=>{
    const mesh=new Group()
    mesh.geometry={dispose(){released++}}
    mesh.dispose=()=>{}
    assert.ok(buf.p.every(Number.isFinite)&&buf.idx.length>1024)
    return mesh
  })
  land.update({x:84,s:44},0)
  assert.equal(scene.children.length,0)
  for(const side of [-1,1])for(const distance of [0,432,432*82]){
    const x=side*(rim+distance),s=432*68
    const {p,idx}=outerPatch(x,s)
    const ray=new Ray(new Vector3(14.29*side,500,-4.29),new Vector3(0,-1,0))
    const hit=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3()
    let y
    for(let i=0;i<idx.length;i+=3){
      if(ray.intersectTriangle(a.fromArray(p,3*idx[i]),b.fromArray(p,3*idx[i+1]),c.fromArray(p,3*idx[i+2]),true,hit))y=hit.y
    }
    near(y,outerGround(x+side*14.29,s+4.29),.00002)
    near(y,outerGround(x+side*14.29,s+4.29-LENGTH*37),.00002)
    land.update({x,s},s-9)
    land.update({x,s},s+7)
    assert.equal(scene.children.length,1)
    assert.equal(scene.children[0].position.z,7)
  }
  land.update(null,0)
  assert.equal(released,6)
  assert.equal(scene.children.length,0)
})

test('The verge handoff never cuts an exterior arm in either direction, even in Drone',()=>{
  for(const s of [1000,15500])for(const view of [0,1,4,5,6]){
    const d=new PlayerDrive(s),v=d.state,h=frame(s).h
    const lens=new PerspectiveCamera(50,16/9,.04,41000),director=new Director(view)
    Object.assign(v,{offset:3.759,steer:-.48})
    const shoot=()=>{
      const {shot}=director.frame(v,1/24)
      frameCar(lens,v,shot)
      assert.ok(lens.matrixWorld.elements.every(Number.isFinite))
      v.time+=1/24
      return lens.position.clone()
    }
    const on=shoot()
    v.offset=3.761
    assert.ok(groundContact(v,d.road,STEP,()=>h))
    assert.ok(v.ground)
    assert.ok(shoot().distanceTo(on)<.15)
    let off
    for(let i=0;i<44;i++)off=shoot()
    v.offset=3.759
    assert.ok(groundContact(v,d.road,STEP,()=>h))
    assert.equal(v.ground,null)
    assert.ok(shoot().distanceTo(off)<.15)
  }
})

test('Entering deep water across either end of the sea mesh cannot teleport a car up to its surface',()=>{
  for(const direction of [1,-1]){
    const s=direction===1?18799.996:1700.004
    const d=new PlayerDrive(s),v=d.state
    d.terrain=terrainContact(new Map(),new Uint16Array(),1)
    const x=-rim-30
    Object.assign(v,{offset:x-d.road.x,steer:-d.road.yaw,speed:2,longitudinal:2*direction,parked:false})
    assert.ok(groundContact(v,d.road,STEP,d.terrain))
    assert.ok(v.ground.base< -45&&v.ground.depth===0)
    for(let j=0;j<480;j++){
      const h=v.ground.base
      d.step({})
      assert.ok(v.ground&&v.ground.immersed===1)
      assert.ok(Math.abs(v.ground.base-h)<.01,'abrupt change at '+v.s+' by '+(v.ground.base-h))
      assert.equal(v.ground.tread,0)
    }
    assert.ok((v.s-s)*direction>0)
    near(v.ground.x,x,.1)
    assert.equal(v.recoveries,0)
    assert.ok(!v.assistance)
  }
})
