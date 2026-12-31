// Exercise the late-loaded batch through actual movement, input,
// camera changes and navigation cuts, including mobile WebKit.
import assert from 'node:assert/strict'
import {chromium,webkit,devices} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
const {WEBKIT,TOUCH,QUALITY='low',W,CLOSEUPS,URL_BASE='http://localhost:4493/',CAR='targa',OUT='.cache/contact'}=process.env
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await browser.newPage(TOUCH?{...devices['iPhone 13'],viewport:{width:844,height:390}}:
    {viewport:W?{width:+W,height:Math.round(W*9/16)}:{width:1496,height:846}})
  const errors=[]
  await watchGPU(p)
  await muteSpeakers(p,true)
  p.on('pageerror',e=>errors.push(e.stack))
  p.on('console',m=>{if(m.type()==='error'||/unavailable|WebGPU error|uncaptured|skipping optional/i.test(m.text()))errors.push(m.text())})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
  const shot=name=>p.screenshot({path:OUT+'/'+name+'.jpg',scale:'css',quality:95})
  p.setDefaultTimeout(42000)
  const inspect=async plan=>{
    // Pause the actual drive and use the game's still exposures to check
    // both contact patches from outside the usual camera envelope.
    await p.evaluate(()=>{
      const game=endlessRoad
      game.pause(true)
      game.action('KeyH')
      const original=game.director.frame
      window.restoreView=()=>{game.director.frame=original;game.pause(false)}
      game.director.frame=function(...args){
        const f=original.apply(this,args)
        return window.closeup?{...f,shot:window.closeup,cut:true}:f
      }
    })
    for(const [name,back,side,height,fov,target] of plan){
      await p.evaluate(shot=>{window.closeup=shot;endlessRoad.redraw()},{back,side,height,fov,target})
      await p.waitForFunction(()=>endlessRoad.settled)
      await shot(name)
    }
    await p.evaluate(()=>window.restoreView())
  }
  const stats=()=>p.evaluate(()=>{
    const {drive,rt}=endlessRoad,v=drive.state,q=rt.world.auto.traces
    return [v.s,v.offset,v.speed,v.brake,q?.count,q?.skids,v.screen.snow].map(x=>+x?.toFixed(3))
  })
  try{
    await p.goto(URL_BASE+'?cruise=1&s=810&quality='+QUALITY+'&view=1&car='+CAR+(CLOSEUPS?'&intro=0&clean':''))
    await p.waitForFunction(()=>window.endlessRoad?.started,null,{timeout:120000})
    const [ready,cold]=await p.evaluate(()=>[!!endlessRoad.rt.world.auto.traces,endlessRoad.rt.profile.cold])
    // Desktop High also needs the pair of tyre marks on the very
    // first launch. Compact and other tiers keep the cold-driver rule.
    const high=await p.evaluate(()=>!endlessRoad.rt.world.views.compact&&endlessRoad.quality==='high')
    if(high)assert.equal(ready,true,'Desktop High needs tyre marks at launch')
    else assert.equal(ready,cold,'Only slow compilers need the weather batch before driving')
    await p.waitForFunction(()=>endlessRoad.drive.state.s>=935)
    await p.keyboard.down('ArrowRight')
    await p.waitForFunction(()=>endlessRoad.drive.state.offset>3.13)
    await p.waitForFunction(()=>endlessRoad.rt.world.auto.traces?.count>=9)
    console.log('loose',await stats())
    await shot('verge')
    if(CLOSEUPS){
      await inspect([['loose',5.6,2.1,1.44,39,[.61,.39,1.8]]])
      await p.keyboard.down('ArrowRight')
    }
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
    if(CLOSEUPS)await inspect([
      ['seal',5,1.07,1.25,35,[.48,.112,2.65]],
      ['trail',8.62,-.35,4.8,46,[0,0,5.]],
      ['approach',17.6,2.18,1.21,42,[0,.34,6.2]],
      ['tread',4.1,1.4,.56,27,[.671,.154,1.385]]
    ])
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
