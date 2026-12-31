import test from 'node:test'
import assert from 'node:assert/strict'
import {masonry} from '../src/italy/kit.js'
import {pattern} from '../src/italy/patterns.js'
import {pane} from '../src/italy/joinery.js'

function knob(slot,compact){
  const m=masonry({start:5400,line:{turn:{id:'harbour'}}},compact)
  m.origin({x:43.8,h:49,s:5520,yaw:.41})
  m.layer='detail'
  m.rings(5,11,slot,3,(t,a)=>{
    const radius=t===0||t===1?0:.314*Math.sin(t*Math.PI)
    return [Math.sin(a)*radius,t-.3,Math.cos(a)*radius,t<.6?0x7f4217:0x432918]
  })
  const [{data}]=m.finish()
  return data
}

test('Plain turned fittings have one smooth seam with identical positions, tint and oriented faces',()=>{
  const a=knob(pattern.plain,false),b=knob(pattern.plain,true)
  assert.equal(a.idx.length,b.idx.length)
  assert.equal(a.idx.length,11*8*3)
  assert.equal(a.p.length/3,2+4*11)
  assert.equal(b.p.length/3,2+4*12)
  assert.ok(a.uv instanceof Uint16Array)
  for(let i=0;i<a.idx.length;i++){
    const j=a.idx[i],k=b.idx[i]
    assert.deepEqual(a.p.subarray(3*j,3*j+3),b.p.subarray(3*k,3*k+3))
    assert.deepEqual(a.ink.subarray(4*j,4*j+4),b.ink.subarray(4*k,4*k+4))
  }
  for(let i=0;i<a.n.length;i+=4)
    assert.ok(Math.abs(Math.hypot(a.n[i],a.n[i+1],a.n[i+2])-32767)<.9)
})

test('Textured turnings retain both sides of the UV seam, glass corners retain their full range',()=>{
  const a=knob(pattern.timber,false),b=knob(pattern.timber,true)
  for(const key of ['p','uv','idx','n','ink'])assert.deepEqual(a[key],b[key])
  assert.deepEqual([a.uv[2],a.uv[24]],[0,3])
  const m=masonry({start:5400,line:{turn:{id:'harbour'}}})
  pane(m,3,2,0,1.61,1.72,2,.8)
  const {data:{ink,uv}}=m.finish().find(p=>p.layer==='glazing')
  assert.ok(uv instanceof Uint16Array)
  assert.deepEqual([...uv],[0,0,65535,0,65535,65535,0,65535])
  assert.deepEqual([...ink.slice(0,4)],[103,146,204,2])
})
