import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PlayerDrive} from '../src/player-drive.js'
import {makeTile} from '../src/tiles.js'
import {terrainContact,groundMesh} from '../src/terrain-contact.js'
import {groundContact} from '../src/offroad.js'
import {STEP} from '../src/drive.js'
import spyder from '../src/valdora.json' with {type:'json'}

const data=readFileSync(new URL('../public/terrain/massif.bin',import.meta.url))
const tiles=new Map([[15,{field:groundMesh(15,makeTile(15,true).ground)}]])
const surface=terrainContact(tiles,new Uint16Array(data.buffer,data.byteOffset,data.byteLength/2),1)
function enter(open,spec){
  const d=new PlayerDrive(2762,spec)
  d.terrain=surface
  const v=Object.assign(d.state,{offset:-6.5,steer:-Math.PI/2-d.road.yaw,open,
    gear:1,shiftFrom:1,shiftTo:1,speed:10,longitudinal:10,parked:false})
  assert.ok(groundContact(v,d.road,STEP,surface))
  let peak=0
  for(let i=0;i<169;i++){
    d.step({throttle:.5})
    peak=Math.max(peak,v.impact)
  }
  assert.ok(v.ground.below)
  return {d,v,peak}
}

test('Only a fitted luggage rack contacts the beam and a roof cannot close through it',()=>{
  const loaded=enter(false),{d,v,peak}=enter(true)
  assert.ok(loaded.peak>5)
  assert.equal(peak,0)
  assert.ok(v.offset>loaded.v.offset+.4)
  assert.equal(d.canFitRoof(false),false)
  assert.equal(d.canFitRoof(true),true)
  assert.ok(v.open)
  d.recover()
  assert.equal(d.canFitRoof(false),true)
})

test('A parked Spyder can change to an open car in a gap too small for the luggage',()=>{
  const {d,v}=enter(true,spyder)
  const before=structuredClone(v)
  assert.equal(d.roomFor(undefined,true),true)
  assert.equal(d.roomFor(undefined,false),false)
  assert.deepEqual(structuredClone(v),before)
})
