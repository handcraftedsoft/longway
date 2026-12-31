import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {makeTile} from '../src/tiles.js'
import {placements} from '../src/placement.js'
import {blockStone} from '../src/scarp.js'
import {groundMesh} from '../src/terrain-contact.js'
import {greywacke,shard} from '../src/greywacke.js'
import {smallStone,simplifierReady} from '../src/outcrops.js'
import {stoneShadowIndices} from '../src/stone-shadows.js'
import {unpack} from '../src/italy/giau.js'
import {pinnacles} from '../src/limestone.js'
import {crossings,route,TILE} from '../src/route.js'

test('The high slabs at the forest exit are embedded across both sides of the terrain seam',()=>{
  const tiles=[98,99].map(id=>makeTile(id,true))
  const rows=placements(tiles[1]).stone4
  const fields=tiles.map(t=>groundMesh(t.id,t.ground))
  const {position,normal}=blockStone(0).attributes
  const base=99*TILE
  let faces=0
  for(let i=0;i<rows.length;i+=20){
    const m=rows.subarray(i,i+20),station=base-m[14]
    if(![17820.138,17823.834,17828.636].some(a=>Math.abs(a-station)<.02))continue
    const gaps=[]
    for(let j=0;j<position.count;j++){
      if(normal.getY(j)>=-.22)continue
      const p=k=>m[k]*position.getX(j)+m[k+4]*position.getY(j)+m[k+8]*position.getZ(j)+m[k+12]
      const s=base-p(2),ground=fields[s>=base?1:0]
      gaps.push(p(1)-ground(p(0),s))
    }
    gaps.sort((a,b)=>a-b)
    assert.ok(gaps.length>100)
    assert.ok(gaps[Math.floor(.95*gaps.length)]<1,`unsupported face at ${station}`)
    faces++
  }
  assert.equal(faces,3)
})

test('The daylight faces on the outwash and arch keep a range of grey tones without stacked iron stain',()=>{
  for(const c of crossings.filter(c=>c.from<3000)){
    const id=Math.floor((c.from+c.to)*.5/TILE)
    const tones=[]
    for(const [name,rows] of Object.entries(placements(makeTile(id,true)))){
      if(!name.startsWith('stone'))continue
      for(let i=0;i<rows.length;i+=20){
        const h=rows[i+5],y=rows[i+13],x=rows[i+12],s=id*TILE-rows[i+14]
        if(h>.56&&h<3.6&&Math.abs(x-route(s).x)<85&&y<c.water+1.9&&y+h>c.water)tones.push(rows[i+17])
      }
    }
    tones.sort((a,b)=>a-b)
    assert.ok(tones.length>100)
    assert.ok(tones[tones.length>>1]>.45)
    assert.ok(tones.at(-1)-tones[0]>.25)
  }
})

test('Opaque shadow indices reuse only identical positions, preserving every triangle on both stone levels',async()=>{
  await simplifierReady
  const stones=[greywacke(0),greywacke(1),greywacke(2),shard(),blockStone(0)]
  let before=0,after=0
  for(const shape of stones)for(const g of [shape,smallStone(shape,66)].filter(Boolean)){
    const original=g.index.array.slice()
    const optimized=stoneShadowIndices(g)??original
    assert.deepEqual(original,g.index.array)
    assert.equal(optimized.length,original.length)
    assert.equal(optimized.constructor,original.constructor)
    before+=new Set(original).size
    after+=new Set(optimized).size
    const a=g.attributes.position.array
    const words=new Uint32Array(a.buffer,a.byteOffset,a.length)
    for(let k=0;k<original.length;k++)for(let j=0;j<3;j++){
      assert.equal(words[3*original[k]+j],words[3*optimized[k]+j])
    }
  }
  assert.ok(after<before*.85,`${before} -> ${after}`)
})

test('The pass outcrop retains the worker volume after geometry assembly on both tiers',async()=>{
  for(const compact of [true,false]){
    const path='../public/terrain/gusela'+(compact?'-small':'')+'.bin'
    const data=await unpack(readFileSync(new URL(path,import.meta.url)),compact)
    const {geometry}=pinnacles(data)
    const box=geometry.boundingBox.clone(),sphere=geometry.boundingSphere.clone()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    assert.ok(geometry.boundingBox.equals(box))
    assert.ok(geometry.boundingSphere.equals(sphere))
    geometry.dispose()
  }
})
