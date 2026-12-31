import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3,Ray,Box3} from 'three'
import {makeTile} from '../src/tiles.js'
import {earthworks} from '../src/italy/earthworks.js'
import {masonry} from '../src/italy/kit.js'
import {footing} from '../src/footing.js'
import {forkGrove} from '../src/italy/fork-grove.js'
import {pattern} from '../src/italy/patterns.js'
import {PlayerDrive} from '../src/player-drive.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {lanePosition} from '../src/turnoffs.js'
import {bareGround} from '../src/offroad.js'
import {TILE,route} from '../src/route.js'
import {bridges} from '../src/bridge.js'

test('An exterior lens moves around the piers continuously when passing beside a span',()=>{
  const d=new PlayerDrive(2794)
  d.terrain=()=>2.42
  d.parkHere({offset:7.2,steer:0,level:2.42})
  const v=d.state,g=v.ground
  assert.ok(g&&g.base<d.road.h-2.9)
  const camera=new PerspectiveCamera(45,16/9)
  const shot={side:.77,height:4,back:10.1,view:1}
  let prior
  for(let i=0;i<=96;i++){
    // Pass the support at 2800 while steering across the axis of the
    // camera arm. Both the bearing and the preferred side change.
    g.s=v.s=2794+i*.125
    g.x=route(v.s).x+v.offset
    g.yaw=-i*.002
    v.time+=1/24
    frameCar(camera,v,shot)
    if(prior)assert.ok(camera.position.distanceTo(prior)<1.25,'jump at '+v.s)
    prior=camera.position.clone()
  }
})

test('Manual exterior cameras see a car passing beneath the SH80 girders, in either direction',()=>{
  const station=2790,id=Math.floor(station/TILE)
  const faces=bridges(id)
  assert.ok(faces.length)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  for(const steer of [0,Math.PI,Math.PI*.5,-Math.PI*.5])for(const mode of [0,1,4,5,6]){
    const drive=new PlayerDrive(station)
    drive.terrain=bareGround
    drive.parkHere({offset:1.36,steer,level:2.42})
    const v=drive.state,{x,s,base}=v.ground
    assert.ok(base<drive.road.h-2.9)
    v.origin=id*TILE
    const camera=new PerspectiveCamera(45,16/9)
    const {shot}=new Director(mode).frame(v,1/24,camera.aspect)
    assert.equal(shot.view,mode)
    frameCar(camera,v,shot)
    const belt=new Vector3(x,base+.62,v.origin-s)
    const ndc=belt.clone().project(camera)
    assert.ok(Math.abs(ndc.x)<.9&&Math.abs(ndc.y)<.9)
    const ray=new Ray(belt,camera.position.clone().sub(belt).normalize())
    const distance=belt.distanceTo(camera.position)
    assert.ok(distance>3.2)
    for(const {data:{idx,p}} of faces)for(let i=0;i<idx.length;i+=3){
      a.fromArray(p,3*idx[i])
      b.fromArray(p,3*idx[i+1])
      c.fromArray(p,3*idx[i+2])
      if(ray.intersectTriangle(a,b,c,false,hit))
        assert.ok(belt.distanceTo(hit)>distance,`deck in view ${mode} at yaw ${steer}`)
    }
    assert.equal(v.recoveries,0)
  }
})

test('Manual Touring and Drone can see the car between the chestnuts over both Porto Lario approaches',()=>{
  const grade=earthworks(30,false)
  const tile=makeTile(30,true,undefined,false,grade)
  const m=masonry(grade)
  forkGrove(m,grade.line,footing(tile.ground,tile.id),tile,[])
  const limbs=[]
  for(const {layer,data:{p,ink,idx}} of m.finish()){
    if(layer!=='structure')continue
    const point=i=>new Vector3().fromArray(p,idx[i]*3)
    for(let i=0;i<idx.length;i+=3){
      if(ink[idx[i]*4+3]!==pattern.bark)continue
      const a=point(i),b=point(i+1),c=point(i+2)
      limbs.push({a,b,c,box:new Box3().setFromPoints([a,b,c])})
    }
  }
  assert.ok(limbs.length>100)
  const hit=new Vector3(),car=new Vector3(),ray=new Ray()
  const eye=new PerspectiveCamera(45,16/9)
  const line=grade.line
  for(const branch of [false,true])for(const u of [48,53,56,57,57.5,58,64,70,73,74.5,75,76.5,81,98]){
    const d=new PlayerDrive(line.from+u,undefined,{rolling:true})
    if(branch)d.place('harbour',u)
    const v=d.state,r=d.road
    Object.assign(v,{origin:tile.base,speed:14,longitudinal:14})
    for(const view of [4,6])for(const offset of [1.63,2.25,-1.54,-2.25]){
      v.offset=offset
      const {x,s}=lanePosition(r,offset)
      const {shot}=new Director(view).frame(v,1/24,eye.aspect)
      frameCar(eye,v,shot)
      car.set(x,r.h+.96,tile.base-s)
      const reach=eye.position.distanceTo(car)
      ray.origin.copy(eye.position)
      ray.direction.subVectors(car,eye.position).normalize()
      for(const {a,b,c,box} of limbs){
        if(ray.intersectsBox(box)&&ray.intersectTriangle(a,b,c,false,hit)){
          assert.ok(hit.distanceTo(eye.position)>reach,'branch '+branch+' at '+u+' view '+view+' offset '+offset)
        }
      }
    }
  }
})

