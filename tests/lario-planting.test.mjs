import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {TILE} from '../src/route.js'
import {path} from '../src/turnoffs.js'
import {masonry,besideLane} from '../src/italy/kit.js'
import {surveyField} from '../src/italy/earthworks.js'
import {platanus,promenadeTrees,setback,gardenPlanes,planeSeed,treePier} from '../src/italy/platanus.js'
import {spray} from '../src/italy/boughs.js'
import {cipressi,cornerGarden} from '../src/italy/cipressi.js'
import {pattern as P} from '../src/italy/patterns.js'
import {lightCanopy} from '../src/italy/lamina.js'
import {vec3,float,bool,positionWorld,normalWorldGeometry} from 'three/tsl'

test('The bastion rose grows out of the soil pocket and hangs clear of the lane',()=>{
  const line=path('harbour',0),field=surveyField(line),base=cipressi(line)
  const start=Math.floor(base.s/TILE)*TILE,m=masonry({start})
  m.origin(base)
  cornerGarden(m)
  let embedded=0,flowers=0,shoots=0
  const soil=[],roots=[]
  for(const {layer,data:{p,ink}} of m.finish())for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1]-base.h,s=start-p[i+2],id=ink[i/3*4+3]
    assert.ok(field.closest(x,s).dist>4.3)
    if(layer==='canopy'){
      assert.ok(y>.4&&y<4.2)
      if(id===7)flowers++
      else shoots++
    }else{
      const X=(x-base.x)*base.nx+(s-base.s)*base.ns
      const Z=(x-base.x)*base.ns-(s-base.s)*base.nx
      if(id===P.wall)soil.push([X,y,Z])
      if(id===P.bark)roots.push([X,y,Z])
    }
  }
  const ranges=[0,1,2].map(i=>soil.map(p=>p[i]))
  const limits=ranges.map(a=>[Math.min(...a),Math.max(...a)])
  for(const root of roots)if(root.every((v,i)=>v>=limits[i][0]&&v<=limits[i][1]))embedded++
  assert.ok(embedded>=8&&roots.some(p=>p[1]>2.5))
  assert.ok(flowers>=4*20&&shoots>500)
})

test('Transmitted canopy light samples the cast shadow at the support normal',()=>{
  const material={},samples=[]
  const light={dir:vec3(1,0,0),sunColor:vec3(1),gold:float(.5),local:()=>vec3(.4),
    foliage:(p,n)=>{samples.push([p,n]);return float(.35)}}
  lightCanopy(material,light,bool(false),bool(false),float(0))
  assert.ok(material.outputNode.isNode)
  assert.equal(material.lights,false)
  assert.ok(material.setupOutgoingLight().isNode)
  assert.equal(samples.length,1)
  assert.equal(samples[0][0],positionWorld)
  assert.equal(samples[0][1],normalWorldGeometry)
})

test('Every plane beyond the taper has a stone footing spanning the grate down into the lake',()=>{
  const line=path('harbour',0),field=surveyField(line)
  let projected=0
  for(const [u,d] of gardenPlanes){
    if(u<782||d<0)continue
    const q=besideLane(line.at(u),d,.132),start=Math.floor(q.s/TILE)*TILE
    const m=masonry({start})
    m.origin(q)
    treePier(m,d,q.h)
    const {data:{p,idx}}=m.finish()[0]
    const top=[]
    let low=Infinity
    for(const k of idx){
      const i=k*3
      low=Math.min(low,p[i+1])
      assert.ok(field.closest(p[i],start-p[i+2]).dist>4.1)
      if(p[i+1]>=q.h-.006)top.push([p[i],start-p[i+2]])
    }
    assert.ok(low<4)
    const dx=top.map(([x,s])=>Math.cos(q.yaw)*(x-q.x)+Math.sin(q.yaw)*(s-q.s))
    const dz=top.map(([x,s])=>Math.sin(q.yaw)*(x-q.x)-Math.cos(q.yaw)*(s-q.s))
    assert.ok(top.length>=4)
    for(const span of [dx,dz])assert.ok(Math.min(...span)<-.905&&Math.max(...span)>.905)
    projected++
  }
  assert.ok(projected>=3)
})

