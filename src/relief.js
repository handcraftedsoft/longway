import {stripRange} from './strip-range.js'
import {crossingProfile,hillsideMask} from './hillside-mask.js'
// All ground strips use one of three regular grids. Preserve exact tile
// perimeter vertices at every resolution. On the first and final rows a
// fan stitches the dense edge to the decimated interior.
import * as T from 'three/webgpu'
import {TILE} from './route.js'
import {compactGraphics} from './picture.js'
import {primeGeometry} from './gpu.js'
const layouts=new Map()

export function setBounds(geo,values){
  if(!values)return
  const box=new T.Box3(new T.Vector3().fromArray(values),new T.Vector3().fromArray(values,3))
  geo.boundingBox=box
  geo.boundingSphere=new T.Sphere(box.getCenter(new T.Vector3()),values[6])
}

export function levels({p,idx,uv,snowRows}){
  const key=snowRows?p.length+':'+snowRows.join(','):p.length
  if(layouts.has(key))return layouts.get(key)
  let cols=1
  while(uv[2*cols+1]===uv[1])cols++
  const last=p.length/(3*cols)-1
  const lod=[{start:0,count:idx.length,rows:last,perRow:(cols-1)*6}]
  const extra=[]
  for(const [pitch,across] of [[1.85,.582],[4.32,1.19],[8.25,2.39]]){
    const step=Math.max(1,Math.round(pitch*last/TILE))
    const start=extra.length
    const xs=[0]
    for(let j=1;j<cols-1;j++){
      const at=uv[2*j],dist=at-uv[2*xs[xs.length-1]]
      if(Math.abs(at)<6||dist>=across||Math.abs(at)>33&&dist>=across*.67)xs.push(j)
    }
    xs.push(cols-1)
    const sections=[]
    // Keep adjacent columns together when they occupy the same
    // worker box. Wide cells spanning a box boundary stand alone.
    // Reorder complete columns only. All diagonals remain unchanged.
    for(let left=0,right=0;left<xs.length-1;left=right){
      const begin=idx.length+extra.length
      const edge=(Math.floor(xs[left]/8)+1)*8
      right=left+1
      while(right+1<xs.length&&xs[right+1]<=edge)right++
      // The 49 m and 325 m shadow passes share these indices with
      // terrain LODs. A long chord can cast a false triangular shadow
      // on the rounded snowbank even when all vertices are correct.
      for(let row=0,next;row<last;row=next){
        const survey=snowRows&&pitch<=4.32&&row+step>snowRows[0]&&row<snowRows[1]
        next=Math.min(last,row+(survey?1:step))
        for(let col=left+1;col<=right;col++){
          const x=xs[col-1],y=xs[col]
          const a=row*cols+x,b=row*cols+y,c=next*cols+x,d=next*cols+y
          if(row===0){
            for(let j=a;j<b;j++)extra.push(j,j+1,c)
          }else extra.push(a,b,c)
          if(next===last){
            for(let j=c;j<d;j++)extra.push(b,j+1,j)
          }else extra.push(b,d,c)
        }
      }
      sections.push([xs[left],xs[right],begin,idx.length+extra.length])
    }
    lod.push({start:idx.length+start,count:extra.length-start,sections})
  }
  const index=new Uint16Array(idx.length+extra.length)
  index.set(idx)
  index.set(extra,idx.length)
  const layout={lod,index,across:Math.ceil((cols-1)/8)}
  layouts.set(key,layout)
  return layout
}

// Coarse strips run across nearly four kilometres of hillside. A
// compact range of columns can cover a narrow reflection or the sun.
// Reuse the 8×16 grid boxes computed on the worker, including both
// edges of the variable-width fans at tile boundaries.
export function terrainBands(layout,cells){
  const {lod,across}=layout
  if(!cells)return lod
  const span=8*across
  const columns=new Float32Array(span)
  for(let j=0;j<span;j+=8){
    for(let k=0;k<3;k++){
      let lo=Infinity,hi=-Infinity
      for(let i=j;i<cells.length;i+=span){
        lo=Math.min(lo,cells[i+k]-cells[i+4+k])
        hi=Math.max(hi,cells[i+k]+cells[i+4+k])
      }
      columns[j+k]=lo
      columns[j+k+3]=hi
    }
  }
  return lod.map(level=>{
    if(!level.sections)return level
    const {start,count,sections}=level
    const strips=new Float32Array(sections.length*8)
    for(let i=0;i<sections.length;i++){
      const [x,y,begin,end]=sections[i]
      const first=Math.floor(x/8)*8,last=Math.ceil(y/8)*8
      for(let k=0;k<3;k++){
        let min=Infinity,max=-Infinity
        for(let j=first;j<last;j+=8){
          min=Math.min(min,columns[j+k])
          max=Math.max(max,columns[j+3+k])
        }
        strips[i*8+k]=min
        strips[i*8+k+3]=max
      }
      strips[i*8+6]=begin
      strips[i*8+7]=end
    }
    return {start,count,strips}
  })
}

