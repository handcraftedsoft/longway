import test from 'node:test'
import assert from 'node:assert/strict'
import {path} from '../src/turnoffs.js'
import {TILE} from '../src/route.js'
import {masonry,besideLane} from '../src/italy/kit.js'
import {caffe,pavementHeight,quayWidth} from '../src/italy/promenade.js'
import {guest,strollers,walkers} from '../src/italy/passeggiata.js'
import {seatHeight} from '../src/italy/terrace.js'
import {gardenPlanes,promenadeTrees,setback} from '../src/italy/platanus.js'

const line=path('harbour',0)
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' vs '+b)
const distance=(p,q)=>Math.hypot(p.x-q.x,p.s-q.s)
const trees=[...gardenPlanes,...promenadeTrees.map(u=>[u,setback(u)])]
  .map(([u,d])=>besideLane(line.at(u),d))
const pedestrians=walkers.map(([u,d,a])=>besideLane(line.at(u),d,pavementHeight(u,d),a))

test('each walker stands on the graded paving and clears the promenade trees',()=>{
  const bases=[]
  for(const [i,[u,d]] of walkers.entries()){
    near(pavementHeight(u,3.772),.144)
    near(pavementHeight(u,quayWidth(u)),.119)
    assert.ok(Math.abs(d)>4.18&&pavementHeight(u,d)>.119)
    for(const tree of trees)assert.ok(distance(tree,pedestrians[i])>.953,'tree near walker at '+u)
  }
  for(let id=31;id<=34;id++){
    const start=id*TILE,m=masonry({start,line}),origin=m.origin
    m.origin=p=>{bases.push(p);origin(p)}
    strollers(m,line,[],pavementHeight)
    for(const {data} of m.finish()){
      assert.ok(data.p.every(Number.isFinite))
      for(let k=0;k<data.p.length;k+=3){
        const x=data.p[k],s=start-data.p[k+2]
        const person=pedestrians.reduce((p,q)=>distance(p,{x,s})<distance(q,{x,s})?p:q)
        person.low=Math.min(person.low??Infinity,data.p[k+1]-person.h)
        person.high=Math.max(person.high??-Infinity,data.p[k+1]-person.h)
      }
    }
  }
  assert.equal(bases.length,walkers.length)
  for(const p of pedestrians){
    const base=bases.find(q=>distance(p,q)<1e-5)
    assert.ok(base)
    near(base.h,p.h)
    assert.ok(p.low>-.016&&p.low<.016,'shoe contact '+p.low)
    assert.ok(p.high>1.49&&p.high<2.02,'height '+p.high)
  }
})

test('diners use the centre, height and heading of the actual bentwood chairs',()=>{
  let count=0
  for(let id=31;id<=34;id++){
    const start=id*TILE,m=masonry({start,line})
    const seats=[],origin=m.origin,lathe=m.lathe
    let table
    m.origin=p=>{origin(p);table=p}
    m.lathe=(x,y,z,profile,...rest)=>{
      if(profile.some(([radius])=>radius===.236)&&profile.length===7){
        const [X,Y,Z]=m.coords(x,y+profile.at(-1)[1],z)
        seats.push({x:X,h:Y,s:start-Z,table})
      }
      lathe(x,y,z,profile,...rest)
    }
    const diners=caffe(m,line)
    for(const [p,wardrobe] of diners){
      const index=seats.findIndex(q=>distance(p,q)<.00001)
      assert.ok(index>=0)
      const [seat]=seats.splice(index,1)
      near(p.h+seatHeight,seat.h)
      const toward=(seat.table.x-p.x)*Math.sin(p.yaw)-(seat.table.s-p.s)*Math.cos(p.yaw)
      assert.ok(toward>.80*distance(p,seat.table))
      for(const tree of trees)assert.ok(distance(p,tree)>.889)
      for(const walker of pedestrians)assert.ok(distance(p,walker)>.512)
      const figure=masonry({start,line})
      figure.layer='detail'
      guest(figure,p,wardrobe)
      const positions=figure.finish().flatMap(({data})=>Array.from(data.p))
      const y=positions.filter((_,j)=>j%3===1).map(t=>t-p.h)
      assert.ok(Math.min(...y)>-.016&&Math.min(...y)<.016)
      assert.ok(Math.max(...y)>1.18&&Math.max(...y)<1.53)
      count++
    }
  }
  assert.ok(count>=14)
})

