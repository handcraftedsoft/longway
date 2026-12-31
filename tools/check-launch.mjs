// One real neutral drop through the keyboard, with no simulation hooks.
// Use this in both renderers and with both car selections.
import {chromium} from 'playwright'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const {URL_BASE='http://localhost:4178/',OUT='.cache/launch',CAR='targa',GL='',DIRT='',VIEW=1}=process.env
const out=OUT+'/'+CAR+(GL?'-gl':'-gpu')+(DIRT?'-gravel':'')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  await watchGPU(page)
  await muteSpeakers(page,true)
  page.setDefaultTimeout(16000)
  page.on('pageerror',e=>errors.push(e.stack?.slice(0,600)||e.message))
  page.on('console',m=>{
    if(m.type()==='error'&&errors.length<6){errors.push(m.text().slice(0,800));console.log(errors.at(-1))}
  })
  const query=new URLSearchParams({intro:0,quality:'high',s:DIRT?963:40,view:VIEW,car:CAR})
  if(GL)query.set('renderer','webgl2')
  const url=URL_BASE+'?'+query
  console.log(url)
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.longway?.started&&!document.querySelector('#loader')||
    document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open,null,{timeout:180000})
  assert.equal(await page.locator('#problem').textContent(),'')
  const key=page.keyboard
  const wait=(f,arg)=>page.waitForFunction(f,arg)
  if(DIRT){
    await key.down('w')
    await key.down('d')
    await wait(()=>longway.drive.state.steer<-.68)
    await key.up('d')
    await wait(()=>longway.drive.state.offset>5.1)
    await key.up('w')
    await key.down('s')
    await wait(()=>longway.drive.state.speed<.016)
    await key.up('s')
  }
  await key.press('0')
  await wait(()=>!longway.drive.state.gear&&longway.drive.state.shift===1)
  await key.down('w')
  await wait(()=>longway.drive.state.rpm>(longway.drive.state.chassis?.redline??5800)*.99)
  const cdp=await page.context().newCDPSession(page)
  const frames=[],jobs=[]
  let start
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    if(!start||metadata.timestamp<start)return
    const t=metadata.timestamp-start
    const name='frame-'+String(frames.length).padStart(4,'0')+'.jpg'
    frames.push({t,name})
    jobs.push(writeFile(out+'/'+name,Buffer.from(data,'base64')))
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:93,maxWidth:1920,maxHeight:1080,everyNthFrame:1})
  start=Date.now()*.001
  const read=page.evaluate(async()=>{
    const rows=[],app=longway,v=app.drive.state,t=performance.now()
    while(performance.now()-t<6150){
      const {s,speed,gear,rpm,rearTravel,rolling,rearSpeed,loose,wheelspin,offset,steer,travel,assistance,recoveries,impact}=v
      const auto=app.rt.world.auto
      rows.push({t:(performance.now()-t)/1000,s,speed,gear,rpm,rearTravel,rolling,rearSpeed,loose,wheelspin,offset,
        steer,travel,assistance,recoveries,impact,marks:auto.traces?.skids,quads:auto.traces?.count,
        front:auto.wheels[0].pivot.rotation.x,rear:auto.wheels[1].pivot.rotation.x,
        x:auto.car.position.x,y:auto.car.position.y,z:auto.car.position.z})
      await new Promise(requestAnimationFrame)
    }
    return rows
  })
  await page.waitForTimeout(420)
  await key.press('1')
  await page.waitForTimeout(2830)
  await key.up('w')
  const samples=await read
  await cdp.send('Page.stopScreencast')
  await Promise.all(jobs)
  await writeFile(out+'/frames.json',JSON.stringify({url,pictures:frames,samples,errors}))
  const peak=field=>Math.max(...samples.map(r=>r[field]||0))
  const peakQuads=Math.max(...samples.map(r=>(r.quads||0)-Math.max(0,2*((r.marks||0)-1))))
  console.log(frames.length,'frames',peak('rpm'),'rpm',peak('wheelspin'),'m/s slip',peak('marks'),'records',peakQuads,'particles',peak('loose'),'loose')
  assert.deepEqual(errors,[])
  assert.ok(samples.some(r=>r.gear===0&&r.rpm>=5700&&r.speed<.06))
  assert.ok(peak('wheelspin')>3&&samples.some(r=>r.gear===1&&r.rearSpeed>r.speed+2&&Math.abs(r.rear-r.front)>1))
  assert.ok(peakQuads>2)
  if(DIRT)assert.ok(peak('loose')>.98&&peak('marks')===0)
  else assert.ok(!peak('loose')&&peak('marks')>5)
  assert.ok(!samples.some(r=>r.assistance||r.recoveries))
}finally{
  await browser.close()
}
