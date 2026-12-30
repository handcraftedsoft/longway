import test from 'node:test'
import assert from 'node:assert/strict'
import {vezioCrag,earthworks} from '../src/italy/earthworks.js'
import {gardens} from '../src/italy/gardens.js'
import {windrows} from '../src/italy/windrows.js'
import {masonry} from '../src/italy/kit.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {route,TILE} from '../src/route.js'

test('Monte di Vezio crags expose limestone faces with foreground knoll, saddle, and taller far ridge',()=>{
  const peakMidRight=vezioCrag(6035,-122)
  const peakKnoll=vezioCrag(5850,-210)
  assert.ok(peakMidRight>0.75,'Expected exposed mid-right limestone crag, got '+peakMidRight)
  assert.ok(peakKnoll>0.65,'Expected exposed Castello knoll shoulder, got '+peakKnoll)
  assert.equal(vezioCrag(5900,-20),0,'Expected zero crag near waterfront road')

  const g=earthworks(32,false)
  const sample=(s,off)=>{
    const r=route(s),q={y:r.h,rock:0,wet:0,grove:0}
    g.grade(r,off,q,0)
    return q
  }
  const knoll=sample(5845,-215)
  const saddle=sample(5845,-385)
  const farPeak=sample(6120,-720)
  assert.ok(knoll.y>saddle.y+120,'Foreground Vezio knoll should drop cleanly into a rear saddle')
  assert.ok(farPeak.y>knoll.y+140,'Outer pre-Alpine ridge should rise clearly above foreground Vezio')
  assert.ok(sample(6035,-122).rock>0.8,'Mid-right limestone crag should carry high rock mask')
})

test('Hillside impostors clear exposed Vezio crags while staying inside the GPU buffer budget',()=>{
  let total=0,tile32=0,onSteepCrag=0
  for(const id of [31,32,33,34]){
    const g=earthworks(id,false)
    const tile=makeTile(id,true,undefined,false,g)
    const prev=tile.conifers.length
    const m=masonry(g,false)
    const seat=footing(tile.ground,id)
    gardens(m,g.line,seat,tile)
    const added=(tile.conifers.length-prev)/8
    total+=added
    if(id===32)tile32=added
    for(let i=prev;i<tile.conifers.length;i+=8){
      const x=tile.conifers[i],s=id*TILE-tile.conifers[i+2],sp=tile.conifers[i+5]
      if(sp===43)continue
      const off=x-route(s).x
      if(off<-48&&off>-350&&s>5560&&s<6280&&vezioCrag(s,off)>0.42)onSteepCrag++
    }
  }
  assert.ok(tile32>1000,'Expected >1000 impostors on Tile 32, got '+tile32)
  assert.ok(total<=30000,'Lario impostor count exceeded 30000 budget: '+total)
  assert.ok(onSteepCrag<=6,'Expected steep crags cleared of impostor canopy, found '+onSteepCrag)
})

test('Ploughed snow windrows stay neutral white-grey rather than electric cobalt blue',()=>{
  const id=75,g=earthworks(id,false),tile=makeTile(id,true,undefined,false,g)
  const m=masonry(g,false)
  windrows(m,g.line,tile)
  let snowVerts=0,maxBlueExcess=0
  for(const {data:{ink}} of m.finish()){
    for(let i=0;i<ink.length;i+=4){
      const r=ink[i],gr=ink[i+1],b=ink[i+2]
      if(r>200&&gr>200){
        snowVerts++
        maxBlueExcess=Math.max(maxBlueExcess,b-r)
      }
    }
  }
  assert.ok(snowVerts>500,'Expected >500 bright snowbank vertices')
  assert.ok(maxBlueExcess<=20,'Snowbank vertex tint too blue (B-R='+maxBlueExcess+')')
})
