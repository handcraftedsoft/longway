import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {makeTile} from '../src/tiles.js'
import {route,section,TILE,cataracts,LENGTH} from '../src/route.js'
import {path,turns} from '../src/turnoffs.js'
import {BLOCK,sightlines} from '../src/mountain-grid.js'
import {footing} from '../src/footing.js'
import {levels} from '../src/relief.js'
import {masonry} from '../src/italy/kit.js'
import {gardens} from '../src/italy/gardens.js'
import {earthworks,hillside,scene} from '../src/italy/scene.js'
import {surveyField,slip} from '../src/italy/earthworks.js'
import {edgeWood,woodlandSurvey} from '../src/italy/woodland.js'
import {cipressi,residence,orchard,terraceTop} from '../src/italy/cipressi.js'
import {ridge,spit,ridgeWood} from '../src/italy/borghi.js'
import {pattern} from '../src/italy/patterns.js'
import {negative} from '../src/develop.js'

const line=path('harbour',0)
test('The pier returns to ordinary aggregate before the centre dashes reappear',()=>{
  const sections=new Set()
  for(let i=Math.floor(line.from/TILE);i<=Math.floor(line.to/TILE);i++){
    const lanes=slip({start:i*TILE,line})
    if(!lanes)continue
    for(let j=0;j<lanes.p.length/3;j++){
      const u=lanes.uv[j*2+1],mix=-lanes.state[4*j+3]
      if(u>=808&&u<=824){
        assert.equal(mix,1)
        sections.add(u)
      }
      if(u>824&&u<854)assert.ok(mix>0&&mix<1)
      if(u>=854&&u<875)assert.equal(mix,0)
    }
  }
  assert.ok(sections.size>4)
})
test('Both excursions use surveyed visibility, including off-axis shots and later laps',()=>{
  const count=statSync(new URL('../public/terrain/massif.bin',import.meta.url)).size/(BLOCK*2)
  const raw=gunzipSync(readFileSync(new URL('../public/terrain/sight.bin',import.meta.url)))
  const data=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)
  const {mask,offset}=sightlines(data,count)
  for(const {id,from} of turns)for(const lap of [0,1,7,11]){
    const branch=path(id,LENGTH*lap+from)
    const rows=new Set()
    for(let u=0;u<branch.length;u+=2){
      const {x,h,s}=branch.at(u)
      for(const dx of [-9,0,9]){
        const index=offset(x+dx,h+2,s-dx)
        assert.ok(index>=0&&index+count<=mask.length&&index%count===0,`${id} lap ${lap} u=${u} eye ${dx}`)
        assert.equal(offset(x+dx,h+2,s-dx+LENGTH),index)
        rows.add(index)
      }
      assert.equal(offset(x,-200,s),-1)
      assert.equal(offset(x,h+500,s),-1)
    }
    assert.ok(rows.size>=10)
    for(const i of rows)assert.ok(mask.subarray(i,i+count).some(v=>v!==0))
  }
  const [,,,stride,main]=new Uint32Array(data,0,5)
  new Float32Array(data,20)[main*stride+5]=Infinity
  assert.throws(()=>sightlines(data,count),/Rebuild/)
  assert.throws(()=>sightlines(data.slice(0,16),count),/Rebuild/)
})
const tiles=new Map()
function terrain(id){
  if(!tiles.has(id)){
    const grade=earthworks(id)
    const tile=makeTile(id,true,undefined,false,grade)
    tiles.set(id,{grade,tile,seat:footing(tile.ground,id)})
  }
  return tiles.get(id)
}

test('The full footprint of the sliced crowns clears the main and harbour roads at body height',()=>{
  const slip=surveyField(line)
  let panels=0,edges=0
  for(let id=29;id<=35;id++){
    const {tile,seat}=terrain(id),start=id*TILE,m=masonry({start})
    gardens(m,line,seat,tile)
    for(const {layer,data:{p,ink}} of m.finish()){
      if(layer!=='canopy')continue
      for(let i=0;i<p.length;i+=12){
        if(ink[i/3*4+3]<8)continue
        panels++
        // Sample each edge and the interior. An individual eight-plane
        // tree can span both lanes despite the stem being 13 m away.
        for(let a=0;a<=4;a++)for(let b=0;b<=4;b++){
          const u=a*.25,v=b*.25
          const value=k=>(p[i+k]*(1-u)+p[i+3+k]*u)*(1-v)+(p[i+9+k]*(1-u)+p[i+6+k]*u)*v
          const x=value(0),s=start-value(2),y=value(1)
          const main=route(s)
          if(y<main.h+3.3){
            edges++
            assert.ok(Math.abs(main.x-x)>4.65,'main road canopy at '+s)
          }
          const q=slip.closest(x,s)
          if(q&&y<q.h+3.3)assert.ok(q.dist>4.65,'harbour canopy at '+q.u)
        }
      }
    }
  }
  assert.ok(panels>6000&&edges>40000)
})

// A ray through the actual index buffer also covers decimated edge fans.
function heightAt(p,index,lod,x,z){
  for(let j=lod.start;j<lod.start+lod.count;j+=3){
    const a=index[j]*3,b=index[j+1]*3,c=index[j+2]*3
    if(z<Math.min(p[a+2],p[b+2],p[c+2])||z>Math.max(p[a+2],p[b+2],p[c+2]))continue
    const bx=p[b]-p[a],cx=p[c]-p[a],bz=p[b+2]-p[a+2],cz=p[c+2]-p[a+2]
    const det=bx*cz-bz*cx
    const u=((x-p[a])*cz-(z-p[a+2])*cx)/det
    const v=((z-p[a+2])*bx-(x-p[a])*bz)/det
    if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001)return p[a+1]*(1-u-v)+p[b+1]*u+p[c+1]*v
  }
  throw Error('Missing terrain under '+x+', '+z)
}

