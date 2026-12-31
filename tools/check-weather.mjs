// Run the live shaders on an empty profile and move from a dry region
// through the falls. The material must survive a late texture change.
import assert from 'node:assert/strict'
import {chromium,webkit,devices} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
const {WEBKIT,TOUCH,URL_BASE='http://localhost:4493/',CAR='targa',OUT='.cache/weather'}=process.env
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await browser.newPage(TOUCH?{...devices['iPhone 13'],viewport:{width:844,height:390}}:
    {viewport:{width:1520,height:864}})
  const errors=[]
  await watchGPU(p)
  await muteSpeakers(p,true)
  p.on('pageerror',e=>errors.push(e.stack))
  p.on('console',m=>{if(m.type()==='error'||/unavailable|WebGPU error|uncaptured|skipping optional/i.test(m.text()))errors.push(m.text())})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
  const use=selector=>TOUCH?p.tap(selector):p.click(selector)
  const shot=name=>p.screenshot({path:OUT+'/'+name+'.jpg',scale:'css',quality:94})
  p.setDefaultTimeout(25000)
  try{
    await p.goto(URL_BASE+'?cruise=1&s=6730&quality=low&view=2&car='+CAR)
    await p.waitForFunction(()=>window.endlessRoad?.started,null,{timeout:120000})
    await use('#sound')
    await p.waitForFunction(()=>endlessRoad.sound.live)
    await use('#wipe')
    await p.waitForFunction(()=>endlessRoad.drive.state.screen.angle>.93)
    await shot('single')
    await p.waitForFunction(()=>endlessRoad.drive.state.screen.age>2)
    await p.waitForFunction(()=>endlessRoad.drive.state.screen.wet>.26)
    await shot('drops')
    await p.waitForFunction(()=>endlessRoad.drive.state.screen.count>=2&&endlessRoad.drive.state.screen.angle>1.01)
    await shot('first')
    await p.waitForFunction(()=>endlessRoad.drive.state.screen.count>=3&&endlessRoad.drive.state.screen.angle>1.01)
    await shot('return')
    await p.waitForFunction(()=>endlessRoad.drive.state.screen.age>2)
    // The fixed simulation can be up to one presentation ahead of
    // the geometry. Require both linkages to park by the next clear view.
    await p.waitForFunction(()=>{
      const {body}=endlessRoad.rt.world.auto
      return ['springL','springR','bladeL','bladeR'].every(name=>
        body.getObjectByName(name).matrix.elements.every((n,i)=>Math.abs(n-(i%5===0?1:0))<1e-6))
    },null,{timeout:500})
    await shot('clear')
    const parked=await p.evaluate(()=>{
      const a=endlessRoad,blade=a.rt.world.auto.body.getObjectByName('bladeL')
      return [a.drive.state.s,a.drive.state.screen.count,blade.matrix.elements]
    })
    for(const [i,n] of parked[2].entries())assert.ok(Math.abs(n-(i%5===0?1:0))<1e-6)
    assert.deepEqual(errors,[])
    console.log(WEBKIT?'WebKit':'Chrome',CAR,parked.slice(0,2),'manual & both automatic wipes parked')
  }catch(error){
    console.error(errors.slice(0,4),await p.evaluate(()=>document.body.innerText.slice(0,400)).catch(()=>{}))
    await shot('error').catch(()=>{})
    throw error
  }
}finally{await browser.close()}
