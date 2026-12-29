// Exercise the late-loaded batch through actual movement, input,
// camera changes and navigation cuts, including mobile WebKit.
import assert from 'node:assert/strict'
import {chromium,webkit,devices} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
const {WEBKIT,TOUCH,URL_BASE='http://localhost:4493/',CAR='targa',OUT='.cache/contact'}=process.env
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await browser.newPage(TOUCH?{...devices['iPhone 13'],viewport:{width:844,height:390}}:
    {viewport:{width:1496,height:846}})
  const errors=[]
  await watchGPU(p)
  await muteSpeakers(p,true)
  p.on('pageerror',e=>errors.push(e.stack))
  p.on('console',m=>{if(m.type()==='error'||/unavailable|WebGPU error|uncaptured|skipping optional/i.test(m.text()))errors.push(m.text())})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
  const shot=name=>p.screenshot({path:OUT+'/'+name+'.jpg',scale:'css',quality:95})
  p.setDefaultTimeout(28000)
  const stats=()=>p.evaluate(()=>{
    const {drive,rt}=endlessRoad,v=drive.state,q=rt.world.auto.traces
    return [v.s,v.offset,v.speed,v.brake,q?.count,q?.skids,v.screen.snow].map(x=>+x?.toFixed(3))
  })
  try{
    await p.goto(URL_BASE+'?s=810&quality=low&view=1&car='+CAR)
    await p.waitForFunction(()=>window.endlessRoad?.started,null,{timeout:120000})
    const [ready,cold]=await p.evaluate(()=>[!!endlessRoad.rt.world.auto.traces,endlessRoad.rt.profile.cold])
    assert.equal(ready,cold,'Only slow compilers need the weather batch before driving')
    await p.waitForFunction(()=>endlessRoad.drive.state.s>=935)
    await p.keyboard.down('ArrowRight')
    await p.waitForFunction(()=>endlessRoad.drive.state.offset>3.13)
    await p.waitForFunction(()=>endlessRoad.rt.world.auto.traces?.count>=9)
    console.log('loose',await stats())
    await shot('verge')
    await p.waitForFunction(()=>endlessRoad.drive.state.s>1059)
    await p.keyboard.up('ArrowRight')
    await p.waitForFunction(()=>endlessRoad.drive.state.offset<1.936)
    await p.keyboard.down('ArrowDown')
    await p.waitForFunction(()=>endlessRoad.drive.state.speed<8)
    console.log('stopping',await stats())
    await shot('stop')
    await p.waitForFunction(()=>endlessRoad.drive.state.speed===0)
    assert.ok((await stats())[5]>20)
    await shot('marks')
    await p.keyboard.up('ArrowDown')
    await p.evaluate(()=>endlessRoad.seek(14050))
    await p.waitForFunction(()=>endlessRoad.drive.state.screen.snow>.94)
    assert.equal((await stats())[5],0)
    await p.waitForTimeout(913)
    await shot('summit')
    await p.evaluate(()=>endlessRoad.camera(2))
    await p.waitForFunction(()=>endlessRoad.drive.state.cockpit)
    await p.waitForTimeout(1100)
    console.log('snow',await stats())
    assert.ok((await stats())[4]>60)
    await shot('melt')
    await p.evaluate(()=>endlessRoad.seek(13390,'pass',1284))
    await p.waitForFunction(()=>endlessRoad.drive.state.branch==='pass')
    await p.waitForTimeout(1462)
    await shot('refuge')
    console.log('outlook',await stats())
    assert.ok((await stats())[4]>60)
    await p.evaluate(()=>endlessRoad.seek(780))
    await p.waitForFunction(()=>endlessRoad.drive.state.s<900)
    await p.waitForTimeout(380)
    assert.equal((await stats())[4],0)
    assert.deepEqual(errors,[])
    console.log(WEBKIT?'WebKit':'Chrome',CAR,'clear')
  }catch(error){
    console.error(errors.slice(0,4),await stats().catch(()=>{}),await p.evaluate(()=>document.body.innerText.slice(0,400)).catch(()=>{}))
    await shot('error').catch(()=>{})
    throw error
  }
}finally{await browser.close()}
