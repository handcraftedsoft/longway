import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {palazzi} from '../src/italy/palazzi.js'
import {gardens} from '../src/italy/gardens.js'
import {district} from '../src/italy/district.js'
import {masonry} from '../src/italy/kit.js'
import {path} from '../src/turnoffs.js'
import {TILE,route} from '../src/route.js'
import {berths} from '../src/italy/berths.js'
import {pattern as P} from '../src/italy/patterns.js'
import {METER_EV_MIN} from '../src/stock.js'
import {radiance} from '../src/irradiance.js'
import {uniform} from 'three/tsl'
import {makeTile} from '../src/tiles.js'
import {earthworks} from '../src/italy/scene.js'

function fakeTex(w=8,h=8){
  const t=new T.DataTexture(new Uint8Array(w*h*4),w,h)
  t.needsUpdate=true
  return t
}

function makeLightStub(){
  return {
    dir:uniform(new T.Vector3(.6,.5,-.6)),
    gold:uniform(0),
    t:uniform(0),
    frame:uniform(0),
    local:()=>uniform(new T.Vector3(.4,.45,.5)),
    sun:{shadow:{shadowNode:uniform(1)}},
  }
}

test('METER_EV_MIN restores full dark-street headroom (<= -0.75) and irradiance exports radiance',()=>{
  assert.ok(METER_EV_MIN<=-.75,`expected METER_EV_MIN <= -0.75, got ${METER_EV_MIN}`)
  assert.equal(typeof radiance,'function')
})

test('belvedere edge lots (u=748..786) replace vertical white wisteria cards with grounded flower clusters and shrubs',()=>{
  const line=path('harbour',berths.s)
  let whiteWisteria=0,flowerClusters=0,belowGround=0,shrubQuads=0
  for(const id of [33,34]){
    const m=masonry({start:id*TILE})
    palazzi(m,line,()=>({y:6.3}))
    for(const {layer,data:{p,ink,idx}} of m.finish()){
      if(layer!=='canopy')continue
      for(let i=0;i<idx.length;i+=3){
        const k=idx[i]
        const slot=ink[k*4+3]
        const worldS=id*TILE-p[k*3+2]
        // Restrict strictly to the u=748..786 edge townhouse approach band
        const pt=line.at(768)
        const ds=Math.abs(worldS-pt.s)
        if(ds>18)continue
        if(slot===6&&ink[k*4]===255&&ink[k*4+1]===255&&ink[k*4+2]===255)whiteWisteria++
        if(slot===7){
          flowerClusters++
          if(p[k*3+1]<6.3+.15)belowGround++
        }
        if(slot===2||slot===3)shrubQuads++
      }
    }
  }
  assert.equal(whiteWisteria,0,'expected zero white vertical wisteria spray(m,6) cards on edge lots')
  assert.ok(flowerClusters>20,`expected grounded hydrangea/rose clusters (slot 7), got ${flowerClusters}`)
  assert.ok(shrubQuads>40,`expected multi-layered shrubs (slot 2/3), got ${shrubQuads}`)
  assert.equal(belowGround,0,'expected no flower clusters anchored below road plane')
})

test('district canopy wires dithered alpha, dome-bent normals, roughness, wind sway, and disables shadow casting on shrub inner cones',()=>{
  const place=district({borghi:fakeTex(),fronde:fakeTex()},makeLightStub(),null)
  const makePart=layer=>({
    layer,
    data:{
      p:new Float32Array([0,0,0, 1,0,0, 0,1,0]),
      n:new Int16Array([0,0,32767,0, 0,0,32767,0, 0,0,32767,0]),
      ink:new Uint8Array([200,200,200,2, 200,200,200,2, 200,200,200,2]),
      uv:layer==='canopy'?new Uint16Array([0,0, 65535,0, 0,65535]):new Float32Array([0,0, 1,0, 0,1]),
      idx:new Uint16Array([0,1,2]),
      bounds:new Float32Array([0,0,0, 1,1,0, 1]),
    },
  })
  const structMesh=place(makePart('structure'))
  const shrubMesh=place(makePart('shrubs'))
  const canopyMesh=place(makePart('canopy'))
  assert.equal(structMesh.castShadow,true)
  assert.equal(shrubMesh.castShadow,false,'opaque inner shrub cones must not cast solid blob shadows')
  assert.equal(shrubMesh.receiveShadow,true)
  assert.equal(canopyMesh.castShadow,true,'dithered canopy cards must cast dappled leaf shadows')
  const mat=canopyMesh.material
  assert.equal(mat.alphaTest,.15,'sun.js requires alphaTest > .1 for dappled leaf shadows')
  assert.ok(mat.maskNode,'temporal dither maskNode required on canopy')
  assert.ok(mat.normalNode,'dome-bent normalNode required on canopy')
  assert.ok(mat.roughnessNode,'waxy cuticle roughnessNode required on canopy')
  assert.ok(mat.positionNode,'wind sway positionNode required on canopy')
})

test('gardens keeps Mediterranean approach corridor open at u=772/791 with overarching plane trees',()=>{
  const line=path('harbour',berths.s)
  let canopyVerts=0
  for(const id of [33,34]){
    const m=masonry({start:id*TILE})
    const grade=earthworks(id,false)
    const tile=makeTile(id,true,undefined,false,grade)
    gardens(m,line,(_,d)=>({x:d,y:6.3}),tile)
    for(const {layer,data} of m.finish()){
      if(layer==='canopy')canopyVerts+=data.p.length/3
    }
  }
  assert.ok(canopyVerts>1000,'expected airy plane trees and foliage along harbour tiles 33..34')
})

test('harbour branch tiles emit zero generic rural highway fences',()=>{
  for(const id of [31,32,33,34]){
    const grade=earthworks(id,false)
    const tile=makeTile(id,true,undefined,false,grade)
    assert.equal(tile.fences.length,0,`expected zero floating fences on harbour tile ${id}, got ${tile.fences.length}`)
  }
})

test('coastal shoulder drops past u=825 and northern approach villas emit 3D louvre shutters with 313 P.lime plates',()=>{
  const line=path('harbour',berths.s)
  const grade=earthworks(34,false)
  const p=line.at(835)
  const main=route(p.s)
  const q12={y:p.h,wet:0,rock:0,grove:0}
  grade.grade(main,(p.x-main.x)+12,q12,0)
  const q22={y:p.h,wet:0,rock:0,grove:0}
  grade.grade(main,(p.x-main.x)+22,q22,0)
  assert.ok(q12.y<4.0,`expected lake-side coastal shoulder at u=835, off=+12 below Lake Como surface (<4.0 m), got ${q12.y}`)
  assert.ok(q22.y<0,`expected lake-side coastal shoulder at u=835, off=+22 submerged (<0 m), got ${q22.y}`)
  let louvreVerts=0,limePlates=0
  for(const id of [31,32,33,34]){
    const m=masonry({start:id*TILE})
    palazzi(m,line,()=>({y:6.3}))
    for(const {layer,data:{ink,idx}} of m.finish()){
      if(layer!=='structure')continue
      for(let i=0;i<idx.length;i+=3){
        const slot=ink[idx[i]*4+3]
        if(slot===P.louvre)louvreVerts++
        if(slot===P.lime){limePlates++;i+=3}
      }
    }
  }
  assert.ok(louvreVerts>500,`expected 3D P.louvre shutter geometry on roadside/approach villas, got ${louvreVerts}`)
  assert.equal(limePlates,313,'exact P.lime lightmap plate count must remain 313')
})
