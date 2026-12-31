import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Frustum,PerspectiveCamera,Matrix4,Vector3,WebGPUCoordinateSystem,BufferGeometry,BufferAttribute,Mesh} from 'three'
import {makeTile} from '../src/tiles.js'
import {frame,TILE} from '../src/route.js'
import {earthworks} from '../src/italy/earthworks.js'
import {quads} from '../src/quads.js'
import {levels,terrainBands,terrainLayer} from '../src/relief.js'
import {stripRange} from '../src/strip-range.js'

for(const compact of [false,true])test('Packed '+(compact?'mobile':'desktop')+' ranges enclose complete terrain triangles and perimeter fans',()=>{
  let saved=0,total=0,discarded=0
  const camera=new PerspectiveCamera(32,16/9,.06,28000)
  camera.coordinateSystem=WebGPUCoordinateSystem
  camera.updateProjectionMatrix()
  const frustum=new Frustum()
  for(const id of [2,15,30,33,51,75,76,81,140,179]){
    const ground=makeTile(id,true,undefined,compact,earthworks(id,compact)).ground
    const {p,uv,idx}=ground
    let columns=1
    while(uv[columns*2+1]===uv[1])columns++
    ground.cells=Float32Array.from(quads(p,0,columns,p.length/(3*columns)-1))
    const layout=levels(ground)
    const {index}=layout
    const lod=terrainBands(layout,ground.cells)
    const geo=new BufferGeometry()
    geo.setAttribute('position',new BufferAttribute(p,3))
    const mesh=terrainLayer(new Mesh(geo),ground)
    assert.equal(mesh.geometry.index.array,index)
    assert.ok(index instanceof Uint16Array)
    assert.equal(index.length%2,0)
    assert.deepEqual(index.subarray(0,idx.length),idx)
    assert.equal(mesh.geometry.userData.shadowIndices,index)
    assert.equal(mesh.geometry.userData.lod.length,4)
    const centre=frame(id*TILE+TILE*.5)
    const point=new Vector3(centre.x,centre.h,-TILE*.5)
    for(const tier of [1,2,3]){
      const {start,count,strips}=lod[tier]
      assert.ok(strips.length>16&&strips.length%8===0)
      assert.equal(strips[6],start)
      assert.equal(strips.at(-1),start+count)
      for(let i=0;i<strips.length;i+=8){
        const first=strips[i+6],end=strips[i+7]
        if(i)assert.equal(first,strips[i-1])
        assert.ok(end>first&&first%3===0&&end%3===0)
        for(let j=first;j<end;j++)for(let k=0;k<3;k++){
          const v=p[3*index[j]+k]
          if(v<strips[i+k]||v>strips[i+3+k])assert.fail('Unbounded post in tile '+id)
        }
      }
      for(const angle of [0,1.45,2.9,4.1]){
        const dx=511*Math.sin(angle),dz=511*Math.cos(angle)
        camera.position.set(centre.x+dx,centre.h+35,0)
        const target=point.clone()
        target.z-=dz
        camera.lookAt(target)
        camera.updateMatrixWorld()
        frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),WebGPUCoordinateSystem)
        const cut=stripRange(strips,frustum,0,-dz,{})
        assert.ok(cut.count<=count)
        total+=count
        saved+=count-cut.count
        // Each excluded triangle has all three vertices outside at
        // least one common plane. This includes translated tiles.
        for(let j=start;j<start+count;j+=3){
          if(j>=cut.start&&j<cut.start+cut.count)continue
          discarded++
          let clipped=false
          for(const {normal:n,constant} of frustum.planes){
            let i=0
            for(;i<3;i++){
              const k=3*index[j+i]
              if(n.x*p[k]+n.y*p[k+1]+n.z*(p[k+2]-dz)+constant>=0)break
            }
            if(i===3){clipped=true;break}
          }
          if(!clipped)assert.fail('Missing triangle '+j+' in tile '+id)
        }
      }
    }
  }
  assert.ok(discarded>10000&&saved/total>.08)
})
