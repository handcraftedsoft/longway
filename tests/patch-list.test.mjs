import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,PerspectiveCamera,Frustum,Matrix4,WebGPUCoordinateSystem} from 'three'
import {quads} from '../src/quads.js'
import {changedPatches,patchList} from '../src/patch-list.js'
import {rng} from '../src/route.js'

function surface(cols,rows){
  const p=[]
  for(let j=0;j<=rows;j++)for(let i=0;i<cols;i++)
    p.push(i-cols*.5,Math.cos(.2*i)*4+Math.sin(.18*j)*6,-j)
  return new Float32Array(quads(p,0,cols,rows,.2))
}

test('The ordered grid addresses every cell, including slivers, in both index widths',()=>{
  const lens=new PerspectiveCamera(59,16/9,.05,900)
  lens.position.set(0,0,170)
  lens.updateMatrixWorld()
  const {planes}=new Frustum().setFromProjectionMatrix(lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse))
  for(const [cols,rows] of [[2,1],[9,16],[18,18],[41,31],[48,47]])for(const packed of [false,true]){
    const boxes=surface(cols,rows),cells=new Set()
    const draw=new Uint32Array([0,1,0,0,0])
    const list=new Uint32Array(3*boxes.length/8+1).fill(0xfefefefe)
    const n=patchList(boxes,planes,0,list,draw,packed)
    assert.equal(n,boxes.length/8)
    assert.equal(list[3*n],0xfefefefe)
    for(let k=0;k<n;k++){
      const start=list[3*k],shape=list[3*k+1]
      assert.equal(start,boxes[k*8+3])
      assert.equal(shape>>>31,Number(packed))
      assert.equal((shape&0x7fffffff)>>>7,cols)
      assert.equal(list[3*k+2],cells.size)
      for(let y=0;y<=((shape>>3)&15);y++)for(let x=0;x<=(shape&7);x++)cells.add(start+y*cols+x)
    }
    assert.deepEqual([...draw],[(cols-1)*rows*6,1,0,0,0])
    assert.equal(cells.size,(cols-1)*rows)
    for(let j=0;j<rows;j++)for(let i=0;i<cols-1;i++)assert.ok(cells.has(j*cols+i))
  }
})

test('An orbit and a tile rebase preserve all intersecting boxes with stable offsets',()=>{
  const r=rng(832),boxes=surface(97,96),records=new Uint32Array(3*boxes.length/8)
  const lens=new PerspectiveCamera(56,16/9,.12,246),vp=new Matrix4(),box=new Box3()
  lens.coordinateSystem=WebGPUCoordinateSystem
  lens._reversedDepth=true
  lens.updateProjectionMatrix()
  const draw=new Uint32Array([0,1,0,0,0])
  let inside=0,outside=0
  for(let j=0;j<96;j++){
    const dz=180*(j%5-2)
    lens.position.set((r()-.5)*76,(r()-.3)*30,dz+(r()-1)*86)
    lens.rotation.set(.72*r()-.43,r()*6.28,.17*(r()-.5))
    lens.updateMatrixWorld()
    const f=new Frustum().setFromProjectionMatrix(vp.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse),WebGPUCoordinateSystem,true)
    const n=patchList(boxes,f.planes,dz,records,draw)
    let k=0,offset=0
    for(let i=0;i<boxes.length;i+=8){
      const x=boxes[i],y=boxes[i+1],z=boxes[i+2]+dz,a=boxes[i+4],b=boxes[i+5],h=boxes[i+6]
      box.min.set(x-a,y-b,z-h)
      box.max.set(x+a,y+b,z+h)
      const retained=k<n&&records[3*k]===boxes[i+3]
      if(f.intersectsBox(box)){assert.ok(retained);inside++}
      if(!retained){outside++;continue}
      const shape=records[3*k+1]
      assert.equal(shape,boxes[i+7])
      assert.equal(records[3*k+2],offset)
      offset+=((shape&7)+1)*(((shape>>>3)&15)+1)
      k++
    }
    assert.equal(k,n)
    assert.equal(draw[0],6*offset)
    const again=new Uint32Array(records.length)
    assert.equal(patchList(boxes,f.planes,dz,again,draw),n)
    assert.deepEqual(records.subarray(0,3*n),again.subarray(0,3*n))
  }
  assert.ok(inside>500&&outside>500)
})

