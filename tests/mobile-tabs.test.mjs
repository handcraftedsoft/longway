import test from 'node:test'
import assert from 'node:assert/strict'
import {parkedNotice,startingDrive,watchParkedDrive} from '../src/mobile-tabs.js'

function tabs(){
  const members=new Set()
  class Bus{
    constructor(name){this.name=name;members.add(this)}
    postMessage(data){
      for(const p of [...members])if(this!==p&&this.name===p.name)p.onmessage?.({data})
    }
    close(){members.delete(this)}
  }
  const tab=visibilityState=>({
    document:Object.assign(new EventTarget(),{visibilityState}),
    BroadcastChannel:Bus
  })
  return {tab,members}
}

test('only a new foreground phone drive can release a parked GPU',()=>{
  const {tab,members}=tabs()
  const parked=tab('visible'),source=tab('hidden')
  const owner=new AbortController()
  let count=0
  watchParkedDrive(parked,owner.signal,()=>{owner.abort();count++})
  startingDrive(source)
  source.document.visibilityState='visible'
  startingDrive(source)
  assert.equal(count,0)
  parked.document.visibilityState='hidden'
  parked.document.dispatchEvent(new Event('visibilitychange'))
  members.values().next().value.onmessage({data:'unrelated'})
  assert.equal(count,0)
  startingDrive(source)
  startingDrive(source)
  assert.equal(count,1)
  assert.equal(members.size,0)
})

test('a missing or denied message channel cannot block startup or claim a visible device',()=>{
  const {tab,members}=tabs()
  const p=tab('visible')
  const ac=new AbortController()
  ac.abort()
  watchParkedDrive(p,ac.signal,()=>assert.fail())
  assert.equal(members.size,0)
  p.BroadcastChannel=class{constructor(){throw new Error('denied')}}
  watchParkedDrive(p,new AbortController().signal,()=>assert.fail())
  startingDrive(p)
})

test('a hidden page waits for an explicit resume and keeps the exact drive link',()=>{
  const page=tabs().tab('hidden')
  const nodes={h2:{},p:{},button:{}},nav=[]
  let count=0
  page.location={replace:href=>nav.push(href)}
  page.document.getElementById=id=>{
    assert.equal(id,'recover')
    return {querySelector:key=>nodes[key],showModal(){count++}}
  }
  const href='https://example.test/?s=15320.1&view=2&rolling=1'
  parkedNotice(page,href)
  assert.equal(count,0)
  page.document.visibilityState='visible'
  for(let i=0;i<2;i++)page.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(count,1)
  assert.deepEqual(nav,[])
  assert.equal(nodes.button.textContent,'Continue here')
  nodes.button.onclick()
  assert.deepEqual(nav,[href])
})
