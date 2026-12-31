import test from 'node:test'
import assert from 'node:assert/strict'
import {earthworks,snowToe} from '../src/italy/earthworks.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {route,TILE} from '../src/route.js'

test('Drifted shoulders stay off both paved lanes and meet the upper cut without a kink',()=>{
  let low=Infinity,high=0
  for(const side of [-1,1])for(let u=800;u<1640;u+=1.725){
    assert.equal(snowToe(4.5,u,side),0)
    const lip=snowToe(8,u,side)
    low=Math.min(low,lip);high=Math.max(high,lip)
    let y=0,slope=0
    for(let i=0;i<=150;i++){
      const e=4.5+i*.05
      const z=snowToe(e,u,side),next=(z-y)/.05
      assert.ok(next>=0&&next<=1.000001)
      assert.ok(Math.abs(next-slope)<.021,'sharp change across the trough at '+u)
      y=z;slope=next
    }
    assert.ok(Math.abs(slope-1)<1e-6)
  }
  assert.ok(high-low>1.4)
})

test('Snowfield pines and fractured ledges are rooted on the actual switchback and refuge slopes',()=>{
  let rooted=0,slabs=0,tilted=0
  for(const id of [76,77]){
    const grade=earthworks(id),tile=makeTile(id,true,undefined,false,grade)
    const contact=footing(tile.ground,id),debris=[]
    grade.talus(contact,[],debris)
    assert.equal(debris.length%10,0)
    for(let i=0;i<debris.length;i+=10){
      const [,x,y,negZ,,h,,,tilt]=debris.slice(i,i+10)
      const s=-negZ
      if(s<13868||s>13996||x<3425||x>3443||h<.55)continue
      const depth=(contact(s,x-route(s).x).y-y)/h
      assert.ok(depth>.25&&Number.isFinite(tilt))
      assert.equal(grade.clear(x,s,0,28.89),false)
      if(Math.abs(tilt)>.38)tilted++
      slabs++
    }
    grade.trees(tile.base,contact,(x,y,s,a,h)=>{
      if(s<13736||s>13951||x<3421||x>3463)return
      assert.ok(y<contact(s,a).y)
      assert.ok(!grade.clear(x,s,h*.52))
      rooted++
    },[],[])
  }
  assert.ok(rooted>=6,'unplanted shelves '+rooted)
  assert.ok(slabs>=14&&tilted>slabs*.23,'angles '+tilted+'/'+slabs)
})
