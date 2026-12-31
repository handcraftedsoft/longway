import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {crossingProfile,hillsideMask} from '../src/hillside-mask.js'
import {stripRange} from '../src/strip-range.js'
import {groundView} from '../src/relief.js'
import {rng} from '../src/route.js'

function camera(z,near=.1,far=900){
  const lens=new T.PerspectiveCamera(60,16/9,near,far)
  lens.position.set(0,0,z)
  lens.coordinateSystem=T.WebGPUCoordinateSystem
  lens._reversedDepth=true
  lens.updateProjectionMatrix()
  lens.updateMatrixWorld()
  return lens
}

function profile(front=-7,back=3,x=-36,fold=0){
  const cols=49,p=[]
  for(let j=0;j<4;j++)for(let i=0;i<cols;i++){
    let a=i*1.5-36,b=front+(back-front)*j/3
    if(j===2&&!i)a=x
    if(fold&&i===39&&j===3){a=-3;b=fold}
    p.push(a,b,-60*j)
  }
  return crossingProfile(Float32Array.from(p),cols)
}
const strip=new Float32Array([-1,-2,-5,1,1,5,0,12, 3,8,-4,5,12,5,12,42])

function apply(shape,shift=0,h=0,near=.1,far=900){
  const lens=camera(shift,near,far)
  const vp=lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse)
  const frustum=new T.Frustum().setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
  const mask=hillsideMask()
  mask.begin(lens.position,frustum.planes)
  mask.add(shape,shift-51)
  return stripRange(strip,frustum,h,shift-320,{},mask)
}
test('Only a proven crossing trims a contiguous district range, including after rebasing',()=>{
  for(const origin of [-1800,0,1800]){
    assert.deepEqual(apply(profile(),origin),{start:12,count:30})
    assert.equal(apply(profile(),origin,9).count,42)
    assert.equal(apply(profile(9,12),origin).count,42)
    assert.equal(apply(profile(-4,-2),origin).count,42)
    assert.equal(apply(profile(-2,.75),origin).count,42)
    assert.equal(apply(profile(-7,3,1),origin).count,42)
    assert.equal(apply(profile(-7,3,-36,-2),origin).count,42)
    assert.equal(apply(profile(),origin,0,58).count,42)
    // Both bundles pass below the first row at +5 m and above the
    // back row. Dropping the first to +1.5 m lets the upper one peek.
    assert.deepEqual(apply(profile(5,-3),origin),{start:0,count:0})
    assert.deepEqual(apply(profile(1.5,-3),origin),{start:12,count:30})
  }
})

test('Each lens gets its own submitted ground and original district shadow geometry',()=>{
  const object=new T.Mesh(),ground=new T.Mesh(),group=new T.Group()
  object.geometry.userData.strips=strip.slice()
  ground.material.side=T.DoubleSide
  ground.geometry.boundingBox=new T.Box3(new T.Vector3(-36,-7,-180),new T.Vector3(36,3,0))
  ground.geometry.userData.profile=profile()
  group.position.z=-51
  const back=new T.Group(),background=new T.Mesh()
  background.geometry.boundingBox=ground.geometry.boundingBox
  back.position.z=-320
  const view=groundView(new Map([[1,{ground:background,group:back,district:[object]}],[0,{ground,group}]]))
  const lens=camera(0)
  for(const [visible,target,count] of [[true,null,30],[false,null,42],[true,{isPlanar:true},42],
    [true,{isCubeRenderTarget:true},42],[true,null,30]]){
    group.visible=visible
    const draws=[]
    view(lens,target,{submit(m){draws.push(m)}},1)
    assert.equal(draws.includes(ground),visible)
    assert.equal(object.geometry.drawRange.count,count)
    assert.equal(object.visible,true)
    assert.deepEqual(object.geometry.userData.strips,strip)
  }
})

