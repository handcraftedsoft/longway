import test from 'node:test'
import assert from 'node:assert/strict'
import {LENGTH,frame,originAt,route,TILE,LANE} from '../src/route.js'
import {path,layby,roadFrame} from '../src/turnoffs.js'
import {lakeWalls} from '../src/italy/berths.js'
import {PlayerDrive} from '../src/player-drive.js'
import {collide} from '../src/road-contact.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {PerspectiveCamera} from 'three/webgpu'

test('the main survey has sustained S-bends, climbs and drivable curvature across tile and lap boundaries',()=>{
  for(const lap of [0,1,145]){
    const base=lap*LENGTH
    let prev=frame(base),bearing=prev.yaw,last=0,turns=0,tight=0
    let metres=0,rise=0,sharpest=0,steepest=0
    for(let s=base+1;s<=base+LENGTH;s++){
      const r=frame(s)
      const dh=r.h-prev.h
      const distance=Math.hypot(1,dh,r.x-prev.x)
      const k=(r.yaw-prev.yaw)/distance
      if(k*last<0){
        const angle=Math.abs(prev.yaw-bearing)
        if(angle>Math.PI/9)turns++
        if(angle>Math.PI/6)tight++
        bearing=prev.yaw
      }
      last=k
      metres+=distance
      rise+=Math.max(0,dh)
      sharpest=Math.max(sharpest,Math.abs(k))
      steepest=Math.max(steepest,Math.abs(r.pitch))
      if(s%TILE===0){
        const a=route(s-.001),b=route(s+.001)
        assert.ok(Math.hypot(a.x-b.x,a.h-b.h)<.0023)
        assert.ok(Math.abs(originAt(s)-s)<=900)
      }
      prev=r
    }
    assert.ok(metres>34200&&rise>410)
    assert.ok(turns>=100&&tight>=48)
    assert.ok(sharpest<1/72&&steepest<.125)
  }
})

test('four tight reversing switchbacks protect the drop and keep the summit pull-off',()=>{
  for(const lap of [0,2,18]){
    const line=path('pass',lap*LENGTH)
    assert.ok(line.length>2630)
    for(const u of [471,868,1877,2273]){
      const r=line.at(u)
      assert.ok(Math.abs(line.at(u-74).yaw-line.at(u+74).yaw)>2.75)
      assert.ok(1/Math.abs(r.k)<33&&1/Math.abs(r.k)>25)
      const sides=line.rails.filter(([a,b])=>a<=u&&b>=u).map(p=>p[2])
      assert.ok(sides.length>0)
      const d=new PlayerDrive(r.s)
      assert.ok(d.place('pass',u))
      for(const side of sides){
        const v=d.state
        Object.assign(v,{offset:side*4.1,longitudinal:9,lateral:-3*side,steer:0})
        collide(v,roadFrame(v))
        assert.ok(v.impact>2.9&&Math.abs(v.offset)<3.4)
      }
    }
    assert.ok(layby(1360)>2.5)
    assert.ok(line.at(1360).h>240)
    assert.ok(line.at(1170).yaw-line.at(1099).yaw<-.15)
  }
})

test('Porto Lario follows the lakeshore and stops the car at the stone and garden walls',()=>{
  const line=path('harbour',0)
  assert.ok(line.length>1040)
  assert.ok(line.at(706).yaw-line.at(782).yaw>.38)
  assert.ok(line.at(846).yaw-line.at(782).yaw>.39)
  for(const [a,b,x,w] of lakeWalls){
    const d=new PlayerDrive(),side=Math.sign(x)
    d.place('harbour',(a+b)/2)
    const v=d.state
    Object.assign(v,{offset:x,longitudinal:5,lateral:-side*2})
    collide(v,d.road)
    assert.ok(v.impact>1)
    assert.ok(Math.abs(v.offset)+.8<=Math.abs(x)-w+.001)
  }
})

test('a long side view stays clear of chevrons and trees on the manual line',()=>{
  const eye=new PerspectiveCamera(36,16/9,.06,41000)
  for(const [branch,view,spots] of [['pass',5,[444,467,491,850,882,905]],['harbour',4,[785,790,795]]]){
    const d=new PlayerDrive()
    const line=path(branch,0)
    for(const u of spots)for(const aspect of [16/9,.46])for(const steer of [-.18,0,.18]){
      d.place(branch,u)
      const v=d.state
      Object.assign(v,{steer,offset:LANE,origin:originAt(v.s)})
      eye.aspect=aspect
      const {shot}=new Director(view).frame(v,0,aspect)
      frameCar(eye,v,shot)
      const p=line.at(u-shot.back)
      const distance=(eye.position.x-p.x)*Math.cos(p.yaw)+(v.origin-eye.position.z-p.s)*Math.sin(p.yaw)
      assert.ok(distance<4.7,`${branch} at ${u} with aspect ${aspect}, eye ${distance}m from centreline`)
    }
  }
})

test('manual Drone crosses the taper in the same place as the through camera',()=>{
  const eye=new PerspectiveCamera(36,16/9,.06,41000)
  for(const id of ['pass','harbour']){
    const d=new PlayerDrive()
    const line=path(id,0)
    for(const u of [0,7,line.length-7,line.length]){
      d.place(id,u)
      const v=d.state
      const r=d.road
      const s=r.s+r.ns*v.offset
      const through={...v,branch:null,u:0,s,offset:r.x+r.nx*v.offset-route(s).x}
      const position=state=>{
        frameCar(eye,state,new Director(6).frame(state,0).shot)
        return eye.position.clone()
      }
      const gap=position(through).distanceTo(position(v))
      assert.ok(gap<.02,`${id} ${u} jumps ${gap}m`)
    }
  }
})
