import {test} from 'node:test'
import assert from 'node:assert/strict'
import {basinData,lakes} from '../src/basin.js'
import {streamRocks,riverFlow} from '../src/current.js'
import {bend,LENGTH,TILE,route,section,crossings} from '../src/route.js'

const gorge=crossings.find(c=>c.gorge)

test('The inlet sheds local wakes at exposed and submerged upstream shoals on successive laps',()=>{
  const c=crossings.find(c=>c.braided&&!c.outwash)
  const id=lakes.findIndex(q=>q[4]===c.water)
  let emerged=0,submerged=0
  for(const lap of [0,1,3,5]){
    const centre=lap*LENGTH+(c.from+c.to)*.5
    const rocks=[]
    for(let i=Math.floor((centre-115)/TILE);i<=Math.floor((centre+115)/TILE);i++){
      for(const [x,y,z,,h] of streamRocks(i)){
        const r=route(-z),off=x-r.x
        if(off> -12||off< -145)continue
        const bed=section(r,off).y
        if(c.water-bed<1.4||y+h<c.water-.41)continue
        assert.ok(y<bed)
        rocks.push([x,z+lap*LENGTH,h])
        if(y+h>c.water)emerged++
        else submerged++
      }
    }
    const {uv,p,depth,current}=basinData(id,lap)
    let wake=0,wet=0,atRock=0
    for(let i=0;i<depth.length;i++){
      if(depth[i]<.6||uv[i*2]> -12||uv[i*2]< -145)continue
      wet++
      if(current[i*4+2]<=.31)continue
      wake++
      if(rocks.some(([x,z,h])=>Math.hypot(p[3*i]-x,p[3*i+2]-z)<2.5*h))atRock++
    }
    assert.ok(atRock>=5&&wake<wet*.15,'localised foam on lap '+lap)
  }
  assert.ok(emerged>5&&submerged>5)
})

test('Outwash bars break the current on both sides without blocking the deep run',()=>{
  const c=crossings.find(c=>c.outwash)
  const id=lakes.findIndex(q=>q[4]===c.water)
  for(const lap of [0,1,5]){
    const centre=lap*LENGTH+(c.from+c.to)*.5
    const signs=new Set()
    let emerged=0,submerged=0
    for(let i=Math.floor((centre-115)/TILE);i<=Math.floor((centre+115)/TILE);i++){
      const stones=streamRocks(i)
      assert.deepEqual(stones,streamRocks(i))
      for(const [x,y,z,,h] of stones){
        assert.equal(Math.floor(-z/TILE),i)
        const r=route(-z),offset=x-r.x,bed=section(r,offset).y
        if(Math.abs(offset)>83||c.water-bed<1.49||y+h<c.water-.41)continue
        assert.ok(Math.abs(offset)>8.9&&y<bed)
        signs.add(Math.sign(offset))
        if(y+h>c.water)emerged++
        else submerged++
      }
    }
    assert.equal(signs.size,2)
    assert.ok(emerged>3&&submerged>=3)
    const {uv,depth,current}=basinData(id,lap)
    let total=0,white=0
    for(let i=0;i<depth.length;i++){
      if(depth[i]<1.4||Math.abs(uv[i*2])>80)continue
      total++
      if(current[4*i+2]>.32)white++
    }
    assert.ok(white/total>.04&&white/total<.22,'isolated wakes in the deep channel')
  }
})

test('A winding wet channel survives both talus shelves on later laps',()=>{
  for(const lap of [0,1,5,300]){
    const center=lap*LENGTH+(gorge.from+gorge.to)*.5
    for(let a=-268;a<=268;a+=4){
      const along=center+bend(a,gorge.from)
      let width=0,pool=0
      for(let ds=-70;ds<=70;ds+=2){
        const depth=gorge.water-section(route(along+ds),a*gorge.flow).y
        if(depth>0)width+=2
        if(Math.abs(ds)<=40)pool=Math.max(pool,depth)
      }
      assert.ok(width>24&&width<109,'wet section at '+a+' m from road on lap '+lap)
      assert.ok(pool>.72,'blocked river at '+a)
    }
  }
})

test('Gorge obstacle positions and aeration repeat exactly when streamed again',()=>{
  let blocks=0
  const a=Math.floor(gorge.from/TILE),b=Math.floor(gorge.to/TILE)
  for(let id=a-1;id<=b+1;id++){
    const stones=streamRocks(id)
    for(const [,y,z,,h] of stones){
      assert.equal(Math.floor(-z/TILE),id)
      if(y<gorge.water&&y+h>gorge.water)blocks++
    }
    assert.deepEqual(streamRocks(id),stones)
  }
  assert.ok(blocks>100)
  const id=lakes.findIndex(q=>q[4]===gorge.water)
  const first=basinData(id,0)
  const second=basinData(id,0)
  assert.deepEqual(first.current,second.current)
  assert.deepEqual(first.depth,second.depth)
  for(let k=2;k<first.current.length;k+=4)assert.ok(first.current[k]>=0&&first.current[k]<=1)
})

