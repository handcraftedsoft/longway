import {test} from 'node:test'
import assert from 'node:assert/strict'
import {basinData} from '../src/basin.js'
import {deltaCurrent} from '../src/water-bounds.js'
import {crossings,smooth,TILE,route,bend} from '../src/route.js'
import {streamRocks} from '../src/current.js'
import {scenery} from '../src/webgl/scenery.js'

test('The lake visibility bounds enclose every wave phase including the partial blocks at the river mouth',()=>{
  for(const compact of [false,true]){
    const {p,uv,current,cells,depth}=basinData(0,3,compact)
    let river=0,flat=0,partial=0,dry=0,foam=0
    for(let b=0;b<cells.length;b+=8){
      const code=cells[b+7],width=code>>>7
      const cols=(code&7)+1,rows=(code>>>3&15)+1
      if(cols<8||rows<16)partial++
      const centre=cells[b+1],half=cells[b+5]
      if(half<.07)flat++
      else river++
      for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
        const k=cells[b+3]+j*width+i
        const jump=current[k*4+3],wake=current[k*4+2]
        const rapid=1-Math.abs(uv[k*2+1])
        if(rapid&&depth[k]<-.32){
          assert.equal(wake,0)
          dry++
        }
        if(wake>.32&&depth[k]>.2)foam++
        const wave=.036+.124*(1-smooth(.28,1.86,depth[k]))+.32*jump
        // Both extrema of the two sines and the squared crest.
        for(const sign of [-1,1]){
          const eddy=1.64*sign*(.037+.069*wake)
          const roller=((sign>0?1:0)-.37)*wave
          const y=p[3*k+1]+rapid*(eddy+roller+.236*jump-.042)
          assert.ok(Math.abs(centre-y)+.06<=half)
        }
      }
    }
    assert.ok(partial>0&&river>100&&flat>100)
    assert.ok(dry>100&&foam>100)
  }
})

test('WebGL keeps the protruding current obstacles on the same bars within the original stone budget',()=>{
  for(const c of crossings){
    const id=Math.floor((c.from+c.to)*.5/TILE)
    const {rock}=scenery(id)
    assert.ok(rock.length<=512*16)
    const marks=new Set()
    for(let k=0;k<rock.length;k+=16)marks.add(rock[k+12]+'/'+rock[k+14])
    let hits=0
    for(const [x,y,z,,h] of streamRocks(id)){
      if(Math.abs(x-route(-z).x)>=85||h<=.46||y>=c.water||y+.88*h<=c.water+.18)continue
      assert.ok(marks.has(Math.fround(x)+'/'+Math.fround(z+id*TILE)),`missing stone at ${x},${-z}`)
      hits++
    }
    assert.ok(hits>20)
  }
})

test('Still lake cannot show through an active braid where the bank mask fades between channels',()=>{
  const c=crossings.find(c=>c.braided&&!c.outwash)
  const radius=(c.to-c.from)*.5
  for(const course of [-190,-132,-76,0,60,115,162,210,280]){
    const centre=c.from+radius+bend(course,c.from)
    for(let step=-10;step<=10;step++){
      const station=centre+radius*step/10
      const smoothBank=deltaCurrent(c,station,course,0)
      assert.equal(smoothBank,deltaCurrent(c,station,course,.99))
      if(course<=0)assert.equal(smoothBank,1)
      if(course>250)assert.equal(smoothBank,0)
      if(course>60&&course<170)assert.ok(smoothBank>0&&smoothBank<1)
    }
  }
})
