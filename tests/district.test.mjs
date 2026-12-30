import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTile} from '../src/tiles.js'
import {LENGTH,TILE,route} from '../src/route.js'
import {meadowPerTile,meadowCapacity,canopyCapacity} from '../src/plant-pages.js'
import {neighborhood,tileRequest} from '../src/requests.js'
import {turnForTile,layby,path} from '../src/turnoffs.js'
import {Drive} from '../src/drive.js'
import {station} from '../src/intro/bend.js'
import {earthworks,scene,slip} from '../src/italy/scene.js'
import {unpack} from '../src/italy/giau.js'
import {readFileSync} from 'node:fs'
import {pattern,pocket} from '../src/italy/patterns.js'
import {districtSheet} from '../tools/italian-pocket.mjs'
import sharp from 'sharp'
import {besideLane,masonry} from '../src/italy/kit.js'
import {gutter} from '../src/italy/gutter.js'
import {sealHeight} from '../src/road-profile.js'
import {signwriting} from '../src/italy/botteghe.js'

test('The film and a fresh drive do not request the port, the refuge or the extra rock survey',()=>{
  for(const s of [0,112,station,station+192.78]){
    const jobs=neighborhood(s,true).map(j=>tileRequest(j,true))
    assert.ok(!jobs.some(j=>Number.isInteger(j)&&turnForTile(j)||j.torri))
    assert.equal(jobs.some(j=>j.backdrop!==undefined),s>=station)
    for(const job of jobs)if(job.backdrop!==undefined)assert.equal(job.key,job.backdrop)
  }
  for(const lap of [0,1,5]){
    const approach=neighborhood(lap*LENGTH+3800).map(j=>tileRequest(j,false))
    assert.ok(approach.some(j=>Number.isInteger(j)&&turnForTile(j)?.id==='harbour'))
    assert.ok(!approach.some(j=>j.torri))
    assert.ok(neighborhood(lap*LENGTH+11500).some(j=>j.torri))
  }
})
test('Nested moorings correctly rotate their offsets along the jetty even as the road changes tangent',()=>{
  for(const lap of [0,3,27]){
    const line=path('harbour',lap*LENGTH)
    for(const u of [509,576,666]){
      const p=line.at(u),q=besideLane(p,23,0,Math.PI*.5),r=besideLane(q,4)
      const dx=r.x-q.x,ds=r.s-q.s
      assert.ok(Math.abs(Math.hypot(dx,ds)-4)<1e-8)
      assert.ok(Math.abs((q.x-p.x)*dx+(q.s-p.s)*ds)<1e-8)
    }
  }
})
function validate({p,idx,n,uv,bounds,ink}){
  assert.equal(idx.length%3,0)
  assert.ok(idx.length&&p.length/3<65536)
  if(ink){
    assert.ok(n instanceof Int16Array)
    assert.equal(p.length/3,n.length/4)
    for(let j=0;j<n.length;j+=4){
      const length=Math.hypot(n[j],n[j+1],n[j+2])
      assert.ok(Math.abs(length-32767)<.88)
      assert.equal(n[j+3],0)
    }
  }else assert.equal(p.length,n.length)
  assert.equal(p.length/3,uv.length/2)
  assert.ok(idx.every(i=>i<p.length/3))
  assert.ok(n.every(Number.isFinite)&&p.every(Number.isFinite)&&uv.every(Number.isFinite))
  assert.ok(bounds.every(Number.isFinite)&&bounds[6]>0)
  if(ink)assert.equal(ink.length,p.length/3*4)
}
const bytes=mesh=>Object.values(mesh).reduce((n,arr)=>n+arr.byteLength,0)
for(const compact of [true,false])test((compact?'Mobile':'Full')+' harbour and pass use indexed batches within the tile and vegetation budgets',async()=>{
  const totals={pass:0,harbour:0},seen=new Set(),cells=new Set()
  const belt=[],rooms=new Set(),canopy=new Set()
  for(let id=19;id<=84;id++){
    const turn=turnForTile(id)
    if(!turn&&id>46)continue
    const grade=earthworks(id,compact)
    const tile=makeTile(id,true,undefined,compact,grade)
    const old=tile.shrubs.length
    const parts=grade?scene(grade,compact,tile):[]
    if(id<=46){
      // Three meadows and eleven shrub/conifer tiles share one buffer.
      // Tall distant crowns fill spare space only.
      belt.push({green:tile.grass.length/8,woody:(tile.shrubs.length+tile.conifers.length)/8})
      if(belt.length>11)belt.shift()
      if(belt.length===11){
        const live=belt.reduce((n,{green,woody},k)=>n+woody+(k>=4&&k<=6?green:0),0)
        assert.ok(live<=meadowCapacity+canopyCapacity,'Too many roots near '+(id-5)*TILE)
      }
    }
    if(!grade)continue
    const pavement=slip(grade)
    if(pavement){validate(pavement);totals[turn.id]+=bytes(pavement)}
    assert.ok(tile.grass.length/8<=meadowPerTile)
    assert.ok((tile.shrubs.length-old)/8<(compact?2180:3650))
    for(let j=old;j<tile.shrubs.length;j+=8){
      const s=id*TILE-tile.shrubs[j+2]
      assert.ok(tile.shrubs[j]-route(s).x>4.26)
    }
    for(const {layer,data} of parts){
      validate(data)
      seen.add(layer)
      const painted=layer==='glazing'?rooms:layer==='canopy'?canopy:cells
      for(let i=3;i<data.ink.length;i+=4)painted.add(data.ink[i])
      if(layer==='canopy'){
        assert.ok(data.uv instanceof Uint16Array)
        const address=x=>Math.round(x*65535)
        // Every twig must address the same cell in the raw depth
        // pass and in Three's double-sided colour pass.
        for(let i=0;i<data.uv.length;i+=8){
          const slot=data.ink[i*2+3]
          const twig=slot<8,cols=twig?4:8
          const row=twig?slot>>2:4+((slot-8)>>3)
          assert.equal(data.uv[i],address(slot%cols/cols))
          assert.equal(data.uv[i+1],address((row+1)/cols))
          assert.equal(data.uv[i+4],address((slot%cols+1)/cols))
          assert.equal(data.uv[i+5],address(row/cols))
        }
      }
      assert.ok(bytes(data)<(compact?3.23:5.5)*1048576)
      totals[turn.id]+=bytes(data)
    }
  }
  for(const key of ['structure','watercraft','trim'])assert.ok(seen.has(key))
  for(const key of ['arrival','summit','cafe','porto','torri','clock','left','right','rose','leaves'])
    assert.ok(cells.has(pattern[key]),key)
  assert.ok(Math.max(...cells)<=(compact?pocket.columns*pocket.rows-1:pattern.lime))
  if(compact){
    for(const id of [pattern.tidal,pattern.bark,pattern.setts,pocket.firn,pocket.twig,pocket.crown,pocket.menu,pocket.ash,pocket.oak,pocket.cedar]){
      assert.ok(cells.has(id),'Missing compact panel '+id)
    }
    assert.ok([...cells].filter(i=>i>=pocket.shop&&i<pocket.shop+pocket.shopCount).length>=4)
  }
  for(const k of compact?['glicine','shutter']:['tidal','bark','setts','louvre','portone','hull','lavagna','registration','timetable','piazza','spremute','corte','lido','lime','zinc','menu','title','firn','spruce'])
    assert.ok(cells.has(pattern[k]),k)
  assert.deepEqual([...canopy].sort((a,b)=>a-b),compact?[]:Array.from({length:40},(_,i)=>i))
  assert.deepEqual([...rooms].sort(),compact?[]:[0,1,2,3])
  const pinnacles=compact?await unpack(readFileSync(new URL('../public/terrain/gusela-small.bin',import.meta.url)),true):null
  if(pinnacles)validate(pinnacles)
  // The full-size district carries 5 dense stacked Varenna hillside tiers,
  // stepped granite lanes, physical joinery, reflection panes, leaf silhouettes,
  // pier fittings and rigging. Keep the original compact phone ceiling strict.
  assert.ok(totals.harbour<(compact?5.4:46)*1048576)
  // The full survey travels separately and has its own decoder test.
  assert.ok(totals.pass+(pinnacles?bytes(pinnacles):0)<(compact?3.4:13.5)*1048576)
})
test('Manual steering clears the right lane to park at the summit and the taper returns smoothly',()=>{
  for(const park of [true,false]){
    const d=new Drive(),v=d.state
    d.place('pass',1304)
    d.pilot(false)
    let far=0,stopped=false
    for(let n=0;n<600&&v.u<1460;n++){
      const off=v.offset
      const brake=park&&v.u>1352
      d.tick(1/24,{throttle:brake?0:.26,brake:+brake,steering:v.u<1352?1:0})
      assert.ok(Math.abs(off-v.offset)<.125)
      assert.ok(v.offset<2.42+layby(v.u))
      far=Math.max(far,v.offset)
      if(brake&&v.speed===0){stopped=true;break}
    }
    assert.ok(far>5.9)
    if(park)assert.ok(stopped&&v.offset>5.9)
    else assert.ok(v.u>=1460&&v.offset<=2.4)
  }
})

