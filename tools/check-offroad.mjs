// Press the pedals and steer into open country. Check that all seven
// lenses follow the car and the only recovery is the one requested.
import {chromium} from 'playwright'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import {lenses} from '../src/director.js'
import {garageLink} from '../src/garage.js'
import assert from 'node:assert/strict'
const {URL_BASE='http://localhost:4178/',OUT='.cache/offroad',GL='',CAR='targa'}=process.env
const out=OUT+'/'+CAR+(GL?'-gl':'-gpu')+'-outside'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  page.setDefaultTimeout(30000)
  await watchGPU(page)
  await muteSpeakers(page,true)
  page.on('pageerror',e=>{errors.push(e.stack||e.message);console.error(errors.at(-1).slice(0,250))})
  page.on('console',m=>{if(m.type()==='error'&&errors.length<5)errors.push(m.text().slice(0,700))})
  const query=new URLSearchParams({intro:0,quality:'high',s:42,view:1,car:CAR})
  if(GL)query.set('renderer','webgl2')
  const url=URL_BASE+'?'+query
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.longway?.started&&!document.querySelector('#loader')||
    document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open,null,{timeout:180000})
  assert.equal(await page.locator('#problem').textContent(),'')
  const cdp=await page.context().newCDPSession(page)
  const pictures=[],writes=[],cameras=[]
  let start
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    if(!start)return
    const t=metadata.timestamp-start
    if(t<0||t<(pictures.at(-1)?.t??-1)+.15)return
    const name='frame-'+String(pictures.length).padStart(4,'0')+'.jpg'
    pictures.push({t,name})
    writes.push(writeFile(out+'/'+name,Buffer.from(data,'base64')))
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:93,maxWidth:1920,maxHeight:1080,everyNthFrame:2})
  start=Date.now()*.001
  await page.evaluate(()=>{
    const v=longway.drive.state
    const start=performance.now()
    const samples=window.offroad=[]
    window.poll=setInterval(()=>{
      const {s,speed,travel,steering,brake,throttle,gear,offset,steer,assistance,recoveries,impact}=v
      const {camera,auto}=longway.rt.world
      samples.push({t:(performance.now()-start)/1000,s,speed,travel,steering,brake,throttle,gear,offset,steer,assistance,
        recoveries,impact,y:auto.car.position.y,ground:v.ground?.base,range:camera.position.distanceTo(auto.car.position),
        pitch:v.ground?.pitch,bank:v.ground?.bank,view:longway.director.lastShot?.view})
    },90)
  })
  const keys=page.keyboard
  const wait=(f,arg)=>page.waitForFunction(f,arg)
  await keys.down('w')
  await keys.down('d')
  await wait(()=>longway.drive.state.steer<-.69)
  // The old straight exit hits a half-buried boulder at X=12, s=52
  // (tested separately). Take a gamepad through the gap in the scree.
  // Test driver only: read telemetry, supply standard controller axes.
  // The game never receives a position, heading or waypoint from us.
  await page.evaluate(()=>{
    const pad={connected:true,mapping:'standard',buttons:Array.from({length:16},()=>({value:0})),axes:[0,0,0,0]}
    const axis=(x,zone)=>Math.sign(x)*(zone+Math.min(1,Math.abs(x))*(1-zone))
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value(){
      const v=longway.drive.state,p=v.ground
      let stick=1
      if(p){
        const path=43.42+.383*p.x-.00029*p.x*p.x
        const bearing=1.195+.00052*p.x+Math.atan((p.s-path)/(4.2+.26*v.speed))
        stick=(bearing+p.yaw+.235*v.yawRate+.064*v.lateral)*2.7
      }
      pad.axes[0]=axis(stick,.109)
      pad.buttons[7].value=axis(v.offset<31?.47:.85,.035)
      return [pad]
    }})
  })
  await keys.up('d')
  await keys.up('w')
  await wait(()=>longway.drive.state.offset>24)
  for(const id of [1,2,3,4,5,6,0]){
    if(id!==1)await keys.press('c')
    await wait(i=>longway.director.mode===i&&longway.director.lastShot?.view===i,id)
    await page.waitForTimeout(870)
    const sample=await page.evaluate(()=>window.offroad.at(-1))
    await page.screenshot({path:out+'/'+lenses[id].toLowerCase()+'.jpg',quality:94})
    cameras.push({id,...sample})
    console.log(lenses[id],Math.round(sample.offset),'m offset',sample.range.toFixed(2),'m eye distance')
  }
  await keys.down('w')
  await wait(()=>longway.drive.state.offset>100)
  await page.evaluate(()=>{delete navigator.getGamepads})
  await keys.up('w')
  await keys.down('s')
  await wait(()=>longway.drive.state.parked)
  await keys.up('s')
  await page.waitForTimeout(1400)
  const parked=await page.evaluate(()=>window.offroad.at(-1))
  assert.ok(Number.isFinite(parked.pitch)&&Number.isFinite(parked.bank))
  const home=await page.evaluate(()=>longway.drive.lastPavement)
  await keys.press('Backspace')
  await wait(()=>longway.drive.state.recoveries===1)
  await page.waitForTimeout(620)
  await cdp.send('Page.stopScreencast')
  await Promise.all(writes)
  const samples=await page.evaluate(()=>{clearInterval(window.poll);return window.offroad})
  await writeFile(out+'/frames.json',JSON.stringify({url,pictures,samples,cameras,parked,errors}))
  console.log(pictures.length,'frames',parked.offset,'m parked')
  assert.deepEqual(errors,[])
  assert.ok(pictures.length>=40)
  assert.ok(cameras.every(c=>c.view===c.id&&c.range<135&&c.range>.06&&c.speed>.4&&Number.isFinite(c.ground)))
  assert.ok(samples.every(row=>!row.assistance&&Number.isFinite(row.range)&&Number.isFinite(row.y)))
  assert.ok(parked.offset>100&&parked.speed===0&&parked.recoveries===0)
  assert.ok(samples.at(-1).recoveries===1&&samples.at(-1).speed===0&&samples.at(-1).offset<2)
  // Replay the exact parking coordinates through the document boundary
  // (also used by Continue here) and then switch cars via the real menu.
  const link=garageLink(page.url(),CAR,{...parked,player:true,ground:{base:parked.ground,pitch:parked.pitch,bank:parked.bank}},1,'high',false,home)
  await page.goto(link,{waitUntil:'domcontentloaded'})
  async function checkParked(id){
    await page.waitForFunction(()=>window.longway?.started&&!document.querySelector('#loader'),null,{timeout:180000})
    await page.waitForTimeout(740)
    const v=await page.evaluate(()=>{
      const {s,steer,offset,speed,assistance,recoveries,ground,chassis}=longway.drive.state
      return {s,steer,offset,speed,assistance,recoveries,base:ground?.base,car:chassis?'spyder':'targa'}
    })
    await page.screenshot({path:out+'/park-'+id+'.jpg',quality:94})
    assert.equal(v.car,id)
    assert.ok(v.speed===0&&!v.assistance&&!v.recoveries)
    assert.ok(Math.abs(v.base-parked.ground)<.3)
    for(const key of ['s','steer','offset'])assert.ok(Math.abs(v[key]-parked[key])<.001,key)
    console.log('Parked',v.car,v.offset.toFixed(3),'m',v.base.toFixed(3),'m elevation')
  }
  await checkParked(CAR)
  await page.locator('#settings').click()
  const other=CAR==='targa'?'spyder':'targa'
  // Keep RT, Scenic, reset and shift pressed through the actual
  // navigation. No old edge is a new command in the next document.
  await page.addInitScript(()=>{
    const buttons=Array.from({length:16},()=>({value:0}))
    for(const i of [3,7,8,12])buttons[i].value=1
    const pad={connected:true,mapping:'standard',buttons,axes:[0,0,0,0]}
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]})
    window.releasePad=()=>{for(const b of buttons)b.value=0}
  })
  await Promise.all([page.waitForURL(u=>u.searchParams.get('car')===other),page.locator('[data-car="'+other+'"]').click()])
  await checkParked(other)
  assert.equal(await page.evaluate(()=>longway.drive.state.awaitRelease),true)
  await page.evaluate(()=>window.releasePad())
  await wait(()=>!longway.drive.state.awaitRelease)
  await keys.press('Backspace')
  await wait(()=>longway.drive.state.recoveries===1)
  assert.ok(await page.evaluate(()=>Math.abs(longway.drive.state.offset)<2))
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