test('Rejected boxes cross the actual triangles, including tilted and folded terrain',()=>{
  const lens=camera(0)
  const clip=new T.Frustum().setFromProjectionMatrix(lens.projectionMatrix,T.WebGPUCoordinateSystem,true)
  const mask=hillsideMask(),r=rng(41751)
  const sample=new T.Vector3(),tri=new T.Vector3(),ray=new T.Ray()
  let checked=0
  for(let n=0;n<100;n++){
    const pts=[],xyz=[],cols=11
    for(let j=0;j<=3;j++)for(let i=0;i<cols;i++){
      const x=i*6-30+20*(r()-.5),y=3*j-6+5*(r()-.5)
      pts.push(new T.Vector3(x,y,-60*j-43))
      xyz.push(x,y,-60*j)
    }
    mask.begin(lens.position,clip.planes)
    mask.add(crossingProfile(Float32Array.from(xyz),cols),-43)
    for(let i=0;i<16;i++){
      const x=48*r()-24,y=12*r()-6
      const box=[x,y,-345,x+4,y+3,-325]
      if(!mask.hidden(box,0,0,0))continue
      for(let k=0;k<9;k++){
        sample.set(k===8?x+4*r():box[k&1?3:0],k===8?y+3*r():box[k&2?4:1],k===8?-345+20*r():box[k&4?5:2])
        ray.direction.copy(sample).normalize()
        let hit=false
        for(let a=0;a<pts.length-cols;a++){
          if(a%cols===cols-1)continue
          const b=a+1,c=a+cols,d=c+1
          if(ray.intersectTriangle(pts[a],pts[b],pts[c],false,tri)||ray.intersectTriangle(pts[b],pts[d],pts[c],false,tri)){
            hit=tri.length()<sample.length()
            if(hit)break
          }
        }
        assert.ok(hit)
        checked++
      }
    }
  }
  assert.ok(checked>4000)
})

test('A hull revealed on a rebase inherits the masked pose from the previous exposure',async()=>{
  const {exposureHistory}=await import('../src/exposure-history.js')
  const history=exposureHistory(),mesh=new T.Mesh(),group=new T.Group()
  group.add(mesh)
  mesh.geometry.userData.strips=strip
  const corridor=new Map([[1,{group,district:[mesh]}]])
  const lens=camera(0),other=camera(450)
  const shift=z=>{
    lens.position.z=z
    lens.updateMatrixWorld()
    group.position.z=z-560
    mesh.position.y=z===0?.06:-.023
    group.updateMatrixWorld()
  }
  shift(0)
  history.start(lens,true,0)
  const old=lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse).multiply(mesh.matrixWorld)
  mesh.layers.disableAll()
  assert.equal(history.pose(mesh,other),mesh.matrixWorld)
  history.end(corridor)
  shift(1800)
  mesh.layers.enable(0)
  history.start(lens,false,1800)
  assert.deepEqual(history.pose(mesh,lens).elements,old.elements)
  mesh.position.y=.054
  group.updateMatrixWorld()
  assert.deepEqual(history.pose(mesh,lens).elements,old.elements)
  history.end(corridor)
})