test('Whitewater travels behind the surveyed boulders and is stopped by an intervening dry bar',()=>{
  const c=crossings.find(c=>c.outwash)
  const id=Math.floor(c.from/TILE)
  let wakes=0
  for(const [x,y,z,w,h] of streamRocks(id)){
    const r=route(-z),off=x-r.x
    if(y+h<c.water-.25||w<2.6||Math.abs(off)<14||Math.abs(off)>80||section(r,off).y>c.water-1)continue
    // Isolate the obstacle response from shallow-water aeration.
    const s=-z-bend(off,c.from)
    const steps=Array.from({length:17},(_,i)=>off+i-8)
    const bed=new Float32Array(steps.length*9).fill(2)
    const sample=()=>riverFlow(s-1,s+1,0,steps,8,0,c.flow,0,bed,c.water)
    const k=4*steps.length+8,flow=sample()
    const wake=d=>flow[4*(k+d)+2]
    if(wake(-4)>.01)continue
    assert.ok(wake(2)>wake(-2)+.32&&wake(4)>wake(-4)+.15,'symmetric foam around '+r.s)
    assert.ok(wake(6)<wake(2))
    for(let i=0;i<9;i++)bed[i*steps.length+12]=-.8
    const blocked=sample()
    assert.equal(blocked[4*(k+4)+2],0)
    assert.ok(blocked[4*(k+6)+2]<.5*wake(6))
    wakes++
  }
  assert.ok(wakes>=3)
})

test('Rock instances and flow can reuse a survey without aliasing another lap or growing without bound',()=>{
  const id=Math.floor(crossings[0].from/TILE)
  const first=streamRocks(id)
  assert.strictEqual(streamRocks(id),first)
  for(let lap=1;lap<=10;lap++){
    const more=streamRocks(id+LENGTH/TILE*lap)
    assert.ok(more.length)
    for(const [,,z] of more)assert.equal(Math.floor(-z/TILE),id+LENGTH/TILE*lap)
  }
  const again=streamRocks(id)
  assert.notStrictEqual(again,first)
  assert.deepEqual(again,first)
})

test('Gorge outcrops sit on the displaced bank while the hydraulic obstacles keep their surveyed pose',async()=>{
  const {makeTile}=await import('../src/tiles.js')
  const {placements}=await import('../src/placement.js')
  const {footing}=await import('../src/footing.js')
  for(const id of [94,98]){
    const tile=makeTile(id,true)
    const placed=placements(tile)
    const seat=footing(tile.ground,id)
    const rows=new Map()
    for(const [name,data] of Object.entries(placed)){
      if(!name.startsWith('stone'))continue
      for(let i=0;i<data.length;i+=20)rows.set(data[i+14],data.subarray(i+12,i+15))
    }
    let moved=0,wet=0
    for(const [x,y,z,w,h,d] of streamRocks(id)){
      const r=route(-z),off=x-r.x
      if(Math.abs(off)<30)continue
      const p=rows.get(Math.fround(z+tile.base))
      assert.ok(p,'missing surveyed boulder at '+(-z))
      if(y<=r.crossing.water+.85){
        assert.equal(p[0],Math.fround(x))
        assert.equal(p[1],Math.fround(y))
        wet++
      }else{
        const bank=seat(-z,off)
        assert.ok(Math.abs(p[0]-bank.x)<.001&&p[1]<bank.y-.38*h,'floating slab at '+(-z))
        if(Math.abs(bank.x-x)>1)moved++
      }
    }
    assert.ok(moved>30&&wet>20)
  }
})

test('Narrow arch crossings carry wet rock trains and local foam through repeated bends',()=>{
  for(const c of crossings.filter(c=>c.arches&&!c.gorge)){
    const id=lakes.findIndex(q=>q[4]===c.water)
    for(const lap of [0,1,5]){
      const centre=lap*LENGTH+(c.from+c.to)*.5
      const rocks=[],banks=new Set(),crowns=new Set()
      for(let i=Math.floor((centre-116)/TILE);i<=Math.floor((centre+116)/TILE);i++){
        for(const [x,y,z,,h] of streamRocks(i)){
          const r=route(-z),off=x-r.x,bed=section(r,off).y
          if(Math.abs(off)>70||c.water-bed<1.55||y+h<c.water-.41)continue
          assert.equal(Math.floor(-z/TILE),i)
          assert.ok(y<bed&&c.water-bed<=2.89&&Math.abs(off)>8.9)
          banks.add(Math.sign(off))
          crowns.add(y+h>c.water)
          rocks.push([x,z+lap*LENGTH,h])
        }
      }
      if(lap===0){
        assert.equal(banks.size,2)
        assert.equal(crowns.size,2)
      }
      const {p,depth,current}=basinData(id,lap)
      let wet=0,wake=0,near=0
      for(let i=0;i<depth.length;i++){
        if(depth[i]<.7)continue
        wet++
        if(current[i*4+2]<=.31)continue
        wake++
        if(rocks.some(([x,z,h])=>Math.hypot(p[3*i]-x,p[3*i+2]-z)<h*2.5))near++
      }
      assert.ok(near>0&&wake<wet*.15,'expected broken wakes at '+c.from+' on lap '+lap)
    }
  }
})

test('Loose gravel touches the final bank triangles at the valley, snowy and gorge crossings',async()=>{
  const {makeTile}=await import('../src/tiles.js')
  const {placements}=await import('../src/placement.js')
  const {groundMesh}=await import('../src/terrain-contact.js')
  for(const id of [11,64,94]){
    const tile=makeTile(id,true),height=groundMesh(id,tile.ground)
    const obstacles=new Set(streamRocks(id).map(p=>Math.fround(p[2]+tile.base)))
    let checked=0
    for(const [key,data] of Object.entries(placements(tile))){
      if(!key.startsWith('stone'))continue
      for(let i=0;i<data.length;i+=20){
        const x=data[i+12],y=data[i+13],z=data[i+14]
        const s=tile.base-z,r=route(s),off=Math.abs(x-r.x)
        if(obstacles.has(z)&&y<=r.crossing.water+.85)continue
        if(!r.crossing||off<12||off>80||Math.floor(s/TILE)!==id)continue
        if(y<r.crossing.water-.7||y>r.crossing.water+3)continue
        assert.ok(y<height(x,s)+.001,'unseated gravel at '+s)
        checked++
      }
    }
    assert.ok(checked>1000)
  }
})
