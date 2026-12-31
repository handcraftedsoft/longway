// Simulate a suspended phone tab. Headless browsers report both pages
// visible, so control document visibility but leave navigation, GPU
// ownership, the message channel and renderer disposal genuine.
import assert from 'node:assert/strict'
import {chromium,webkit,devices} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'

const {URL_BASE='http://localhost:4493/',OUT='.cache/handoff',WEBKIT}=process.env
await mkdir(OUT,{recursive:true})
const browser=WEBKIT?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const context=await browser.newContext({...devices['iPhone 13'],viewport:{width:844,height:390}})
  const errors=[]
  async function open(href){
    const p=await context.newPage()
    await watchGPU(p)
    await muteSpeakers(p)
    p.setDefaultTimeout(105000)
    p.on('pageerror',e=>errors.push(e.stack))
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await p.addInitScript(()=>{
      window.showTab=visible=>{
        Object.defineProperties(document,{
          visibilityState:{value:visible?'visible':'hidden',configurable:true},
          hidden:{value:!visible,configurable:true}
        })
        document.dispatchEvent(new Event('visibilitychange'))
      }
      window.destroyed=0
      const destroy=GPUDevice.prototype.destroy
      GPUDevice.prototype.destroy=function(){window.destroyed++;return destroy.call(this)}
    })
    await p.goto(URL_BASE+href)
    return p
  }
  const ready=p=>p.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.settled)
  const first=await open('?cruise=1&view=2&s=13540&branch=pass&u=650&quality=low&car=spyder&paused')
  await ready(first)
  const state=()=>first.evaluate(()=>{
    const {drive,director,quality,paused}=endlessRoad
    const {u,s,branch,chassis}=drive.state
    return [branch,+u.toFixed(2),+s.toFixed(2),!!chassis,director.mode,quality,paused]
  })
  const before=await state()
  assert.equal(before[0],'pass')
  assert.equal(before[3],true)
  await first.evaluate(()=>showTab(false))
  await first.waitForTimeout(180)
  assert.equal(await first.evaluate(()=>destroyed),0)
  const next=await open('?view=1&s=305&quality=low&car=targa&paused')
  await first.waitForFunction(()=>destroyed===1)
  await ready(next)
  assert.equal(await first.locator('#recover').isVisible(),false)
  await next.evaluate(()=>showTab(false))
  await first.evaluate(()=>showTab(true))
  await first.getByRole('button',{name:'Continue here'}).waitFor()
  await first.screenshot({path:OUT+'/parked.jpg'})
  await first.getByRole('button',{name:'Continue here'}).tap()
  await first.waitForURL(/rolling=1/)
  await ready(first)
  await next.waitForFunction(()=>destroyed===1)
  assert.deepEqual(await state(),before)
  assert.equal(await first.evaluate(()=>!!window.roadIntro||destroyed!==0),false)
  await first.locator('#loader').waitFor({state:'detached'})
  await first.screenshot({path:OUT+'/resumed.jpg'})
  // Hand the GPU back the other way. The second tab was a manual
  // drive, so Continue must preserve its parking place and controls.
  await first.evaluate(()=>showTab(false))
  await next.evaluate(()=>showTab(true))
  await next.getByRole('button',{name:'Continue here'}).tap()
  await next.waitForURL(/park=/)
  await ready(next)
  await first.waitForFunction(()=>destroyed===1)
  assert.deepEqual(await next.evaluate(()=>{
    const {drive,director,paused}=endlessRoad
    const {s,speed,assistance,recoveries}=drive.state
    return [s,speed,assistance,recoveries,director.mode,paused]
  }),[305,0,false,0,1,true])
  assert.deepEqual(errors,[])
  console.log('Restored',before,'after both device releases, without replaying the film')
}finally{await browser.close()}
