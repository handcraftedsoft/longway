import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive} from '../src/drive.js'
import {route,frame,LENGTH,LANE,TILE} from '../src/route.js'
import {path,turns,junction,turnForTile,roadFrame,lanePosition} from '../src/turnoffs.js'
import {earthworks,slip} from '../src/italy/earthworks.js'
import {footing} from '../src/footing.js'
import {makeTile} from '../src/tiles.js'
import {sealHeight} from '../src/road-profile.js'
import {garageLink} from '../src/garage.js'
import spyder from '../src/valdora.json' with {type:'json'}

test('The two choices are optional and bounded, including after a lap seam',()=>{
  assert.equal(turnForTile(1),undefined)
  assert.equal(path('seaside',0),undefined)
  for(const {from,id} of turns){
    const d=new Drive(from+LENGTH-281)
    assert.equal(d.choose(id),false)
    d.tick(.25)
    assert.equal(junction(d.state.s).id,id)
    assert.equal(d.choose('unknown'),false)
    assert.equal(d.choose(id),true)
    assert.equal(d.state.choice,id)
    assert.equal(d.choose(id),true)
    assert.equal(d.state.choice,null)
    for(let i=0;i<70;i++)d.tick(.25)
    assert.equal(d.state.branch,null)
    assert.ok(d.state.s>from+LENGTH)
    assert.equal(d.choose(id),false)
  }
})
test('Both tapers match the highway in position and heading. Lanes run normal to the bends',()=>{
  for(const {id,from,to} of turns)for(const lap of [0,1,3,12,42]){
    const l=path(id,LENGTH*lap)
    for(const [s,u] of [[from,0],[to,l.length]]){
      const t=frame(s+LENGTH*lap),p=l.at(u)
      for(const k of ['s','x','h','yaw'])assert.ok(Math.abs(t[k]-p[k])<1e-7)
      assert.equal(p.nx,1)
      assert.ok(!p.ns)
    }
    for(let u=67;u<l.length-67;u+=2.17){
      const p=l.at(u),a=l.at(u-.05),b=l.at(u+.05),lane=lanePosition(p,LANE)
      assert.ok(Math.abs(Math.hypot(lane.x-p.x,lane.s-p.s)-LANE)<.00004)
      assert.ok(Math.abs(p.nx*(b.x-a.x)+p.ns*(b.s-a.s))<.003)
      assert.ok(Math.abs(p.k)<.039)
      assert.ok(Math.abs(p.pitch)<.183)
      assert.ok(Math.abs(a.yaw-b.yaw)<.007)
    }
  }
})
test('A trip remains in the right lane in both cars through all four reversing hairpins and back onto the highway',()=>{
  for(const {id,from,to} of turns)for(const chassis of [undefined,spyder]){
    const d=new Drive(from-125,chassis),v=d.state
    d.choose(id)
    let u=-1,reversals=0,forwards=true,time=0,peak=-Infinity,low=Infinity
    while(v.branch||v.choice){
      const s=v.s,last=lanePosition(d.road,v.offset)
      d.tick(1/24)
      const now=lanePosition(d.road,v.offset)
      assert.ok(Math.hypot(now.x-last.x,now.s-last.s)<.93)
      assert.ok(Math.abs(v.offset-LANE)<.217)
      if(v.branch){
        assert.equal(v.branch,id)
        assert.ok(v.u>u)
        if((v.s>s)!==forwards){forwards=!forwards;reversals++}
        u=v.u
        peak=Math.max(peak,d.road.h)
        low=Math.min(low,d.road.h)
      }
      assert.ok(++time<6800)
    }
    assert.equal(reversals,id==='pass'?4:0)
    assert.ok(id==='pass'?peak>242:low<=6.31)
    assert.ok(v.s>=to&&v.s<to+.85)
    assert.ok(v.travel>from+path(id,0).length-8)
  }
})
test('Driver takeover, manual gears and garage return preserve the selected serpentine, including a southbound leg',()=>{
  for(const spec of [undefined,spyder]){
    const d=new Drive(0,spec),v=d.state
    assert.ok(d.place('pass',603))
    const s=v.s,gear=v.gear
    assert.ok(d.shift(gear>1?-1:1))
    for(let i=0;i<96;i++)d.tick(1/48,{throttle:.28,steering:i<13?.4:0})
    assert.ok(v.s<s&&v.u>603&&v.branch==='pass')
    assert.ok(v.offset>1&&v.offset<=2.4&&v.wheel<1.5)
    assert.ok(!v.cruise&&v.gear&&v.gear!==gear)
    const link=new URL(garageLink('https://game.test/','targa',v,1,'low',true))
    const w=new Drive(+link.searchParams.get('s'))
    w.place(link.searchParams.get('branch'),+link.searchParams.get('u'))
    assert.ok(Math.abs(w.road.x-roadFrame(v).x)<.006)
    assert.ok(Math.abs(w.state.s-s)>.5&&Math.abs(w.state.s-v.s)<.006)
    d.seek(440)
    assert.equal(v.branch,null)
  }
})
for(const compact of [true,false])test('Graded '+(compact?'mobile':'full')+' terrain stays below both lanes across tile seams',()=>{
  for(const {id} of turns){
    const l=path(id,0)
    const sample=new Map()
    for(let u=0;u<l.length;u+=1.23){
      const p=l.at(u)
      for(const d of [-3.59,-2,0,2,3.59]){
        const {s,x}=lanePosition(p,d)
        const offset=x-route(s).x
        if(offset<3.7)continue
        const tile=Math.floor(s/TILE)
        if(!sample.has(tile)){
          const grade=earthworks(tile,compact)
          const {ground,grass,shrubs,conifers,base}=makeTile(tile,true,undefined,compact,grade)
          const road=slip(grade)
          assert.ok(road.idx.length>50&&road.n.every(Number.isFinite))
          assert.ok(ground.p.length/3<65536)
          assert.ok(road.p.length/3<65536)
          for(const plants of [grass,shrubs,conifers])for(let i=0;i<plants.length;i+=8)
            assert.ok(!grade.clear(plants[i],base-plants[i+2]))
          sample.set(tile,footing(ground,tile))
        }
        const {x:at,y}=sample.get(tile)(s,offset)
        assert.ok(Math.abs(at-x)<.025)
        assert.ok(y<p.h+sealHeight(d)-.035,id+' at '+u+', lane '+d)
      }
    }
  }
})
