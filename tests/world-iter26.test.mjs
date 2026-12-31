import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {Director} from '../src/director.js'
import {initial} from '../src/drive.js'
import {makeTile} from '../src/tiles.js'
import {swardData} from '../src/sward-data.js'
import {earthworks} from '../src/italy/scene.js'
import {flotilla} from '../src/italy/boatyard.js'
import {palazzi} from '../src/italy/palazzi.js'
import {platanus,promenadeTrees,setback} from '../src/italy/platanus.js'
import {gardens} from '../src/italy/gardens.js'
import {masonry,besideLane} from '../src/italy/kit.js'
import {path} from '../src/turnoffs.js'
import {berths} from '../src/italy/berths.js'
import {TILE,route} from '../src/route.js'
import {pattern as P} from '../src/italy/patterns.js'
import {finishes} from '../src/finish.js'
import {uniform} from 'three/tsl'

function fakeTex(w=8,h=8){
  const t=new T.DataTexture(new Uint8Array(w*h*4),w,h)
  t.needsUpdate=true
  return t
}

test('Director camera(0) selects native exterior Cinema cuts across all 12 Porto Lario sweep stops',()=>{
  const stops=[
    {s:5500,branch:'harbour',u:110},{s:5500,branch:'harbour',u:260},
    {s:5500,branch:'harbour',u:410},{s:5500,branch:'harbour',u:520},
    {s:5500,branch:'harbour',u:640},{s:5500,branch:'harbour',u:758},
    {s:5500,branch:'harbour',u:890},{s:5500,branch:'harbour',u:1020},
    {s:4950},{s:5250},{s:5550},{s:5850},
  ]
  for(const stop of stops){
    const d=new Director(0)
    const v=initial(stop.s)
    if(stop.branch){v.branch=stop.branch;v.u=stop.u}
    const {shot}=d.frame(v,0,16/9)
    assert.equal(!!shot.cockpit,false,`expected native exterior Cinema shot at ${JSON.stringify(stop)}`)
  }
})

test('Wooded Porto Lario bypass (s=5460..6440) suppresses dry golden NZ alpine tussocks and fescue',()=>{
  const tile=makeTile(32,true) // s=5760..5940 covers Main s=5850
  assert.equal(swardData(32,tile.ground).length,0,'expected 0 NZ fescue sward samples in tile 32 wooded bypass')
  let nearRoadGrass=0
  for(let i=0;i<tile.grass.length;i+=8){
    const s=tile.base-tile.grass[i+2]
    const off=Math.abs(tile.grass[i]-route(s).x)
    if(s>=5460&&s<=6440&&off<24)nearRoadGrass++
  }
  assert.equal(nearRoadGrass,0,'expected 0 NZ grass tufts within 24 m of wooded bypass road')
})

test('Overarching promenade platanus crowns keep >2.85 m carriageway clearance across promenadeTrees',()=>{
  const line=path('harbour',berths.s)
  let checked=0
  for(const u of promenadeTrees){
    const m=masonry({start:Math.floor(line.at(u).s/TILE)*TILE})
    platanus(m,besideLane(line.at(u),setback(u),0,0),u*101)
    for(const {layer,data:{p}} of m.finish()){
      if(layer!=='structure'&&layer!=='canopy')continue
      const site=besideLane(line.at(u),setback(u),0,0)
      const c=Math.cos(site.yaw),s=Math.sin(site.yaw)
      for(let i=0;i<p.length;i+=3){
        const dx=p[i]-site.x,dy=p[i+1]-site.h,dz=p[i+2]-(m.start-site.s)
        const lx=dx*c-dz*s
        if(lx<-4.35&&lx>-10.5){
          checked++
          assert.ok(dy>2.85,`platanus at u=${u} dropped to ${dy.toFixed(2)} m over road at lx=${lx.toFixed(2)}`)
        }
      }
    }
  }
  assert.ok(checked>0,'no tree sample was projected onto the road')
})

