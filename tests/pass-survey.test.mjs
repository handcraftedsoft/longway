import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {unpack} from '../src/italy/giau.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {masonry} from '../src/italy/kit.js'
import {windrows} from '../src/italy/windrows.js'
import {earthworks,surveyField} from '../src/italy/earthworks.js'
import {path} from '../src/turnoffs.js'
import {route,TILE,LENGTH} from '../src/route.js'

const survey=readFileSync(new URL('../public/terrain/gusela.bin',import.meta.url))
test('The pass rejects partial, oversized and misrouted surveys before mesh allocation',async()=>{
  const fail=/Incomplete pass survey/
  await assert.rejects(unpack(survey,true),fail)
  await assert.rejects(unpack(survey.subarray(0,10)),fail)
  await assert.rejects(unpack(survey.subarray(0,survey.length-1)),fail)
  for(const [offset,value] of [[0,0],[4,500000],[8,4920524],[12,0],[16,0]]){
    const bad=Buffer.from(survey)
    bad.writeUInt32LE(value,offset)
    await assert.rejects(unpack(bad),fail)
  }
})

for(const small of [true,false])test((small?'Compact':'Full')+' Ra Gusela, towers and ridge retain their survey crests, sun paths and road clearance',async()=>{
  const input=small?readFileSync(new URL('../public/terrain/gusela-small.bin',import.meta.url)):survey
  if(small)await assert.rejects(unpack(survey,true),/Incomplete pass survey/)
  const data=await unpack(input,small)
  const {p,n,idx,uv,stone}=data
  const count=p.length/3
  assert.ok(input.length<(small?200000:3.25*1048576))
  assert.ok(Object.values(data).reduce((sum,x)=>sum+x.byteLength,0)<(small?.78:17)*1048576)
  assert.ok(small?count>12000&&count<=20000:count>200000&&count<300000)
  assert.equal(uv.length,2*count)
  assert.equal(stone.length,4*count)
  assert.equal(n.length,p.length)
  assert.ok(idx instanceof (small?Uint16Array:Uint32Array)&&idx.length%3===0&&idx.every(i=>i<count))
  const spans=[[3464,14853,600.56],[3743,14606,489.63],[2821,15739,635.28]]
  const top=spans.map(()=>0)
  const {closest}=surveyField(path('pass',0))
  let coverage=0
  for(let i=0;i<count;i++){
    const k=i*3,x=p[k],h=p[k+1],s=-p[k+2]
    assert.ok(Math.abs(Math.hypot(n[k],n[k+1],n[k+2])-1)<.00001)
    for(let j=0;j<spans.length;j++){
      if(Math.abs(x-spans[j][0])<2&&Math.abs(s-spans[j][1])<2)top[j]=Math.max(top[j],h)
    }
    const main=route(s),ramp=s<14488&&closest(x,s)
    if(h>main.h-8)assert.ok(Math.abs(x-main.x)>26)
    if(ramp&&h>ramp.h-8)assert.ok(ramp.dist>19)
    for(let j=0;j<6;j++){
      const v=j<2?uv[i*2+j]*255:stone[i*4+j-2]
      if(v<42)coverage|=1<<j
      if(v>164)coverage|=1<<(6+j)
    }
  }
  for(let j=0;j<spans.length;j++)assert.ok(Math.abs(top[j]-spans[j][2])<.2)
  assert.equal(coverage,4095,'flat visibility, cavity, drift, wind or slope field')
})

for(const compact of [false,true])test((compact?'Compact':'Full')+' talus apron stays below the north buttress and rejoins the old contour each lap',()=>{
  for(const lap of [0,2]){
    const id=80+lap*(LENGTH/TILE)
    const grade=earthworks(id,compact)
    const ground=makeTile(id,true,undefined,compact,grade).ground
    const surface=footing(ground,id)
    let highest=-Infinity
    for(let d=14502;d<14537;d+=3){
      const s=d+lap*LENGTH
      for(let x=3350;x<3410;x+=3){
        highest=Math.max(highest,surface(s,x-route(s).x).y)
      }
    }
    assert.ok(highest<248,'The former 264 m hump hides the bottom of the cliffs')
    // Each lap has different relief behind the pass. Keep low gullies
    // open and leave the outermost row exactly where the next tile expects.
    for(const [d,y,dx] of [[14533,181,0],[14580,282,1.122]]){
      const r=route(d+lap*LENGTH),q={y}
      assert.equal(grade.grade(r,3381-r.x,q,1.122),dx)
      assert.equal(q.y,y)
    }
  }
})

for(const compact of [false,true])test((compact?'Compact':'Full')+' ploughed snow reaches below the terrain triangles and uses identical end sections across tile cuts',()=>{
  const ends=new Map()
  let checked=0
  for(const id of [75,76]){
    const grading=earthworks(id,compact),tile=makeTile(id,true,undefined,compact,grading)
    const surface=footing(tile.ground,id)
    // Capture full rows at a seam before the normals and UVs are packed.
    const m=masonry(grading,compact)
    windrows({...m,rings(){},grid(rows,cols,slot,sample){
      for(let row=0;row<=rows;row++){
        const strip=Array.from({length:cols+1},(_,col)=>sample(row,col)[0])
        const mid=strip[Math.floor(cols/2)],station=id*TILE-mid[2]
        if((row===0||row===rows)&&Math.abs(station-76*TILE)<8){
          const key=strip.map(([x,y,z])=>[x,y,id*TILE-z].map(x=>x.toFixed(5)).join('/')).join(',')
          ends.set(key,(ends.get(key)||0)+1)
        }
        if(station<id*TILE+16||station>(id+1)*TILE-16)continue
        for(const [x,y,z] of [strip[0],strip.at(-1)]){
          const s=id*TILE-z
          assert.ok(surface(s,x-route(s).x).y-y>.036)
          checked++
        }
      }
    }},grading.line,tile)
  }
  assert.ok(checked>(compact?640:2800))
  assert.ok(ends.size>=4)
  assert.ok([...ends.values()].every(n=>n===2),'A streamed snowbank left a visible crack')
})
