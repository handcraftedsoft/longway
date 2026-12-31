// Exercise the shipped input path and camera changes. No state injection,
// simulation ticks or camera overrides. Gamepad values stand in for hardware.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium,devices} from 'playwright'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import {lenses} from '../src/director.js'

const {URL_BASE='http://127.0.0.1:4180/',OUT='.cache/manual',PHONE='',GL='',CAR='targa',LANDSCAPE=''}=process.env
const tag=CAR+'-'+(PHONE?'phone':'desktop')+'-'+(GL?'gl':'gpu')+(LANDSCAPE?'-wide':'')
await mkdir(OUT,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
const errors=[],log=[]
try{
  const page=await browser.newPage(PHONE?{...devices['iPhone 16 Pro Max'],viewport:LANDSCAPE?{width:844,height:390}:{width:393,height:852}}:
    {viewport:{width:1920,height:1080},deviceScaleFactor:1})
  page.setDefaultTimeout(20000)
  await watchGPU(page)
  await muteSpeakers(page,true)
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,260))})
  page.on('crash',()=>errors.push('Tab crashed'))
  const wait=(f,x)=>page.waitForFunction(f,x)
  const press=key=>page.keyboard.press(key)
  const reading=()=>page.evaluate(()=>{
    const {drive:{state:v},director,rt}=longway
    const {s,u,branch,travel,speed,gear,automatic,assistance,cruise,rpm,throttle,steering,brake,
      handbrake,steer,offset,recoveries,longitudinal,yawRate}=v
    return {s,u,branch,travel,speed,gear,automatic,assistance,cruise,rpm,throttle,steering,brake,
      handbrake,steer,offset,recoveries,longitudinal,yawRate,view:director.active(v),shot:director.lastShot?.view,
      pixels:[rt.profile.w,rt.profile.h],kmh:document.querySelector('#speed b').textContent,
      indicator:v.hands.want,horn:v.visits.honked}
  })
  const shot=async name=>{
    const record=await reading()
    log.push({name,...record})
    console.log(name,record.view,record.gear,record.kmh,record.offset.toFixed(3),record.pixels)
    await page.screenshot({path:OUT+'/'+tag+'-'+name+'.jpg',quality:94,scale:'css'})
    return record
  }
  const ui=async()=>{
    const blocked=await page.evaluate(()=>{
      const selectors=['#playing','#pilot','#lens','#lower','#higher','#gearbox','#leftLamp','#rightLamp',
        '#wipe','#honk','#handbrake','#rescue','[data-pedal="throttle"]','[data-pedal="brake"]']
      if(document.querySelector('.touch')&&innerHeight<=490)selectors.push('[data-spur="harbour"]','[data-spur="pass"]')
      const clipped=[]
      for(const s of selectors){
        const e=document.querySelector(s)
        if(!e.offsetWidth)continue
        const {x,y,width:w,height:h}=e.getBoundingClientRect()
        const found=document.elementFromPoint(x+w*.5,y+h*.5)
        const note=document.querySelector('#notice.show')?.getBoundingClientRect()
        if(note&&note.right>x&&note.left<x+w&&note.bottom>y&&note.top<y+h)
          clipped.push({s,x,y,w,h,by:'notice'})
        if(!e.contains(found)||x<0||x+w>innerWidth||y<0||y+h>innerHeight)clipped.push({s,x,y,w,h,by:found?.outerHTML.slice(0,100)})
      }
      if(!document.querySelector('#zones').hidden){
        const rect=s=>document.querySelector(s).getBoundingClientRect()
        const look=rect('#look-zone'),steer=rect('#steer-pad')
        const pedals=[rect('[data-pedal="throttle"]'),rect('[data-pedal="brake"]')]
        if(look.bottom>innerHeight/2||look.width<95||steer.top<innerHeight/2||steer.width<80||
          pedals.some(p=>p.top<innerHeight/2||p.left<=steer.right))clipped.push({look,steer,pedals})
      }
      return clipped
    })
    if(blocked.length)errors.push({viewport:page.viewportSize(),blocked})
  }
  const advance=async sec=>{
    const time=await page.evaluate(()=>longway.drive.state.time)
    await wait(t=>longway.drive.state.time>=t,time+sec)
  }
  const focus=async i=>{
    await wait(i=>longway.director.mode===i&&longway.director.lastShot?.view===i,i)
    await advance(.42)
  }
  const gear=async n=>wait(n=>longway.drive.state.shift===1&&longway.drive.state.gear===n,n)
  const query=new URLSearchParams({intro:0,quality:PHONE?'low':'high',car:CAR})
  if(GL)query.set('renderer','webgl2')
  await page.goto(URL_BASE+'?'+query,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.longway?.started&&!document.querySelector('#loader')||
    document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open,null,{timeout:180000})
  assert.equal(await page.locator('#problem').textContent(),'')
  await advance(1.32)
  const start=await shot('start')
  assert.ok(!start.assistance&&!start.automatic&&!start.cruise)
  assert.equal(start.view,1)
  assert.equal(start.speed,0)
  assert.equal(start.gear,1)
  await ui()
  if(!PHONE){
    await press('m')
    await press('j')
    await press(',')
    await advance(.42)
    assert.equal((await reading()).indicator,-1)
    await press('.')
    await press('b')
    await advance(.43)
    const signal=await shot('right')
    assert.ok(signal.indicator===1&&Number.isFinite(signal.horn))
    await press('.')
    await page.keyboard.down('w')
    await wait(()=>longway.drive.state.speed>=6.2)
    await press('e')
    await gear(2)
    const moving=await shot('second')
    assert.ok(moving.speed>=6&&moving.gear===2&&!moving.assistance)
    assert.ok(Math.abs(+moving.kmh-3.6*moving.speed)<2)
    await page.keyboard.down('d')
    await advance(.13)
    await page.keyboard.up('d')
    assert.ok((await reading()).yawRate<0)
    await page.keyboard.up('w')
    await page.keyboard.down('s')
    await wait(()=>longway.drive.state.speed===0)
    await page.keyboard.up('s')
    await press('0')
    await gear(0)
    await press('q')
    await gear(-1)
    await page.keyboard.down('w')
    await advance(1.6)
    assert.ok((await shot('reverse')).longitudinal<-1)
    await page.keyboard.up('w')
    await press('Backspace')
    await advance(.24)
    const reset=await reading()
    assert.ok(reset.speed===0&&reset.gear===1&&reset.recoveries===1)
    await page.evaluate(()=>{
      const pad=window.testPad={axes:[-.37],connected:true,buttons:Array.from({length:16},()=>({value:0}))}
      pad.buttons[7].value=.68
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]})
    })
    await advance(.84)
    const pad=await reading()
    assert.ok(pad.steering<-.2&&pad.throttle>.57&&pad.throttle<.7&&pad.speed>.6)
    await page.evaluate(()=>{
      testPad.buttons[0].value=.75
      testPad.buttons[7].value=0
      testPad.buttons[14].value=1
    })
    await advance(.43)
    const handbrake=await shot('handbrake')
    assert.ok(handbrake.automatic&&handbrake.handbrake>.69)
    await page.evaluate(()=>{delete navigator.getGamepads})
    await press('Backspace')
    await press('v')
    await press('w')
    await page.keyboard.down('w')
    await wait(()=>longway.drive.state.speed>3.5)
    await page.keyboard.up('w')
    for(const i of [1,2,3,4,5,6,0]){
      if(i!==1)await press('c')
      await focus(i)
      const pose=await shot(lenses[i].toLowerCase())
      assert.ok(pose.view===i&&pose.shot===i&&!pose.assistance&&!pose.cruise&&pose.speed>.3)
    }
    await press('r')
    await advance(1)
    assert.ok((await reading()).cruise)
    await press('r')
    await advance(3.2)
    assert.ok(!(await reading()).assistance)
  }else{
    const hint=page.locator('#touch-hint')
    assert.ok(await hint.isVisible())
    assert.ok(await hint.evaluate(e=>{
      const r=e.getBoundingClientRect()
      return r.left>=0&&r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth
    }))
    await wait(()=>document.querySelector('#touch-hint').hidden)
    assert.equal(await page.evaluate(()=>localStorage.getItem('longway.touchZones')),'1')
    await shot('zones')
    // Return to the portrait fixture before its two-finger drag checks.
    if(LANDSCAPE){
      await page.setViewportSize({width:393,height:852})
      await advance(.75)
      await ui()
    }
    const cdp=await page.context().newCDPSession(page)
    // A non-empty CDP touchEnd identifies the finger being lifted.
    // Empty ends the whole gesture. Keep the first thumb on the gas.
    const dispatch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    const middle=async(selector,id)=>{
      const {x,y,width,height}=await page.locator(selector).boundingBox()
      return {x:x+width*.5,y:y+height*.5,id}
    }
    async function parkingLock(width){
      // Start on the left chevron, not the centre of the pad. Verify
      // that the bezel leaves enough room for the full steering rack.
      const box=await page.locator('#steer-pad').boundingBox()
      const thumb={id:23,x:box.x+15,y:box.y+box.height/2}
      await dispatch('touchStart',thumb)
      await dispatch('touchMove',{...thumb,x:4})
      await advance(.62)
      const left=await shot('lock-'+width)
      assert.ok(left.steering<-.96&&left.speed===0&&left.throttle===0&&left.brake===0)
      assert.equal(await page.evaluate(()=>longway.director.look.held),false)
      await dispatch('touchEnd')
      await advance(.44)
      assert.ok(Math.abs((await reading()).steering)<.04)
    }
    async function chooseWhileMoving(i){
      const gas=await middle('[data-pedal="throttle"]',17)
      const lens=await middle('#lens',18)
      await dispatch('touchStart',gas)
      await advance(.34)
      await dispatch('touchStart',lens)
      await dispatch('touchEnd',lens)
      await page.locator('#views').waitFor({state:'visible'})
      await advance(.3)
      const view=await middle('#views [data-view="'+i+'"]',19)
      await dispatch('touchStart',view)
      await dispatch('touchEnd',view)
      await focus(i)
      const changed=await shot('driving-view-'+i)
      assert.ok(changed.view===i&&changed.speed>.1&&changed.throttle>.6&&!changed.assistance)
      assert.ok(await page.locator('#views').isHidden())
      await dispatch('touchEnd')
      await advance(.5)
      assert.ok((await reading()).throttle<.02)
      await page.locator('#rescue').tap()
      await advance(.22)
      assert.equal((await reading()).speed,0)
    }
    // Cross the dividing line from both sides with two fingers down.
    // Neither role is allowed to switch when the fingers travel.
    const steerPad=await middle('#steer-pad',7)
    const gaze={id:8,x:225,y:287}
    await dispatch('touchStart',steerPad)
    await dispatch('touchStart',gaze)
    await dispatch('touchMove',{...steerPad,x:steerPad.x-36,y:314},{...gaze,x:251,y:540})
    await advance(.47)
    const cross=await shot('cross')
    assert.ok(cross.steering<-.34&&cross.throttle===0&&cross.brake===0&&cross.speed===0)
    assert.ok(await page.evaluate(()=>longway.director.look.held))
    await dispatch('touchEnd')
    await advance(.58)
    assert.ok(!await page.evaluate(()=>longway.director.look.held))
    const gas=await middle('[data-pedal="throttle"]',2)
    const start={id:1,x:75,y:455}
    const wheel={...start,x:97}
    await dispatch('touchStart',start)
    await dispatch('touchStart',gas)
    await dispatch('touchMove',wheel,{...gas,y:gas.y+20})
    await advance(.58)
    const touch=await shot('touch')
    assert.ok(touch.steering>.19&&touch.steering<.42&&touch.throttle>.46&&touch.throttle<.55&&touch.speed>.1)
    await dispatch('touchMove',start,{...gas,y:gas.y-30})
    await advance(1.2)
    const shift=await middle('#higher',3)
    await dispatch('touchStart',shift)
    await dispatch('touchEnd',shift)
    await gear(2)
    assert.ok((await reading()).throttle>.8)
    await dispatch('touchEnd')
    await advance(.48)
    assert.ok((await reading()).throttle<.02)
    await page.locator('#rescue').tap()
    await advance(.22)
    assert.equal((await reading()).speed,0)
    for(const [width,height] of [[320,568],[844,390],[956,440],[568,320],[390,844]]){
      if(width===844||width===390){
        // Leave all three roles captured across a physical rotation.
        // In particular the old pedal must not stay down while its
        // replacement is shown at the other end of the display.
        const wheel=await middle('#steer-pad',24)
        const gas=await middle('[data-pedal="throttle"]',25)
        const eye={id:26,x:159,y:123}
        await dispatch('touchStart',wheel)
        await dispatch('touchStart',gas)
        await dispatch('touchStart',eye)
        await dispatch('touchMove',{...wheel,x:wheel.x-37},gas,{...eye,x:188})
        await advance(.4)
        const held=await reading()
        assert.ok(held.throttle>.5&&held.steering<-.27)
        assert.ok(await page.evaluate(()=>longway.director.look.held))
      }
      await page.setViewportSize({width,height})
      await advance(.75)
      if(width===844||width===390){
        const released=await shot('rotated-'+width)
        assert.ok(released.throttle<.02&&Math.abs(released.steering)<.05)
        assert.ok(!await page.evaluate(()=>longway.director.look.held))
        await dispatch('touchEnd')
        await page.locator('#rescue').tap()
        await advance(.38)
      }
      if(width===956){
        await page.locator('#rescue').tap()
        await page.locator('#notice.show').waitFor()
        await advance(.42)
      }
      await ui()
      await shot('layout-'+width)
      await parkingLock(width)
      if(width===844)await chooseWhileMoving(2)
      if(width===390)await chooseWhileMoving(1)
    }
    await page.locator('#gearbox').tap()
    assert.ok((await reading()).automatic)
    await page.locator('#pilot').tap()
    await advance(.3)
    assert.ok((await reading()).cruise)
    await page.locator('#pilot').tap()
    assert.ok(!(await reading()).assistance)
  }
  assert.deepEqual(errors,[])
}finally{
  console.log('Errors',JSON.stringify(errors))
  await writeFile(OUT+'/'+tag+'.json',JSON.stringify({log,errors},null,2))
  await browser.close()
}
