import test from 'node:test'
import assert from 'node:assert/strict'
import {TILE,LENGTH,snowCover} from '../src/route.js'
import {path,layby} from '../src/turnoffs.js'
import {makeTile} from '../src/tiles.js'
import {earthworks,slip} from '../src/italy/earthworks.js'
import {masonry} from '../src/italy/kit.js'
import {pattern} from '../src/italy/patterns.js'
import {guideRows,windrows} from '../src/italy/windrows.js'

for(const lap of [0,1,2])test('guides follow the surveyed bends and snow on lap '+lap,()=>{
  const pass=path('pass',lap*LENGTH)
  const rows=guideRows(pass,true)
  assert.equal(guideRows(path('harbour',0),false).size,0)
  assert.equal(guideRows({...pass,at:u=>({...pass.at(u),d:0})},true).size,0)
  // The connecting bends change between laps. Rebase this exact survey
  // by one lap to check that absolute station doesn't affect the layout.
  const rebased={...pass,at:u=>{
    const p=pass.at(u)
    return {...p,s:p.s+LENGTH}
  }}
  assert.deepEqual(guideRows(rebased,true),rows)
  assert.deepEqual([...guideRows(pass,false)],[...rows].map(i=>4*i))
  assert.ok(rows.size>50)
  const stations=Array.from(rows,i=>i*1.98)
  assert.ok(stations[0]<110&&pass.length-stations.at(-1)<110)
  let tight=0,open=0
  for(const [i,u] of stations.entries()){
    assert.ok(snowCover(pass.at(u).d)>.5)
    if(!i)continue
    const gap=u-stations[i-1]
    assert.ok(gap>=25&&gap<=50)
    const k=Math.abs(pass.at((stations[i-1]+u)/2).k)
    if(k>.011&&gap<36)tight++
    if(k<.001&&gap>40)open++
  }
  assert.ok(tight&&open)
})

// Highest intersection with the actual indexed snowbank or shoulder,
// including any broken lip hanging over the bottom of the plough cut.
function surface(meshes,x,z){
  let top=-Infinity
  for(const {p,idx,ink} of meshes)for(let i=0;i<idx.length;i+=3){
    if(ink&&ink[4*idx[i]+3]===pattern.plain)continue
    const a=3*idx[i],b=3*idx[i+1],c=3*idx[i+2]
    if(x<Math.min(p[a],p[b],p[c])||x>Math.max(p[a],p[b],p[c]))continue
    const dx=x-p[a],dz=z-p[a+2],ux=p[b]-p[a],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vz=p[c+2]-p[a+2]
    const det=ux*vz-uz*vx
    if(!det)continue
    const u=(dx*vz-dz*vx)/det,v=(dz*ux-dx*uz)/det
    if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001)top=Math.max(top,p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]))
  }
  return top
}

for(const compact of [false,true])test('paired guides clear paint and steel, with buried feet on '+(compact?'compact':'desktop'),()=>{
  const pass=path('pass',0),seen=[[],[]]
  for(let id=Math.floor(pass.from/TILE);id<=Math.floor(pass.to/TILE);id++){
    const g=earthworks(id,compact),tile=makeTile(id,true,undefined,compact,g)
    const m=masonry(g,compact),poles=[]
    let road
    // Sample the untransformed shanks while still building the real mesh.
    windrows({...m,origin(p){road=p;m.origin(p)},rings(rows,cols,slot,scale,sample){
      if(slot===pattern.plain){
        const [a,y,z]=sample(0,0),[b]=sample(0,Math.PI)
        assert.ok(Math.abs(a-b-.03)<1e-6)
        const x=(a+b)/2,side=Math.sign(x),bay=side>0?layby(road.u):0
        const [px,py,pz]=sample(1,0)
        const gap=Math.abs(x)-bay-(3.281+.067)
        assert.ok(gap>=.3&&gap<=.6)
        assert.ok(Math.hypot(px-x,pz-z)<.09)
        if(pass.rails.some(([from,to,s])=>s===side&&road.u>=from&&road.u<=to)){
          assert.ok(Math.max(Math.abs(x),Math.abs(px))+.017<4.058)
        }
        seen[side>0?1:0].push(road.u)
        poles.push({road,x,y,z,px,py,pz})
      }
      m.rings(rows,cols,slot,scale,sample)
    }},g.line,tile)
    const meshes=[...m.finish().map(q=>q.data),slip(g)].filter(Boolean)
    for(const {road,x,y,z,px,py,pz} of poles){
      m.origin(road)
      let h=.28
      for(let i=0;i<3;i++){
        const t=h/(py-y)
        const [a,b,c]=m.coords(x+(px-x)*t,y+h,z+(pz-z)*t)
        h+=surface(meshes,a,c)-b
      }
      assert.ok(h>.2&&py-y-h>=1.8&&py-y-h<=2,'exposure at '+road.u)
    }
  }
  const expected=Array.from(guideRows(pass,true),i=>i*1.98)
  for(const side of seen)assert.deepEqual(side.sort((a,b)=>a-b),expected)
})
