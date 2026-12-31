import {larioBasin} from '../src/light.js'
import {path} from '../src/turnoffs.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PerspectiveCamera,Vector3} from 'three'
import {TILE,LENGTH,route} from '../src/route.js'
import {footing} from '../src/footing.js'
import {makeTile} from '../src/tiles.js'
import {earthworks,slip,surveyField} from '../src/italy/earthworks.js'
import {masonry} from '../src/italy/kit.js'
import {pattern} from '../src/italy/patterns.js'
import {forkPaint,portSign} from '../src/italy/turnoff.js'
import {forkGrove} from '../src/italy/fork-grove.js'
import {eastShore} from '../src/italy/borghi.js'
import {hillside} from '../src/italy/scene.js'
import {swardData,PATCHES} from '../src/sward-data.js'
import {deltaSurface,surveyBlocks} from '../src/floodplain.js'
import {Drive} from '../src/drive.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'

function build(lap=0){
  const id=30+lap*LENGTH/TILE
  const grade=earthworks(id,false)
  const tile=makeTile(id,true,undefined,false,grade)
  tile.slip=slip(grade)
  const seat=footing(tile.ground,id)
  return {grade,tile,seat}
}

test('Y markings open independently of the wide rail exclusion without moving either seal',()=>{
  for(const lap of [0,1,3]){
    const {grade,tile}=build(lap)
    const {road,slip}=tile
    const main=road.p.slice(),branch=slip.p.slice()
    const right=[]
    forkPaint(grade,tile)
    assert.deepEqual(road.p,main)
    assert.deepEqual(slip.p,branch)
    for(let i=0;i<main.length/3;i++){
      const d=tile.base-main[3*i+2]-grade.line.from
      const x=road.uv[2*i],paint=road.state[4*i+3]
      if(x<=0||d<4||d>46)assert.ok(paint===0)
      if(x===3.25&&d>=10&&d<=40){
        assert.equal(paint,-1)
        right.push(d)
      }
    }
    assert.equal(right.length,16)
    for(let i=0;i<branch.length/3;i++){
      if(slip.uv[i*2+1]>=84)continue
      const x=branch[i*3],s=tile.base-branch[i*3+2]
      assert.ok(x-route(s).x>=3.419)
      assert.equal(slip.state[i*4+3],0)
    }
  }
})

test('The actual Chase camera sees the full tourist panel and the Y above the luggage',()=>{
  const {tile,grade}=build()
  const drive=new Drive()
  drive.place('harbour',22)
  const v=drive.state
  v.origin=tile.base
  v.speed=0
  const aspect=16/9,camera=new PerspectiveCamera(45,aspect)
  const {shot}=new Director(1).frame(v,0,aspect)
  assert.ok(shot.height>2.9&&shot.height<3.6)
  frameCar(camera,v,shot)
  const m=masonry(grade)
  portSign(m,grade.line)
  const screen=[]
  for(const {data:{p,ink}} of m.finish())for(let i=0;i<p.length/3;i++){
    if(ink[i*4+3]!==pattern.portExit)continue
    screen.push(new Vector3().fromArray(p,i*3).project(camera))
  }
  assert.equal(screen.length,4)
  assert.ok(screen.every(p=>p.x>.34&&p.x<.98&&p.y>-.02&&p.y<.63&&p.z<1))
  assert.ok(Math.max(...screen.map(p=>p.x))-Math.min(...screen.map(p=>p.x))>.29)
  const s=grade.line.from+42.5
  const tip=new Vector3(route(s).x+3.421,route(s).h+.02,tile.base-s).project(camera)
  assert.ok(tip.x>-.29&&tip.x<.01&&tip.y>.15&&tip.y<.41)
})

test('The chestnut wood arches across the highway with room for two live carriageways',()=>{
  const {grade,tile,seat}=build()
  const m=masonry(grade),clumps=[],road=surveyField(grade.line)
  forkGrove(m,grade.line,seat,tile,clumps)
  let arms=0,overhang=0
  for(const {data:{p,ink},layer} of m.finish()){
    for(let j=0;j<p.length/3;j++){
      if(layer==='canopy'&&ink[j*4+3]===7)continue
      const x=p[3*j],y=p[3*j+1],s=tile.base-p[3*j+2]
      const main=route(s),side=road.closest(x,s)
      const above=Math.abs(x-main.x)<3.65
      const slip=side&&side.dist<3.65
      if(above||slip){
        if(above)assert.ok(y-main.h>3.25,'main clearance at '+s)
        if(slip)assert.ok(y-side.h>3.25,'slip clearance at '+s)
        if(layer==='canopy')overhang++
        else arms++
      }
    }
  }
  assert.ok(arms>100&&overhang>1000)
  assert.ok(clumps.length/8>2700)
})

