import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTile} from '../src/tiles.js'
import {TILE,LENGTH,route} from '../src/route.js'
import {earthworks,slip} from '../src/italy/earthworks.js'
import {lanePosition} from '../src/turnoffs.js'
import {scenery} from '../src/webgl/scenery.js'
import * as italy from '../src/italy/scene.js'
import {forkPaint,apronWidth} from '../src/italy/turnoff.js'

// Intersect the paint band in the interpolated shader attributes with
// the join in the meshes. Both surfaces must give up the same stroke
// along the seam. Otherwise a second line continues into the entrance.
function crossing(rows,edge){
  for(let i=1;i<rows.length;i++){
    const [s,a]=rows[i-1],[end,b]=rows[i]
    if(a>=edge&&b<edge)return s+(end-s)*(a-edge)/(a-b)
  }
  assert.fail('No edge crossing in '+JSON.stringify(rows))
}

test('One continuous outer stripe across the start of the Porto Lario flare',()=>{
  for(const lap of [-1,0,2]){
    const id=30+lap*LENGTH/TILE,g=earthworks(id,false),tile=makeTile(id,true,undefined,false,g)
    tile.slip=slip(g)
    forkPaint(g,tile)
    const main=[],ramp=[]
    for(const mesh of [tile.road,tile.slip]){
      const {p,uv,state}=mesh
      for(let i=0;i<p.length/3;i++){
        const s=tile.base-p[3*i+2],d=s-g.line.from
        if(d<-.01||d>8)continue
        const width=state[4*i+1]+Math.min(0,state[4*i+2]),x=uv[2*i]
        if(mesh===tile.road&&x===3.25&&d===6){
          assert.ok(state[4*i+2]<-.32)
          assert.ok(-state[4*i+1]>.14&&-state[4*i+1]<.16)
        }
        if(mesh===tile.road){
          if(x===3.25)main.push([d,3.421+width])
        }else if(Math.abs(p[3*i]-route(s).x-3.421)<.002&&width<=0&&
          (!ramp.length||d>ramp.at(-1)[0]+.01)){
          ramp.push([d,x+width])
        }else if(ramp.length&&Math.abs(d-ramp.at(-1)[0])<.001&&x+width<ramp.at(-1)[1]){
          ramp.at(-1)[1]=x+width
        }
      }
    }
    for(const stripe of [3.281-.067,3.281,3.281+.067]){
      const delta=Math.abs(crossing(main,stripe)-crossing(ramp,stripe))
      assert.ok(delta<.25,'Offset at '+stripe+' is '+delta)
    }
    // On the very next main cross-section after the handover, even
    // the feathered outer paint edge is beyond the last seal vertex.
    assert.ok(main.find(([s])=>s===6)[1]<3.281-.067-.2)
  }
})

test('The painted outside margin turns gradually and only the loose lip sinks into the turf',()=>{
  const grade=earthworks(30,false),surface=slip(grade)
  let last,heading,steps=0,skirts=0
  for(const row of grade.line.points){
    if(row.u>53)break
    const at=lanePosition(row,3.25+apronWidth(row.u))
    if(last){
      const h=Math.atan2(at.x-last.x,at.s-last.s)
      if(heading!==undefined){
        assert.ok(Math.abs(h-heading)<.075,'Sharp bend at '+row.u)
        steps++
      }
      heading=h
    }
    last=at
  }
  assert.ok(steps>=20)
  for(let i=0;i<surface.uv.length/2;i++){
    const u=surface.uv[2*i+1],x=surface.uv[2*i]-apronWidth(u)
    if(u>=5||Math.abs(x-4.21)>.002)continue
    const y=surface.p[3*i+1],inside=surface.p[3*(i-2)+1]
    assert.ok(Math.abs(surface.uv[2*(i-2)]-apronWidth(u)-3.47)<.002)
    assert.ok(inside-y>.17,'Exposed ledge at '+u)
    skirts++
  }
  assert.ok(skirts>=2)
})

test('WebGL paints the same outer stripe and dotted lane through the Y as Desktop High',()=>{
  const grade=earthworks(30,false)
  const tile=makeTile(30,true,undefined,false,grade)
  tile.slip=slip(grade)
  forkPaint(grade,tile)
  const compact=scenery(30,undefined,earthworks(30,true),italy)
  for(const name of ['road','slip']){
    const a=tile[name],b=compact[name]
    let count=0
    for(let i=0;i<b.uv.length/2;i++){
      const d=name==='road'?grade.start-b.p[3*i+2]-grade.line.from:b.uv[2*i+1]
      if(d<0||d>50)continue
      const j=i*4
      if(b.state[j+2]<0)count++
      for(let k=1;k<4;k++)assert.equal(b.state[j+k],a.state[j+k],name+' at '+d+' tag '+k)
    }
    if(name==='road')assert.ok(count>0)
  }
})
