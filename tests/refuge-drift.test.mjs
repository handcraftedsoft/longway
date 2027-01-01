import test from 'node:test'
import assert from 'node:assert/strict'
import {earthworks,surveyField,snowCut,snowSpur} from '../src/italy/earthworks.js'
import {makeTile} from '../src/tiles.js'
import {rng} from '../src/math.js'
import {path} from '../src/turnoffs.js'
import {besideLane,masonry} from '../src/italy/kit.js'
import {forecourtGuests} from '../src/italy/forecourt.js'
import {terraceGuests} from '../src/italy/skiers.js'
import {roof} from '../src/italy/snow-roof.js'
import {pattern as P} from '../src/italy/patterns.js'

test('The snow profile has matching tangents where the drift meets native rock on either side of a road cut',()=>{
  assert.equal(snowCut(91,0),0)
  for(const height of [.01,.2,1.8,3,8,90]){
    const span=Math.min(.96*height,1.55)
    for(const sign of [-1,1]){
      assert.equal(snowCut(sign*(height+2*span),height),sign*height)
      for(const join of [height-span,height,height+span]){
        const d=sign*join,h=span*1e-5
        const y=snowCut(d,height)
        assert.ok(Math.abs(y)<=height)
        assert.ok(Math.abs(y+snowCut(-d,height))<1e-8)
        const left=(y-snowCut(d-h,height))/h,right=(snowCut(d+h,height)-y)/h
        assert.ok(Math.abs(left-right)<.0001,'slope break at '+[d,height])
      }
    }
  }
})

test('The upper pass shoulder resolves the sloping lip without a longitudinal crease in the actual terrain',()=>{
  const grade=earthworks(76),field=surveyField(grade.line)
  const tile=makeTile(76,true,undefined,false,grade)
  const {p}=tile.ground
  let n=1
  while(p[3*n+2]===p[2])n++
  const rows=p.length/3/n
  const angles=[]
  assert.ok(p.length/3<65536&&rows>180)
  for(let row=0;row<rows;row++){
    const s=tile.base-p[3*row*n+2]
    if(s<13707.69||s>13755.69)continue
    for(let j=1;j<n-1;j++){
      const i=(row*n+j)*3
      const root=field.closest(p[i],s)
      if(!root||root.u<1100||root.side<0||root.dist<5.2||root.dist>12)continue
      const angle=(a,b)=>Math.atan2(p[b+1]-p[a+1],p[b]-p[a])
      angles.push(Math.abs(angle(i-3,i)-angle(i,i+3))*180/Math.PI)
      assert.ok(p[i+3]-p[i]<1.10)
    }
  }
  angles.sort((a,b)=>a-b)
  assert.ok(angles.length>250)
  assert.ok(angles[Math.floor(angles.length*.90)]<20)
})

test('The pedestrian groups in the snow and on the upper deck occupy separate ground',()=>{
  const line=path('pass',0),deck=besideLane(line.at(1371),22.11,-.199,-.133)
  const people=[]
  for(const [u,d] of forecourtGuests){
    const p=besideLane(line.at(u),d)
    const a=p.x-deck.x,b=p.s-deck.s
    const x=a*deck.nx+b*deck.ns,z=a*deck.ns-b*deck.nx
    const dx=Math.max(0,Math.abs(Math.abs(x)-5.393)-3.305)
    const dz=Math.max(0,Math.abs(z-13.052)-3.484)
    assert.ok(Math.hypot(dx,dz)>.42,'standing in the raised deck '+[u,d])
    people.push([x,z])
  }
  assert.equal(people.length+terraceGuests.length,18)
  assert.ok(terraceGuests.filter(([x,z])=>x< -6.5&&z>14.6).length>=3)
  for(const [x,z] of people)for(const [a,b] of terraceGuests)assert.ok(Math.hypot(x-a,z-b)>.71)
})

