import test from 'node:test'
import assert from 'node:assert/strict'
import {TILE,LENGTH} from '../src/route.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {earthworks,surveyField} from '../src/italy/earthworks.js'
import {forkGrove} from '../src/italy/fork-grove.js'
import {masonry} from '../src/italy/kit.js'
import {grassStature} from '../src/italy/turnoff.js'
import {swardData} from '../src/sward-data.js'

test('The worn edge eases into the unmown bank and stops short of the other verge',()=>{
  for(const clump of [0,.1,.6,1]){
    assert.equal(grassStature(27,-6,clump),1)
    assert.equal(grassStature(33,6.6,clump),1)
    assert.equal(grassStature(28,9,clump),1)
    for(let u=20;u<35;u+=.11)for(let x=4.1;x<9.4;x+=.095){
      const q=grassStature(u,x,clump)
      assert.ok(q>=.239&&q<=1)
      assert.ok(Math.abs(q-grassStature(u+.01,x,clump))<.006)
      assert.ok(Math.abs(q-grassStature(u,x+.01,clump))<.01)
      if(u>26.5&&u<28.4&&x>5.4&&x<7.1)assert.ok(q<.42)
    }
  }
})

test('Both grass populations shorten around the actual sign and recover upstream and downstream',()=>{
  for(const lap of [-1,0,1]){
    const id=30+lap*LENGTH/TILE,grade=earthworks(id,false),{line}=grade
    const tile=makeTile(id,true,undefined,false,grade)
    const seat=footing(tile.ground,id),field=surveyField(line)
    const baseline=swardData(id,tile.ground)
    const words=swardData(id,tile.ground,line).subarray(baseline.length)
    const xyz=new Float32Array(words.buffer,words.byteOffset,words.length)
    const clumps=[]
    forkGrove(masonry(grade),line,seat,tile,clumps)
    for(const [data,stride] of [[xyz,4],[clumps,8]]){
      const near=[],far=[]
      for(let i=0;i<data.length;i+=stride){
        const q=field.closest(data[i],tile.base-data[i+2])
        if(q.side<0||q.dist<4.65||q.dist>7.05)continue
        const h=stride===4?((words[i+3]>>12)&63)/63:data[i+4]
        const delta=Math.abs(q.u-27.48)
        if(delta<1.18)near.push(h)
        else if(delta>5&&delta<14)far.push(h)
      }
      const mean=list=>list.reduce((s,x)=>s+x,0)/list.length
      const report=[stride,lap,near.length,far.length,mean(near),mean(far),Math.max(...near)]
      assert.ok(near.length>=12&&far.length>60,report.join(' '))
      assert.ok(mean(near)>.16*mean(far)&&mean(near)<.56*mean(far),report.join(' '))
      assert.ok(Math.max(...near)<(stride===4?.43:.14),report.join(' '))
    }
  }
})
