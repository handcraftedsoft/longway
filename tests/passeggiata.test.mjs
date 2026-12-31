import test from 'node:test'
import assert from 'node:assert/strict'
import {path} from '../src/turnoffs.js'
import {TILE} from '../src/route.js'
import {besideLane,masonry} from '../src/italy/kit.js'
import {surveyField} from '../src/italy/earthworks.js'
import {cipressi,gardenReturn,terraceTop} from '../src/italy/cipressi.js'
import {gardenPlanes} from '../src/italy/platanus.js'
import {caffe,pavementHeight,quayWidth} from '../src/italy/promenade.js'
import {walkers,strollers} from '../src/italy/passeggiata.js'
import {palazzi} from '../src/italy/palazzi.js'
import {signwriting} from '../src/italy/botteghe.js'
import {shopfront} from '../src/italy/joinery.js'
import {pattern as P} from '../src/italy/patterns.js'

const line=path('harbour',0),station=u=>Math.floor(line.at(u).s/TILE)*TILE
const gap=(p,q)=>Math.hypot(p.x-q.x,p.s-q.s)

test('The garden return supports the seat and clears the roots of the inside plane tree',()=>{
  const start=station(769),m=masonry({start,line}),field=surveyField(line)
  const base=cipressi(line)
  const tree=gardenPlanes.find(([u,d])=>d>0&&u===764)
  const trunk=besideLane(line.at(tree[0]),tree[1])
  const seats=[],coping=[],flowers=[]
  let nearest=Infinity
  gardenReturn(m,line)
  const batches=m.finish()
  for(const {layer,data:{p,ink}} of batches){
    for(let k=0;k<p.length;k+=3){
      const x=p[k],s=start-p[k+2],y=p[k+1]-base.h,id=ink[k/3*4+3]
      const d=field.closest(x,s).dist
      nearest=Math.min(nearest,d)
      if(layer==='canopy'){
        if(id===7)flowers.push(y)
        continue
      }
      if(id!==P.paving)continue
      if(y<1)seats.push({x,s,y})
      else coping.push({x,s,y})
    }
  }
  assert.ok(nearest>4.3,'minimum garden offset '+nearest)
  assert.ok(coping.length>0&&coping.some(v=>Math.abs(v.y-terraceTop)<.035))
  assert.ok(seats.length>0&&seats.every(v=>v.y>.71&&v.y<.86))
  assert.ok(seats.every(v=>gap(trunk,v)>1.08),'stone intrudes on trunk flare')
  // Cast down through every seat cap. The stone below it must reach
  // the underside of the paving, even at the two ends of the bench.
  for(const cap of seats){
    const supported=batches.some(({data:{p,ink,idx}})=>{
      for(let i=0;i<idx.length;i+=3){
        if(ink[idx[i]*4+3]!==P.tidal)continue
        const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
        if(Math.abs(p[a+1]-base.h-.77)>.026||p[a+1]!==p[b+1]||p[a+1]!==p[c+1])continue
        const edge=(i,j)=>(cap.x-p[i])*(p[j+2]-p[i+2])-(start-cap.s-p[i+2])*(p[j]-p[i])
        const cross=[edge(a,b),edge(b,c),edge(c,a)]
        if(Math.min(...cross)>-.002||Math.max(...cross)<.002)return true
      }
      return false
    })
    assert.ok(supported,'unsupported seat cap at '+[cap.x,cap.s])
  }
  assert.ok(flowers.length>=80&&Math.max(...flowers)>2.4)
})

test('The street has room for an occupied pair of tables under separate shades by the bakery',()=>{
  const tables=[],guests=[]
  for(let start=station(463);start<=station(503);start+=TILE){
    const m=masonry({start,line}),origin=m.origin
    m.origin=p=>{tables.push(p);origin(p)}
    guests.push(...caffe(m,line).map(([frame])=>frame))
  }
  const {closest}=surveyField(line)
  const byOven=tables.filter(t=>gap(line.at(472),t)<10)
  assert.equal(byOven.length,2)
  assert.ok(gap(...byOven)>3.42,'open shades overlap')
  for(const p of byOven){
    assert.equal(guests.filter(g=>gap(p,g)<1.45).length,2)
    const c=closest(p.x,p.s)
    assert.ok(c.dist>5.62&&c.dist+1.74<quayWidth(472))
  }
  const strolling=walkers.map(([u,d])=>besideLane(line.at(u),d,pavementHeight(u,d)))
  for(let i=0;i<strolling.length;i++)for(let j=0;j<i;j++){
    assert.ok(gap(strolling[i],strolling[j])>.615,'walkers crowd each other at '+walkers[i][0])
  }
})

test('Distinct eaves break the continuous waterfront while each lot retains one full light plate',()=>{
  const lots=Array.from({length:11},()=>({low:Infinity,high:-Infinity,indices:0}))
  for(const start of new Set([station(419),station(457),station(503),station(539)])){
    const m=masonry({start,line})
    palazzi(m,line,()=>({y:6.3}))
    for(const {data:{p,ink,uv,idx}} of m.finish()){
      for(const i of idx){
        if(ink[4*i+3]!==P.lime)continue
        const u=uv[2*i]*8,v=uv[2*i+1]*8
        const lot=lots[Math.floor(u)+Math.floor(v)*8]
        if(!lot||v>=4)continue
        lot.low=Math.min(lot.low,p[i*3+1]);lot.high=Math.max(lot.high,p[i*3+1]);lot.indices++
      }
    }
  }
  for(const [i,l] of lots.entries()){
    assert.equal(l.indices,6,'missing or split frontage at '+i)
    assert.ok(l.high-l.low>8.7&&l.high-l.low<20.65)
  }
  assert.ok(lots[4].high>lots[3].high+4.5)
  assert.ok(lots[4].high>lots[5].high+2)
  assert.ok(lots[7].high>lots[8].high+1.8)
})

