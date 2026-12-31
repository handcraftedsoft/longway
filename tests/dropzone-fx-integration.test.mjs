import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createDropZoneSimulation,SIM_DT} from '../src/dropzone/core/simulation.js'
import {createFx} from '../src/dropzone/fx/index.js'
import {createTrafficDirector,TRAFFIC_TYPES,trafficActive} from '../src/dropzone/fx/traffic.js'
import {chapterRenderPosition,isChapterContext} from '../src/dropzone/fx/chapter.js'

function fakeScene(name=''){
  const group=name==='dz-core-chapter'?new T.Scene():new T.Group()
  group.name=name
  return group
}

function fakeContext(overrides={}){
  const chapter=overrides.scene||fakeScene('dz-core-persistent')
  const planet=overrides.planetScene||fakeScene('dz-core-chapter')
  return {
    bus:overrides.bus,
    renderer:{},
    scene:chapter,
    camera:{position:{x:0,y:0,z:0},quaternion:{x:0,y:0,z:1}},
    container:null,
    input(){},
    toRender:overrides.toRender|| (position=>({x:position[0],y:position[1],z:position[2]})),
    getScene:()=>planet,
    getCamera(){return this.camera},
    seek:async()=>{},
    step:async()=>{},
    audio:{context:null,effects:null,voice:null,muted:false},
    suit:null,
    ...overrides,
    scene:chapter,
    getScene:overrides.getScene||(()=>planet)
  }
}

test('Chapter FX treats the persistent CORE group as the effect parent',()=>{
  const chapter=fakeScene('dz-core-persistent')
  assert.equal(isChapterContext({scene:chapter}),true)
  assert.equal(isChapterContext({scene:fakeScene('demo')}),false)
})

test('Planet-mode FX positions stay in chapter space inside the rebased group',()=>{
  const context={
    scene:fakeScene('dz-core-persistent'),
    toRender(position){return {x:position[0],y:position[1]-36000,z:position[2]}}
  }
  const rendered=chapterRenderPosition([12,36040,-8],{sceneMode:'planet'},context)
  assert.equal(rendered.x,12)
  assert.equal(rendered.y,36040)
  assert.equal(rendered.z,-8)
})

test('Terrain-mode FX positions use CORE toRender so the road origin is applied',()=>{
  const context={
    scene:fakeScene('dz-core-persistent'),
    toRender(position){return {x:position[0],y:position[1],z:position[2]+1800}}
  }
  const rendered=chapterRenderPosition([4,620,30],{sceneMode:'terrain'},context)
  assert.equal(rendered.x,4)
  assert.equal(rendered.y,620)
  assert.equal(rendered.z,1830)
})

test('createFx parents effects to the persistent chapter group, not the swappable scene',async()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true})
  sim.markReady('capsule')
  const chapter=fakeScene('dz-core-persistent')
  const planet=fakeScene('dz-core-chapter')
  const fx=await createFx(fakeContext({bus:sim.bus,scene:chapter,planetScene:planet,getScene:()=>planet}))
  assert.equal(chapter.children.some(child=>child.name==='dz-fx-root'),true)
  assert.equal(planet.children.length,0)
  fx.dispose()
  assert.equal(chapter.getObjectByName('dz-fx-root'),undefined)
})

test('The real CORE descent shows every traffic type before the canopy opens',()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:3})
  sim.markReady('capsule')
  const director=createTrafficDirector({seed:3,profile:'chapter'})
  const seen=new Set()
  let guard=0
  while(sim.getState().phase!=='canopy'&&sim.getState().phase!=='driving'&&guard<4000){
    sim.step(SIM_DT)
    const state=sim.getState()
    director.update(SIM_DT,state)
    for(const actor of director.actors())seen.add(actor.type)
    guard++
  }
  assert.equal(sim.getState().phase,'canopy')
  for(const type of TRAFFIC_TYPES)assert.ok(seen.has(type),`CORE descent missed ${type}`)
  const open=sim.getState()
  assert.equal(trafficActive(open),false)
})

test('createFx runs on the real CORE bus, seeks rockets and does not spawn a demo suit',async()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:7})
  sim.markReady('capsule')
  sim.seek(14)
  const chapter=fakeScene('dz-core-persistent')
  const fx=await createFx(fakeContext({bus:sim.bus,scene:chapter}))
  fx.seek(14,sim.getState())
  const snap=fx.snapshot()
  assert.ok(snap.trafficIds.includes('rocket-0'),snap.trafficIds.join(','))
  assert.equal(fx.view?.suit??null,null)
  assert.equal(chapter.getObjectByName('dz-fx-suit'),undefined)
  fx.update(0,sim.getState())
  fx.dispose()
})

test('A CORE time jump rebuilds FX traffic without an explicit sampleState',async()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:5})
  sim.markReady('capsule')
  const fx=await createFx(fakeContext({bus:sim.bus}))
  fx.update(1/24,sim.getState())
  sim.seek(14)
  fx.update(1/24,sim.getState())
  assert.ok(fx.snapshot().trafficIds.includes('rocket-0'))
  fx.dispose()
})
