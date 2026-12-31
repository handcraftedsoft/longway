import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three/webgpu'
import {terrainRows,sightLines,sightWords} from '../src/terrain-sight.js'
import {TILE} from '../src/route.js'
import {makeTile} from '../src/tiles.js'

test('Every edge of the glacial bank is bracketed by the terrain visibility rows, including folded faces',()=>{
  for(const id of [15,46,94]){
    const land=makeTile(id,true).ground
    const {start,rows}=terrainRows(land)
    assert.equal(rows[0].z,0)
    assert.equal(rows.at(-1).z,-TILE)
    const {p}=land
    for(const row of rows){
      const a=p.findIndex((z,i)=>i%3===2&&z===row.z)-2
      assert.ok(a>=0)
      let samples=0
      for(let j=a;p[j+5]===row.z;j+=3)for(let t=0;t<=8;t++){
        const x=p[j]+(p[j+3]-p[j])*t/8
        const y=p[j+1]+(p[j+4]-p[j+1])*t/8
        const k=Math.floor((x-start)/4)
        if(k<0||k>=row.low.length)continue
        assert.ok(row.low[k]<=y&&row.high[k]>=y)
        samples++
      }
      assert.ok(samples>310)
    }
  }
})

test('Occlusion uses an interior row only in the dense LOD, and clears stale data after a camera turn or tile retirement',()=>{
  const id=15,origin=16*TILE
  const camera=new PerspectiveCamera(53,16/9,.06,41000)
  camera.position.set(0,7,TILE/2)
  camera.updateMatrixWorld()
  const tile={sight:terrainRows(makeTile(id,true).ground),ground:{visible:true,userData:{fine:true}},
    group:{visible:true,position:{z:TILE}}}
  const visible=new Map([[id,tile]])
  const data=new Float32Array(sightWords)
  const measure=()=>sightLines(data,camera,visible,origin,TILE)
  measure()
  assert.ok(data[4]>1&&data[4]<25&&data[5]===TILE/2)
  assert.equal(data[7],1)
  camera.rotation.y=Math.PI
  camera.updateMatrixWorld()
  measure()
  assert.ok(data[4]>1&&data[4]<25&&data[5]===TILE/2)
  assert.equal(data[7],-1)
  tile.ground.userData.fine=false
  measure()
  assert.equal(data[4],0)
  // Look back at the whole tile at a coarser LOD.
  camera.position.z=-12
  camera.updateMatrixWorld()
  measure()
  const stride=(sightWords-4)/3
  assert.equal(data[4+stride],12)
  assert.equal(data[5+stride],TILE+12)
  tile.ground.visible=false
  measure()
  assert.equal(data[4+stride],0)
  visible.clear()
  measure()
  for(let i=0;i<3;i++)assert.equal(data[4+i*stride],0)
})
