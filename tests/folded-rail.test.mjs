import test from 'node:test'
import assert from 'node:assert/strict'
import {guardrail} from '../src/italy/guardrail.js'
import {masonry} from '../src/italy/kit.js'
import {pattern as P} from '../src/italy/patterns.js'
import {path} from '../src/turnoffs.js'
import {TILE} from '../src/route.js'

test('The steel barrier joins every folded run across streamed boundaries without duplicate interior sections',()=>{
  const line=path('pass',0)
  for(const [from,to,side] of [[87,511,-1],[539,864,1],[902,1301,-1],[1430,1886,-1],[1920,2242,1],[2305,line.length-86,-1]]){
    const n=Math.ceil((to-from)/2.77)
    const spans=new Uint8Array(n),ends=new Map()
    let verts=0,runs=0
    for(let i=73;i<=80;i++){
      const m=masonry({line,start:i*TILE,pass:true})
      const {grid}=m
      m.grid=(length,width,cell,sample)=>{
        assert.equal(width,1)
        assert.equal(cell,P.zinc)
        const index=j=>Math.round(sample(j,0)[1]/.96)
        const first=index(0)
        if(sample(0,1)[2]===.404*.7){
          runs++
          for(let j=0;j<length;j++)spans[first+j]++
        }
        for(let j=0;j<=length;j++){
          assert.equal(index(j),first+j)
          if(j&&j!==length)continue
          const [point,,v]=sample(j,0)
          const [x,y,z]=point
          const key=[index(j),v].join('/')
          const p=[x,y,i*TILE-z].map(x=>x.toFixed(6))
          if(ends.has(key))assert.deepEqual(ends.get(key),p)
          else ends.set(key,p)
        }
        verts+=2*(length+1)
        grid(length,width,cell,sample)
      }
      guardrail(m,line,side,from,to,n)
      for(const {data:{n:normal,idx,p}} of m.finish()){
        assert.ok(normal.every(Number.isFinite))
        assert.ok(idx.every(v=>v<p.length/3))
      }
    }
    assert.ok(spans.every(n=>n===1))
    assert.equal(verts,22*(n+runs))
    assert.ok(verts<25*n)
    assert.equal(ends.size,11*(runs+1))
  }
})
