// Capture the public game's fixed 16:9 cameras with the visible player
// renderer. No film-only cameras, lighting or colour pipeline.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import assert from 'node:assert/strict'

const {WEBKIT,OUT='.cache/desktop',CAR='spyder',W=1920,QUALITY='high',LIVE,SHOTS,URL_BASE='http://localhost:4493/'}=process.env
const width=+W,height=Math.round(width*9/16)
const plan=SHOTS?JSON.parse(SHOTS):[
  ['basin',305,3],['front',305,5],['dashboard',305,2],
  ['entrance','harbour',4,377],['promenade','harbour',1,454],
  ['piazza','harbour',1,511],['porto','harbour',6,523],
  ['cab','harbour',2,597],['quay','harbour',1,622],
  ['switchback','pass',1,464],['pinnacles','pass',4,916],
  ['summit','pass',1,1320],['lookout','pass',2,1345],['descent','pass',6,1640]
]
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  const errors=[],reports=[]
  await mkdir(OUT,{recursive:true})
  await muteSpeakers(p,true)
  await watchGPU(p)
  p.on('console',m=>{if(m.type()==='error'||/unavailable|WebGPU error|Could not load|Keeping the current/.test(m.text()))errors.push(m.text().slice(0,360))})
  p.on('pageerror',e=>errors.push(String(e.stack||e)))
  p.on('crash',()=>errors.push('Page crashed'))
  p.setDefaultTimeout(85000)
  try{
    await p.goto(URL_BASE+'?clean&intro=0&quality='+QUALITY+'&car='+CAR+'&view=1&s=305'+(LIVE?'':'&paused'))
    await p.waitForFunction(()=>window.endlessRoad?.started)
    await p.waitForFunction(()=>endlessRoad.settled||!endlessRoad.paused)
    assert.equal(await p.evaluate(()=>endlessRoad.quality),QUALITY)
    // Timing runs can force a new fragment specialization after the
    // opening road, independent of the Metal driver cache. Never use
    // the resulting pictures for look development or the gallery.
    if(process.env.COLD_VARIANT){
      assert.ok(LIVE&&process.env.TRACE)
      await p.evaluate(key=>{
        const b=GPUDevice.prototype,original=b.createShaderModule
        const multiplier=(1-key*.0000002384).toFixed(8)
        b.createShaderModule=function(desc){
          if(desc.code.includes('@fragment')&&desc.code.includes('output.m0 ='))
            desc={...desc,code:desc.code.replace('return output;','output.m0=output.m0*'+multiplier+';return output;')}
          return original.call(this,desc)
        }
      },+process.env.COLD_VARIANT)
    }
    if(process.env.TRACE)await p.evaluate(()=>{
      const b=endlessRoad.rt.world.renderer.backend
      const old=b.createRenderPipeline
      const events=window.roadTrace=[]
      const frame=()=>endlessRoad.rt.profile.frame
      b.createRenderPipeline=function(object,pending){
        const start=performance.now(),n=frame(),count=pending?.length
        const result=old.call(this,object,pending)
        const event={time:Math.round(start),n,material:object.material.name,obj:object.object.name,async:!!pending,ms:Math.round(performance.now()-start)}
        if(pending?.length>count)pending.at(-1).then(()=>event.total=Math.round(performance.now()-start),()=>{})
        events.push(event)
        return result
      }
      let last=performance.now()
      requestAnimationFrame(function record(now){
        if(now-last>83)events.push({time:Math.round(last),n:frame(),gap:Math.round(now-last),pending:endlessRoad.rt.preparation.pending})
        last=now
        requestAnimationFrame(record)
      })
    })
    for(const [name,where,view,u] of plan){
      await p.evaluate(async([id,view,u])=>{
        const a=endlessRoad
        window.roadTrace?.push({time:Math.round(performance.now()),event:'seek',n:a.rt.profile.frame})
        if(a.director.mode!==view)a.camera(view)
        await (typeof id==='number'?a.seek(id):a.seek(0,id,u))
        window.roadTrace?.push({time:Math.round(performance.now()),event:'arrived',n:a.rt.profile.frame})
      },[where,view,u])
      if(!LIVE)await p.waitForFunction(()=>endlessRoad.settled)
      await p.waitForTimeout(LIVE?1200:435)
      const report=await p.evaluate(async delay=>{
        const {rt,drive,cadence,quality,director}=endlessRoad
        const start=performance.now(),first=rt.profile.frame,drops=cadence.drops
        const ms=[]
        let n=first
        while(performance.now()-start<delay){
          await new Promise(requestAnimationFrame)
          if(rt.profile.frame!==n){ms.push(rt.profile.ms);n=rt.profile.frame}
        }
        const {s,u,branch}=drive.state
        const {scale,width,height,w,h,draws}=rt.profile
        ms.sort((a,b)=>a-b)
        return {quality,s,u,branch,view:director.mode,width,height,w,h,draws,scale,
          ...(delay?{fps:Math.round(10000*(n-first)/(performance.now()-start))/10,p95:ms[Math.floor(ms.length*.95)],drops:cadence.drops-drops}:{})}
      },LIVE?+LIVE:0)
      if(typeof where!=='number')assert.equal(report.branch,where)
      assert.deepEqual(errors,[])
      if(!process.env.COLD_VARIANT)await p.screenshot({path:OUT+'/'+name+'.jpg',quality:97})
      if(process.env.TRACE)await writeFile(OUT+'/'+name+'-timing.json',JSON.stringify(await p.evaluate(()=>roadTrace.splice(0)),null,1))
      reports.push({name,...report})
      console.log(name,report.branch??'main',Math.round(report.u||report.s),report.view,report.w,report.h,report.scale,report.fps??'',report.p95?.toFixed(1)??'')
    }
  }finally{
    await writeFile(OUT+'/views.json',JSON.stringify({reports,errors},null,2))
    if(errors.length)console.error(errors)
  }
}finally{await browser.close()}