test('The two people beside the ferry steps face each other, with an open palm and room to pass',()=>{
  const couple=walkers.filter(([u,d])=>u>481&&u<483&&d>7.8)
  assert.equal(couple.length,2)
  const positions=couple.map(([u,d,a])=>besideLane(line.at(u),d,pavementHeight(u,d),a))
  const distance=gap(...positions)
  assert.ok(distance>1.1&&distance<1.65)
  for(const [i,p] of positions.entries()){
    const q=positions[1-i], [u,d]=couple[i]
    assert.ok(((q.x-p.x)*Math.sin(p.yaw)+(p.s-q.s)*Math.cos(p.yaw))/distance>.95)
    assert.ok(quayWidth(u)-d>1.08)
    for(const [a,b] of gardenPlanes)assert.ok(gap(p,besideLane(line.at(a),b))>1.3)
  }
  const m=masonry({start:station(482),line})
  const origin=m.origin,pipe=m.pipe
  let close=false,gestures=0
  m.origin=p=>{close=gap(p,positions[0])<.06;origin(p)}
  m.pipe=(path,...rest)=>{
    if(close&&path.length>=6){
      const [,elbow,,wrist,palm,tip]=path.slice(-6)
      if(tip[1]>1.32&&tip[2]>.34&&tip[1]>palm[1]&&palm[1]>wrist[1]&&wrist[1]>elbow[1])gestures++
    }
    pipe(path,...rest)
  }
  strollers(m,line,[],pavementHeight)
  assert.equal(gestures,1)
})

test('The two-bay shop plaque fits on one opening door leaf and clears both timber stiles',()=>{
  const m=masonry({start:0,line}),pitch=2.57,a=pitch/2
  signwriting(m,pitch*2+.391,2,13,2,pitch,true,false,false,()=>.9,7)
  const face=[]
  for(const {data:{p,ink}} of m.finish()){
    for(let k=0;k<ink.length/4;k++){
      const slot=ink[k*4+3]
      if(slot<P.shop||slot>P.shop+7)continue
      face.push(Array.from(p.subarray(3*k,3*k+3)))
    }
  }
  assert.equal(face.length,4)
  for(const [x,y,z] of face){
    assert.ok(x>a+.068&&x<a+.76-.068,'plaque crosses timber')
    assert.ok(y>1.51&&y<1.75,'plaque crosses lock or upper bar')
    assert.ok(z>2.168&&z<2.174,'plaque has no backing')
  }
})

test('Oak bakery racks carry different crusts above the sill and between the mullions',()=>{
  const m=masonry({start:0,line})
  m.origin({x:0,h:0,s:0,yaw:0})
  shopfront(m,0,1.391,0,2.37,2.456,false,0xe2c693,12906,false,()=>.5,true)
  const shelves=new Set(),loaves=[]
  for(const {data:{p,ink}} of m.finish()){
    for(let k=0;k<p.length;k+=3){
      const j=k/3*4,x=p[k],y=p[k+1],z=p[k+2]
      if(ink[j+3]===P.boards&&ink[j]===0xb3)shelves.add(y)
      if(ink[j+3]===P.plain&&ink[j]>110&&ink[j+1]<140&&ink[j+2]<68&&z>.07&&z<.226){
        loaves.push({x,y,z})
      }
    }
  }
  const heights=[...shelves].sort((a,b)=>a-b)
  assert.ok(heights.length>=3)
  for(const h of heights.slice(-3))for(let i=0;i<3;i++){
    const cx=(i-1)*.79
    assert.ok(loaves.some(p=>Math.abs(p.x-cx)<.256&&p.y>h+.02&&p.y<h+.22),'empty bakery bay at '+[cx,h])
  }
})

test('Striped shop canopies open toward the quay and keep the bakery name on its hanging sign',()=>{
  const field=surveyField(line)
  const shades=new Set(),faces=[]
  for(let start=station(474);start<=station(548);start+=TILE){
    const m=masonry({start,line})
    palazzi(m,line,()=>({y:6.3}))
    for(const {layer,data:{p,ink,idx}} of m.finish()){
      if(layer!=='trim'&&layer!=='structure')continue
      for(let j=0;j<idx.length;j+=3){
        const i=idx[j],id=ink[i*4+3],y=p[i*3+1]-line.at(483).h
        if(id!==P.linen&&id!==P.shop)continue
        const a=p[i*3],b=start-p[i*3+2]
        if(id===P.shop&&Math.abs(b-line.at(482.6).s)<9)faces.push([a,y,b])
        if(id!==P.linen||y<1.93||y>3.1)continue
        const c=field.closest(a,b)
        if(c.u>488&&c.u<548){
          assert.ok(c.dist>3.81,'awning over the lane at '+[c.u,c.dist])
          shades.add(Math.floor(c.u/10))
        }
      }
    }
  }
  assert.ok(shades.size>=4,'missing shop shades '+[...shades])
  assert.equal(faces.length,4,'two triangles per side, one hanging shop sign')
  assert.ok(faces.every(([,y])=>y>2.2&&y<2.93))
})
