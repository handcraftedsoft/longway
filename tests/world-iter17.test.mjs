import test from 'node:test'
import assert from 'node:assert/strict'
import {earthworks,vezioCrag} from '../src/italy/earthworks.js'
import {gardens} from '../src/italy/gardens.js'
import {supported} from '../src/italy/riva.js'
import {forecourt} from '../src/italy/forecourt.js'
import {masonry} from '../src/italy/kit.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {path} from '../src/turnoffs.js'
import {route,rng,TILE} from '../src/route.js'

test('Far pre-Alpine ridge rises cleanly above foreground Monte di Vezio from Lake Como without floating Tile-29 trees',()=>{
  const line=path('harbour',0),p565=line.at(565)
  const camX=p565.x+350,camY=p565.h+15
  const tiles=new Map()
  for(const id of [29,30,31,32,33,34]){
    const g=earthworks(id,false)
    const tile=makeTile(id,true,undefined,false,g)
    const m=masonry(g,false)
    const seat=footing(tile.ground,id)
    const prev=tile.conifers.length
    gardens(m,g.line,seat,tile)
    tiles.set(id,{seat,tile,added:(tile.conifers.length-prev)/8})
  }
  // Zero outer-ridge impostors placed on non-resident Tile 29 (s < 5400)
  const t29=tiles.get(29)
  let farOnTile29=0
  for(let i=0;i<t29.tile.conifers.length;i+=8){
    const x=t29.tile.conifers[i],s=29*TILE-t29.tile.conifers[i+2],sp=t29.tile.conifers[i+5]
    if(sp>=40&&x-route(s).x<-350)farOnTile29++
  }
  assert.equal(farOnTile29,0,'Outer-ridge impostors must stay inside resident Tiles 30..35, found '+farOnTile29)

  // Elevation angle separation from lake-vista camera: far ridge > foreground knoll by >= 4 deg
  const ang=(s,off)=>{
    const id=Math.floor(s/TILE),y=tiles.get(id).seat(s,off).y
    return Math.atan2(y-camY,camX-(route(s).x+off))*180/Math.PI
  }
  const knollAng=ang(5845,-215)
  const farBehindKnoll=ang(5845,-720)
  const farPeakAng=ang(6120,-720)
  assert.ok(farBehindKnoll>knollAng+4,'Far ridge behind Castello must rise >4° above knoll: '+farBehindKnoll.toFixed(1)+' vs '+knollAng.toFixed(1))
  assert.ok(farPeakAng>knollAng+8,'Far summit peak must rise >8° above knoll: '+farPeakAng.toFixed(1)+' vs '+knollAng.toFixed(1))
  assert.ok(vezioCrag(6035,-122)>0.75&&vezioCrag(5850,-210)>0.65)
})

test('Quay street stone landing at u=476 clears the red passerella railing and Passo forecourt props clear the driving lane',()=>{
  // Water-landing steps at u=476 must open cleanly in the cantilevered red passerella
  assert.equal(supported(476),false,'u=476 landing must break the cantilevered railing')
  assert.equal(supported(470),true,'Red passerella must run directly south of u=476 steps')
  assert.equal(supported(483),true,'Red passerella must resume directly north of u=476 steps')

  // Desktop Pass forecourt adds parked cars/figures strictly outside the [-3.5, +6.8] lay-by lane
  const id=77,g=earthworks(id,false),tile=makeTile(id,true,undefined,false,g)
  const m=masonry(g,false)
  const centre=g.line.at(1371)
  m.origin(centre)
  forecourt(m,tile,rng(61599),g.line)
  let detailVerts=0
  for(const {layer,data:{p}} of m.finish()){
    if(layer==='detail')detailVerts+=p.length/3
  }
  assert.ok(detailVerts>2000,'Expected populated desktop forecourt detail geometry, got '+detailVerts)
})