test('A grazing patch keeps its guard band and an empty draw clears the previous count',()=>{
  const box=new Float32Array([-1,0,-1,68100,1,1,1,229*128+127])
  const draw=new Uint32Array([0,1,0,0,0]),list=new Uint32Array(3)
  const planes=Array(6).fill({normal:{x:1,y:0,z:0},constant:-.009})
  assert.equal(patchList(box,planes,0,list,draw),1)
  assert.equal(list[0],68100)
  assert.equal(draw[0],768)
  planes[0].constant=-.02
  assert.equal(patchList(box,planes,0,list,draw),0)
  assert.deepEqual([...draw],[0,1,0,0,0])
})

test('Reusing unchanged patches preserves the exact index stream across moving views, empty cuts and origin shifts',()=>{
  const write=(out,records,count)=>{
    for(let j=0;j<count*3;j+=3){
      const start=records[j],shape=records[j+1],stride=(shape&0x7fffffff)>>>7
      let pos=6*records[j+2]
      for(let y=0;y<=((shape>>>3)&15);y++)for(let x=0;x<=(shape&7);x++){
        const a=start+y*stride+x,b=a+stride
        out.set([a,a+1,b,b,a+1,b+1],pos)
        pos+=6
      }
    }
  }
  for(const packed of [false,true]){
    const lens=new PerspectiveCamera(58,16/9,.05,4096)
    const vp=new Matrix4(),f=new Frustum()
    const boxes=surface(76,93),resident=new Uint32Array(boxes.length/8*3)
    const tmp=new Uint32Array(resident.length),draw=new Uint32Array([0,1,0,0,0])
    const Index=packed?Uint16Array:Uint32Array
    const live=new Index(6*75*93+1).fill(0xabcd)
    let previous=0,retained=0,updated=0,empty=0
    for(let i=0;i<103;i++){
      const z=1800*Math.floor(i/41),station=i%41
      lens.position.set(-29+station,3.1,z+(station===32?44:9-station*.5))
      lens.rotation.set(-.11,station===32?Math.PI:station%15===2?1.12:-.17,0)
      lens.updateMatrixWorld()
      f.setFromProjectionMatrix(vp.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse))
      const count=patchList(boxes,f.planes,z,tmp,draw,packed)
      if(!count)empty++
      const reference=new Index(draw[0])
      write(reference,tmp,count)
      const delta=changedPatches(tmp,count,resident,previous)
      write(live,tmp,delta)
      assert.deepEqual(live.subarray(0,draw[0]),reference)
      assert.equal(live.at(-1),0xabcd)
      retained+=count-delta
      updated+=delta
      previous=count
      assert.equal(patchList(boxes,f.planes,z,tmp,draw,packed),count)
      assert.equal(changedPatches(tmp,count,resident,previous),0)
    }
    assert.ok(retained>400&&updated>100&&empty>0,[retained,updated,empty].join(' '))
  }
})

test('A retained source is rewritten if its destination, width or packed format changes',()=>{
  const old=new Uint32Array([0,0,0,9,7,1,72,3,9,77,2,13])
  const now=new Uint32Array([0,0,0,9,3,1,72,3,5,77,0x80000002,9])
  const expected=now.slice()
  assert.equal(changedPatches(now,4,old,4),3)
  assert.deepEqual(now.slice(0,9),expected.slice(3))
  assert.deepEqual(old,expected)
  assert.equal(changedPatches(expected,4,old,0),4)
})
