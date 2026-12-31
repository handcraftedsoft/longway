// Real controls and a real worker over the production bundle. Exercise
// the junction as it goes past, a long-distance cut, a southbound leg
// and the merge. Run WEBKIT=1 TOUCH=1 for the iPhone viewport.
import {webkit,chromium,devices} from 'playwright'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {path,turns} from '../src/turnoffs.js'
import {soilLayout} from '../src/sod.js'
import {LANE} from '../src/route.js'
const {WEBKIT,TOUCH,CAR='targa',URL_BASE='http://localhost:4493/',OUT='.cache/turnoffs'}=process.env
await mkdir(OUT,{recursive:true})
const b=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await b.newPage(TOUCH?devices['iPhone 13']:{viewport:{width:1440,height:840}})
  const errors=[],files=[],metrics=[]
  // Give the module worker a distinct URL, as on iOS. The dynamic
  // districts still resolve their imports relative to the plain file.
  // A second entry evaluation used to erase the compact mobile profile.
  if(TOUCH)await p.addInitScript(()=>{
    window.tiles=[]
    window.Worker=class extends Worker {
      constructor(src,options){
        const url=new URL(src,location.href)
        const terrain=url.pathname.includes('/tiles.worker')
        if(terrain)url.searchParams.set('entry','mobile')
        super(terrain?url:src,options)
        if(terrain)this.addEventListener('message',({data:t})=>{
          if(t.ground)tiles.push({id:t.id,bytes:t.sod.byteLength,vertices:t.ground.p.length/3})
        })
      }
    }
  })
  p.on('console',m=>{if(m.type()==='error'||/unavailable|WebGPU error|Could not load|Keeping the current/.test(m.text()))errors.push(m.text().slice(0,255))})
  p.on('pageerror',e=>errors.push(e.stack))
  p.on('response',r=>{
    if(r.status()>=400)errors.push(r.status()+' '+r.url())
    if(/^https?:/.test(r.url()))files.push(new URL(r.url()).pathname)
  })
  p.on('crash',()=>errors.push('Web content process ended'))
  await watchGPU(p)
  await muteSpeakers(p,true)
  p.setDefaultTimeout(85000)
  const use=selector=>TOUCH?p.tap(selector):p.click(selector)
  async function shot(name){
    await p.waitForTimeout(420)
    await p.screenshot({path:OUT+'/'+name+'.jpg',scale:'css',quality:90})
  }
  async function arrive(id,u){
    await p.evaluate(([id,u])=>endlessRoad.seek(0,id,u),[id,u])
    await p.waitForFunction(id=>endlessRoad.drive.state.branch===id&&!document.querySelector('#road').classList.contains('changing'),id)
  }
  async function observe(name){
    const stats=await p.evaluate(async()=>{
      const {rt,drive,cadence}=endlessRoad
      const start=performance.now(),frame=rt.profile.frame,drops=cadence.drops,ms=[],counts=[]
      let old=frame,maxOff=0
      while(performance.now()-start<3610){
        await new Promise(requestAnimationFrame)
        if(rt.profile.frame!==old){
          old=rt.profile.frame
          ms.push(rt.profile.ms)
          counts.push(rt.profile.draws)
          maxOff=Math.max(maxOff,Math.abs(drive.state.offset-1.63))
        }
      }
      ms.sort((a,b)=>a-b)
      const {s,u,branch,offset,wheel}=drive.state
      return {s,u,branch,offset,wheel,maxOff,fps:(old-frame)*1e3/(performance.now()-start),median:ms[ms.length>>1],
        p95:ms[Math.floor(ms.length*.95)],drops:cadence.drops-drops,draws:Math.max(...counts)}
    })
    metrics.push({name,...stats})
    console.log(name,stats.fps.toFixed(1)+'fps',stats.p95?.toFixed(1)+'ms at p95',stats.drops,'drops')
    assert.ok(stats.maxOff<.24&&Math.abs(stats.offset-LANE)<.24)
    assert.ok(stats.fps>=21.9&&stats.p95<1000/24)
  }
  try{
    await p.goto(URL_BASE+'?cruise=1&s=5315&view=1&quality=low&car='+CAR)
    await p.waitForFunction(()=>window.endlessRoad?.started)
    await p.waitForSelector('#junction')
    assert.ok(!files.some(f=>/lario\.mp3|torri\.mp3/.test(f)))
    assert.ok(!files.some(f=>f.includes('/gusela')),'Pass survey downloaded at the harbour')
    await shot('junction')
    await use('#sound')
    await p.waitForFunction(()=>!!endlessRoad.sound.live)
    await use('#junction')
    assert.equal(await p.getAttribute('#junction','aria-pressed'),'true')
    await p.keyboard.press('t')
    assert.equal(await p.getAttribute('#junction','aria-pressed'),'false')
    await use('#junction')
    await shot('turning')
    await p.waitForFunction(()=>endlessRoad.drive.state.branch==='harbour')
    assert.ok(!await p.isVisible('#junction'))
    await p.waitForFunction(()=>endlessRoad.sound.cue==='harbour')
    await arrive('harbour',402)
    await shot('promenade')
    await observe('Promenade')
    await arrive('harbour',531)
    await shot('quay')
    await observe('Bell tower')
    await arrive('harbour',path('harbour',0).length-22)
    await p.waitForFunction(()=>!endlessRoad.drive.state.branch)
    await p.waitForFunction(()=>endlessRoad.drive.state.s>6442&&!endlessRoad.sound.cue)
    if(TOUCH)await p.touchscreen.tap(150,120)
    else await p.mouse.move(100,150)
    for(const {id,name} of turns){
      const choice='[data-spur='+id+']'
      await use(choice)
      await p.waitForFunction(()=>document.querySelector('#turnPhoto').naturalWidth>0)
      await shot('note-'+id)
      assert.equal(await p.innerText('#turnTitle'),name)
      if(id==='harbour')await use('#turnClose')
    }
    await use('#turnDrive')
    await p.waitForFunction(()=>endlessRoad.drive.state.branch==='pass'&&!document.querySelector('#road').classList.contains('changing'))
    await p.waitForFunction(()=>endlessRoad.sound.cue==='pass')
    await shot('climb')
    const r=await p.locator('#track').boundingBox()
    const x=r.x+r.width*.222,y=r.y+r.height/2
    if(TOUCH)await p.touchscreen.tap(x,y)
    else{
      await p.mouse.move(x+59,y)
      await p.mouse.down()
      await p.mouse.move(x,y,{steps:5})
      await p.mouse.up()
    }
    await p.waitForFunction(()=>endlessRoad.drive.state.u>568&&!document.querySelector('#road').classList.contains('changing'))
    const leg=await p.evaluate(()=>endlessRoad.drive.state.s)
    await shot('profile')
    await observe('Southbound')
    assert.ok(await p.evaluate(()=>endlessRoad.drive.state.s)<leg)
    if(TOUCH)await p.setViewportSize({width:844,height:390})
    await arrive('pass',1318)
    await shot('refuge')
    const surveys=files.filter(f=>f.includes('/gusela')).map(f=>f.split('/').pop())
    assert.deepEqual(surveys,[TOUCH?'gusela-small.bin':'gusela.bin'])
    await observe('Refuge')
    await arrive('pass',1499)
    await use('#returnRoad')
    await p.waitForFunction(()=>!endlessRoad.drive.state.branch&&endlessRoad.drive.state.s>=14430)
    await p.waitForFunction(()=>!endlessRoad.sound.cue)
    await shot('return')
    if(TOUCH){
      const tiles=await p.evaluate(()=>window.tiles)
      const {width,height}=soilLayout(true)
      assert.ok(tiles.some(t=>t.id===31)&&tiles.some(t=>t.id===80),'Missing branch survey')
      for(const t of tiles){
        assert.equal(t.bytes,2*width*height,'Lost the mobile stamp size at tile '+t.id)
        assert.ok(t.vertices<32000,'Desktop terrain on the phone at tile '+t.id)
      }
    }
    for(const file of [/lario\.mp3/,/torri\.mp3/,/borghi/,/district-/,/giau-/,/dolomite-/,/scene-/])assert.ok(files.some(f=>file.test(f)),String(file))
    assert.deepEqual(errors,[])
  }finally{
    await writeFile(OUT+'/report.json',JSON.stringify({metrics,errors,files},null,2))
    if(errors.length)console.error(errors)
  }
}finally{await b.close()}
