import test from 'node:test'
import assert from 'node:assert/strict'
import {forecourt} from '../src/italy/forecourt.js'
import {parkedCar} from '../src/italy/berlina.js'
import {winterLot} from '../src/italy/winter-lot.js'
import {besideLane,masonry} from '../src/italy/kit.js'
import {pattern} from '../src/italy/patterns.js'
import {earthworks} from '../src/italy/earthworks.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {path} from '../src/turnoffs.js'
import {route,TILE,rng} from '../src/route.js'

// Cast a vertical ray through each tread into the actual baked forecourt.
// Count the underlying terrain too. The graded pad fades out near the kerb.
function contactDepth([x,y,z],meshes,ground,id){
  const s=id*TILE-z
  let top=ground(s,x-route(s).x).y
  for(const {data:{p,ink,idx}} of meshes)for(let i=0;i<idx.length;i+=3){
    if(ink[idx[i]*4+3]!==pattern.firn)continue
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
    const ax=p[a],az=p[a+2],dx=x-ax,dz=z-az
    const bx=p[b]-ax,bz=p[b+2]-az,cx=p[c]-ax,cz=p[c+2]-az
    const det=bx*cz-bz*cx
    if(Math.abs(det)<1e-9)continue
    const u=(dx*cz-dz*cx)/det,v=(dz*bx-dx*bz)/det
    if(u<0||v<0||u+v>1)continue
    const h=p[a+1]*(1-u-v)+p[b+1]*u+p[c+1]*v
    // Skip the snow on bonnets and roofs.
    if(h<y+.64)top=Math.max(top,h)
  }
  return top-y
}

test('The seven winter cars have four loaded tyres each, with visible sidewalls above packed snow',()=>{
  const id=Math.floor(path('pass',0).at(1345).s/TILE)
  const g=earthworks(id,false),tile=makeTile(id,true,undefined,false,g)
  const m=masonry(g,false),treads=[]
  const {rings}=m
  m.rings=(rows,cols,cell,tiles,sample)=>{
    const p=sample(.5,Math.PI*1.5)
    if(p[3]===0x1c2024&&Math.abs(p[1])<.01)treads.push(m.coords(...p))
    rings(rows,cols,cell,tiles,sample)
  }
  forecourt(m,tile,rng(61599),g.line)
  const mlist=m.finish(),ground=footing(tile.ground,id)
  assert.equal(treads.length,28)
  const depths=treads.map(p=>contactDepth(p,mlist,ground,id))
  assert.ok(depths.every(d=>d>=-.002&&d<.083),depths.map(d=>Math.round(d*1000)).join(', ')+' mm')
})

test('Each windscreen and side pane faces outwards with a solid backing left for reflections',()=>{
  const line=path('pass',0)
  for(const style of [0,1,2,3,4]){
    const m=masonry({line,start:0},false)
    const lot={park(){m.origin({x:0,s:0,h:0,yaw:0})}}
    parkedCar(m,lot,{},0x345241,style,false)
    const meshes=m.finish(),glass=meshes.filter(x=>x.layer==='glazing')
    assert.equal(glass.length,1)
    const {n,uv,p,ink,idx}=glass[0].data
    const triangles=[0,0,0,0]
    for(let i=0;i<idx.length;i+=3){
      const k=idx[i],face=ink[k*4+3]
      triangles[face]++
      const axis=face<2?2:0,sign=face%2===0?-1:1
      assert.ok(n[k*4+axis]*sign>16000)
      assert.ok(p[k*3+axis]*sign>.19)
      for(const j of [k,idx[i+1],idx[i+2]]){
        assert.ok(uv[j*2]>=-5&&uv[j*2]<=-4&&uv[j*2+1]>=0&&uv[j*2+1]<=1)
        assert.equal(ink[j*4+3],face)
      }
    }
    assert.deepEqual(triangles,[32,32,32,32])
    let backing=0,liners=0
    for(const {layer,data:{ink}} of meshes)if(layer!=='glazing'){
      for(let i=0;i<ink.length;i+=4){
        const color=(ink[i]<<16)|(ink[i+1]<<8)|ink[i+2]
        if(color===0x191a1c||color===0x181b1d)backing++
        if(color===0x121212)liners++
      }
    }
    assert.equal(backing,16)
    assert.equal(liners,72)
  }
})

test('Packed snow darkens under each axle without sinking or moving the contact patches',()=>{
  const line=path('pass',0),start=Math.floor(line.at(1337).s/TILE)*TILE
  const m=masonry({line,start},false)
  const lot=winterLot(m,line,(s,x)=>({y:.047*s+.03*x}))
  const at=besideLane(line.at(1336.5),12.6,0,.50)
  m.origin(at)
  const contacts=[]
  for(const side of [-1,1])for(const end of [-1,1]){
    const [x,,z]=m.coords(.70*side,0,1.27*end)
    assert.equal(lot.occlusion(x,z),1)
    contacts.push([x,z,lot.height(x,z)])
  }
  lot.park(at,.70,1.27)
  lot.cover()
  const meshes=m.finish()
  for(const [x,z,y] of contacts){
    const patch=lot.occlusion(x,z)
    assert.ok(patch>.1&&patch<.22)
    const clearance=contactDepth([x,y,z],meshes,()=>({y:-1e6}),start/TILE)
    assert.ok(Math.abs(clearance)<.0015)
    assert.equal(lot.occlusion(x+6,z),1)
  }
})
