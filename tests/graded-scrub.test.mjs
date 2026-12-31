import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTile} from '../src/tiles.js'
import {earthworks} from '../src/italy/earthworks.js'
import {placements} from '../src/placement.js'
import {highCrowns} from '../src/plant-pages.js'

for(const compact of [false,true])test((compact?'Compact':'Full')+' graded shrub silhouettes fade only when the matching mesh can take over',()=>{
  let paired=0,single=0,restored=0,tall=0
  for(const id of [30,35]){
    const g=earthworks(id,compact)
    const tile=makeTile(id,true,undefined,compact,g)
    const cards=tile.shrubs,before=cards.slice()
    const sites=placements(tile,g).scrub,live=new Set()
    for(let j=0;j<sites.length;j+=20)live.add(sites[j+12]+'/'+sites[j+14])
    for(let i=0;i<cards.length;i+=8){
      const key=cards[i]+'/'+cards[i+2]
      for(let k=0;k<7;k++)assert.equal(cards[i+k],before[i+k])
      if(before[i+7]<0&&!live.has(key)){
        restored++
        if(cards[i+4]>=1.27)tall++
        assert.equal(cards[i+7],-1-before[i+7])
      }else assert.equal(cards[i+7],before[i+7])
      if(cards[i+7]<0){
        assert.ok(live.has(key),'No scrub mesh at '+key)
        paired++
      }else single++
    }
    const high=highCrowns(cards)
    for(let i=0;i<high.length;i+=8)
      if(high[i+7]<0)assert.ok(live.has(high[i]+'/'+high[i+2]))
    const settled=cards.slice()
    assert.deepEqual(placements(tile,g).scrub,sites)
    assert.deepEqual(cards,settled)
  }
  assert.ok(restored>0&&tall>0&&paired>100&&single>100)
})
