// Two fresh navigations in one tab. Record the actual network graph for
// each leg, including the chosen sound bank and any late cabin imports.
import assert from 'node:assert/strict'
import {chromium,webkit,devices} from 'playwright'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
import {mkdir} from 'node:fs/promises'
const {URL_BASE='http://localhost:4493/',OUT='.cache/garage',WEBKIT,TOUCH}=process.env
await mkdir(OUT,{recursive:true})
const browser=WEBKIT?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const options=TOUCH?devices['iPhone 13']:{viewport:{width:1440,height:860}}
  const page=await browser.newPage(options)
  const errors=[],traffic=[]
  page.on('console',m=>{
    if(m.type()==='error'||/unavailable|WebGPU error/i.test(m.text()))errors.push(m.text())
  })
  page.on('pageerror',e=>errors.push(e.stack))
  page.on('request',req=>{if(/^https?:/.test(req.url()))traffic.push(new URL(req.url()).pathname)})
  await watchGPU(page)
  await muteSpeakers(page)
  const use=sel=>TOUCH?page.tap(sel):page.click(sel)
  async function ready(){
    await page.waitForFunction(()=>window.endlessRoad?.started||document.querySelector('#problem')?.textContent||document.body.innerText.includes('Unable to start'),null,{timeout:145000})
    if(!await page.evaluate(()=>!!window.endlessRoad?.started))
      throw Error(await page.evaluate(()=>document.body.innerText)+' '+errors.join(' '))
  }
  await page.goto(URL_BASE+'?cruise=1&s=1715&view=2&quality=low&car=targa')
  for(const id of ['targa','spyder']){
    await ready()
    const open=id==='spyder'
    const state=await page.evaluate(()=>{
      const app=window.endlessRoad,v=app.drive.state
      return [!!v.chassis,v.open,app.director.mode,v.s,app.sound.enabled]
    })
    assert.equal(state[0],open)
    assert.equal(state[1],open)
    assert.equal(state[2],2)
    assert.ok(state[3]>=1715)
    if(!state[4])await use('#sound')
    await page.waitForFunction(()=>window.endlessRoad.sound.ready!=null)
    const idle=await page.evaluate(async()=>{
      const sound=window.endlessRoad.sound
      await sound.ready
      return (await sound.samples)?.cuts?.idle[2]
    })
    assert.equal(idle,open?780:900)
    assert.equal(await page.isVisible('#problem'),false)
    await page.evaluate(()=>{window.endlessRoad.action('KeyQ')})
    await page.waitForFunction(()=>window.endlessRoad.drive.state.shift===1&&window.endlessRoad.drive.gear===3,null,{timeout:15000})
    await page.screenshot({path:OUT+'/'+id+'.jpg',quality:90})
    const files=traffic.filter(p=>/valdora|spyder-|targa\.glb|flat-four|otto\.flac|honey\.glb|claret\.glb|eight-cuts/.test(p))
    console.log({id,state,idle,files})
    assert.ok(files.some(p=>p.includes(open?'valdora.glb':'targa.glb')))
    assert.ok(!files.some(p=>(open?/targa\.glb|flat-four|honey\.glb|claret\.glb/:/valdora|spyder-|otto\.flac|eight-cuts/).test(p)))
    await use('#settings')
    await page.waitForSelector('#panel:not([hidden])')
    assert.equal(await page.locator('#top').isVisible(),!open)
    await page.waitForFunction(()=>document.querySelector('#panel').getAnimations().length===0)
    await page.screenshot({path:OUT+'/settings-'+id+'.jpg',quality:90})
    assert.equal(await page.getAttribute('[data-car='+id+']','aria-pressed'),'true')
    if(!open){
      // The downshift gave control to the driver. Put the second car
      // back in the same rolling fourth-gear setup before testing it.
      await page.evaluate(()=>window.endlessRoad.action('KeyR'))
      await page.waitForFunction(()=>window.endlessRoad.drive.state.assistance)
      traffic.length=0
      await Promise.all([page.waitForURL(/car=spyder/),use('[data-car=spyder]')])
    }
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
