import test from 'node:test'
import assert from 'node:assert/strict'
import {surfaceRows,surfaceRange} from '../src/press.js'

test('Partial BC workgroups cover every 4x4 block once across independent mips',()=>{
  const strip=new Uint32Array(4)
  let padded=0,strips=0
  for(const colour of [false,true]){
    assert.equal(surfaceRows(3072,3072,colour),colour?84:168)
    for(const width of [4,28,256,768,1024,1536,2048,3072,4096,6144]){
      for(const height of [4,252,256,260,1536,3072]){
        const step=surfaceRows(width,height,colour)
        assert.equal(step%4,0)
        assert.ok(step>=4&&step<=256)
        const coverage=new Uint8Array(height/4)
        for(let y=0;y<height;y+=step){
          const rows=Math.min(step,height-y)
          const [start,count]=surfaceRange(strip,y,rows)
          assert.equal(start*4,y)
          assert.equal(count*4,rows)
          const groupRows=8*Math.ceil(rows/32)
          for(let i=0;i<groupRows;i++){
            if(i>=count){padded++;continue}
            assert.ok(i+start<coverage.length)
            coverage[i+start]++
          }
          strips++
        }
        assert.ok(coverage.every(n=>n===1))
        // The next foreground region reuses the same uniform, even
        // when the previous upload ended partway through a group.
        assert.deepEqual([...surfaceRange(strip)],[0,0,0,0])
      }
    }
  }
  assert.ok(padded>100&&strips>500)
})
