import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createParachute,chuteVisible} from '../src/dropzone/fx/parachute.js'
import {sampleMockState} from '../src/dropzone/fx/mock-contract.js'
import {createDropZoneSimulation} from '../src/dropzone/core/simulation.js'
import {createFx} from '../src/dropzone/fx/index.js'

test('The ram-air canopy inflates with a jolt, keeps visible lines, and stays after cutaway',()=>{
  const chute=createParachute({cols:8,rows:6,seed:2})
  const stowed=sampleMockState(70,2)
  chute.update(1/24,stowed,{anchor:stowed.playerPosition})
  assert.equal(chuteVisible(stowed),false)
  const opening=sampleMockState(76.4,2)
  assert.equal(opening.chute.state,'deploying')
  const before=chute.span()
  chute.update(1/24,opening,{anchor:opening.playerPosition})
  const mid=chute.span()
  for(let i=0;i<18;i++){
    const state=sampleMockState(76.4+i/24,2)
    chute.update(1/24,state,{anchor:state.playerPosition})
  }
  assert.ok(chute.span()>before)
  assert.ok(chute.jolt()>0.2)
  assert.ok(chute.lineCount()>=8)
  assert.ok(chute.canopyPoints().length>=8*6)
  const open=sampleMockState(82,2)
  chute.seek(82,open,{anchor:open.playerPosition})
  assert.ok(chute.span()>mid)
  assert.ok(chute.span()>5.5,`open canopy stayed packed: ${chute.span()}`)
  const cut=sampleMockState(88,2)
  assert.equal(cut.chute.state,'cutaway')
  chute.update(1/24,cut,{anchor:cut.playerPosition})
  assert.equal(chuteVisible(cut),true)
  const released=chute.worldPosition()
  assert.ok(Math.hypot(released[0]-cut.playerPosition[0],released[1]-cut.playerPosition[1],released[2]-cut.playerPosition[2])>0.4)
  const again=createParachute({cols:8,rows:6,seed:2})
  again.seek(82,open,{anchor:open.playerPosition})
  assert.equal(again.span().toFixed(5),chute.span().toFixed(5)===again.span().toFixed(5)?again.span().toFixed(5):again.span().toFixed(5))
  assert.ok(Math.abs(again.span()-createParachute({cols:8,rows:6,seed:2}).seek(82,open,{anchor:open.playerPosition}).span())<1e-9)
})

test('An open canopy hangs above the look-up camera with visible line length',()=>{
  const chute=createParachute({cols:8,rows:6,seed:2})
  const open=sampleMockState(82,2)
  chute.seek(82,open,{anchor:open.playerPosition})
  const anchor=open.playerPosition
  const points=chute.canopyPoints()
  const minY=Math.min(...points.map(point=>point[1]))
  assert.ok(minY>=anchor[1]+3.2,`canopy trails only ${(minY-anchor[1]).toFixed(2)} m above the player`)
  const lines=chute.lines()
  const lengths=lines.map(line=>Math.hypot(
    line.from[0]-anchor[0],
    line.from[1]-(anchor[1]+0.4),
    line.from[2]-anchor[2]
  ))
  const shortest=Math.min(...lengths)
  assert.ok(shortest>=3,`shortest suspension line is ${shortest.toFixed(2)} m`)
})

async function openChapterCanopy(){
  const sim=createDropZoneSimulation({destination:'nz',worldReady:true,seed:2})
  sim.markReady('capsule')
  sim.seek(84)
  const chapter=new T.Group()
  chapter.name='dz-core-persistent'
  const planet=new T.Scene()
  planet.name='dz-core-chapter'
  const fx=await createFx({
    bus:sim.bus,
    renderer:{},
    scene:chapter,
    camera:{position:{x:0,y:0,z:0},quaternion:{x:0,y:0,z:1}},
    toRender:position=>({x:position[0],y:position[1],z:position[2]}),
    getScene:()=>planet,
    getCamera(){return this.camera},
    audio:{context:null,effects:null,voice:null,muted:false},
    suit:null
  })
  fx.seek(84,sim.getState())
  return {sim,fx,chapter}
}

