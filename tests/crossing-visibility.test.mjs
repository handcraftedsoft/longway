import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {stonework} from '../src/bridge-stone.js'
import {bridges} from '../src/bridge.js'
import {crossings,TILE,frame,route,section} from '../src/route.js'
import {throatLength,giveWay,wingLength,guide} from '../src/bridge-profile.js'
import {groundView} from '../src/relief.js'

test('Each one-lane crossing keeps bit-identical caster triangles through the strip index',()=>{
  const render=stonework({rock:new T.Texture(),'rock-n':new T.Texture()},
    {dir:uniform(new T.Vector3(0,1,0)),gold:uniform(.5)})
  for(const c of crossings){
    const id=Math.floor((c.from+c.to)*.5/TILE)
    let before=0,after=0
    for(const part of bridges(id)){
      const {geometry}=render(part),original=geometry.index.array
      const {shadowIndices:caster}=geometry.userData
      assert.equal(original,part.data.idx)
      assert.equal(caster,part.data.shadowIndices)
      assert.equal(caster.length,original.length)
      assert.equal(caster.constructor,original.constructor)
      const xyz=geometry.attributes.position.array
      const bits=new Uint32Array(xyz.buffer,xyz.byteOffset,xyz.length)
      for(let i=0;i<caster.length;i++)for(let axis=0;axis<3;axis++)
        assert.equal(bits[3*original[i]+axis],bits[3*caster[i]+axis])
      before+=new Set(original).size
      after+=new Set(caster).size
    }
    assert.ok(before&&after<before*.66)
    for(const {data} of bridges(id,true))assert.equal(data.shadowIndices,undefined)
  }
})

test('Long bridge sections survive a hidden reflection, a near view and a floating origin change',()=>{
  const render=stonework({rock:new T.Texture(),'rock-n':new T.Texture()},
    {dir:uniform(new T.Vector3(0,1,0)),gold:uniform(.5)})
  const lens=new T.PerspectiveCamera(55,1,.1,50)
  lens.coordinateSystem=T.WebGPUCoordinateSystem
  lens.projectionMatrix.makePerspective(-.052,.052,.052,-.052,.1,50,T.WebGPUCoordinateSystem,true)
  const f=new T.Frustum(),vertex=new T.Vector3(),box=new T.Box3()
  let clipped=0,visible=0
  for(const c of crossings){
    const last=Math.floor((c.to+throatLength)/TILE)
    for(let id=Math.floor((c.from-throatLength)/TILE);id<=last;id++)for(const item of bridges(id)){
      const {p,idx,strips}=item.data
      const mesh=render(item)
      const {geometry}=mesh
      assert.equal(geometry.userData.strips,strips)
      if(!strips)continue
      const group=new T.Group(),ground=new T.Mesh()
      ground.geometry.boundingBox=geometry.boundingBox.clone()
      const clip=groundView([{ground,group,district:[mesh]}])
      const centre=geometry.boundingBox.getCenter(new T.Vector3())
      for(const shift of [-195,1805]){
        group.position.z=shift
        lens.position.copy(centre)
        lens.position.z+=shift+22
        lens.position.x+=900
        lens.updateMatrixWorld()
        clip(lens,{isCubeRenderTarget:true},{submit(){}},0)
        assert.equal(geometry.drawRange.count,0)
        assert.ok(!mesh.layers.test(lens.layers))
        // Look 22 m into the middle strip from the road.
        lens.position.x=centre.x
        lens.updateMatrixWorld()
        clip(lens,null,{submit(){}},0)
        const {start,count}=geometry.drawRange
        assert.equal(count%3,0)
        assert.equal(mesh.layers.test(lens.layers),count>0)
        if(count>0&&count<idx.length)clipped++
        f.setFromProjectionMatrix(lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse),T.WebGPUCoordinateSystem,true)
        for(let j=0;j<idx.length;j+=3){
          box.makeEmpty()
          for(let k=0;k<3;k++)box.expandByPoint(vertex.fromArray(p,idx[j+k]*3))
          box.translate(group.position)
          if(!f.intersectsBox(box))continue
          visible++
          assert.ok(j>=start&&j<start+count,'omitted visible masonry or rail in tile '+id)
        }
      }
    }
  }
  assert.ok(clipped>=crossings.length&&visible>1000)
})

