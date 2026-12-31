// From repo root, run node tools/plane-curves.mjs.
// Offline-only. No runtime GLB, KTX2, meshopt decoder, material or draw.
import {writeFile} from 'node:fs/promises'
import {plantBytes} from './canopy-masters.mjs'
import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'

const uri='https://tevy.dev/models/plane-tree/v1/lod0.glb'
const bytes=await plantBytes('plane')
await MeshoptDecoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
const doc=await io.readBinary(bytes)
const xyz=p=>p.map(n=>n.toFixed(4)).join(',')
const distance=(p,q)=>Math.hypot(...p.map((v,i)=>v-q[i]))
const mean=arr=>arr.reduce((a,b)=>a+b,0)/arr.length
function groupBy(arr,key){
  const groups=new Map()
  for(const x of arr){
    const k=key(x)
    if(!groups.has(k))groups.set(k,[])
    groups.get(k).push(x)
  }
  return [...groups.values()]
}

// Meshopt stores a new vertex at every UV wrap. Weld position only,
// keeping the original UV and wind data for reconstructing each ring.
function parts(name){
  const node=doc.getRoot().listNodes().find(n=>n.getName()===name)
  const prim=node.getMesh().listPrimitives()[0]
  const pos=prim.getAttribute('POSITION'),wind=prim.getAttribute('_WIND'),uv=prim.getAttribute('TEXCOORD_0')
  const M=node.getWorldMatrix()
  const v=Array.from({length:pos.getCount()},(_,i)=>{
    const [x,y,z]=pos.getElement(i,[])
    const p=[0,1,2].map(j=>x*M[j]+y*M[4+j]+z*M[8+j]+M[12+j])
    return {i,p,wind:wind.getElement(i,[])[0],v:uv.getElement(i,[])[1]}
  })
  const parent=v.map(a=>a.i)
  function find(i){
    while(parent[i]!==i){
      parent[i]=parent[parent[i]]
      i=parent[i]
    }
    return i
  }
  const link=(a,b)=>{parent[find(a)]=find(b)}
  const seen=new Map()
  for(const {i,p} of v){
    const key=xyz(p)
    if(seen.has(key))link(seen.get(key),i)
    else seen.set(key,i)
  }
  const idx=prim.getIndices().getArray()
  for(let i=0;i<idx.length;i+=3){
    link(idx[i],idx[i+1])
    link(idx[i],idx[i+2])
  }
  return groupBy(v,a=>find(a.i))
}

// Primary leaders have eight sides. A monotonic wind weight encodes
// station along their length, even where a leader curls down. The four
// short root flares have no wind and a single strip in V.
function rings(vertices,key,sides){
  return groupBy(vertices,key).sort((a,b)=>key(a[0])-key(b[0])).map(ring=>{
    const pts=[...new Map(ring.map(({p})=>[xyz(p),p])).values()]
    assert.equal(pts.length,sides)
    const centre=[0,1,2].map(i=>mean(pts.map(p=>p[i])))
    const radius=mean(pts.map(p=>distance(p,centre)))
    return [...centre,radius]
  })
}

// Sample by arc length. Store unit forward travel, fraction of total
// rise, lateral bow in lengths, and radius relative to the first ring.
function normalise(curve){
  const [x,y,z,r]=curve[0],[u,v,w]=curve.at(-1)
  const run=Math.hypot(u-x,w-z),rise=v-y
  const c=(u-x)/run,s=(w-z)/run
  const stations=[0]
  for(let j=1;j<curve.length;j++){
    const a=curve[j].slice(0,3),b=curve[j-1].slice(0,3)
    stations.push(stations.at(-1)+distance(a,b))
  }
  return Array.from({length:7},(_,j)=>{
    const d=j===6?stations.at(-1):j*stations.at(-1)/6
    const i=stations.findIndex((k,i)=>i>0&&k>=d)
    assert.ok(i>0)
    const t=(d-stations[i-1])/(stations[i]-stations[i-1])
    const [X,Y,Z,R]=curve[i-1].map((p,h)=>p+t*(curve[i][h]-p))
    return [((X-x)*c+(Z-z)*s)/run,(Y-y)/rise,
      ((Z-z)*c-(X-x)*s)/(run<2?rise:run),R/r].map(v=>+v.toFixed(3))
  })
}
const leaders=parts('branches').filter(g=>g.length>=144)
  .map(g=>rings(g,v=>+v.wind.toFixed(7),8)).sort((a,b)=>a[0][1]-b[0][1])
const roots=parts('trunk').filter(g=>g.length===63).map(g=>rings(g,v=>-v.v,6))
assert.equal(leaders.length,17)
assert.equal(leaders.flat().length,296)
assert.equal(roots.length,4)
assert.equal(roots.flat().length,36)
const literal=(name,arrays)=>'export const '+name+'=[\n  '+arrays.map(a=>JSON.stringify(a)).join(',\n  ')+'\n]\n'
const output='// Derived offline from Tevy Plane Tree v1 (CC0 1.0).\n// '+uri+'\n'
  +'// [forward, rise, bow, radius] relative to the arm. Roots use local [x,y,z,r] in metres.\n'
  +literal('leaders',leaders.map(normalise))+literal('roots',roots.map(g=>g.map(p=>p.map(x=>+x.toFixed(5)))))
await writeFile(new URL('../src/italy/plane-curves.js',import.meta.url),output)
console.log('Extracted',leaders.length,'leaders,',roots.length,'roots,',output.length,'bytes of JS')
