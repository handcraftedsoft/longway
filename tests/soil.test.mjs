import test from 'node:test'
import assert from 'node:assert/strict'
import {imprint,soilLayout,SPAN,PAGES,passSoil} from '../src/sod.js'
import {LENGTH,TILE,route} from '../src/route.js'
import {earthworks} from '../src/italy/earthworks.js'
import {beds} from '../src/italy/beds.js'
import {makeTile} from '../src/tiles.js'
import {placements} from '../src/placement.js'
import {turnForTile} from '../src/turnoffs.js'
import {bedrockPose} from '../src/italy/scree.js'

test('Compact contact maps preserve the centres of crowns and fit in 5.25 MiB across a full corridor',()=>{
  const {width,height}=soilLayout(true)
  const full=soilLayout(false)
  assert.ok(width*height*2*(18+PAGES)<=5.25*1024*1024)
  assert.equal(width*height*4,full.width*full.height)
  for(const compact of [true,false]){
    const {width:w,height:h}=soilLayout(compact)
    const data=imprint([7.9,46,1.1,.98, -22,117,2,.827],compact)
    assert.equal(data.length,w*h*2)
    assert.equal(w*2%256,0)
    const at=(x,s)=>(Math.floor((x/SPAN+.5)*w)+Math.floor(s/TILE*h)*w)*2
    for(const [x,s]of [[7.9,46],[-22,117]]){
      const k=at(x,s)
      assert.ok(data[k]>186&&data[k+1]>186)
      assert.equal(data[at(x+4,s)],0)
      assert.equal(data[at(-x,s)],0)
    }
  }
})

test('A snow tile keeps contact under both the road verge and the remote hairpins',()=>{
  const {from,to,left,span}=passSoil
  for(let i=0;i<LENGTH/TILE;i++){
    assert.equal(i*TILE>=from&&i*TILE<to,turnForTile(i)?.id==='pass')
  }
  const {width:w,height:h}=soilLayout(false)
  const stamps=[-12,102,1.7,.94, 104,23,2.1,.997, 291,139,3.3,.995, 376,32,2.82,.993]
  const page=imprint(stamps,false,77)
  assert.equal(page.length,w*h*2)
  assert.deepEqual(imprint(stamps,false,77+LENGTH/TILE),page)
  const sample=(x,y,high)=>2*(w*((high?h/2:0)+Math.floor(h*.5*y/TILE))+
    Math.floor(w*(high?(x-left)/span:x/SPAN+.5)))
  assert.ok(page[sample(-12,102,false)]>205)
  for(const [x,y] of [[104,23],[291,139],[376,32]]){
    const i=sample(x,y,true)
    assert.ok(page[i]>201&&page[i+1]>201)
    assert.equal(page[sample(x+8,y,true)],0)
    assert.equal(page[sample(-12,y,false)],0)
  }
})

test('The same slab follows either side of a switchback with its downhill edge buried',()=>{
  for(const [dx,dz] of [[.62,.73],[-.34,.61],[.94,-.3],[0,-.74],[0,0]]){
    const {yaw,tilt,cover}=bedrockPose(dx,dz,-.41,0,.42)
    const zSlope=dx*Math.sin(yaw)+dz*Math.cos(yaw)
    assert.ok(Math.abs(tilt+Math.atan(zSlope))<.187)
    assert.ok(cover*Math.cos(tilt)>.5)
    assert.ok(cover*Math.cos(tilt)<.74)
  }
})

test('Cut faces fit their tile and only slope-oriented frost slabs reach the first hairpin',()=>{
  for(const [s,,length] of beds){
    const start=s%TILE
    assert.ok(start-length/2>.2&&start+length/2<TILE-.2,'fracture straddles two grids near '+s)
  }
  const grade=earthworks(76),tile=makeTile(76,true,undefined,false,grade)
  const draws=placements(tile,grade)
  let slabs=0
  for(const [name,rows] of Object.entries(draws)){
    if(!/^stone[4-7]$/.test(name))continue
    for(let i=0;i<rows.length;i+=20){
      const x=rows[i+12],s=tile.base-rows[i+14],off=x-route(s).x
      if(off<=71||off>=210||s<13708)continue
      const h=Math.hypot(...rows.subarray(i+4,i+7))
      if(h<.7)continue
      slabs++
      assert.notEqual(rows[i+9],0,'horizontal valley slab at '+s)
      assert.equal(grade.clear(x,s),false)
    }
  }
  assert.ok(slabs>26,'missing talus at first hairpin')
})
