import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {readFileSync} from 'node:fs'
import {masonry,besideLane} from '../src/italy/kit.js'
import {berths} from '../src/italy/berths.js'
import {marina} from '../src/italy/marina.js'
import {platanus,promenadeTrees,setback} from '../src/italy/platanus.js'
import {quayWidth} from '../src/italy/promenade.js'
import {path} from '../src/turnoffs.js'
import {TILE,LENGTH} from '../src/route.js'

test('The waterline atlas follows the pier foundations and every moored hull across the tile origins',async()=>{
  const picture=readFileSync(new URL('../public/textures/ormeggi.webp',import.meta.url))
  const {data,info}=await sharp(picture).removeAlpha().raw().toBuffer({resolveWithObject:true})
  assert.equal(info.width,4*berths.w)
  assert.equal(info.height,4*berths.h)
  assert.equal(info.channels,3)
  function chart(x,s,c){
    const u=Math.floor((x-berths.x)*4),v=Math.floor((s%LENGTH-berths.s)*4)
    return data[(v*info.width+u)*3+c]
  }
  const line=path('harbour',berths.s)
  for(const u of [509,576,666]){
    const p=besideLane(line.at(u),quayWidth(u)+7)
    // Green measures attenuation next to fixed pilings. The chart
    // has to line up on subsequent laps too.
    assert.ok(chart(p.x,p.s,1)>205)
    for(const lap of [1,2,12,39]){
      const actual=besideLane(path('harbour',lap*LENGTH).at(u),quayWidth(u)+7)
      assert.ok(Math.abs(actual.x-p.x)<1e-6)
      assert.ok(Math.abs(actual.s-p.s-lap*LENGTH)<1e-6)
      assert.equal(chart(actual.x,actual.s,1),chart(p.x,p.s,1))
    }
    assert.equal(chart(p.x+112,p.s,1),0)
  }
  let count=0,covered=0
  for(let id=31;id<=34;id++){
    const m=masonry({start:id*TILE})
    marina(m,line)
    for(const {data:{p},layer} of m.finish())if(layer==='watercraft'){
      for(let i=0;i<p.length;i+=3)if(Math.abs(p[i+1]-4.1)<.04){
        count++
        if(chart(p[i],id*TILE-p[i+2],2)>154)covered++
      }
    }
  }
  assert.ok(count>1000)
  assert.ok(covered/count>.988,'Rebuild with node tools/italian-moorings.mjs')
})

test('The plane trees along the quay vary in height and leave room under the boughs',()=>{
  const heights=[]
  for(const u of promenadeTrees){
    const m=masonry({start:0})
    const x=setback(u)
    platanus(m,{x,h:0,s:0,yaw:0},u*661)
    let top=0
    for(const {data:{p,n}} of m.finish()){
      assert.ok(n.every(Number.isFinite))
      for(let i=0;i<p.length;i+=3){
        top=Math.max(top,p[i+1])
        if(p[i]<3.53)assert.ok(p[i+1]>2.85,'Clearance at station '+u+' is '+p[i+1])
      }
    }
    heights.push(top)
  }
  assert.ok(Math.min(...heights)>6.6)
  assert.ok(Math.max(...heights)-Math.min(...heights)>2)
})