test('Roadside coppice has separated, grounded stems at every terrain LOD, including tile seams',()=>{
  const survey=woodlandSurvey(line),roots=[]
  for(let id=30;id<=35;id++){
    const {tile,seat}=terrain(id),start=id*TILE,m=masonry({start})
    const {p}=tile.ground,{index,lod}=levels(tile.ground)
    const pipe=m.pipe
    m.pipe=(points,...rest)=>{
      if(points[0][1]<0){
        const [x,y,z]=m.coords(...points[0])
        const s=start-z
        assert.equal(m.layer,'structure')
        assert.ok(survey(x,s)>=9.8)
        for(const prior of roots)assert.ok(Math.hypot(prior.x-x,prior.s-s)>8)
        for(const level of lod){
          const ground=heightAt(p,index,level,x,z)
          assert.ok(ground>y+.12,'root floats near '+s)
          assert.ok(ground<y+2.1,'fork buried near '+s)
        }
        roots.push({x,s})
      }
      return pipe(points,...rest)
    }
    edgeWood(m,seat,survey)
  }
  assert.ok(roots.length>=75)
})

test('Cipressi house and plantings sit inside the surveyed terrace without trunk collisions',()=>{
  const {x,z,w,d}=residence
  assert.ok(Math.abs(x)+w/2<9.3&&Math.abs(z)+d/2<6.8)
  const base=cipressi(line)
  for(const [a,b] of orchard){
    assert.ok(Math.abs(a)<9.3&&Math.abs(b+.6)<6.8)
    assert.ok(Math.abs(a-x)>w/2+.26||Math.abs(b-z)>d/2+.26)
    const q=cipressi(line,a,b,terraceTop)
    assert.equal(q.h,base.h+terraceTop)
    assert.ok(Math.abs(Math.hypot(q.x-base.x,q.s-base.s)-Math.hypot(a,b))<1e-8)
  }
})

test('Both villages occupy dry land and their masonry actually encloses their foundations',()=>{
  let bytes=0,homes=0
  for(const id of [36,40,41]){
    const {grade,tile,seat}=terrain(id)
    const parts=grade?scene(grade,false,tile):hillside(tile)
    for(const {data} of parts)for(const buf of Object.values(data))bytes+=buf.byteLength
    const walls=parts.filter(p=>p.layer==='structure')
    for(const [s,off,yaw,w,d] of [...spit,...ridge]){
      if(Math.floor(s/TILE)!==id)continue
      const {x,y}=seat(s,off)
      for(const i of [-w/2,0,w/2])for(const j of [-d/2,0,d/2]){
        const u=s+i*Math.sin(yaw)-j*Math.cos(yaw)
        const b=x+i*Math.cos(yaw)+j*Math.sin(yaw)-route(u).x
        assert.ok(terrain(Math.floor(u/TILE)).seat(u,b).y>4.45,'wet corner at '+s)
      }
      let top=-Infinity,base=Infinity
      for(const {data:{p,ink}} of walls)for(let i=0;i<p.length;i+=3){
        if(ink[4*i/3+3]!==pattern.wall)continue
        if(Math.hypot(p[i]-x,id*TILE-p[i+2]-s)>Math.hypot(w/2,d/2)+.68)continue
        top=Math.max(top,p[i+1])
        base=Math.min(base,p[i+1])
      }
      assert.ok(base<y&&top>y,'unseated masonry at '+s)
      homes++
    }
  }
  assert.equal(homes,23)
  assert.ok(bytes<1024*1024)
})

test('The negative separates deep shade, remains monotone and preserves middle grey and whites',()=>{
  const {speed,rate,scatter}=negative
  const toe=x=>x*(1+speed/(1+x*rate)**2)
  assert.equal(toe(0),0)
  assert.ok(toe(.002)>.004&&toe(.002)<.009)
  assert.ok(toe(.18)<.181&&toe(1)<1.001)
  for(let i=0;i<5000;i++)assert.ok(toe((i+1)/5000)>toe(i/5000))
  assert.ok(scatter>0&&scatter<.01)
})

test('The upper Lario catchment continues behind the full waterfall apron',()=>{
  const {s,height}=cataracts[0]
  for(let at=s-94;at<=s+94;at+=2){
    const r=route(at)
    assert.ok(section(r,-105).y>r.h+height,'exposed lip at '+at)
    for(const side of [-1,1])assert.ok(Math.abs(section(r,side*3).y-r.h)<.11)
  }
})

test('Ridge trees clear each surveyed villa, including its new south terrace',()=>{
  const plots=ridge.map(([at,off,yaw,w,d])=>({
    s:at,x:terrain(Math.floor(at/TILE)).seat(at,off).x,
    w:w/2,d:d/2,c:Math.cos(yaw),t:Math.sin(yaw)
  }))
  let count=0
  for(const id of [40,41]){
    const {seat}=terrain(id),start=id*TILE,m=masonry({start})
    ridgeWood(m,seat,0)
    for(const {layer,data:{p}} of m.finish()){
      assert.equal(layer,'canopy')
      assert.equal(p.length%96,0)
      count+=p.length/96
      for(let i=0;i<p.length;i+=3){
        const x=p[i],s=start-p[i+2]
        assert.ok(route(s).x-x>8)
        for(const q of plots){
          const u=q.c*(x-q.x)+q.t*(s-q.s),v=q.t*(x-q.x)-q.c*(s-q.s)
          assert.ok(Math.abs(u)>q.w+1.2||v< -q.d-.6||v>q.d+2.2,'clipped house at '+q.s)
        }
      }
    }
  }
  assert.ok(count>=128)
})
