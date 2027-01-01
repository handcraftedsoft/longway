import test from 'node:test'
import assert from 'node:assert/strict'
import {solarArc} from '../src/light.js'
import {harbourRange} from '../src/route.js'
import {path,lanePosition} from '../src/turnoffs.js'
import {gardenPlanes,setback} from '../src/italy/platanus.js'

const line=path('harbour',0)

test('Across the town the sky and the diffuse return ease in and out continuously',()=>{
  // The last 28 metres before the quay still belong to the earlier
  // turn-off arc. Both new bands start after its last easing sample.
  const start=harbourRange.from+198
  const a=solarArc(start),b=solarArc(6320)
  for(let d=5630;d<start;d+=.5){
    const t=(start-d)/126,old=t*t*(3-2*t)
    const s=solarArc(d)
    assert.ok(Math.abs(s.angle-(-1.05+.286*old))<1e-10)
    assert.ok(Math.abs(s.elevation-(.43-.087*old))<1e-10)
    assert.equal(s.diffuse,1.06)
  }
  assert.equal(b.angle,a.angle)
  assert.equal(b.elevation,a.elevation)
  assert.equal(a.diffuse,1.06)
  assert.equal(b.diffuse,a.diffuse)
  for(let d=start;d<6320;d+=.5){
    const p=solarArc(d),q=solarArc(d+.5)
    assert.ok(Math.abs(p.angle-q.angle)<.0012)
    assert.ok(Math.abs(p.elevation-q.elevation)<.00028)
    assert.ok(Math.abs(p.diffuse-q.diffuse)<.0017)
    assert.ok(p.diffuse>=.72&&p.diffuse<=1.06)
  }
})

test('The six-metre crowns shade the right wheel track and leave sun on the opposite lane',()=>{
  for(const [u,tree] of [[475,492],[758,774]]){
    const r=line.at(u),t=line.at(tree)
    const {angle,elevation,diffuse}=solarArc(r.d)
    const off=gardenPlanes.find(([s,d])=>s===tree&&d>0)?.[1]??setback(tree)
    const from=lanePosition(t,off)
    const reach=(6+t.h-r.h)/Math.tan(elevation)
    const x=from.x-r.x-reach*Math.cos(angle)
    const s=from.s-r.s+reach*Math.sin(angle)
    const across=x*r.nx+s*r.ns
    const ahead=s*r.nx-x*r.ns
    // The crown projects in from the right kerb at about bumper
    // distance. Do not align the heart of the tree with the car.
    assert.ok(ahead>0&&ahead<7,'distance along lane '+ahead)
    assert.ok(across>2&&across<4.8,'lateral offset '+across)
    assert.ok(diffuse<.85)
  }
})