test('Both approaches read the projecting shop board from left to right',()=>{
  const build=masonry({start:0})
  signwriting(build,8,2,2,3,2.6,true,false,false,()=>.9)
  const sides=[]
  for(const {data:{p,ink}} of build.finish()){
    for(let i=0;i<ink.length;i+=4){
      if(ink[i+3]!==pattern.shop+2)continue
      const j=3*i/4
      if(p[j]===p[j+3]){
        const approach=Math.sign(p[j]-(4-.431))
        assert.equal(Math.sign(p[j+5]-p[j+2]),-approach)
        assert.ok(p[j+7]>p[j+1])
        sides.push(approach)
      }
      i+=12
    }
  }
  assert.deepEqual(sides.sort(),[-1,1])
})

test('The urban seal starts after the markings end and remains local to the harbour',()=>{
  for(const id of ['harbour','pass']){
    const line=path(id,0)
    let plain=0,urban=0
    for(let i=Math.floor(line.from/TILE);i<=Math.floor(line.to/TILE);i++){
      const lanes=slip({start:i*TILE,line})
      if(!lanes)continue
      for(let j=0;j<lanes.p.length/3;j++){
        const u=lanes.uv[j*2+1],shared=-lanes.state[4*j+3]
        if(id==='harbour'&&u>=378&&u<=773){
          assert.equal(shared,2)
          urban++
        }
        if(id!=='harbour'||u<350||u>808){
          assert.ok(shared<=1)
          plain++
        }
      }
    }
    assert.ok(plain>100)
    assert.equal(urban>500,id==='harbour')
  }
})