test('Crossings in each direction hit the real lake slope through all stitched levels',async()=>{
  const {makeTile}=await import('../src/tiles.js')
  const {earthworks}=await import('../src/italy/earthworks.js')
  const {levels}=await import('../src/relief.js')
  for(const compact of [false,true]){
    const ground=makeTile(31,true,undefined,compact,earthworks(31,compact)).ground
    const {index,lod}=levels(ground),p=ground.p
    const cols=lod[0].perRow/6+1
    const profile=crossingProfile(p,cols)
    const v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
    // Pick a ray which starts above the road at the front boundary,
    // passing below it by the back. Extend beyond both endpoints.
    const point=(edge,dy)=>{
      const row=edge.row
      let mid=0
      for(let j=1;j<cols;j++)if(Math.abs(ground.uv[2*j])<Math.abs(ground.uv[2*mid]))mid=j
      return new T.Vector3(row[3*mid],row[3*mid+1]+dy,row[3*mid+2])
    }
    const p0=point(profile.front,8),p1=point(profile.back,-8)
    const start=p0.clone().lerp(p1,-.45),end=p0.clone().lerp(p1,1.34)
    for(const [from,to] of [[start,end],[end,start]]){
      const lens=camera(0)
      lens.position.copy(from)
      lens.lookAt(to)
      lens.updateMatrixWorld()
      const vp=lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse)
      const clip=new T.Frustum().setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
      const mask=hillsideMask()
      mask.begin(from,clip.planes)
      mask.add(profile,0)
      const box=[to.x-.3,to.y-.3,to.z-.3,to.x+.3,to.y+.3,to.z+.3]
      assert.equal(mask.hidden(box,0,0,0),true)
      const ray=new T.Ray(from,to.clone().sub(from).normalize())
      assert.equal(lod.length,4)
      for(const level of lod){
        let hit=false
        for(let j=level.start;j<level.start+level.count;j+=3){
          a.fromArray(p,3*index[j])
          b.fromArray(p,3*index[j+1])
          c.fromArray(p,3*index[j+2])
          if(ray.intersectTriangle(a,b,c,false,v)&&from.distanceTo(v)<from.distanceTo(to)){
            hit=true
            break
          }
        }
        assert.ok(hit)
      }
    }
  }
})

test('The full wave envelope crosses both edges, including after a lens reversal',async()=>{
  const {patchList}=await import('../src/patch-list.js')
  const lens=camera(0)
  const frustum=new T.Frustum().setFromProjectionMatrix(lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse),T.WebGPUCoordinateSystem,true)
  const mask=hillsideMask()
  const records=new Uint32Array(12),draw=new Uint32Array([0,1,0,0,0])
  const patch=(x,y,z,w,h,i)=>[x,y,z,i,w,h,7,42*128+127]
  const data=new Float32Array([
    ...patch(0,0,-321,1,1.45,311),
    ...patch(0,3,-331,2,1.45,712),
    ...patch(0,0,-341,1,1.45,865),
    ...patch(0,0,-125,2,1.45,1237)
  ])
  mask.begin(lens.position,frustum.planes)
  mask.add(profile(-7,2.75),-51)
  // The first and third patches disappear behind the intervening
  // ridge. The second patch's mean water level is below it but the
  // crest can reach over it. The fourth lies on the near side.
  assert.equal(patchList(data,frustum.planes,0,records,draw,false,mask),2)
  assert.deepEqual([records[0],records[3]],[712,1237])
  assert.deepEqual([records[2],records[5],draw[0]],[0,128,1536])
  mask.begin(lens.position,frustum.planes)
  assert.equal(patchList(data,frustum.planes,0,records,draw,false,mask),4)
  assert.equal(draw[0],3072)
  lens.rotation.y=Math.PI
  lens.updateMatrixWorld()
  frustum.setFromProjectionMatrix(lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse),T.WebGPUCoordinateSystem,true)
  mask.begin(lens.position,frustum.planes)
  mask.add(profile(3,-6),232)
  assert.equal(patchList(data,frustum.planes,650,records,draw,false,mask),1)
  assert.equal(records[0],712)
})

test('A previous water hit never suppresses an adjacent unproven patch or changes another lens',()=>{
  const lens=camera(0)
  const vp=lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse)
  const {planes}=new T.Frustum().setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
  const mask=hillsideMask(),r=rng(76093)
  let cuts=0,kept=0
  for(let i=0;i<6;i++){
    mask.begin(lens.position,planes)
    if(i%3)mask.add(profile(-7,3),-51)
    for(let j=0;j<632;j++){
      const x=132*r()-66,y=5*r()-.2,z=-90-460*r(),s=.12+12*r()
      const a=mask.covered(x,y,z,s,1.45,6)
      const b=mask.hidden([x-s,y-1.45,z-6,x+s,y+1.45,z+6],0,0,0)
      if(a){assert.ok(b&&i%3!==0);cuts++}
      else kept++
    }
  }
  assert.ok(cuts>230&&kept>1300)
})
