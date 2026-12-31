import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Ray} from 'three'
import {solarArc} from '../src/light.js'
import {harbourRange,LENGTH,TILE,route} from '../src/route.js'
import {footing} from '../src/footing.js'
import {makeTile} from '../src/tiles.js'
import {earthworks,slip,surveyField} from '../src/italy/earthworks.js'
import {masonry} from '../src/italy/kit.js'
import {pattern} from '../src/italy/patterns.js'
import {portSign,apronWidth} from '../src/italy/turnoff.js'

test('The road and the exit share a steady late sun through the decision point',()=>{
  const {from}=harbourRange
  const start=solarArc(from)
  for(let s=from-40;s<from+180;s+=.5){
    const a=solarArc(s),b=solarArc(s+.5)
    assert.ok(Math.abs(b.angle-a.angle)<.006)
    assert.ok(Math.abs(b.elevation-a.elevation)<.002)
    if(s>=from+20&&s<=from+70){
      assert.equal(a.angle,start.angle)
      assert.equal(a.elevation,start.elevation)
      assert.ok(a.elevation>.24&&a.elevation<.39)
    }
    const c=solarArc(s,[-.003,.003])
    assert.ok(Math.abs(c.angle-a.angle+.003)<1e-8)
    assert.ok(Math.abs(c.elevation-a.elevation-.003)<1e-8)
  }
})

// Test the first ray intersection against the generated bank and both
// road surfaces. The two arms share a slope only at the entrance.
function trace(surfaces,origin,direction){
  const ray=new Ray(origin,direction)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  let closest=Infinity,surface,point
  for(const [name,{p,idx}] of Object.entries(surfaces)){
    for(let i=0;i<idx.length;i+=3){
      a.fromArray(p,3*idx[i])
      b.fromArray(p,3*idx[i+1])
      c.fromArray(p,3*idx[i+2])
      if(!ray.intersectTriangle(a,b,c,false,hit))continue
      const distance=hit.distanceTo(origin)
      if(distance>=closest)continue
      closest=distance
      point=hit.clone()
      surface=name
    }
  }
  return {surface,point,closest}
}

test('The turn sign casts its long shadow onto the sealed branch and the feet stay on the bank',()=>{
  const at=harbourRange.from
  for(const lap of [-1,0,2]){
    const base=lap*LENGTH+at
    const id=Math.floor(base/TILE)
    const grade=earthworks(id,false)
    const {ground,road}=makeTile(id,true,undefined,false,grade)
    const seat=footing(ground,id)
    const exit=slip(grade)
    const m=masonry(grade)
    portSign(m,grade.line,seat)
    const panel=new Vector3(),feet=[]
    let count=0
    for(const {data:{p,ink}} of m.finish())for(let i=0;i<p.length/3;i++){
      if(ink[4*i+3]!==pattern.portExit)continue
      const corner=new Vector3().fromArray(p,3*i)
      count++
      panel.add(corner)
      feet.push(corner)
    }
    assert.equal(count,4)
    panel.divideScalar(count)
    const field=surveyField(grade.line)
    const posts=feet.filter(p=>p.y<panel.y)
    assert.equal(posts.length,2)
    for(const corner of posts){
      const foot=corner.clone().lerp(panel,.378)
      const s=id*TILE-foot.z
      const near=field.closest(foot.x,s)
      assert.ok(near.side>0&&near.dist-apronWidth(near.u)>3.8)
      assert.ok(foot.y-seat(s,foot.x-route(s).x).y>.99)
    }
    for(const jitter of [[0,0],[.003,.003],[-.003,-.003]]){
      const {angle,elevation}=solarArc(at+21,jitter)
      const ray=new Vector3(-Math.cos(angle),-Math.tan(elevation),-Math.sin(angle)).normalize()
      const shadow=trace({ground,road,exit},panel,ray)
      assert.equal(shadow.surface,'exit')
      assert.ok(shadow.closest>4&&shadow.closest<7)
      const near=field.closest(shadow.point.x,id*TILE-shadow.point.z)
      assert.ok(near.dist-apronWidth(near.u)<2.88)
    }
  }
})