test('Ironwork at the quay follows the camber and clears both wheel paths on successive laps',()=>{
  for(const lap of [0,11]){
    const line=path('harbour',lap*LENGTH)
    const signed=new Set()
    let u,drains=0
    gutter({
      owns:()=>true,origin(p){u=p.u},
      face(a,b,c,d,col,k){
        if(k!==pattern.hull)return
        signed.add(Math.sign(a[0]))
        const heights=[a,b,c,d].map(([x,y])=>{
          assert.ok(Math.abs(x)>3.01&&Math.abs(x)<3.47)
          return y-sealHeight(x)
        })
        assert.ok(Math.max(...heights)-Math.min(...heights)<1e-6)
        assert.ok(heights[0]>.003&&heights[0]<.014)
        if(col===0x161514){
          assert.ok(u>407&&u<755)
          drains++
        }
      }
    },line)
    assert.equal(drains,26)
    assert.equal(signed.size,2)
  }
})

test('Phone plate fits one small RGB texture with readable signs, shaded snow and cut-out crowns',async()=>{
  const base=readFileSync(new URL('../public/textures/borghi.webp',import.meta.url))
  const file=await districtSheet(base)
  const {data,info:{width,height,channels}}=await sharp(file).raw().toBuffer({resolveWithObject:true})
  const {columns,rows,unit}=pocket
  assert.ok(width*height<=307200&&file.byteLength<245760)
  assert.deepEqual([width,height,channels],[columns*unit,rows*unit,3])
  for(const id of [pattern.arrival,pocket.firn,pocket.ash,pocket.oak,pocket.cedar,pocket.crown,pocket.twig,pocket.menu]){
    let lo=255,hi=0,black=0
    for(let i=0;i<unit*unit;i++){
      const x=id%columns*unit+i%unit
      const y=Math.floor(id/columns)*unit+Math.floor(i/unit)
      const g=data[3*(y*width+x)+1]
      lo=Math.min(lo,g)
      hi=Math.max(hi,g)
      if(g<38)black++
    }
    assert.ok(hi-lo>79,'Faded pigment in cell '+id)
    if([pocket.ash,pocket.oak,pocket.cedar,pocket.twig,pocket.crown].includes(id)){
      const ratio=black/(unit*unit)
      assert.ok(ratio>.06&&ratio<.936,'No silhouette in cell '+id)
    }
  }
})
