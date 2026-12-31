import {path,lanePosition} from '../src/turnoffs.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {TILE,LENGTH,route} from '../src/route.js'
import {footing} from '../src/footing.js'
import {makeTile} from '../src/tiles.js'
import {earthworks,slip,surveyField} from '../src/italy/earthworks.js'
import {masonry} from '../src/italy/kit.js'
import {apronWidth} from '../src/italy/turnoff.js'
import {forkGrove} from '../src/italy/fork-grove.js'
import {swardData,PATCHES} from '../src/sward-data.js'
import {meadowPerTile} from '../src/plant-pages.js'

test('The shoulder opens at the lower fork without displacing the stripe down the middle',()=>{
  const line=path('harbour',0)
  const {p,uv,state}=slip(earthworks(30,false))
  let wide=0,paint=0
  for(let i=0;i<uv.length/2;i++){
    const x=uv[2*i],u=uv[2*i+1],width=apronWidth(u)
    if(u>48)assert.equal(width,0)
    if(x===0){
      const q=lanePosition(line.at(u),0)
      assert.ok(Math.hypot(q.x-p[3*i],q.s-30*TILE+p[3*i+2])<.002)
      paint++
    }
    if(x>3.2&&Math.abs(x-width-3.25)<.0001&&width>.92){
      const q=lanePosition(line.at(u),3.25+width)
      assert.ok(Math.hypot(q.x-p[3*i],q.s-30*TILE+p[3*i+2])<.002)
      assert.ok(Math.abs(state[i*4+1]+width)<.0001)
      wide++
    }
  }
  assert.ok(wide>=4&&paint>10)
})

test('Both ends of the lakeside road keep the verge outside the actual paint and on the prepared bank',()=>{
  const samples=new Map()
  for(const index of [30,35])for(const lap of [-1,0,2]){
    const id=index+lap*LENGTH/TILE,grade=earthworks(id,false),{line}=grade
    const tile=makeTile(id,true,undefined,false,grade),seat=footing(tile.ground,id)
    const old=swardData(id,tile.ground)
    const words=swardData(id,tile.ground,line)
    const field=surveyField(line),xyz=new Float32Array(words.buffer)
    assert.deepEqual(words.subarray(0,old.length),old)
    // The fixed shore must not reseed on a reverse lap. Ignore the
    // main-road roots, which are allowed to vary between laps.
    const verge=words.subarray(old.length)
    const seed=verge.filter((word,i)=>i%4===3).map(word=>word>>>23)
    if(samples.has(index))assert.deepEqual(seed,samples.get(index))
    else samples.set(index,seed)
    assert.ok(words.length<=4*PATCHES&&words.length>old.length+4*1200)
    const check=(x,s,y)=>{
      const q=field.closest(x,s)
      const offset=x-route(s).x
      assert.ok(offset>3.73&&q.dist-(q.side>0?apronWidth(q.u):0)>3.72,'clearance '+[id,x,s,q.dist,offset])
      assert.ok(Math.abs(seat(s,offset).y-y)<.018,'root '+[id,x,s,y])
    }
    for(let i=old.length;i<xyz.length;i+=4)check(xyz[i],tile.base-xyz[i+2],xyz[i+1])
    const clumps=[]
    forkGrove(masonry(grade),line,seat,tile,clumps)
    assert.ok(clumps.length>=8*2700)
    assert.ok(clumps.length+tile.grass.length<=8*meadowPerTile)
    for(let i=0;i<clumps.length;i+=8){
      const x=clumps[i],s=tile.base-clumps[i+2],off=x-route(s).x
      const q=field.closest(x,s)
      if(index===30&&(q.side<0||off<0))continue
      check(x,s,clumps[i+1]+clumps[i+4]*.1)
    }
  }
})

test('The outer stripe follows a continuous arc through the return from the sign',()=>{
  // Measure heading changes on the emitted paint support, including
  // the tangent transition from main station to branch cross sections.
  const {p,uv}=slip(earthworks(30,false))
  let last,heading,curvature=0,count=0
  for(let i=0;i<uv.length/2;i++){
    const u=uv[2*i+1],x=uv[2*i]
    if(u>54||u<10||Math.abs(x-3.25-apronWidth(u))>.001)continue
    const at=[p[3*i],p[3*i+2]]
    if(last){
      const dx=at[0]-last[0],dz=at[1]-last[1]
      const yaw=Math.atan2(dx,-dz)
      if(heading!==undefined){
        curvature=Math.max(curvature,Math.abs(yaw-heading)/Math.hypot(dx,dz))
        count++
      }
      heading=yaw
    }
    last=at
  }
  assert.ok(count>=20)
  assert.ok(curvature<1/55,'abrupt turn in the right margin, radius '+1/curvature)
})
