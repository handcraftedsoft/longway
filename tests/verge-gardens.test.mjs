import test from 'node:test'
import assert from 'node:assert/strict'
import {LENGTH,TILE} from '../src/route.js'
import {path} from '../src/turnoffs.js'
import {masonry} from '../src/italy/kit.js'
import {palazzi} from '../src/italy/palazzi.js'
import {surveyField,earthworks} from '../src/italy/earthworks.js'
import {pattern as P} from '../src/italy/patterns.js'
import {swardData} from '../src/sward-data.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'

test('The tapering northern garden runs to the kerb on real foundations and clears the lane',()=>{
  for(const lap of [0,2]){
    const line=path('harbour',lap*LENGTH),field=surveyField(line)
    const intervals=new Set(),blossoms=new Set(),shoots=new Set()
    for(const tile of [33,34]){
      const id=tile+lap*LENGTH/TILE,grade=earthworks(id,false)
      const g=makeTile(id,true,undefined,false,grade)
      const m=masonry(grade)
      palazzi(m,line,footing(g.ground,id))
      for(const {layer,data:{p,ink}} of m.finish())for(let i=0;i<p.length;i+=3){
        const q=field.closest(p[i],TILE*id-p[i+2])
        if(!q||q.side>0||q.u<748||q.u>788)continue
        const h=p[i+1]-q.h
        if(h<0||h>2.85)continue
        const slot=ink[i/3*4+3],bin=Math.floor((q.u-748)/2)
        assert.ok(q.dist>=3.75)
        if(layer==='canopy'&&q.dist<5.4){
          if(slot===7)blossoms.add(bin)
          if(h>1.32&&slot!==7)shoots.add(bin)
        }
        if(layer==='structure'&&slot===P.wall&&q.dist<4.7&&h>.4)intervals.add(bin)
      }
    }
    assert.ok(intervals.size>=18,intervals.size+' masonry intervals')
    assert.ok(shoots.size>=18,shoots.size+' laurel intervals')
    assert.ok(blossoms.size>=18,blossoms.size+' hydrangea intervals')
  }
})

test('Coverage at the sign is distributed around the planting pitch with no dominant row phase',()=>{
  const g=earthworks(30,false),tile=makeTile(30,true,undefined,false,g)
  const field=surveyField(g.line),old=swardData(30,tile.ground)
  const words=swardData(30,tile.ground,g.line),xyz=new Float32Array(words.buffer)
  for(const pitch of [.2,.4,.8]){
    let a=0,b=0,total=0
    for(let i=old.length;i<xyz.length;i+=4){
      const q=field.closest(xyz[i],tile.base-xyz[i+2])
      if(q.u>41)continue
      const phase=q.u*2*Math.PI/pitch,h=(words[i+3]>>>12)&63
      a+=h*Math.cos(phase)
      b+=h*Math.sin(phase)
      total+=h
    }
    assert.ok(total>19000)
    assert.ok(Math.hypot(a,b)/total<.05,'row alignment at '+pitch+' m')
  }
})
