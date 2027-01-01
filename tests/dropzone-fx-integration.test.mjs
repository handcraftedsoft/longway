import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createDropZoneSimulation,SIM_DT} from '../src/dropzone/core/simulation.js'
import {createFx} from '../src/dropzone/fx/index.js'
import {createTrafficDirector,TRAFFIC_TYPES,trafficActive} from '../src/dropzone/fx/traffic.js'
import {chapterRenderPosition,isChapterContext} from '../src/dropzone/fx/chapter.js'
import {createPlaceholderChute} from '../src/dropzone/core/parachute.js'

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

test('Canopy positions stay in chapter space while CORE still rebases the group',()=>{
  const chapter=fakeScene('dz-core-persistent')
  chapter.position.set(-19,-2039,140)
  const context={
    scene:chapter,
    toRender(position){return {x:position[0]-19,y:position[1]-2039,z:position[2]+140}}
  }
  const rendered=chapterRenderPosition([19,2046,-140],{sceneMode:'terrain'},context)
  assert.equal(rendered.x,19)
  assert.equal(rendered.y,2046)
  assert.equal(rendered.z,-140)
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

test('CORE flybys stay ahead of the default forward camera during the rocket pass',()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:3})
  sim.markReady('capsule')
  const director=createTrafficDirector({seed:3,profile:'chapter'})
  let saw=false
  while(sim.getState().time<16&&sim.getState().phase!=='driving'){
    sim.step(SIM_DT)
    const state=sim.getState()
    director.update(SIM_DT,state)
    for(const actor of director.actors()){
      saw=true
      assert.ok(actor.position[2]<state.playerPosition[2]-40,`${actor.id} slipped behind the forward view at z=${actor.position[2]}`)
    }
  }
  assert.equal(saw,true)
})

test('Late freefall eagles stay clear of the hot-air balloon',()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:3})
  sim.markReady('capsule')
  const director=createTrafficDirector({seed:3,profile:'chapter'})
  while(sim.getState().time<73&&sim.getState().phase!=='driving'){
    sim.step(SIM_DT)
    director.update(SIM_DT,sim.getState())
  }
  const balloon=director.actors().find(actor=>actor.type==='hot-air-balloon')
  const eagles=director.actors().filter(actor=>actor.type==='eagle')
  assert.ok(balloon&&eagles.length===3)
  for(const eagle of eagles){
    const gap=Math.hypot(eagle.position[0]-balloon.position[0],eagle.position[1]-balloon.position[1],eagle.position[2]-balloon.position[2])
    assert.ok(gap>24,`${eagle.id} is ${gap.toFixed(1)} m from the balloon`)
  }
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

test('Contrail particles stay with the airliner through the compressed CORE descent',async()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:1})
  sim.markReady('capsule')
  sim.seek(54)
  const chapter=fakeScene('dz-core-persistent')
  const fx=await createFx(fakeContext({bus:sim.bus,scene:chapter}))
  fx.seek(54,sim.getState())
  const actor=fx.director.actors().find(item=>item.type==='airliner')
  assert.ok(actor,'airliner should be live at t=54')
  const snap=fx.pool.snapshot()
  const gaps=[]
  for(let i=0;i<snap.capacity;i++){
    if(!snap.alive[i]||snap.kind[i]!==1)continue
    gaps.push(Math.abs(snap.positions[i*3+1]-actor.position[1]))
  }
  assert.ok(gaps.length>20,'contrail particles should be alive at t=54')
  gaps.sort((a,b)=>a-b)
  const median=gaps[Math.floor(gaps.length/2)]
  assert.ok(median<60,`median contrail gap is ${median.toFixed(1)} m from the airliner`)
  let minZ=Infinity,maxZ=-Infinity
  for(let i=0;i<snap.capacity;i++){
    if(!snap.alive[i]||snap.kind[i]!==1)continue
    minZ=Math.min(minZ,snap.positions[i*3+2])
    maxZ=Math.max(maxZ,snap.positions[i*3+2])
  }
  assert.ok(maxZ-minZ>40,`contrail trail spans only ${(maxZ-minZ).toFixed(1)} m`)
  fx.dispose()
})

test('Paused chapter seek keeps the airliner and its contrail on the same pose',async()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:1})
  sim.markReady('capsule')
  sim.seek(54)
  sim.input({type:'pause',paused:true})
  const state=sim.getState()
  assert.equal(state.paused,true)
  const chapter=fakeScene('dz-core-persistent')
  const fx=await createFx(fakeContext({bus:sim.bus,scene:chapter}))
  fx.seek(54,state)
  const actor=fx.director.actors().find(item=>item.type==='airliner')
  assert.ok(actor,'airliner should be live at t=54')
  assert.ok(Math.abs(actor.position[1]-(state.playerPosition[1]+actor.rel[1]))<0.05,
    `paused airliner y ${actor.position[1].toFixed(2)} drifted from player ${state.playerPosition[1].toFixed(2)}`)
  const snap=fx.pool.snapshot()
  const gaps=[]
  for(let i=0;i<snap.capacity;i++){
    if(!snap.alive[i]||snap.kind[i]!==1)continue
    gaps.push(Math.abs(snap.positions[i*3+1]-actor.position[1]))
  }
  assert.ok(gaps.length>20,'contrail particles should be alive after a paused seek')
  gaps.sort((a,b)=>a-b)
  const median=gaps[Math.floor(gaps.length/2)]
  assert.ok(median<8,`paused contrail median gap is ${median.toFixed(1)} m from the airliner`)
  fx.dispose()
})

test('Rebased planet traffic faces along velocity instead of standing on its tail',async()=>{
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:7})
  sim.markReady('capsule')
  sim.seek(54)
  const state=sim.getState()
  const chapter=fakeScene('dz-core-persistent')
  chapter.position.set(-state.playerPosition[0],-state.playerPosition[1],-state.playerPosition[2])
  const fx=await createFx(fakeContext({bus:sim.bus,scene:chapter}))
  fx.seek(54,state)
  chapter.updateWorldMatrix(true,true)
  const node=chapter.getObjectByName('dz-fx-airliner-0')
  assert.ok(node,'airliner should be in the chapter group')
  const forward=new T.Vector3(0,0,1).applyQuaternion(node.getWorldQuaternion(new T.Quaternion()))
  const actor=fx.director.actors().find(item=>item.id==='airliner-0')
  const speed=Math.hypot(...actor.velocity)
  const align=(forward.x*actor.velocity[0]+forward.y*actor.velocity[1]+forward.z*actor.velocity[2])/speed
  assert.ok(align>0.85,`airliner forward ${forward.toArray().map(n=>n.toFixed(2))} align ${align.toFixed(2)}`)
  fx.dispose()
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

test('CORE placeholder chute stays hidden after FX replaces it',()=>{
  const scene=new T.Scene()
  const chute=createPlaceholderChute(scene)
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:2})
  sim.markReady('capsule')
  sim.seek(84)
  const state=sim.getState()
  assert.equal(state.chute.state,'open')
  chute.group.userData.replacedByFx=true
  chute.update(state,position=>({x:position[0],y:position[1],z:position[2]}))
  assert.equal(chute.group.visible,false,'placeholder canopy came back and hid the FX lines')
})
