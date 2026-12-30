import test from 'node:test'
import assert from 'node:assert/strict'
import {tetto} from '../src/italy/tetti.js'
import {boarding} from '../src/italy/boarding.js'
import {forecourt} from '../src/italy/forecourt.js'
import {gardens} from '../src/italy/gardens.js'
import {earthworks} from '../src/italy/earthworks.js'
import {masonry} from '../src/italy/kit.js'
import {pattern as P} from '../src/italy/patterns.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {path} from '../src/turnoffs.js'
import {route,rng,TILE} from '../src/route.js'

test('Altana rooftop terraces use slatted timber pergolas without large flat P.leaves roof sheets',()=>{
  const m=masonry({start:0},false)
  m.origin({x:0,h:0,s:0,yaw:0})
  tetto(m,{w:9.2,d:7.4,tint:0xb85d40,color:0xd8b28c,near:false,form:'altana'},12,0xe8dcc8,42)
  const meshes=m.finish()
  let timberVerts=0,maxLeafSpan=0
  for(const {data:{p,ink,idx}} of meshes){
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2]
      const slot=ink[a*4+3]
      if(slot===P.timber)timberVerts+=3
      if(slot===P.leaves){
        const xs=[p[a*3],p[b*3],p[c*3]],zs=[p[a*3+2],p[b*3+2],p[c*3+2]]
        const span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs))
        maxLeafSpan=Math.max(maxLeafSpan,span)
      }
    }
  }
  assert.ok(timberVerts>100,'Expected open timber pergola rafters on altana')
  assert.ok(maxLeafSpan<1.2,'Altana must not emit large flat P.leaves roof slabs, got span '+maxLeafSpan.toFixed(2)+'m')
})

test('Porto Lario piers vary across stone mole (0), sheltered ferry jetty (1), and compact finger dock (2)',()=>{
  const line=path('harbour',5400)
  const measure=(u,L,flip,style)=>{
    const p=line.at(u),id=Math.floor(p.s/TILE)
    const m=masonry({start:id*TILE},false)
    boarding(m,p,10.5,L,flip,style)
    const slots=new Set(),cy=Math.cos(p.yaw),sy=Math.sin(p.yaw)
    let minA=Infinity,maxA=-Infinity,minB=Infinity,maxB=-Infinity
    for(const {data:{p:pos,ink}} of m.finish()){
      for(let i=0;i<pos.length;i+=3){
        const dx=pos[i]-p.x,dz=pos[i+2]-(id*TILE-p.s)
        const along=dx*(-sy)+dz*cy,out=dx*cy+dz*sy
        minA=Math.min(minA,along);maxA=Math.max(maxA,along)
        minB=Math.min(minB,out);maxB=Math.max(maxB,out)
        slots.add(ink[i/3*4+3])
      }
    }
    return {slots,shoreSpan:maxA-minA,lakeLen:maxB-minB}
  }
  const mole=measure(509,17,true,0)
  const ferry=measure(576,26,false,1)
  const finger=measure(666,11,false,2)
  assert.ok(mole.slots.has(P.setts)&&mole.slots.has(P.wall),'Style 0 mole should use stone masonry patterns')
  assert.ok(ferry.slots.has(P.slate),'Style 1 ferry jetty should include a slate-roofed waiting shelter')
  assert.ok(mole.shoreSpan<ferry.shoreSpan-6&&finger.shoreSpan<ferry.shoreSpan-6,'Mole and finger dock heads should be distinctly narrower along shore than ferry jetty')
})

test('Passo forecourt renders curved winter cars and low sculpted snowbanks inside budget',()=>{
  const id=Math.floor(path('pass',0).at(1345).s/TILE)
  const g=earthworks(id,false)
  const tile=makeTile(id,true,undefined,false,g)
  const m=masonry(g,false)
  forecourt(m,tile,rng(99123),g.line)
  let hullVerts=0,detailVerts=0
  for(const {layer,data:{p,ink,n}} of m.finish()){
    if(layer!=='detail')continue
    assert.ok(n.every(Number.isFinite),'All forecourt smooth normals must be finite')
    detailVerts+=p.length/3
    for(let i=0;i<ink.length;i+=4)if(ink[i+3]===P.hull)hullVerts++
  }
  assert.ok(hullVerts>=600,'Expected smooth curved m.grid() car bodywork on P.hull, got '+hullVerts+' verts')
  assert.ok(detailVerts>5000,'Expected rich forecourt detail geometry, got '+detailVerts)
})

test('Tile 29 woodland continuity clothes southern approach without violating outer-ridge Tile 29 cap',()=>{
  const g=earthworks(29,false)
  const tile=makeTile(29,true,undefined,false,g)
  const m=masonry(g,false)
  const seat=footing(tile.ground,29)
  const prev=tile.conifers.length
  gardens(m,g.line,seat,tile)
  let inland=0,coastal=0,farOuter=0
  for(let i=prev;i<tile.conifers.length;i+=8){
    const x=tile.conifers[i],s=29*TILE-tile.conifers[i+2],sp=tile.conifers[i+5]
    if(sp<40)continue
    const off=x-route(s).x
    if(off<-350)farOuter++
    else if(off<0)inland++
    else coastal++
  }
  assert.equal(farOuter,0,'Tile 29 must never place far outer-ridge impostors past off=-350')
  assert.ok(inland>=1000,'Expected dense Tile 29 inland hillside woodland, got '+inland)
  assert.ok(coastal>=200,'Expected Tile 29 coastal shoulder trees hiding road cut, got '+coastal)
})