test('The forward flue clears the snowy ridge and its pots share the masonry cap',()=>{
  const m=masonry({start:0})
  const pots=[],caps=[],lathe=m.lathe,box=m.box
  m.origin({x:0,s:0,h:0,yaw:0})
  m.lathe=(x,y,z,profile,...rest)=>{
    if(profile[0][0]===.179)pots.push({x,y,z})
    lathe(x,y,z,profile,...rest)
  }
  m.box=(x,y,z,w,h,d,c,slot,...rest)=>{
    if(slot===P.firn&&w>1&&h===.163)caps.push({x,z,top:y+h/2})
    box(x,y,z,w,h,d,c,slot,...rest)
  }
  roof(m,15.42,19.34,6.51,3.57,rng(2494))
  assert.equal(caps.length,2)
  assert.equal(pots.length,4)
  assert.ok(caps.some(p=>p.z>7&&p.x<0&&p.top>11))
  for(const cap of caps){
    const pair=pots.filter(p=>p.z===cap.z)
    assert.equal(pair.length,2)
    assert.ok(Math.abs((pair[0].x+pair[1].x)/2-cap.x)<.001)
    for(const p of pair)assert.ok(p.y<=cap.top&&p.y>cap.top-.03)
  }
})


test('The upper shoulder keeps its guardrail, crests in the snow, and returns to the surveyed saddle',()=>{
  const pad=232.41
  for(let u=1170;u<1320;u+=.25){
    for(const d of [0,4.2,6.34,8.69,41.2,47]){
      const y=pad-Math.max(0,d-6)
      assert.equal(snowSpur(y,pad,u,d),y)
    }
    if(u<1177||u>=1317)assert.equal(snowSpur(pad-13,pad,u,23),pad-13)
    if(u>=1228&&u<=1264){
      const top=snowSpur(pad-13,pad,u,22)
      assert.ok(top>pad+1.75&&top<pad+6)
    }
  }
})

test('Extra snowbank columns end on the adjacent road tile at both ends of the switchback',()=>{
  function edge(id,last){
    const {ground:{p,uv}}=makeTile(id,true,undefined,false,earthworks(id))
    const z=last?p.at(-1):p[2],row=[]
    for(let i=0;i<p.length/3;i++){
      if(p[i*3+2]===z)row.push([uv[2*i],p[3*i],p[3*i+1]])
    }
    return row
  }
  for(const [fine,coarse] of [[edge(75,false),edge(74,true)],[edge(77,true),edge(78,false)]]){
    assert.ok(fine.length>coarse.length&&coarse.length>300)
    let j=1,inside=0
    for(const [u,x,y] of fine){
      while(j<coarse.length-1&&coarse[j][0]<u)j++
      const [v,a,b]=coarse[j-1],[w,c,d]=coarse[j],f=(u-v)/(w-v)
      assert.ok(f>=0&&f<=1)
      if(f>0&&f<1)inside++
      assert.ok(Math.abs(x-a-(c-a)*f)<.0005&&Math.abs(y-b-(d-b)*f)<.0001,'misaligned edge at '+u)
    }
    assert.equal(coarse.length+inside,fine.length)
  }
})

test('Both shadow cascades follow every survey row over the cornice without changing other tile layouts',async()=>{
  const {levels}=await import('../src/relief.js')
  for(const id of [76,77]){
    const {ground}=makeTile(id,true,undefined,false,earthworks(id))
    const {p,uv,snowRows}=ground
    assert.ok(snowRows instanceof Uint16Array)
    const layout=levels(ground),common=levels({...ground,snowRows:undefined})
    assert.notEqual(layout,common)
    assert.equal(layout,levels(ground))
    assert.equal(common.lod[3].count,layout.lod[3].count)
    const cols=layout.lod[0].perRow/6+1
    for(const level of layout.lod.slice(1,3)){
      const seen=new Set(layout.index.subarray(level.start,level.start+level.count))
      let n=0
      for(let r=snowRows[0];r<=snowRows[1];r++)for(let j=0;j<cols;j++){
        const k=r*cols+j
        if(uv[2*k]<160||uv[2*k]>215)continue
        assert.ok(seen.has(k)&&Number.isFinite(p[3*k+1]),'missing snow vertex '+[id,r,j])
        n++
      }
      assert.ok(n>100)
    }
  }
})
