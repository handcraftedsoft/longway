import test from 'node:test'
import assert from 'node:assert/strict'
import {cascadeGrid} from '../src/cascade-grid.js'
import {waterfallMesh} from '../src/cascades.js'
import {streams,fallPoint,waterLevel} from '../src/spill.js'
import {cataracts,route} from '../src/route.js'

test('Transferred waterfall sheets retain every curved jet, vertex normal and shadow extent',()=>{
  for(const site of cataracts){
    const source=cascadeGrid(site)
    const transfer=[...Object.values(source.water),...Object.values(source.bed)].map(a=>a.buffer)
    const {water,bed}=structuredClone(source,{transfer})
    assert.ok(transfer.every(b=>b.byteLength===0))
    for(const data of [water,bed]){
      const mesh=waterfallMesh(data)
      for(const [key,array] of [['position',data.p],['normal',data.n],['chute',data.sheet],['uv',data.uv]]){
        assert.equal(mesh.attributes[key].array,array)
      }
      assert.equal(mesh.index.array,data.idx)
      const copy=mesh.clone()
      copy.computeVertexNormals()
      copy.computeBoundingSphere()
      assert.deepEqual(copy.attributes.normal.array,data.n)
      assert.deepEqual(copy.boundingSphere.center,mesh.boundingSphere.center)
      assert.equal(copy.boundingSphere.radius+(data===water?2:0),mesh.boundingSphere.radius)
    }
    let i=0
    for(const tier of [0,1])for(const flow of streams(site,tier)){
      for(let row=0;row<=94;row++)for(let col=0;col<=17;col++,i++){
        const u=col/17,t=row/94,point=fallPoint(flow,t,u-.5)
        const s=site.s+point.z,r=route(s)
        assert.equal(water.p[i*3],Math.fround(r.x-point.x))
        assert.equal(water.p[i*3+1],Math.fround(r.h+point.y))
        assert.equal(water.p[i*3+2],Math.fround(-s))
        assert.equal(water.sheet[i*4],Math.fround(flow.mass))
        assert.equal(water.sheet[i*4+1],Math.fround(t*flow.duration))
        assert.equal(water.sheet[i*4+2],Math.fround(flow.phase+(u-.5)*flow.span))
        assert.equal(water.sheet[i*4+3],tier)
      }
    }
    assert.equal(water.p.length,i*3)
    assert.equal(water.idx.length,6*94*17*i/(18*95))
    assert.equal(bed.idx.length,6*48*312)
    for(let row=0;row<=312;row++){
      const along=(row/312-.5)*29,s=site.s+along,r=route(s)
      for(let col=0;col<=48;col++){
        const n=row*49+col,reach=4.62+col/48*3.94
        const hit=bed.sheet[4*n],core=bed.sheet[4*n+1]
        const y=waterLevel(along,reach)+.074*Math.min(1.54,hit)+.174*Math.min(1,core)
        assert.equal(bed.p[3*n],Math.fround(r.x-reach))
        assert.ok(Math.abs(bed.p[3*n+1]-r.h-y)<.00003)
        assert.equal(bed.p[3*n+2],Math.fround(-s))
      }
    }
  }
})
