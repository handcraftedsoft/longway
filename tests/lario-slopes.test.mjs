import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {U,V,BLOCK,mountainGrid,deltaRanges} from '../src/mountain-grid.js'

const bytes=readFileSync(new URL('../public/terrain/massif.bin', import.meta.url))
const survey=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2)
test('The desktop slope bounds enclose every stitched eye and planar post',()=>{
  const {clusters,boxes}=mountainGrid(survey,false)
  const base=deltaRanges(survey,boxes.slice())
  const ranges=deltaRanges(survey,boxes,true)
  let delta=0,stitched=0
  assert.equal(ranges.length,128*clusters)
  for(let i=0;i<clusters;i++){
    const header=i*BLOCK,fold=survey[header+3],box=boxes[8*i+7]
    const s=-boxes[8*i+2]
    assert.equal(box>0,s>8600&&s<11200&&survey[header+2]<=2)
    assert.equal(Math.abs(box),128*i+1)
    for(let j=0;j<128;j++){
      const bits=ranges[Math.abs(box)-1+j]
      if(box>0)assert.equal(bits,base[delta++])
      const x=4*(j%8),z=4*(j>>3),low=bits&65535,high=bits>>>16
      for(const stride of [1,2]){
        for(let a=x;a<=x+4;a+=stride)for(let b=z;b<=z+4;b+=stride){
          const foldA=(b===0&&(fold&1))||(b===V&&(fold&2))
          const foldB=(a===0&&(fold&4))||(a===U&&(fold&8))
          const u=foldA?a-a%(stride*2):a,v=foldB?b-b%(stride*2):b
          if(a!==u||b!==v)stitched++
          assert.ok(u>=x&&u<=x+4&&v>=z&&v<=z+4)
          const y=survey[header+4+v*(U+1)+u]
          assert.ok(y>=low&&y<=high)
        }
      }
    }
  }
  assert.ok(stitched>1000)
  assert.equal(delta,base.length)
})