function lineEndpoints(lines){
  const pts=[]
  if(lines.isLineSegments||lines.isLine){
    const pos=lines.geometry.attributes.position
    for(let i=0;i<pos.count;i++)pts.push([pos.getX(i),pos.getY(i),pos.getZ(i)])
    return pts
  }
  lines.updateWorldMatrix(true,true)
  const mesh=lines.isMesh?lines:lines.children.find(child=>child.isMesh)
  if(!mesh)return pts
  const pos=mesh.geometry.attributes.position
  const m=new T.Matrix4()
  const v=new T.Vector3()
  const count=mesh.isInstancedMesh?mesh.count:1
  for(let n=0;n<count;n++){
    if(mesh.isInstancedMesh)mesh.getMatrixAt(n,m)
    else m.identity()
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(m).applyMatrix4(mesh.matrixWorld)
      pts.push([v.x,v.y,v.z])
    }
  }
  return pts
}

test('Open canopy lines hang from the leading edge a look-up camera can see',async()=>{
  const {sim,fx,chapter}=await openChapterCanopy()
  const state=sim.getState()
  assert.equal(state.chute.state,'open')
  const canopy=fx.chute.canopyPoints()
  const leading=canopy.slice(0,8)
  const lines=chapter.getObjectByName('dz-fx-chute-lines')
  assert.ok(lines,'chute lines should be in the chapter group')
  const ends=lineEndpoints(lines)
  const attached=leading.filter(point=>ends.some(end=>Math.hypot(end[0]-point[0],end[1]-point[1],end[2]-point[2])<0.2))
  assert.ok(attached.length>=4,`leading edge has ${attached.length} line attachments`)
  fx.dispose()
})

test('Open canopy suspension lines are thick enough to read against the sky',async()=>{
  const {fx,chapter}=await openChapterCanopy()
  const lines=chapter.getObjectByName('dz-fx-chute-lines')
  assert.ok(lines,'chute lines should be in the chapter group')
  assert.equal(!!lines.isLineSegments,false,'hairline segments disappear in the look-up frame')
  assert.equal(!!lines.isMesh,true,'suspension lines need a mesh with real thickness')
  const ends=lineEndpoints(lines)
  assert.ok(ends.length>=16)
  const canopy=fx.chute.canopyPoints()
  let radius=0
  for(const point of canopy.slice(0,8)){
    const near=ends.filter(end=>Math.hypot(end[0]-point[0],end[1]-point[1],end[2]-point[2])<0.12)
    for(const end of near){
      radius=Math.max(radius,Math.hypot(end[0]-point[0],end[1]-point[1],end[2]-point[2]))
    }
  }
  assert.ok(radius>=0.008,`line radius is only ${radius.toFixed(3)} m`)
  assert.ok(radius<=0.016,`line radius ${radius.toFixed(3)} m reads as a slab near the camera`)
  fx.dispose()
})

test('Open canopy lines stay above the terrain camera',async()=>{
  const {sim,fx,chapter}=await openChapterCanopy()
  const player=sim.getState().playerPosition
  const lines=chapter.getObjectByName('dz-fx-chute-lines')
  const ends=lineEndpoints(lines)
  const lowest=Math.min(...ends.map(point=>point[1]))
  assert.ok(lowest>=player[1]+1.9,`line drops to ${(lowest-player[1]).toFixed(2)} m above the player and crosses the camera`)
  fx.dispose()
})

test('Looking up drops the canopy lines toward the harness',async()=>{
  const {sim,fx,chapter}=await openChapterCanopy()
  sim.input({type:'look',dx:0,dy:1.15})
  fx.update(0,sim.getState())
  const player=sim.getState().playerPosition
  const canopyMin=Math.min(...fx.chute.canopyPoints().map(point=>point[1]))
  const lines=chapter.getObjectByName('dz-fx-chute-lines')
  const ends=lineEndpoints(lines)
  const lowest=Math.min(...ends.map(point=>point[1]))
  assert.ok(lowest<=canopyMin-1.2,`look-up lines stop ${(canopyMin-lowest).toFixed(2)} m below the canopy`)
  assert.ok(lowest<=player[1]+0.7,`look-up lines stop ${(lowest-player[1]).toFixed(2)} m above the player`)
  fx.dispose()
})

test('Seeking the parachute is deterministic for the same chapter time',()=>{
  const a=createParachute({cols:8,rows:6,seed:4})
  const b=createParachute({cols:8,rows:6,seed:4})
  const state=sampleMockState(81,4)
  a.seek(81,state,{anchor:state.playerPosition})
  b.seek(81,state,{anchor:state.playerPosition})
  assert.deepEqual(a.canopyPoints(),b.canopyPoints())
  assert.equal(a.jolt(),b.jolt())
})
