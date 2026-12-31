// Exercise actual hardware buttons, the sound graph and the same hand
// poses that are sent to WebGPU. Capture narrow and wide HUD layouts.
import assert from 'node:assert/strict'
import {chromium,webkit,devices} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
const {WEBKIT,TOUCH,URL_BASE='http://localhost:4493/',CAR='targa',OUT='.cache/gestures'}=process.env
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await browser.newPage(TOUCH?devices['iPhone 13']:{viewport:{width:1520,height:864}})
  const errors=[]
  await watchGPU(p)
  await muteSpeakers(p,true)
  p.on('pageerror',e=>errors.push(e.stack))
  p.on('console',m=>{if(m.type()==='error'||/unavailable|WebGPU error/i.test(m.text()))errors.push(m.text())})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
  const use=selector=>TOUCH?p.tap(selector):p.click(selector)
  const shot=name=>p.screenshot({path:OUT+'/'+name+'.jpg',scale:'css',quality:94})
  p.setDefaultTimeout(22000)
  try{
    await p.goto(URL_BASE+'?cruise=1&s=1715&quality=low&view=2&car='+CAR)
    await p.waitForFunction(()=>window.endlessRoad?.started,null,{timeout:120000})
    await use('#sound')
    await p.waitForFunction(()=>endlessRoad.sound.live)
    await p.evaluate(()=>{
      const {sound,drive}=endlessRoad
      const on=sound.onSong
      sound.onSong=name=>{
        window.touched={at:drive.state.hands.tune?.t,direction:drive.state.hands.tune?.direction,name}
        on(name)
      }
    })
    await use('#leftLamp')
    await p.waitForFunction(()=>endlessRoad.drive.state.hands.lamp===-1)
    await shot('left')
    await p.waitForFunction(()=>endlessRoad.rt.world.auto.dash.stalks.children[0].rotation.z>.13)
    await p.waitForFunction(()=>endlessRoad.drive.state.hands.lamp===0)
    await use('#rightLamp')
    await p.waitForFunction(()=>endlessRoad.drive.state.hands.lamp===1)
    await shot('right')
    await p.waitForFunction(()=>!endlessRoad.drive.state.hands.stalk)
    if(TOUCH)await p.setViewportSize({width:844,height:390})
    await p.waitForTimeout(534)
    await p.keyboard.press('Shift+n')
    await p.waitForFunction(()=>window.touched?.direction===-1)
    const contact=await p.evaluate(()=>window.touched)
    assert.ok(contact.at>=.48&&contact.at<.65,JSON.stringify(contact))
    await shot('tune')
    await p.waitForFunction(()=>!endlessRoad.drive.state.hands.tune)
    await p.keyboard.press('y')
    await p.waitForFunction(()=>endlessRoad.drive.state.hands.wave?.t>.65)
    await shot('wave')
    await p.waitForFunction(()=>!endlessRoad.drive.state.hands.wave)
    await p.keyboard.press('k')
    await p.waitForFunction(()=>endlessRoad.drive.state.hands.point?.t>.65)
    await shot('point')
    await p.keyboard.press('q')
    await p.waitForFunction(()=>endlessRoad.drive.state.shift===1&&endlessRoad.drive.gear===3)
    await p.keyboard.press(',')
    await p.waitForFunction(()=>endlessRoad.drive.state.hands.lamp===-1)
    await shot('manual')
    assert.deepEqual(errors,[])
    console.log(WEBKIT?'WebKit':'Chrome',CAR,contact,'controls, lamps, handoff and shift OK')
  }catch(error){
    console.error(errors,await p.evaluate(()=>document.body.innerText.slice(0,400)).catch(()=>{}))
    await shot('error').catch(()=>{})
    throw error
  }
}finally{await browser.close()}
