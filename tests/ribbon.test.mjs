import test from 'node:test'
import assert from 'node:assert/strict'
import {currentRoute,cursor,profile} from '../src/ribbon.js'
import {notes,still} from '../src/route-notes.js'
import {path,turns} from '../src/turnoffs.js'
import {LENGTH} from '../src/route.js'
import {existsSync} from 'node:fs'

test('Route notes include both junctions in travel order with local full and thumbnail photographs',()=>{
  assert.deepEqual(notes.map(t=>t.id),['opening','lake','harbour','snow','pass','forest','dusk'])
  for(const {id} of notes){
    assert.ok(existsSync(new URL(still(id+'-small'))))
    if(id!=='opening')assert.ok(existsSync(new URL(still(id))))
  }
})
test('The ribbon and a scrubbing gesture use the same measured elevation and distance across repeated stations',()=>{
  for(const turn of turns)for(const lap of [0,5]){
    const l=path(turn.id,lap*LENGTH),{curve,y}=profile(l)
    assert.equal(curve.split('L').length,101)
    assert.ok(!curve.includes('NaN'))
    const above=y(l.highest)<y(l.points[0].h)
    assert.equal(above,turn.id==='pass')
    let previous=-1
    for(let u=0;u<l.length;u+=1.5){
      const p=l.at(u)
      const {line,unit}=currentRoute(p)
      assert.equal(l,line)
      assert.ok(unit>previous)
      previous=unit
      const cut=cursor(p.s,line,unit)
      assert.equal(cut.branch,turn.id)
      assert.ok(Math.abs(cut.u-u)<1e-8)
      assert.equal(cut.s,l.from)
      assert.ok(y(p.h)>=13.99&&y(p.h)<=37.01)
      assert.match(cut.label,/ m +· +.* km$/)
    }
    const back=currentRoute({s:l.to})
    assert.ok(!back.line)
    assert.ok(Math.abs(cursor(l.to,null,back.unit).s-l.to)<1e-8)
  }
})
