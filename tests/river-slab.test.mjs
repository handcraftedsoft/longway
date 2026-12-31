import {test} from 'node:test'
import assert from 'node:assert/strict'
import {TILE,route} from '../src/route.js'
import {makeTile} from '../src/tiles.js'
import {placements} from '../src/placement.js'
import {blockStone} from '../src/scarp.js'
import {groundMesh} from '../src/terrain-contact.js'

test('The projecting stone across the forest bank shows a crown without a suspended underside',()=>{
  const tile=makeTile(98,true)
  const blocks=placements(tile).stone6
  const ground=groundMesh(tile.id,tile.ground)
  const {position,normal}=blockStone(2).attributes
  const base=tile.id*TILE
  let faces=0
  for(let i=0;i<blocks.length;i+=20){
    const m=blocks.subarray(i,i+20)
    const at=base-m[14],off=m[12]-route(at).x
    if(Math.abs(at-17786.803)>.08||Math.abs(off-155)>.3)continue
    const gap=[]
    let crown=0
    for(let j=0;j<position.count;j++){
      const p=k=>m[k]*position.getX(j)+m[k+4]*position.getY(j)+m[k+8]*position.getZ(j)+m[k+12]
      const height=p(1)-ground(p(0),base-p(2))
      if(height>0)crown++
      if(normal.getY(j)<-.22)gap.push(height)
    }
    gap.sort((a,b)=>a-b)
    assert.ok(crown>.1*position.count&&crown<.7*position.count)
    assert.ok(gap.length>500&&gap[Math.floor(gap.length*.95)]<1)
    faces++
  }
  assert.equal(faces,1)
})