test('Fresh blades at the sign follow the terrain and stay clear of the outside paint',()=>{
  const {grade,tile,seat}=build(1)
  const old=swardData(tile.id,tile.ground)
  const words=swardData(tile.id,tile.ground,grade.line)
  assert.deepEqual(words.subarray(0,old.length),old)
  assert.ok(words.length<=4*PATCHES&&words.length>old.length+4*1300)
  const xyz=new Float32Array(words.buffer)
  const road=surveyField(grade.line)
  let base=0
  for(let i=old.length;i<words.length;i+=4){
    const x=xyz[i],y=xyz[i+1],s=tile.base-xyz[i+2]
    const q=road.closest(x,s)
    assert.ok(q.dist>3.78)
    if(q.u>27&&q.u<30&&q.dist>6.1&&q.dist<7.9)base++
    const root=seat(s,x-route(s).x)
    assert.ok(Math.abs(root.y-y)<.015)
  }
  assert.ok(base>13)
})

test('Both clusters on the eastern shore stand on the dry, triangulated mountain survey',()=>{
  const file=readFileSync(new URL('../public/terrain/massif.bin',import.meta.url))
  const h=deltaSurface(surveyBlocks(new Uint16Array(file.buffer,file.byteOffset,file.byteLength/2),1238,1550,6794,6846))
  for(const [x,s,top,yaw,w,d] of eastShore){
    for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
      const a=(w+.78)*i/10,b=(d+.76)*j/10
      const y=h(x+Math.cos(yaw)*a+Math.sin(yaw)*b,s+Math.sin(yaw)*a-Math.cos(yaw)*b)
      assert.ok(y>4.5&&y<top+.1&&y>top-9.31,'foundation '+[x,s,y,top])
    }
  }
  for(const lap of [0,2]){
    const id=37+lap*LENGTH/TILE
    const walls=hillside(makeTile(id,true)).find(part=>part.layer==='structure').data
    let dials=0
    for(let j=0;j<walls.p.length/3;j++)if(walls.ink[j*4+3]===pattern.clock){
      assert.ok(Math.abs(walls.p[3*j]-1355)<4&&walls.p[3*j+1]>23)
      dials++
    }
    assert.equal(dials,16)
  }
})

test('The wooded basin is fully in view before either camera reaches the sign',()=>{
  const line=path('harbour',0)
  for(const u of [22,475,758])assert.equal(larioBasin(line.at(u).s),1)
  for(const s of [0,3200,5400,6560,13360,26640])assert.equal(larioBasin(s),0)
  for(let s=5399;s<6562;s++){
    const a=larioBasin(s),b=larioBasin(s+1)
    assert.ok(a>=0&&a<=1&&Math.abs(b-a)<.023)
    if(s<=5470)assert.ok(b>=a)
    if(s>=6390)assert.ok(b<=a)
  }
})

test('The approach edge flares continuously into the slip, then resets inside the shared surface',()=>{
  for(const lap of [0,1]){
    const {grade,tile}=build(lap)
    const {p,state,uv}=tile.road
    const old=state.slice()
    forkPaint(grade,tile)
    const opening=[],closing=[]
    for(let i=0;i<p.length/3;i++){
      const d=tile.base-p[3*i+2]-grade.line.from
      const off=uv[2*i],w=-state[4*i+1],alpha=1+state[4*i+3]
      if(off<=0||d<0||d>46)assert.equal(state[4*i+1],old[4*i+1])
      if(off!==3.25)continue
      if(d>=0&&d<=8){
        if(opening.length)assert.ok(w>opening.at(-1)&&w-opening.at(-1)<.12)
        opening.push(w)
      }
      if(d>=12&&d<=34){assert.ok(Math.abs(w)<1e-6);assert.equal(alpha,0)}
      if(d>=42&&d<=46)closing.push(w)
    }
    assert.equal(opening.length,5)
    assert.ok(opening[4]>.23&&opening[4]<.28)
    assert.equal(closing.length,3)
    assert.ok(closing[0]>closing[1]&&closing[1]>closing[2]&&Math.abs(closing[2])<1e-5)
  }
})

test('Both sign sockets sit on the sampled bank on every lap',()=>{
  for(const lap of [-1,0,2]){
    const {grade,tile,seat}=build(lap)
    const m=masonry(grade)
    let bases=0
    const frustum=m.frustum
    m.frustum=(x,y,z,rx,rz,h,...tail)=>{
      if(rx>.05){
        const [X,Y,Z]=m.coords(x,y,z),s=m.start-Z
        const plane=seat(s,X-route(s).x).y
        assert.ok(Y<plane-.074&&Y+h>plane+.047&&Y+h<plane+.078)
        bases++
      }
      return frustum(x,y,z,rx,rz,h,...tail)
    }
    portSign(m,grade.line,seat)
    assert.equal(bases,2)
  }
})
