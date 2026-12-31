import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeTile} from '../src/tiles.js'
import {groundSamples,groundVariant} from '../src/materials.js'
import {TILE,LENGTH} from '../src/route.js'

test('Shingle on the two upper fans receives the aerial sediment map only on surveyed banks',()=>{
  for(const id of [14,15,16,44,45,46,47]){
    const tile=makeTile(id,true)
    const state=tile.ground.state
    const bank=state.some((x,i)=>i%4===3&&x>1.01)
    assert.equal(bank,id!==47)
    assert.equal(groundVariant(tile),'open')
    for(const lap of [-1,0,1]){
      const reads=groundSamples(id+lap*LENGTH/TILE,state)
      assert.equal(!!(reads&2),bank,'survey at '+id+' on lap '+lap)
    }
    const dry=state.slice()
    for(let i=3;i<dry.length;i+=4)dry[i]=Math.min(1,dry[i])
    assert.equal(groundSamples(id,dry)&2,0)
    assert.equal(groundSamples(56,dry)&2,2)
  }
})
