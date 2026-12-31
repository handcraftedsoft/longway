import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive} from '../src/drive.js'
import {Director} from '../src/director.js'
import {LENGTH} from '../src/route.js'
import {path} from '../src/turnoffs.js'
import {stops,views,pose,checkExposure} from '../tools/v3-witness.mjs'

test('World sweep covers both roads, keeps historical stations and uses live Cinema cuts',()=>{
  const locations=stops(),car=new Drive(),director=new Director()
  assert.deepEqual(locations.slice(0,12).map(q=>q.u??q.s),[110,260,410,520,640,758,890,1020,4950,5250,5550,5850])
  assert.equal(locations.length,224)
  for(const branch of [undefined,'harbour']){
    const route=locations.filter(q=>q.branch===branch).map(q=>q.u??q.s).sort((a,b)=>a-b)
    assert.equal(new Set(route).size,route.length)
    const limit=branch?path(branch,0).length:LENGTH
    const points=[0,...route,limit]
    assert.ok(points.every((p,i)=>p>=0&&p<=limit&&(!i||p-points[i-1]<=150)))
  }
  const cuts=new Set()
  for(const {s,branch,u} of locations){
    if(branch)assert.ok(car.place(branch,u))
    else car.seek(s)
    assert.ok(Math.abs(car.state.s-s)<.01)
    for(const {view} of views){
      director.set(view)
      const {shot,id}=director.frame(car.state,0,16/9)
      assert.equal(shot.view,view)
      assert.ok(!shot.override)
      assert.ok(shot.fov>0)
      if(!view)cuts.add(id)
    }
  }
  assert.ok(cuts.size>40)
})

test('Comparison rejects reduced, unrendered, displaced and substituted shots',()=>{
  const goal=pose({query:'car=targa&branch=harbour&u=758&view=1',open:true,color:1})
  const valid={...goal,quality:'high',compact:false,scale:1,cube:512,width:1920,height:1080,w:1920,h:1080,
    mode:1,override:false,frame:16,draws:150,cockpit:false,fov:32}
  checkExposure(goal,valid)
  for(const [field,value] of Object.entries({compact:true,scale:.9,cube:256,w:1680,height:720,mode:2,
    s:goal.s-1,u:757,branch:null,car:'spyder',open:false,color:0,override:true,frame:1,draws:0,fov:NaN})){
    assert.throws(()=>checkExposure(goal,{...valid,[field]:value}),assert.AssertionError,field)
  }
  const aerial=pose({query:'car=spyder&s=2400&view=6',override:{fov:48}})
  assert.equal(aerial.open,true)
  const a={...valid,...aerial,override:true,mode:6,fov:48}
  checkExposure(aerial,a)
  assert.throws(()=>checkExposure(aerial,{...a,fov:47}),assert.AssertionError)
})
