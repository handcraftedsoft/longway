import test from 'node:test'
import assert from 'node:assert/strict'
import {imprint,soilLayout,SPAN,PAGES} from '../src/sod.js'
import {TILE} from '../src/route.js'

test('Compact contact maps preserve the centres of crowns and fit in 5.25 MiB across a full corridor',()=>{
  const {width,height}=soilLayout(true)
  const full=soilLayout(false)
  assert.ok(width*height*2*(18+PAGES)<=5.25*1024*1024)
  assert.equal(width*height*4,full.width*full.height)
  for(const compact of [true,false]){
    const {width:w,height:h}=soilLayout(compact)
    const data=imprint([7.9,46,1.1,.98, -22,117,2,.827],compact)
    assert.equal(data.length,w*h*2)
    assert.equal(w*2%256,0)
    const at=(x,s)=>(Math.floor((x/SPAN+.5)*w)+Math.floor(s/TILE*h)*w)*2
    for(const [x,s]of [[7.9,46],[-22,117]]){
      const k=at(x,s)
      assert.ok(data[k]>186&&data[k+1]>186)
      assert.equal(data[at(x+4,s)],0)
      assert.equal(data[at(-x,s)],0)
    }
  }
})
