import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PlayerDrive} from '../src/player-drive.js'
import {outerPatch,rim} from '../src/hinterland.js'
import {terrainContact} from '../src/terrain-contact.js'
import {LENGTH} from '../src/route.js'

const source=readFileSync(new URL('../public/terrain/massif.bin',import.meta.url))
const heights=new Uint16Array(source.buffer,source.byteOffset,source.byteLength/2)

test('Beyond the survey, the outer terrace joins the measured ridge on every terrain tier',()=>{
  for(const pitch of [1,2,4]){
    const floor=terrainContact(new Map(),heights,pitch)
    for(const sign of [-1,1]){
      const x=sign*rim,s=36*432
      const {p}=outerPatch(x,s)
      let checked=0
      for(let i=0;i<p.length;i+=3){
        if(p[i]!==0||Math.abs(p[i+2])>432)continue
        const at=s-p[i+2]
        assert.ok(Math.abs(floor(x,at)-p[i+1])<.0001)
        assert.ok(Math.abs(floor(x+sign*.001,at)-p[i+1])<.001)
        checked++
      }
      assert.ok(checked>40)
    }
  }
})

test('The car can crawl back across the high eastern edge without a run-up',()=>{
  for(const pitch of [1,2,4]){
    const terrain=terrainContact(new Map(),heights,pitch)
    const s=15610.5+(pitch-1)*LENGTH,x=rim+3.4
    const d=new PlayerDrive(s)
    d.terrain=terrain
    d.parkHere({offset:x-d.road.x,steer:Math.PI/2-d.road.yaw,level:terrain(x,s)})
    for(let i=0;i<360;i++){
      d.tick(1/24,{throttle:d.state.speed>.64?.021:.37})
      assert.ok(d.state.ground)
      assert.equal(d.state.impact,0)
      if(d.state.ground.x<rim-1.7)break
    }
    assert.equal(d.state.recoveries,0)
    assert.ok(d.state.ground.x<rim-1.7,JSON.stringify({pitch,x:d.state.ground.x}))
  }
})