test('Portrait keeps the arriving car clear of steel beams and stone haunches from either bank',()=>{
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  const up=new Vector3(0,1,0)
  for(const s of [2750,2866,2075]){
    const id=Math.floor(s/TILE),faces=bridges(id)
    assert.ok(faces.length)
    for(const side of [-1,1]){
      const drive=new PlayerDrive(s),v=drive.state
      drive.terrain=bareGround
      drive.parkHere({offset:side<0?-6.5:7,steer:side*Math.PI/2-drive.road.yaw,level:3.74})
      const {x,base,yaw}=v.ground
      v.origin=id*TILE
      const camera=new PerspectiveCamera(45,16/9)
      const {shot}=new Director(5).frame(v,1/24,camera.aspect)
      frameCar(camera,v,shot)
      const centre=new Vector3(x,base,v.origin-s)
      const clip=centre.clone().addScaledVector(up,.84).project(camera)
      assert.ok(Math.abs(clip.x)<.8&&Math.abs(clip.y)<.8)
      assert.ok(centre.distanceTo(camera.position)>3.2)
      const {x:eye,y,z}=camera.position
      assert.ok(y>drive.terrain(eye,v.origin-z)+.18)
      for(const axle of [-1.53,0,1.53])for(const left of [-.66,0,.66])for(const h of [.45,.88,1.27]){
        const belt=new Vector3(left,h,axle).applyAxisAngle(up,yaw).add(centre)
        const dist=camera.position.distanceTo(belt)
        const ray=new Ray(camera.position,belt.clone().sub(camera.position).normalize())
        for(const {data:{p,idx}} of faces)for(let i=0;i<idx.length;i+=3){
          a.fromArray(p,3*idx[i])
          b.fromArray(p,3*idx[i+1])
          c.fromArray(p,3*idx[i+2])
          if(ray.intersectTriangle(a,b,c,false,hit))
            assert.ok(camera.position.distanceTo(hit)>dist,'bridge between Portrait and car at '+s+' side '+side)
        }
      }
      assert.equal(v.recoveries,0)
    }
  }
})

test('The drone and portrait arm ease past low abutments and clear the deck when climbing the opposite bank',()=>{
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  for(const s of [2075,2750,2790]){
    const id=Math.floor(s/TILE),faces=bridges(id)
    for(const side of [-1,1]){
      const drive=new PlayerDrive(s),v=drive.state
      drive.terrain=bareGround
      drive.parkHere({offset:side*10,steer:side*Math.PI/2-drive.road.yaw})
      Object.assign(v,{origin:id*TILE,speed:10,longitudinal:10,gear:2,shiftFrom:2,shiftTo:2,parked:false})
      const rigs=[5,6].map(mode=>({director:new Director(mode),camera:new PerspectiveCamera(45,16/9)}))
      for(let i=0;i<63;i++){
        const g=v.ground,belt=new Vector3(g.x,g.base+.65,v.origin-g.s)
        for(const rig of rigs){
          const {camera,director,previous}=rig
          const at='mode '+director.mode+', station '+s+', side '+side+', frame '+i
          frameCar(camera,v,director.frame(v,1/24,camera.aspect).shot)
          if(previous)assert.ok(camera.position.distanceTo(previous)<1.65,'arm jumped at '+at)
          const clip=belt.clone().project(camera)
          assert.ok(Math.abs(clip.x)<.8&&Math.abs(clip.y)<.8,'lost car at '+at)
          const arm=camera.position.clone().sub(belt),dist=arm.length()
          const ray=new Ray(belt,arm.normalize())
          for(const {data:{p,idx}} of faces)for(let i=0;i<idx.length;i+=3){
            a.fromArray(p,3*idx[i])
            b.fromArray(p,3*idx[i+1])
            c.fromArray(p,3*idx[i+2])
            if(ray.intersectTriangle(a,b,c,false,hit))
              assert.ok(hit.distanceTo(belt)>dist,'bridge between car and eye at '+at)
          }
          rig.previous=camera.position.clone()
        }
        drive.tick(1/24,{throttle:.45})
      }
      if(s===2790)assert.ok(-v.offset*side>11,'failed to exit the span')
      assert.equal(v.recoveries,0)
    }
  }
})
