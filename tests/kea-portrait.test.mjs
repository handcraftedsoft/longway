import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive} from '../src/drive.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {stance} from '../src/stance.js'
import {roadFrame,lanePosition} from '../src/turnoffs.js'
import {smooth} from '../src/route.js'
import {Visits,arrival,pulls} from '../src/encounters/visits.js'
import {create} from '../src/encounters/kea.js'
import {deckCarrier} from '../src/deck.js'
import {Group,MeshStandardMaterial,PerspectiveCamera,Vector3,Matrix4} from 'three/webgpu'
import {vec3} from 'three/tsl'

function portrait(){
  const deck=deckCarrier({rail:new MeshStandardMaterial(),brass:new MeshStandardMaterial()})
  const bird=create({auto:{deck},light:{indirect:()=>vec3(1),dir:vec3(0,1,0)}})
  const body=new Group(),drive=new Drive(0),v=drive.state
  body.add(bird.group,deck)
  assert.ok(drive.place('pass',1150))
  v.speed=0
  v.open=true
  v.visits=new Visits(v.s,true)
  const r=roadFrame(v),plane=stance(r,v.offset,v.steer),{x,s}=lanePosition(r,v.offset)
  body.position.set(x,plane.base,(v.origin||0)-s)
  body.rotation.set(plane.pitch,plane.yaw,plane.bank,'YXZ')
  const camera=new PerspectiveCamera(45,16/9,.05,41000)
  const vp=new Matrix4(),dir=new Director()
  function expose(age,aspect=16/9){
    const event={age,leaving:null}
    v.visits.kea=event
    v.visits.look=smooth(0,2.16,age)
    bird.pose(event)
    camera.aspect=aspect
    frameCar(camera,v,dir.frame(v,1/24,aspect).shot)
    body.updateMatrixWorld(true)
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  }
  return {bird,expose,vp}
}

test('The perched bird fills the rack shot and remains in frame through both pulls',()=>{
  const {bird,expose,vp}=portrait()
  const p=new Vector3(),m=new Matrix4()
  for(const aspect of [16/9,4/3,390/844])for(const age of [2.15,arrival+pulls[0],arrival+1.67,arrival+pulls[1],arrival+3.15,5.92,6.3]){
    expose(age,aspect)
    let top=-1,bottom=1,left=1,right=-1
    bird.group.traverseVisible(o=>{
      if(!o.geometry)return
      m.multiplyMatrices(vp,o.matrixWorld)
      const pos=o.geometry.attributes.position
      for(let i=0;i<pos.count;i++){
        p.fromBufferAttribute(pos,i).applyMatrix4(m)
        left=Math.min(left,p.x)
        right=Math.max(right,p.x)
        top=Math.max(top,p.y)
        bottom=Math.min(bottom,p.y)
      }
    })
    const label='age '+age+' aspect '+aspect+' bounds '+[left,right,top,bottom]
    assert.ok(Math.max(top,-bottom,right,-left)<.96,label)
    if(aspect===16/9&&age===2.15){
      assert.ok((right-left)*.5>.49,label)
      assert.ok((top-bottom)*.5>.69,label)
    }
  }
})

test('Both eyelids roll under the brow and clear the rail-side eye during the glance',()=>{
  const {bird,expose}=portrait()
  const lids=[]
  bird.group.traverse(o=>{if(o.name==='Kea lid')lids.push(o)})
  assert.equal(lids.length,2)
  for(const [age,open] of [[2.15,true],[2.997,false],[3.04,false],[3.15,true]]){
    expose(age)
    assert.ok(lids.every(l=>l.visible===!open))
    assert.ok(lids.every(l=>Number.isFinite(l.rotation.x)))
    assert.ok(Math.abs(lids[0].rotation.x+lids[1].rotation.x)<1e-7)
    if(age===3.04)assert.ok(lids.every(l=>Math.abs(l.rotation.x)<.01))
  }
})
