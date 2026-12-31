// The tyre sees the triangles after grading, bedrock displacement and
// stitching. The original survey offset is no longer a world X here.
import {TILE,LENGTH,route,section} from './route.js'
import {BLOCK,U,V,UNITS} from './mountain-grid.js'
import {outerGround,rim,overlap} from './hinterland.js'
import {mod,mix,clamp} from './math.js'

const {floor,max,min,abs}=Math

// Retain just the position buffer with its resident tile. The renderer
// can still release all its attribute references after the upload.
export function groundMesh(id,{p}){
  let cols=1
  while(cols<p.length/3&&p[3*cols+2]===p[2])cols++
  const rows=p.length/(3*cols)-1
  if(!Number.isInteger(rows)||!rows)throw new Error('Expected a grid of ground sections')
  return function height(x,s,ceiling=Infinity){
    const row=clamp(s/TILE-id)*rows,k=min(floor(row),rows-1)
    const stride=3*cols,end=(k+1)*stride-3
    let a=k*stride,c=a+stride
    const t=clamp((s-id*TILE+p[a+2]-p[2])/(p[a+2]-p[c+2]))
    let left=mix(p[a],p[c],t),hit=-Infinity
    // A transverse cut through ABC then BDC. Folded cliff shelves can
    // have multiple hits. Ignore inverted faces and unreachable roofs.
    for(;a<end;a+=3,c+=3){
      const b=a+3,d=c+3
      const right=mix(p[b],p[d],t)
      if(x>=min(left,right,p[b],p[c])&&x<=max(left,right,p[b],p[c])){
        const split=mix(p[b],p[c],t)
        const y=mix(p[b+1],p[c+1],t)
        if(x>=left&&x<=split&&split>left){
          const h=mix(mix(p[a+1],p[c+1],t),y,(x-left)/(split-left))
          if(h<=ceiling)hit=max(hit,h)
        }
        if(x>=split&&x<=right&&right>split){
          const h=mix(y,mix(p[b+1],p[d+1],t),(x-split)/(right-split))
          if(h<=ceiling)hit=max(hit,h)
        }
      }
      left=right
    }
    return hit
  }
}

// Packed elevation blocks wrap at station -8100 m. Boundary stitching
// folds odd vertices onto their neighbours. In that single row, test the
// neighbouring triangles too. Use exactly the renderer's grid pitch.
const DX=21600/(3072*UNITS),DS=LENGTH/(6144*UNITS)
const bands=3072*UNITS/U
export function mountainFloor(data,pitch=1){
  let base
  function index(){
    base=new Int32Array(bands*(6144*UNITS/V)).fill(-1)
    for(let i=0;i<data.length;i+=BLOCK){
      const x=data[i]/U,z=data[i+1]/V,n=data[i+2]
      for(let k=0;k<n;k++)base.fill(i,x+(z+k)*bands,x+(z+k)*bands+n)
    }
  }
  return function sample(x,s){
    if(!base)index()
    if(abs(x)>rim)return outerGround(x,s)
    const east=min((x+10800)/DX,3072*UNITS-1e-7),south=mod(s+8100,LENGTH)/DS
    const i=base[floor(east/U)+bands*floor(south/V)]
    if(i<0)return -Infinity
    const step=data[i+2]*pitch
    const u=(east-data[i])/step,v=(south-data[i+1])/step
    const a=floor(u),b=floor(v),join=data[i+3],w=U/pitch,h=V/pitch
    const at=(x,z)=>data[i+4+pitch*(x+z*(U+1))]
    const stitched=(!a&&join&4)||(a===w-1&&join&8)||(!b&&join&1)||(b===h-1&&join&2)
    if(stitched){
      function vertex(x,z){
        if((!z&&join&1)||(z===h&&join&2))x&=~1
        if((!x&&join&4)||(x===w&&join&8))z&=~1
        return {x,z,y:at(x,z)}
      }
      function test(A,B,C){
        const dx=B.x-A.x,dz=B.z-A.z,ex=C.x-A.x,ez=C.z-A.z
        const det=dx*ez-dz*ex
        if(det<=0)return
        const r=((u-A.x)*ez-(v-A.z)*ex)/det,t=(dx*(v-A.z)-dz*(u-A.x))/det
        if(r>=-1e-7&&t>=-1e-7&&r+t<=1.0000001)return A.y+r*(B.y-A.y)+t*(C.y-A.y)
      }
      for(let z=max(0,b-1);z<=min(b+1,h-1);z++)for(let x=max(0,a-1);x<=min(a+1,w-1);x++){
        const A=vertex(x,z),B=vertex(x+1,z),C=vertex(x,z+1),D=vertex(x+1,z+1)
        const value=test(A,B,C)??test(B,D,C)
        if(value!==undefined)return value/16-128
      }
    }
    const A=at(a,b),B=at(a+1,b),C=at(a,b+1),D=at(a+1,b+1),t=u-a,r=v-b
    // Match ridgeLines for this one cell. A drive onto the shoulder
    // need not rescan all the mountains for their preferred diagonals.
    const slash=pitch===1&&!stitched&&abs(A-D)<abs(B-C)
    const value=slash?(t>r?A+(B-A)*t+(D-B)*r:A+(C-A)*r+(D-C)*t):
      (t+r<1?A+(B-A)*t+(C-A)*r:D+(C-D)*(1-t)+(B-D)*(1-r))
    return value/16-128
  }
}

// Used on both rendering paths. Leave the atlas index cold for drives
// confined to the road. There is no dependence on camera visibility.
export function terrainContact(tiles,heights,pitch){
  const mountains=mountainFloor(heights,pitch)
  function sample(x,s,ceiling=Infinity){
    const field=tiles.get(floor(s/TILE))?.field
    const local=field?.(x,s,ceiling)??-Infinity
    // Distinguish leaving the detailed mesh from driving into its
    // vertical face. A coarse valley floor can lie far below the latter.
    if(local===-Infinity&&field&&Number.isFinite(ceiling)&&field(x,s)>ceiling)return -Infinity
    const far=mountains(x,s)
    const join=abs(x)>=overlap&&abs(x)<=rim?outerGround(x,s):-Infinity
    const y=max(local,far<=ceiling?far:-Infinity,join<=ceiling?join:-Infinity)
    if(Number.isFinite(y))return y
    if(Number.isFinite(ceiling))return -Infinity
    const row=route(s)
    return section(row,x-row.x).y
  }
  sample.obstacles=(body,hit)=>{
    // At a seam a tree, or the car itself, can straddle both tiles.
    for(let i=floor((body.s-16)/TILE);i<=floor((body.s+16)/TILE);i++)tiles.get(i)?.obstacles?.(body,hit)
  }
  sample.compact=pitch>1
  return sample
}
