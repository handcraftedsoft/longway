import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,Vector3,Texture} from 'three/webgpu'
import {uniform} from 'three/tsl'
import {Drive} from '../src/drive.js'
import {frame,originAt,verge,gravelBay,LENGTH} from '../src/route.js'
import {barrier} from '../src/barrier.js'
import {lanePosition} from '../src/turnoffs.js'
import {stance} from '../src/stance.js'
import {Tracks,skidLife,skidPower} from '../src/tyre-trails.js'
import {Quads,capacity,traces,weatherBudget} from '../src/traces.js'
import {flurryField,bonnet} from '../src/flurry.js'
import dimensions from '../src/coachwork.json' with {type:'json'}
import gt from '../src/valdora.json' with {type:'json'}

function rig(v,r){
  const body=new Object3D(),car=new Object3D()
  v.origin=originAt(v.s)
  const at=lanePosition(r,v.offset)
  const plane=stance(r,v.offset,v.steer,v.chassis)
  const {rearTrack,tread,wheelbase}=v.chassis??dimensions
  car.position.set(at.x,plane.base,v.origin-at.s)
  car.rotation.set(plane.pitch,plane.yaw,plane.bank,'YXZ')
  const rear=side=>({steering:{position:new Vector3(side*rearTrack/2,tread-.005,wheelbase/2)}})
  return {body,car,wheels:[null,rear(-1),null,rear(1)]}
}
function motion(d,g,tracks,control){
  d.tick(1/24,control)
  const v=d.state,r=d.road,auto=rig(v,r)
  g.begin(g.budget,v.origin)
  tracks.update(v,r,auto,v.time,1/24,g)
  return g.submit()
}

test('A compact Low batch fits in 80 KiB and does not grow with the length of the drive',()=>{
  for(const small of [false,true]){
    let size=0
    for(const quality of ['low','medium','high','film']){
      const b=weatherBudget(quality,small),g=new Quads(b)
      const bytes=g.data.byteLength+g.geometry.index.array.byteLength
      if(small&&quality==='low')assert.ok(bytes<80*1024)
      assert.ok(bytes>size)
      assert.ok(g.geometry.index.count===6*capacity(b))
      assert.ok(capacity(b)*4<65536)
      size=bytes
    }
    assert.ok(size<458*1024)
  }
})

test('Changing quality replaces the batch once and returns its old geometry',()=>{
  const d=new Drive(14228),v=d.state,r=d.road
  const fx=traces({auto:rig(v,r),assets:{clouds:new Texture()},light:{shade:uniform(0),gold:uniform(0)}},'low')
  const mesh=fx.group.children[0]
  assert.equal(fx.group.children.length,1)
  const first=mesh.geometry
  let retired=0
  first.addEventListener('dispose',()=>retired++)
  for(const quality of ['low','low','high','low']){
    d.tick(1/24)
    fx.update(v,d.road,v.time,quality)
    assert.equal(mesh.geometry.getIndex().count,capacity(weatherBudget(quality))*6)
    assert.ok(fx.count>50)
  }
  assert.equal(retired,1)
  assert.notEqual(mesh.geometry,first)
})

test('Wide gravel bays keep an escape margin in both cars and safely feed back into the right lane',()=>{
  const limits=weatherBudget('low',true)
  for(const start of [941,3610,17124,24360,31084]){
    for(const chassis of [undefined,gt])for(const lap of [0,2]){
      const d=new Drive(start+lap*LENGTH,chassis)
      const g=new Quads(limits),tracks=new Tracks(limits)
      let highest=0,air=0
      for(let i=0;i<421;i++){
        const n=motion(d,g,tracks,{steering:1,throttle:.59})
        const {offset,steer}=d.state,r=d.road
        highest=Math.max(highest,offset)
        air=Math.max(air,n)
        if(offset>2.46){
          assert.ok(verge(r,1)>offset+1.42,r.s)
          assert.ok(!barrier(r,1))
          assert.ok(Math.abs(steer)<.17)
        }
        assert.ok(n<=limits.particles)
        assert.equal(tracks.n,0)
      }
      assert.ok(air>13)
      assert.ok(highest>3.13&&highest<3.362)
      assert.ok(d.state.offset<2.396)
      assert.equal(g.used,0)
    }
  }
  for(const d of [2780,5585,7980,12130,14200,18890,25700])assert.equal(gravelBay(d),0)
})

