// Start through the same opening and controls as a first-time visitor.
// Model a Bluetooth controller, leaving the real input poller, HUD and
// drivetrain in charge. Also exercise a thumb on + while RT stays held.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium,devices} from 'playwright'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
import {lenses} from '../src/director.js'

const {URL_BASE='http://127.0.0.1:4180/',OUT='.cache/phone-launch',CAR='targa',LANDSCAPE='',GL=''}=process.env
const name=CAR+'-'+(LANDSCAPE?'wide':'tall')+'-'+(GL?'gl':'gpu')
await mkdir(OUT,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({...devices['iPhone 16 Pro Max'],
    viewport:LANDSCAPE?{width:844,height:390}:{width:393,height:852}})
  page.setDefaultTimeout(20000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))})
  await watchGPU(page)
  await muteSpeakers(page,true)
  await page.addInitScript(()=>{
    const buttons=Array.from({length:16},()=>({value:0}))
    const pad={axes:[0],index:0,id:'Test controller',connected:true,buttons}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]})
    window.button=(index,value=1)=>{buttons[index].value=value}
  })
  const screen=label=>page.screenshot({path:OUT+'/'+name+'-'+label+'.jpg',scale:'css',quality:94})
  const wait=(fn,arg)=>page.waitForFunction(fn,arg)
  const query=new URLSearchParams({car:CAR})
  if(GL)query.set('renderer','webgl2')
  await page.goto(URL_BASE+'?'+query,{waitUntil:'domcontentloaded'})
  await page.locator('#intro-skip').tap({timeout:90000})
  await page.waitForFunction(()=>window.longway?.started&&!document.querySelector('#loader')||
    document.querySelector('#problem')?.textContent,null,{timeout:180000})
  assert.equal(await page.locator('#problem').textContent(),'')
  await page.locator('#touch-hint.show').waitFor()
  await wait(()=>getComputedStyle(document.querySelector('#touch-hint')).opacity>.9)
  await screen('start')
  assert.deepEqual(await page.evaluate(()=>{
    const {gear,assistance,speed,automatic,recoveries}=longway.drive.state
    return [gear,!!assistance,speed,!!automatic,recoveries,longway.director.mode]
  }),[1,false,0,false,0,1])
  await page.evaluate(()=>button(2))
  await wait(()=>longway.director.mode===2)
  await page.evaluate(()=>button(2,0))
  await page.locator('#notice.show').waitFor()
  assert.equal(await page.locator('#touch-hint').isVisible(),false)
  assert.ok((await page.locator('#notice').textContent()).includes(lenses[2]))
  await wait(()=>longway.director.lastShot?.view===2)
  await screen('notice')
  await page.evaluate(()=>{button(13);button(7)})
  await wait(()=>longway.drive.state.shiftTo===0)
  await page.evaluate(()=>button(13,0))
  const request=await page.evaluate(()=>new Promise(resolve=>{
    const v=longway.drive.state
    window.sample={spin:0,slip:0,peak:0}
    function monitor(){
      sample.spin=Math.max(sample.spin,v.wheelspin)
      sample.slip=Math.max(sample.slip,v.rearSpeed-v.longitudinal)
      sample.peak=Math.max(sample.peak,v.rpm)
      if(!sample.stop)requestAnimationFrame(monitor)
    }
    monitor()
    function check(){
      if(v.shift===1||(!v.gear&&v.shift>=.84)){
        const up=document.querySelector('#higher')
        resolve([v.gear,v.rpm,v.shift,up.disabled])
      }else requestAnimationFrame(check)
    }
    check()
  }))
  console.log('tap',name,request)
  assert.ok(!request[0]&&request[1]>5300&&!request[3])
  if(LANDSCAPE)await page.locator('#higher').tap()
  else await page.evaluate(()=>button(12))
  await wait(()=>longway.drive.state.shiftTo===1)
  await page.evaluate(()=>button(12,0))
  await wait(()=>longway.drive.state.speed>2)
  await screen('away')
  const launch=await page.evaluate(()=>{
    button(7,0)
    sample.stop=true
    const {gear,shiftId,assistance,recoveries}=longway.drive.state
    return {...sample,gear,shiftId,assistance,recoveries}
  })
  console.log('launch',name,launch)
  assert.ok(launch.spin>4&&launch.slip>4&&launch.gear===1&&!launch.assistance&&!launch.recoveries)
  await page.locator('#guide').tap()
  const guide=page.locator('#help')
  await guide.waitFor()
  const text=await guide.textContent()
  for(const label of ['Gamepad','Scenic Cruise','RT','D-pad','View'])assert.ok(text.includes(label))
  await guide.locator('.copy').last().scrollIntoViewIfNeeded()
  await screen('guide')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
