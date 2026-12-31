// The car was parked in open country after leaving the pass. Recover
// while paused with a held pedal. The very first still needs the pass,
// even on GL where the camera does not refine after its initial frame.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {path} from '../src/turnoffs.js'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4178/',OUT='.cache/road-return',GL='',CAR='targa'}=process.env
const file=OUT+'/'+CAR+(GL?'-gl':'-gpu')
await mkdir(OUT,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  const errors=[]
  page.setDefaultTimeout(120000)
  await watchGPU(page)
  await muteSpeakers(page,true)
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  page.on('console',m=>{if(m.type()==='error'&&errors.length<4)errors.push(m.text().slice(0,400))})
  await page.addInitScript(()=>{
    const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:16},()=>({value:0}))}
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]})
    window.pedal=value=>{pad.buttons[7].value=value}
  })
  const s=74.9752,home=path('pass',s).at(1360)
  const params=new URLSearchParams({intro:0,quality:'high',s,view:1,car:CAR,paused:1,auto:0,
    park:[126,-1.32,GL?0:6.8005643316,home.s,'pass',home.u,-.036418,-.027653].join(',')})
  if(GL)params.set('renderer','webgl2')
  await page.goto(URL_BASE+'?'+params,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.longway?.settled&&!document.querySelector('#loader'))
  const inspect=()=>page.evaluate(()=>{
    const {s,u,branch,ground,speed,recoveries,gear,automatic,awaitRelease,assistance,travel,time}=longway.drive.state
    return {s,u,branch,ground:!!ground,height:ground?.base,speed,recoveries,gear,automatic,awaitRelease,assistance,travel,time,
      paused:longway.paused,streaming:!!longway.rt.streaming,events:window.events}
  })
  const before=await inspect()
  assert.ok(Math.abs(before.height-6.801)<.02,'car settled on the resident ground')
  assert.ok(before.ground&&before.recoveries===0&&before.paused)
  const clip=await page.evaluate(()=>{
    const {auto,camera}=longway.rt.world
    const p=auto.car.position.clone()
    p.y+=.6
    return p.project(camera).toArray()
  })
  assert.ok(Math.abs(clip[0])<.7&&Math.abs(clip[1])<.7&&Math.abs(clip[2])<1,
    'The parked body must be in the first Chase exposure '+clip)
  await page.screenshot({path:file+'-parked.jpg',quality:93})
  await page.evaluate(()=>{
    const {rt}=longway
    window.events=[]
    for(const method of ['stream','freeze']){
      const apply=rt[method]
      rt[method]=async function(...args){
        const station=method==='stream'?args[0]:args[0].s
        events.push([method,'begin',station,longway.drive.state.recoveries])
        const result=await apply.apply(this,args)
        events.push([method,'end',station,longway.drive.state.recoveries])
        return result
      }
    }
    pedal(1)
  })
  await page.keyboard.press('Backspace')
  await page.waitForFunction(()=>longway.drive.state.recoveries===1&&longway.settled)
  const after=await inspect()
  await page.waitForTimeout(310)
  await page.screenshot({path:file+'-pass.jpg',quality:93})
  console.log(before.s,'to',after.s,after.events.slice(0,4))
  assert.deepEqual(after.events.slice(0,3),[['stream','begin',home.s,0],['stream','end',home.s,0],['freeze','begin',home.s,1]])
  assert.ok(after.paused&&!after.ground&&after.awaitRelease&&!after.automatic&&!after.assistance)
  assert.equal(after.branch,'pass')
  assert.equal(after.u,home.u)
  assert.equal(after.gear,1)
  assert.equal(after.speed,0)
  assert.equal(after.travel,before.travel)
  assert.equal(after.time,before.time)
  await page.keyboard.press('r')
  const protectedStart=await inspect()
  assert.equal(protectedStart.awaitRelease,true)
  assert.equal(protectedStart.assistance,false)
  await page.keyboard.press('Space')
  await page.waitForFunction(time=>longway.drive.state.time>time+.45,after.time)
  assert.equal((await inspect()).speed,0)
  await page.evaluate(()=>pedal(0))
  await page.waitForFunction(()=>!longway.drive.state.awaitRelease)
  await page.evaluate(()=>pedal(1))
  await page.waitForFunction(()=>longway.drive.state.speed>1)
  const moving=await inspect()
  assert.equal(moving.recoveries,1)
  assert.equal(moving.branch,'pass')
  assert.deepEqual(errors,[])
  console.log('First stationary exposure followed the streamed road, resumed at',moving.u)
}finally{
  await browser.close()
}