test('unit wall quads survive a 16-bit rollover and preserve floating repeats and triangle midpoints',()=>{
  const m=masonry({start:31*TILE,line})
  const a=[0,0,0],b=[1,0,0],c=[1,1,0],d=[0,1,0]
  for(let i=0;i<16392;i++){
    m.poly(a,b,c,d,0x123456)
    if(i%151===0)m.poly(a,b,c,d,0xaabbcc,4,2.75,.125,1,.25,-.5)
  }
  m.poly(a,b,c,null,0x888888)
  const batches=m.finish()
  let squares=0,tiles=0,triangles=0
  for(const {layer,data} of batches){
    assert.equal(layer,'structure')
    assert.ok(data.idx instanceof Uint16Array&&data.idx.every(i=>i<data.p.length/3))
    const {uv}=data
    if(uv instanceof Uint16Array){
      for(let i=0;i<uv.length;i+=8){
        assert.ok(uv[i]===0&&uv[i+1]===0&&uv[i+2]===65535&&uv[i+3]===0&&
          uv[i+4]===65535&&uv[i+5]===65535&&uv[i+6]===0&&uv[i+7]===65535)
        squares++
      }
    }else{
      for(let i=0;i<uv.length;){
        if(uv[i]===-.5){
          assert.deepEqual([...uv.slice(i,i+8)],[-.5,.25,2.25,.25,2.25,.375,-.5,.375])
          i+=8
          tiles++
        }else{
          assert.deepEqual([...uv.slice(i,i+6)],[0,0,1,0,.5,1])
          i+=6
          triangles++
        }
      }
    }
  }
  assert.deepEqual([squares,tiles,triangles],[16392,109,1])
})

test('Dress hems cover the cut ends of each calf through the walking stride',()=>{
  const outfits=[]
  for(let id=31;id<=34;id++){
    const m=masonry({start:id*TILE,line}),{origin,rings}=m
    let visitor
    m.origin=p=>{
      origin(p)
      const index=pedestrians.findIndex(q=>distance(p,q)<.00001)
      visitor=walkers[index]?.[6]===2?{legs:[],scale:walkers[index][7]}:null
      if(visitor)outfits.push(visitor)
    }
    m.rings=(steps,n,slot,span,point)=>{
      if(visitor){
        if(n===7&&point(0,0)[1]/visitor.scale<.07){
          const top=Array.from({length:n},(_,i)=>point(1,2*Math.PI*i/n))
          visitor.legs.push(top)
        }
        if(n===16)visitor.hem=point(0,0)[1]
      }
      rings(steps,n,slot,span,point)
    }
    strollers(m,line,[],pavementHeight)
  }
  assert.ok(outfits.length>=4)
  const lengths=new Set()
  for(const {legs,scale,hem} of outfits){
    assert.equal(legs.length,2)
    lengths.add(Math.round(100*hem/scale))
    for(const leg of legs)for(const [x,y,z] of leg){
      assert.ok(y>hem+.02*scale&&y<hem+.105*scale,'leg ends inside the lower pleats')
      assert.ok(Math.hypot(x/(scale*.207),z/(scale*.158))<1,'clearance inside the hem')
    }
  }
  assert.ok(lengths.size>=3)
})

test('A mid-stride walker keeps a stance foot on the stones and rolls the other shoe onto its toe',()=>{
  const feet=walkers.map(()=>[])
  for(const id of [31,32,33,34]){
    const m=masonry({start:id*TILE,line})
    const {origin,rings}=m
    let index=-1
    m.origin=p=>{
      index=pedestrians.findIndex(q=>distance(p,q)<1e-5)
      origin(p)
    }
    m.rings=(rows,cols,slot,tiles,point)=>{
      if(index>=0&&rows===5&&cols===8&&point(0,0)[1]<.12){
        const sole=Array.from({length:cols},(_,j)=>point(0,2*Math.PI*j/cols))
        const low=Math.min(...sole.map(v=>v[1])),high=Math.max(...sole.map(v=>v[1]))
        assert.ok(Math.abs(low)<1e-6)
        // The heel is the rearmost vertex in the local foot frame.
        near(sole.reduce((p,q)=>p[2]<q[2]?p:q)[1],high)
        feet[index].push(high)
      }
      rings(rows,cols,slot,tiles,point)
    }
    strollers(m,line,[],pavementHeight)
  }
  for(const [j,soles] of feet.entries()){
    const standing=walkers[j][6]===1
    assert.equal(soles.length,2)
    near(Math.min(...soles),0)
    const rise=Math.max(...soles)
    if(standing)near(rise,0)
    else assert.ok(rise>.038&&rise<.074,'heel height '+[walkers[j][0],rise])
  }
})

test('Two diners sit at the oven and leave a path to the menu',()=>{
  const u=474.2,d=8.1
  const table=besideLane(line.at(u),d,pavementHeight(u,d),Math.PI*.5+((u%7)-3)*.11)
  const start=Math.floor(table.s/TILE)*TILE
  const m=masonry({start,line})
  m.origin(table)
  const [x,,z]=m.coords(-1.18,0,.22)
  const seats=caffe(m,line).filter(([p])=>distance(table,p)<1.4)
  assert.equal(seats.length,2)
  for(const [p] of seats){
    near(p.h,table.h)
    assert.ok(distance(p,{x,s:start-z})>.54)
    for(const q of pedestrians)assert.ok(distance(p,q)>.58)
  }
})
