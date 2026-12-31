import test from 'node:test'
import assert from 'node:assert/strict'
import {palazzi} from '../src/italy/palazzi.js'
import {gardens} from '../src/italy/gardens.js'
import {promenade} from '../src/italy/promenade.js'
import {lampione} from '../src/italy/lungolago.js'
import {earthworks} from '../src/italy/scene.js'
import {masonry} from '../src/italy/kit.js'
import {makeTile} from '../src/tiles.js'
import {path} from '../src/turnoffs.js'
import {berths} from '../src/italy/berths.js'
import {TILE,route,section} from '../src/route.js'
import {pattern as P} from '../src/italy/patterns.js'

test('cataracts[0] rounds the shark-fin shoulder past off<-30 while Tile 36 builds the far-bay lakeside hamlet with zero P.lime plates',()=>{
  const r6955=route(6955)
  const apex=section(r6955,-34)
  assert.ok(apex.y<98,`expected rounded s=6955 off=-34 shoulder below 98 m (was ~108 m shark-fin), got ${apex.y.toFixed(1)}`)

  const line=path('harbour',berths.s)
  const mFull=masonry({start:36*TILE})
  palazzi(mFull,line,()=>({y:5}))
  let hamletVerts=0,limePlates=0
  for(const {layer,data:{p,ink,idx}} of mFull.finish()){
    if(layer==='structure')hamletVerts+=p.length/3
    for(let i=0;i<idx.length;i+=3){
      if(ink[idx[i]*4+3]===P.lime)limePlates++
    }
  }
  assert.ok(hamletVerts>800,`expected Tile 36 far-bay lakeside hamlet geometry (>800 verts), got ${hamletVerts}`)
  assert.equal(limePlates,0,'far-bay hamlet must not allocate P.lime plates (preserving 313/313 botteghe atlas)')

  const mCompact=masonry({start:36*TILE},true)
  palazzi(mCompact,line,()=>({y:5}))
  assert.equal(mCompact.finish().length,0,'far-bay hamlet must add 0 bytes on mobile compact preset')
})

test('Northern approach lampioni (u>=740) omit crimson baskets while quay lampione (u=483) retains its geranium basket',()=>{
  const line=path('harbour',berths.s)
  const countFlowers=(u,seed)=>{
    const p=line.at(u)
    const m=masonry({start:Math.floor(p.s/TILE)*TILE})
    lampione(m,p,4.771,seed)
    let flowers=0
    for(const {layer,data:{ink,idx}} of m.finish()){
      if(layer!=='canopy')continue
      for(let i=0;i<idx.length;i+=3)if(ink[idx[i]*4+3]===7)flowers++
    }
    return flowers
  }
  assert.ok(countFlowers(482.6,483)>10,'expected lush crimson geranium basket on foreground quay lampione (u=482.6)')
  assert.equal(countFlowers(763.4,763),0,'expected clean wrought-iron streetlamp without hanging basket on 0.8 km approach')
})

test('FORNO lot 6 (u≈482.6) is awning-free with right-adjacent chalkboard, and foreground quay populates sculpted matte pedestrians and cafe diners',()=>{
  const line=path('harbour',berths.s)
  const p482=line.at(482.6)
  const id=Math.floor(p482.s/TILE)
  const mPal=masonry({start:id*TILE})
  palazzi(mPal,line,()=>({y:6.3}))
  let fornoAwnings=0,fornoChalk=0
  for(const {layer,data:{p,ink,idx}} of mPal.finish()){
    if(layer!=='trim'&&layer!=='structure')continue
    for(let i=0;i<idx.length;i+=3){
      const k=idx[i],slot=ink[k*4+3]
      const worldS=id*TILE-p[k*3+2]
      if(Math.abs(worldS-p482.s)>4.5)continue
      if(slot===P.linen&&p[k*3+1]>2.0&&p[k*3+1]<3.1)fornoAwnings++
      if(slot===P.lavagna)fornoChalk++
    }
  }
  assert.equal(fornoAwnings,0,'FORNO bakery bay (lot 6) must remain awning-free')
  assert.ok(fornoChalk>0,'expected wooden chalkboard (P.lavagna) beside FORNO bay')

  // Verify sculpted matte-draped (P.plaster, non-emissive) foreground pedestrians & cafe diners in u=488..505
  const mProm=masonry({start:id*TILE})
  promenade(mProm,line)
  let fgMatteVerts=0
  for(const {layer,data:{p,ink,idx}} of mProm.finish()){
    if(layer!=='detail')continue
    for(let i=0;i<idx.length;i+=3){
      const k=idx[i]
      if(ink[k*4+3]!==P.plaster)continue
      const worldS=id*TILE-p[k*3+2]
      if(worldS>=line.at(487).s&&worldS<=line.at(504).s&&p[k*3+1]>6.6&&p[k*3+1]<8.2)fgMatteVerts++
    }
  }
  assert.ok(fgMatteVerts>300,`expected sculpted matte P.plaster pedestrians & seated diners in u=487..504, got ${fgMatteVerts}`)
})

test('Harbour bank() thins uniform roadside yellow-green billboard walls and gardens builds dense curved holmOak crowns',()=>{
  const line=path('harbour',berths.s)
  const id=31
  const grade=earthworks(id,false)
  const tile=makeTile(id,true,undefined,false,grade)
  const baseShrubs=tile.shrubs.length/8
  const m=masonry({start:id*TILE})
  gardens(m,line,(_,d)=>({x:d,y:6.3}),tile)
  const addedShrubs=tile.shrubs.length/8-baseShrubs
  assert.ok(addedShrubs<1100,`expected thinned bank() billboard count on T31 (<1100, was 1534), got ${addedShrubs}`)
  let oakSmallLeaf=0
  for(const {layer,data:{ink}} of m.finish()){
    if(layer!=='canopy')continue
    for(let i=3;i<ink.length;i+=4)if(ink[i]===2||ink[i]===3)oakSmallLeaf++
  }
  assert.ok(oakSmallLeaf>12000,`expected rich small-leaf olive canopy (slots 2/3) on T31 curved holmOaks, got ${oakSmallLeaf}`)
})
