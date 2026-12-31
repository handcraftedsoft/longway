import {test} from 'node:test'
import assert from 'node:assert/strict'
import {basinData,lakes} from '../src/basin.js'
import {deltaCurrent} from '../src/water-bounds.js'
import {crossings,smooth,TILE,route,bend} from '../src/route.js'
import {streamRocks} from '../src/current.js'
import {scenery} from '../src/webgl/scenery.js'

test('Standalone rivers keep all water cells and hydraulic crests when packed in index pairs',()=>{
  for(const compact of [false,true]){
    let packed=0,large=0
    for(let id=0;id<lakes.length;id++){
      if(lakes[id][2])continue
      const {depth,index,uv,p,cells,current}=basinData(id,1,compact)
      assert.equal(index.length%6,0)
      if(depth.length<=65535){
        assert.ok(index instanceof Uint16Array)
        packed++
      }else{
        assert.ok(index instanceof Uint32Array)
        large++
      }
      const stride=Number(cells[7])>>>7
      let count=0
      for(let b=0;b<cells.length;b+=8){
        const shape=cells[b+7],cols=(shape&7)+1,rows=(shape>>>3&15)+1
        assert.equal(shape>>>7,stride)
        count+=cols*rows
        for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
          const k=cells[b+3]+j*stride+i
          assert.ok(k<depth.length)
          assert.equal(Math.abs(uv[k*2+1]),0)
          const jump=current[4*k+3],wake=current[4*k+2]
          const eddy=1.64*(.037+.069*wake)
          const roll=.036+.124*(1-smooth(.28,1.86,depth[k]))+.32*jump
          const level=p[k*3+1]+.236*jump-.042
          assert.ok(cells[b+1]-cells[b+5]<=level-eddy-.37*roll-.06)
          assert.ok(cells[b+1]+cells[b+5]>=level+eddy+.63*roll+.06)
        }
      }
      assert.equal(count*6,index.length)
      for(let i=0;i<count;i++){
        const a=i+Math.floor(i/(stride-1)),b=a+stride,j=i*6
        assert.ok(index[j]===a&&index[j+1]===a+1&&index[j+2]===b&&
          index[j+3]===b&&index[j+4]===a+1&&index[j+5]===b+1)
      }
    }
    assert.ok(packed>=4)
    if(!compact)assert.ok(large)
  }
})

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

test('The compact current reaches rocks away from the bridge and keeps the negative lake blend',()=>{
  for(const c of crossings.filter(c=>c.braided||c.gorge)){
    const water=lakes.findIndex(row=>row[4]===c.water)
    const {flow}=scenery({water,lap:0})
    let piers=0,rocks=0,still=0
    for(let i=0;i<flow.length;i+=4){
      const distance=Math.abs(flow[i]),depth=flow[i+2],wake=flow[i+3]
      if(wake>.3&&distance<4)piers++
      if(wake>.2&&distance>10&&depth>.45)rocks++
      if(wake<-.95)still++
    }
    assert.ok(piers&&rocks,'missing bridge or boulder wake at '+c.from)
    if(lakes[water][2])assert.ok(still>rocks)
  }
})