test('Pollard crowns clear the surveyed lane on both sides including the extra bend trees',()=>{
  const line=path('harbour',0),field=surveyField(line)
  let projected=0
  const all=[...promenadeTrees.map(u=>[u,setback(u)]),...gardenPlanes]
  assert.ok(all.some(([u,d])=>u===764&&d<0))
  for(const [u,d] of all){
    const q=line.at(u),start=Math.floor(q.s/TILE)*TILE
    const m=masonry({start})
    platanus(m,besideLane(q,d,.132),planeSeed(u,d),d)
    for(const {data:{p}} of m.finish())for(let i=0;i<p.length;i+=3){
      const road=field.closest(p[i],start-p[i+2])
      assert.ok(Number.isFinite(road?.dist))
      if(road.dist>3.53)continue
      projected++
      assert.ok(p[i+1]-road.h>2.85,'low crown over the road at '+u)
    }
  }
  assert.ok(projected>100)
})

test('Rendered foreground atlas cells keep full gutters, green leaves and an isolated petal channel',async()=>{
  const {data,info}=await sharp('public/textures/fronde.webp').raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height,info.channels],[2048,2048,4])
  const m=masonry({start:0})
  for(let id=0;id<8;id++)spray(m,id,0,0,0,1,1,0,1,0,0xffffff)
  const {uv,ink}=m.finish().find(b=>b.layer==='canopy').data
  const cell=id=>Math.round(uv[id]*info.width/65535)
  assert.equal(ink.length,8*4*4)
  for(let i=0;i<8;i++){
    const id=ink[16*i+3],x=cell(8*i),y=cell(8*i+5)
    assert.equal(id,i)
    let leaves=0,flowers=0,edges=0
    for(let a=0;a<512;a++)for(let b=0;b<512;b++){
      const k=((y+a)*info.width+x+b)*4
      if(data[k+3]<112)continue
      if(Math.min(a,b,511-a,511-b)<=9)edges++
      if(data[k+1]>data[k])leaves++
      if(data[k]>1.35*data[k+1])flowers++
    }
    assert.equal(edges,0,'clipped foreground plate '+id)
    if(id<6)assert.ok(leaves>45000,'missing foliage on plate '+id)
    if(id===7){
      assert.ok(leaves>18000)
      assert.ok(flowers>50000)
    }
  }
})

test('Villa planting and low masonry stay behind the kerb along the entire northern bend',async()=>{
  const {palazzi}=await import('../src/italy/palazzi.js')
  const line=path('harbour',0),field=surveyField(line)
  let shoots=0,blooms=0
  for(const id of [33,34]){
    const start=id*TILE,m=masonry({start})
    palazzi(m,line,()=>({y:6.3}))
    for(const {layer,data:{p,ink}} of m.finish())for(let i=0;i<p.length;i+=3){
      const q=field.closest(p[i],start-p[i+2])
      if(!q||q.side>0||q.u<748||q.u>788||p[i+1]-q.h>2.85||p[i+1]<q.h)continue
      assert.ok(q.dist>=3.75,'encroachment at '+q.u+' m, distance '+q.dist)
      if(layer==='canopy'){
        shoots++
        if(ink[i/3*4+3]===7)blooms++
      }
    }
  }
  assert.ok(shoots>1000&&blooms>80)
})

test('Successive ironwork and stone courses meet without steps on both grades',async()=>{
  const {parapet}=await import('../src/italy/promenade.js')
  const line=path('harbour',0)
  function section(u,v){
    const start=Math.floor(line.at((u+v)/2).s/TILE)*TILE
    const m=masonry({start})
    assert.ok(parapet(m,line,u,v,4.45))
    const {p}=m.finish()[0].data
    const corners=new Set()
    for(let i=0;i<p.length;i+=3)corners.add([p[i],p[i+1],start-p[i+2]].map(c=>c.toFixed(3)).join('/'))
    return corners
  }
  for(const u of [270,303,814,890]){
    assert.ok(Math.abs(line.at(u+2.4).h-line.at(u).h)>.001)
    const first=section(u-2.4,u),second=section(u,u+2.4)
    assert.ok([...first].filter(k=>second.has(k)).length>=20)
  }
})