test('Driver can see both priority arrows and the GIVE WAY plate well before all fourteen stop bars',async()=>{
  const {Director}=await import('../src/director.js')
  const {frameCar}=await import('../src/lens.js')
  const {PlayerDrive}=await import('../src/player-drive.js')
  const {default:spyder}=await import('../src/valdora.json',{with:{type:'json'}})
  const eye=new T.PerspectiveCamera(),normal=new T.Vector3(),ray=new T.Ray(),hit=new T.Vector3()
  for(const c of crossings)for(const direction of [-1,1]){
    const s=(direction>0?c.from:c.to)-direction*giveWay,r=frame(s)
    const ground=Math.max(r.h-.23,section(r,-4.45*direction).y)
    const plate=new T.Box3(),red=new T.Box3(),black=new T.Box3(),rails=[]
    for(const id of new Set([Math.floor(s/TILE),Math.floor((s-42*direction)/TILE)])){
      for(const {data:{p,ink,idx}} of bridges(id)){
        const vertex=i=>{
          const q=new T.Vector3().fromArray(p,i*3)
          q.z-=id*TILE
          return q
        }
        for(let j=0;j<idx.length;j+=3){
          const i=idx[j],z=id*TILE-p[i*3+2]
          if(Math.abs(z-s)>44)continue
          const a=vertex(i),b=vertex(idx[j+1]),d=vertex(idx[j+2])
          if(Math.abs(z-s)>1||ink[i*4+3]!==5||a.y<ground+.7){
            if((s-z)*direction>1)rails.push([a,b,d])
            continue
          }
          const up=ink[i*4]>ink[i*4+1]*3
          const down=ink[i*4]<48
          if(!up&&!down)continue
          T.Triangle.getNormal(a,b,d,normal)
          assert.ok(normal.z*direction>.61,'wrong face on approach to '+s)
          const box=a.y<ground+1.49?plate:up?red:black
          for(const point of [a,b,d])box.expandByPoint(point)
        }
      }
    }
    assert.ok(!red.isEmpty()&&!black.isEmpty()&&!plate.isEmpty(),'missing part of the sign at '+s)
    for(const body of [undefined,spyder])for(const distance of [17,25,40]){
      const v=new PlayerDrive(s-direction*distance,body,{rolling:true}).state
      v.offset=direction*1.5
      v.steer=direction===1?0:Math.PI
      for(const aspect of [16/9,393/852,852/393]){
        const {shot}=new Director(2).frame(v,1/24,aspect)
        eye.aspect=aspect
        frameCar(eye,v,shot)
        const start=eye.position.clone()
        start.z-=v.origin||0
        for(const box of [red,black,plate]){
          const end=box.getCenter(new T.Vector3())
          const towards=end.clone().sub(start)
          const screen=end.clone()
          screen.z+=v.origin||0
          screen.project(eye)
          assert.ok(Math.abs(screen.x)<.9&&Math.abs(screen.y)<.6,'out of view at '+s)
          ray.set(start,towards.normalize())
          for(const tri of rails)if(ray.intersectTriangle(...tri,false,hit))
            assert.ok(hit.distanceTo(start)>end.distanceTo(start),'rail in front of sign at '+s)
          for(let j=1;j<distance;j++){
            const p=start.clone().lerp(end,j/distance)
            const road=route(-p.z)
            assert.ok(p.y>section(road,p.x-road.x).y+.51,'crest in front of sign at '+s)
          }
        }
      }
    }
  }
})

test('Every flared guardrail ends in a rolled nose and a grounded post in both tiers',()=>{
  for(const compact of [false,true])for(const c of crossings)for(const dir of [1,-1]){
    const end=dir>0?c.from-wingLength:c.to+wingLength
    const id=Math.floor((end+dir)/TILE)
    const items=bridges(id,compact)
    for(const k of [-1,1]){
      let foot=false,cap=false,bolted=false
      for(const {data:{p,ink}} of items)for(let i=0;i<p.length;i+=3){
        const s=id*TILE-p[i+2],along=dir*(s-end)
        if(along<-.01||along>.53)continue
        const r=route(s)
        const across=k*(p[i]-r.x-guide(c,s,k)),h=p[i+1]-r.h
        if(across<-.04||across>.3)continue
        if(along>.19&&h<-.64)foot=true
        if(Math.abs(along)<.005&&h>.73&&ink[i/3*4+3]===2)cap=true
        if(along>.19&&h>.75)bolted=true
      }
      assert.ok(foot&&cap&&bolted,'missing support at '+end+' side '+k)
    }
  }
})