test('Quay foreground lot 6 (u≈482.6) renders FORNO shopfront (P.shop) and northern bend widens Lake Como vista',()=>{
  const line=path('harbour',berths.s)
  let fornoQuads=0
  for(const id of [31,32,33,34]){
    const m=masonry({start:id*TILE})
    palazzi(m,line,()=>({y:6.3}))
    const p482=line.at(482.6)
    for(const {layer,data:{p,ink,idx}} of m.finish()){
      if(layer!=='trim'&&layer!=='structure')continue
      for(let i=0;i<idx.length;i+=3){
        const k=idx[i]
        if(ink[k*4+3]!==P.shop)continue
        const worldS=id*TILE-p[k*3+2]
        if(Math.abs(worldS-p482.s)<9)fornoQuads++
      }
    }
  }
  assert.ok(fornoQuads>0,'expected foreground FORNO shopfront (P.shop) near u=482.6')

  // Verify coastal vista opens cleanly by u=802 (earlier than Iter 25's u=825)
  const grade=earthworks(34,false)
  const p805=line.at(805)
  const main=route(p805.s)
  const q16={y:p805.h,wet:0,rock:0,grove:0}
  grade.grade(main,(p805.x-main.x)+16,q16,0)
  assert.ok(q16.y<4.5,`expected coastal shoulder at u=805 off=+16 below 4.5 m to open bay vista, got ${q16.y.toFixed(2)}`)
})

test('Harbour u=110 approach clears oversized near-road groveTree slabs and builds dense multi-lobed cypresses',()=>{
  const line=path('harbour',berths.s)
  const canopySlots=new Set()
  let canopyVerts=0
  for(const id of [31,32,33,34]){
    const m=masonry({start:id*TILE})
    const grade=earthworks(id,false)
    const tile=makeTile(id,true,undefined,false,grade)
    gardens(m,line,(_,d)=>({x:d,y:6.3}),tile)
    for(const {layer,data:{p,ink}} of m.finish()){
      if(layer!=='canopy')continue
      canopyVerts+=p.length/3
      for(let i=3;i<ink.length;i+=4)canopySlots.add(ink[i])
    }
  }
  assert.ok(canopyVerts>5000,'expected dense multi-lobed evergreen/cypress canopy geometry across harbour tiles')
  assert.ok(canopySlots.has(2)&&canopySlots.has(3)&&canopySlots.has(4),'expected canopy slots 2, 3, and 4')

  // Flotilla builds the snug rank of 9 varnished wooden rowboats/tenders along u=450..491
  const mBoats=masonry({start:Math.floor(line.at(470).s/TILE)*TILE})
  flotilla(mBoats,line)
  const craft=mBoats.finish().find(x=>x.layer==='watercraft')
  assert.ok(craft&&craft.data.p.length>6000,'expected snug wooden rowboats/tenders mesh along u=450..491 seawall')
})

test('Windscreen glass shader gates dust and haze by direct sunlight and overhead canopy openness',()=>{
  const prevDoc=globalThis.document
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){}})})}
  try{
    const stubTex=fakeTex()
    const a={clouds:stubTex,'rock-n':stubTex,ground:stubTex}
    const cube=new T.CubeTexture()
    cube.renderTarget={width:512}
    let foliageCalled=false,localCalled=false
    const light={
      axle:uniform(new T.Vector3()),
      axes:uniform(new T.Vector2()),
      grade:uniform(new T.Vector2()),
      specular:uniform(1),
      shade:uniform(0),
      dir:uniform(new T.Vector3(0,.6,-.8)),
      t:uniform(0),
      indirect:()=>uniform(new T.Vector3(.3,.3,.3)),
      foliage:()=>{foliageCalled=true;return uniform(1)},
      local:()=>{localCalled=true;return uniform(new T.Vector3(.3,.3,.3))},
    }
    const {mat}=finishes(a,cube,light,new T.Matrix4())
    assert.ok(mat.windows,'expected windows material')
    assert.equal(foliageCalled,true,'expected windscreen material to sample light.foliage for sun-gated dust/haze')
    assert.equal(localCalled,true,'expected windscreen material to sample light.local for canopy occlusion')
  }finally{
    if(prevDoc===undefined)delete globalThis.document
    else globalThis.document=prevDoc
  }
})