export function terrainLayer(mesh,buf){
  const layout=levels(buf)
  const {index}=layout
  const geo=mesh.geometry
  // A tile owns its culled GPU output, but all tiles of this shape
  // start from exactly the same read-only CPU topology. Retain all LODs
  // so distant shadow cascades can draw coarser terrain indices directly.
  layout.shadow??=index
  geo.userData.shadowIndices=layout.shadow
  geo.userData.cells=buf.cells
  if(!compactGraphics)geo.userData.profile=crossingProfile(buf.p,layout.lod[0].perRow/6+1)
  geo.setIndex(new T.StorageBufferAttribute(index,1))
  mesh.name='Valley floor'
  geo.userData.lod=terrainBands(layout,buf.cells)
  if(!geo.boundingBox)geo.computeBoundingBox()
  return mesh
}

// At cruise the leading strip spends about nine seconds outside the
// draw range. Upload one attribute per exposure during that interval.
// A seek or a late worker reply can still use the usual first draw path.
export function stageTerrain(renderer,grids){
  function* upload({ground,road,slip,district}){
    yield* primeGeometry(renderer,ground.geometry,false)
    grids.prepare(ground)
    yield
    yield* primeGeometry(renderer,road.geometry)
    if(slip)yield* primeGeometry(renderer,slip.geometry)
    for(const mesh of district??[])yield* primeGeometry(renderer,mesh.geometry)
  }
  let current,steps
  return (next,complete=false)=>{
    if(next!==current){
      current=next
      steps=next?upload(next):null
    }
    while(steps){
      if(steps.next().done)steps=null
      if(!complete)break
    }
  }
}

export function groundView(corridor){
  const hills=hillsideMask()
  const vp=new T.Matrix4(),frustum=new T.Frustum(),eye=new T.Vector3(),box=new T.Box3()
  return function clip(camera,target,grids,work){
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
    camera.getWorldPosition(eye)
    const secondary=target?.isCubeRenderTarget||target?.isPlanar
    const mask=!compactGraphics&&!secondary&&camera.isPerspectiveCamera?hills:null
    mask?.begin(eye,frustum.planes)
    for(const {ground,group} of corridor.values()){
      if(!group.visible)continue
      const geo=ground.geometry
      box.copy(geo.boundingBox).translate(group.position)
      ground.visible=frustum.intersectsBox(box)
      if(!ground.visible)continue
      const distance=Math.abs(group.position.z-TILE*.5-eye.z)-TILE*.5
      const tier=secondary?(distance<14?1:distance<168?2:3):(distance<530-115*work?0:distance<906-125*work?1:distance<1410-137*work?2:3)
      ground.userData.fine=tier===0
      grids.submit(ground,group.position.z,tier)
      const profile=geo.userData.profile
      if(mask&&profile&&distance>0&&ground.layers.test(camera.layers)&&
        ground.material.side===T.DoubleSide&&!ground.material.transparent&&ground.material.depthWrite&&
        ground.material.visible)mask.add(profile,group.position.z)
    }
    for(const {group,district} of corridor.values()){
      if(!group.visible)continue
      if(district)for(const mesh of district){
        const {geometry,position}=mesh
        const strips=geometry.userData.strips
        if(mesh.visible&&strips){
          const range=stripRange(strips,frustum,position.y,group.position.z,geometry.drawRange,mask)
          // These meshes all use the world layer. Exclude empty ranges
          // from this lens only. The next lens recomputes the mask and
          // the raw shadow pass still sees the original visibility.
          if(range.count)mesh.layers.set(0)
          else mesh.layers.disableAll()
        }
      }
    }
    return mask
  }
}

// The raw CSM path shares the full ground index buffer with the primary
// lens. Consecutive rows are longitudinal, so clipping against the light
// volume retains every potentially contributing triangle, including at
// either end of the tile. No decimation is needed for the close shadow.
export function lightRange(fine,highZ,bounds){
  const scale=fine.rows/TILE
  const first=Math.max(0,Math.floor((highZ-bounds.max.z)*scale)-1)
  const last=Math.min(fine.rows,Math.ceil((highZ-bounds.min.z)*scale)+1)
  return {start:first*fine.perRow,count:Math.max(0,last-first)*fine.perRow}
}