test('Hard braking lays down two real tyre-width strips. Camera cuts cannot extend or move them',()=>{
  const limits=weatherBudget('low',true)
  for(const chassis of [undefined,gt]){
    const g=new Quads(limits),tracks=new Tracks(limits),d=new Drive(1730,chassis)
    const geometry=g.geometry
    for(let i=0;i<5;i++)assert.equal(motion(d,g,tracks,{brake:.46}),0)
    assert.equal(skidPower(d.state),0)
    for(let i=0;i<98;i++)motion(d,g,tracks,{brake:1})
    assert.ok(tracks.n>24)
    assert.equal(d.state.speed,0)
    assert.equal(g.submit(),(tracks.n-1)*2)
    const [x,,z]=g.data
    const w=Math.hypot(g.data[9]-x,g.data[11]-z)
    assert.ok(w>.169&&w<.2)
    const left=tracks.contacts[0].left,right=tracks.contacts[0].right
    assert.ok(Math.abs(Math.hypot(left.x-right.x,left.z-right.z)-(chassis??dimensions).rearTrack)<.003)
    const v=d.state,r=d.road,auto=rig(v,r)
    const old=g.data.slice(0,g.used)
    g.begin(limits,v.origin)
    tracks.update(v,r,auto,v.time,0,g)
    assert.deepEqual(g.data.slice(0,g.used),old)
    g.begin(limits,v.origin+1800)
    tracks.update(v,r,auto,v.time,0,g)
    assert.ok(Math.abs(g.data[2]-z-1800)<.0003)
    for(let i=0;i<skidLife*24;i++)motion(d,g,tracks,{brake:1})
    assert.equal(g.submit(),0)
    assert.equal(geometry,g.geometry)
    assert.equal(tracks.n,0)
  }
})

test('Wet flakes sit on both bonnet profiles, settle on the road and stay still during a paused exposure',()=>{
  for(const chassis of [gt,undefined]){
    const limits=weatherBudget('medium',true)
    const g=new Quads(limits)
    const d=new Drive(14222,chassis)
    const v=d.state,r=frame(v.s),auto=rig(v,r)
    let origin=v.origin
    const snapshot=time=>{
      g.begin(limits,origin)
      flurryField(v,r,auto,time,1,g)
      assert.ok(g.submit()>95)
      return g.data.slice(0,g.used)
    }
    const a=snapshot(v.time)
    assert.deepEqual(snapshot(v.time),a)
    assert.notDeepEqual(snapshot(v.time+.13),a)
    origin+=1800
    const shifted=snapshot(v.time)
    assert.equal(shifted.length,a.length)
    let bonnetHits=0,roadHits=0
    for(let k=0;k<18;k++){
      const buf=snapshot(v.time+k*.156)
      for(let i=0;i<buf.length;i+=36){
        if(buf[i+5]<4)continue
        if(buf[i+1]>r.h+.46)bonnetHits++
        else roadHits++
      }
    }
    assert.ok(bonnetHits>22&&roadHits>13)
    for(let i=2;i<a.length;i+=9)assert.ok(Math.abs(shifted[i]-a[i]-1800)<.00023)
    g.begin(limits,origin)
    flurryField(v,r,auto,v.time,0,g)
    assert.equal(g.submit(),0)
  }
  assert.ok(bonnet(true,.02,-1.32).h-bonnet(true,.35,-1.32).h>.05)
  assert.ok(bonnet(false,.05,-1.32).h>bonnet(false,.05,-1.56).h+.05)
})
