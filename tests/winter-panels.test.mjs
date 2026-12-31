import test from 'node:test'
import assert from 'node:assert/strict'
import {masonry} from '../src/italy/kit.js'
import {pattern as P} from '../src/italy/patterns.js'
import {path} from '../src/turnoffs.js'
import {TILE} from '../src/route.js'
import {refuge} from '../src/italy/refuge.js'
import {earthworks} from '../src/italy/earthworks.js'
import {makeTile} from '../src/tiles.js'

const line=path('pass',0)
function postcard(units){
  const m=masonry({start:0,pass:true,line:units?line:null})
  m.origin({x:3.8,h:401.72,s:14,yaw:.58})
  m.layer='trim'
  m.front(0,2,0,2.75,1.22,0xffffff,P.summit)
  m.box(-1,.25,-.08,.07,3,.07,0x464942)
  m.front(0,2.68,.83,4.57,1.42,0xf3f6fa,P.firn,2.35,1.34)
  m.face([0,1,2],[-1,2,1],[1,2,1],null,0x804a38,P.spruce)
  m.lathe(.61,1.43,-.21,[[.12,0],[.09,.27],[.12,.32],[0,.32]],0x624232,12)
  return m.finish()
}
function triangles(parts){
  const faces=[]
  for(const {data:{p,ink,uv,n,idx}} of parts){
    const unit=uv instanceof Uint16Array
    for(let i=0;i<idx.length;i+=3){
      const face=[]
      for(const k of idx.subarray(i,i+3)){
        face.push(...p.subarray(3*k,3*k+3),...ink.subarray(4*k,4*k+4),...n.subarray(4*k,4*k+3),
          uv[k*2]/(unit?65535:1),uv[k*2+1]/(unit?65535:1))
      }
      faces.push(face.join(','))
    }
  }
  return faces.sort()
}

test('Pass plates pack exact atlas corners without welding plain turnings or truncating metric UVs',()=>{
  const packed=postcard(true),plain=postcard(false)
  const bytes=parts=>parts.reduce((n,{data})=>n+data.uv.byteLength,0)
  assert.ok(bytes(packed)<bytes(plain))
  assert.deepEqual(triangles(packed),triangles(plain))
  const unit=packed.find(p=>p.data.uv instanceof Uint16Array)
  assert.ok(unit&&unit.data.ink[3]===P.summit)
  const metric=packed.find(p=>p.data.uv instanceof Float32Array)
  assert.ok(metric&&Math.max(...metric.data.uv)>2)
})

test('A fresh pass tile keeps textured snow and the glazed refuge in separate batches',()=>{
  const id=Math.floor(line.at(1371).s/TILE),grade=earthworks(id,false)
  const tile=makeTile(id,true,undefined,false,grade)
  const m=masonry(grade)
  refuge(m,line,tile)
  const parts=m.finish()
  let snow=0,glass=0,printed=0,vehicles=0
  for(const {layer,data:{p,ink,uv,idx}} of parts){
    assert.ok(idx.every(a=>a<p.length/3))
    // Vehicle windshields live at U=-5..-4 in the same draw layer.
    // A normalized conversion would turn all of them into room glass.
    if(layer==='glazing'&&uv[0]<0){
      assert.ok(uv instanceof Float32Array)
      assert.ok(uv.every((t,j)=>j%2?t>=0&&t<=1:t>=-5&&t<=-4))
      vehicles+=idx.length
      continue
    }
    if(layer==='glazing'){
      assert.ok(uv instanceof Uint16Array)
      assert.ok(uv.every(t=>t===0||t===65535))
      glass+=idx.length
      continue
    }
    for(let j=3;j<ink.length;j+=4){
      if(ink[j]===P.firn&&uv instanceof Float32Array)snow++
      if(ink[j]===P.title&&uv instanceof Uint16Array)printed++
    }
  }
  assert.ok(snow>128&&glass>48&&printed>=4)
  assert.equal(vehicles,7*4*4*4*6)
})
