import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {earthworks,vezioCrag} from '../src/italy/earthworks.js'
import {gardens} from '../src/italy/gardens.js'
import {supported} from '../src/italy/riva.js'
import {forecourt} from '../src/italy/forecourt.js'
import {masonry} from '../src/italy/kit.js'
import {preAlpineHeight} from '../src/massif.js'
import {mountainGrid} from '../src/mountain-grid.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {path} from '../src/turnoffs.js'
import {route,rng,TILE} from '../src/route.js'

test('Broad gentle pre-Alpine ridge towers cleanly (+4°/+8°) above Monte di Vezio across the full lake-vista horizon without a karst cone or floating Tile-29 trees',()=>{
  const line=path('harbour',0),p565=line.at(565),p566=line.at(566)
  const camX=p565.x+350,camY=p565.h+15,camS=p565.s-24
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

  // Foreground Castello di Vezio knoll elevation angle from lake-vista
  const heightAt=(s,off)=>tiles.get(Math.floor(s/TILE)).seat(s,off).y
  const knollAng=Math.atan2(heightAt(5845,-215)-camY,camX-(route(5845).x-215))*180/Math.PI

  // Mid-valley earthworks foothill stays smooth (no steep sugarloaf cone)
  const farLeftY=heightAt(5760,-720),farMidY=heightAt(5940,-720),farPeakY=heightAt(6120,-720)
  const midValleySlope=Math.max(Math.abs(farMidY-farLeftY),Math.abs(farPeakY-farMidY))/180
  assert.ok(midValleySlope<0.30,'Mid-valley foothill longitudinal slope too steep (cone-like): '+midValleySlope.toFixed(3))

  // Project the actual delivered massif.bin sculpted by preAlpineHeight() through the
  // exact lake-vista camera across 20 screen columns (0..100% width) and verify:
  // 1) Meaningful rise restored: >knollAng+4° directly behind Castello & >knollAng+8° at summit
  // 2) Broad horizon span: visible cleanly above foreground across >=85% of the frame width
  // 3) Gentle 10-15° pre-Alpine slopes across the broad ridge flanks (no 40°+ cone/cliff)
  const raw=fs.readFileSync('public/terrain/massif.bin')
  const heights=new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2)
  const {xyz}=mountainGrid(heights,false,2)
  const dfx=p566.x-p565.x,dfz=-(p566.s-p565.s),fl=Math.hypot(dfx,dfz)
  const F=[dfx/fl,0,dfz/fl],R=[-F[2],0,F[0]]
  const cx=p565.x+R[0]*350-F[0]*24,cy=p565.h+15,cz=-p565.s+R[2]*350-F[2]*24
  const tx=p565.x+R[0]*(-55),ty=p565.h+82,tz=-p565.s+R[2]*(-55)
  const dx=tx-cx,dy=ty-cy,dz=tz-cz,dl=Math.hypot(dx,dy,dz)
  const D=[dx/dl,dy/dl,dz/dl]
  let Rx=[-D[2],0,D[0]];const rl=Math.hypot(...Rx);Rx=Rx.map(v=>v/rl)
  const Ux=[Rx[1]*D[2]-Rx[2]*D[1],Rx[2]*D[0]-Rx[0]*D[2],Rx[0]*D[1]-Rx[1]*D[0]]
  const fy=1/Math.tan(48*Math.PI/360),fx=fy/(16/9)
  const bins=Array.from({length:20},()=>({ang:-99,yPx:1080}))
  for(let i=0;i<xyz.length;i+=3){
    const x=xyz[i],y=xyz[i+1],z=xyz[i+2],s=-z
    if(s<2800||s>9600||x>-450)continue
    const sy=preAlpineHeight(x,y,s)
    const vx=x-cx,vy=sy-cy,vz=z-cz
    const pz=vx*D[0]+vy*D[1]+vz*D[2]
    if(pz<100)continue
    const px=(vx*Rx[0]+vy*Rx[1]+vz*Rx[2])*fx/pz
    const py=(vx*Ux[0]+vy*Ux[1]+vz*Ux[2])*fy/pz
    const u=px*.5+.5,v=.5-py*.5
    if(u<0||u>=1)continue
    const b=Math.floor(u*20),yPx=v*1080
    if(yPx<bins[b].yPx){
      bins[b]={ang:Math.atan2(sy-cy,Math.hypot(cx-x,cz-z))*180/Math.PI,yPx}
    }
  }
  const farBehindKnoll=bins[7].ang // x=35..40% directly behind Castello knoll
  const farPeakAng=Math.max(...bins.map(b=>b.ang))
  const spanCols=bins.filter(b=>b.yPx<390).length
  const flankSlopes=[]
  let maxFlankSlope=0
  for(let b=8;b<19;b++){
    const deg=Math.atan2(Math.abs(bins[b].yPx-bins[b-1].yPx),96)*180/Math.PI
    flankSlopes.push(deg)
    if(deg>maxFlankSlope)maxFlankSlope=deg
  }
  const avgFlankSlope=flankSlopes.reduce((a,b)=>a+b,0)/flankSlopes.length
  assert.ok(farBehindKnoll>knollAng+4,'Far pre-Alpine ridge behind Castello must rise >4° above knoll: '+farBehindKnoll.toFixed(1)+'° vs '+knollAng.toFixed(1)+'°')
  assert.ok(farPeakAng>knollAng+8,'Far pre-Alpine summit must rise >8° above knoll: '+farPeakAng.toFixed(1)+'° vs '+knollAng.toFixed(1)+'°')
  assert.ok(spanCols>=17,'Far pre-Alpine ridge must span >=85% of lake-vista width (no small hump), covered '+spanCols+'/20 bins')
  assert.ok(maxFlankSlope<=18&&avgFlankSlope<=14,'Far ridge slopes must stay gentle (~10-15°, no karst cone/cliff): max='+maxFlankSlope.toFixed(1)+'° avg='+avgFlankSlope.toFixed(1)+'°')

  // Castello di Vezio watchtower at (5845,-215) must stay clear of non-cypress oaks within 34 m
  const t32=tiles.get(32)
  let oaksOnKeep=0
  for(let i=0;i<t32.tile.conifers.length;i+=8){
    const x=t32.tile.conifers[i],s=32*TILE-t32.tile.conifers[i+2],sp=t32.tile.conifers[i+5]
    if(sp===43||sp<40)continue
    const off=x-route(s).x
    if(Math.hypot(s-5845,off+215)<34)oaksOnKeep++
  }
  assert.equal(oaksOnKeep,0,'Castello keep (5845,-215) must be cleared of obscuring oaks within 34 m, found '+oaksOnKeep)
  assert.ok(vezioCrag(6035,-122)>0.75&&vezioCrag(5850,-210)>0.65&&vezioCrag(5780,-124)>0.65)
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
