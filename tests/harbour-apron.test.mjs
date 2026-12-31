import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PlayerDrive} from '../src/player-drive.js'
import {STEP} from '../src/drive.js'
import {lanePosition} from '../src/turnoffs.js'
import {roadLip,readContacts,surface,advanceRoad} from '../src/road-contact.js'
import {groundContact} from '../src/offroad.js'
import {frame} from '../src/route.js'

function park(u,off,heading){
  const d=new PlayerDrive()
  d.place('harbour',u)
  const v=d.state,r=d.road
  v.offset=off
  v.steer=heading
  readContacts(v,r)
  const road=v.loose
  groundContact(v,r,STEP)
  return {r,road,field:v.loose,level:v.ground?.base-r.h}
}

test('Both axles share the grip of the painted Porto Lario fan in either direction',()=>{
  for(const yaw of [0,Math.PI]){
    const {r,road,field,level}=park(18+2/3,4.4,yaw)
    assert.equal(road,0)
    assert.equal(field,0)
    assert.ok(Math.abs(level-.011)<.012)
    assert.ok(Math.abs(surface(r,4.4)-.0112)<.001)
    assert.ok(Math.abs(surface(r,5.79)+.06668)<.001)
    assert.ok(Math.abs(roadLip(r,4.4)-6.34)<.001)
    assert.equal(roadLip(r,-4.4),4.2)
    for(const [u,x] of [[18+2/3,6.93],[49,4.4]]){
      const outside=park(u,x,yaw)
      assert.equal(outside.road,1)
      assert.equal(outside.field,1)
    }
  }
})

test('The widened fork admits a car across the seam without moving or rotating it',()=>{
  for(const yaw of [0,Math.PI]){
    const {r}=park(18+2/3,4.4,yaw)
    const p=lanePosition(r,4.4),entry=frame(p.s)
    const v={s:p.s,offset:p.x-entry.x,steer:r.yaw+yaw-entry.yaw}
    const next=advanceRoad(v,entry,0,0,r.yaw+yaw)
    assert.equal(v.branch,'harbour')
    const now=lanePosition(next,v.offset)
    assert.ok(Math.hypot(now.x-p.x,now.s-p.s)<.0001)
    assert.ok(Math.abs(next.yaw+v.steer-r.yaw-yaw)<1e-7)
  }
})
