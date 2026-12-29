// Capture the public game's cameras on desktop or an iPhone layout.
// No film-only cameras, lighting or colour pipeline.
import {chromium,webkit,devices} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import assert from 'node:assert/strict'

const {WEBKIT,TOUCH,OUT='.cache/desktop',CAR='spyder',W=1920,QUALITY=TOUCH?'low':'high',LIVE,SHOTS,URL_BASE='http://localhost:4493/'}=process.env
const width=+W,height=Math.round(width*9/16)
const plan=(SHOTS?JSON.parse(SHOTS):null)??[
  ['basin',305,3],['front',305,5],['dashboard',305,2],
  ['entrance','harbour',4,377],['promenade','harbour',1,454],
  ['piazza','harbour',1,511],['porto','harbour',6,523],
  ['cab','harbour',2,597],['quay','harbour',1,622],
  ['switchback','pass',1,464],['pinnacles','pass',4,916],
  ['summit','pass',1,1320],['lookout','pass',2,1345],['descent','pass',6,1640]
]
// A driver can ignore whitespace changes. Specialize the actual fragment
// result to exercise a cold graphics cache, either at startup or only
// after the first playable image. Do not save pictures from timing variants.
const seed=Number(process.env.COLD_BOOT||process.env.COLD_VARIANT)
if(process.env.COLD_BOOT||process.env.COLD_VARIANT){
  assert.ok(!(process.env.COLD_BOOT&&process.env.COLD_VARIANT))
  assert.ok(+LIVE>0&&process.env.TRACE&&Number.isInteger(seed)&&seed>0&&seed<100000)
}
function freshPrograms(key){
  if(!globalThis.GPUDevice)return
  const b=GPUDevice.prototype,original=b.createShaderModule
  const multiplier=(1-key*.0000002384).toFixed(8)
  const cold=window.coldPrograms={newPrograms:0}
  b.createShaderModule=function(desc){
    if(desc.code.includes('@fragment')&&desc.code.includes('return output;')){
      const slot=desc.code.includes('output.m0 =')?'m0':desc.code.includes('output.color =')?'color':null
      if(slot){
        cold.newPrograms++
        desc={...desc,code:desc.code.replace('return output;','output.'+slot+'=output.'+slot+'*'+multiplier+';return output;')}
      }
    }
    return original.call(this,desc)
  }
}

const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await browser.newPage(TOUCH?{...devices['iPhone 13'],viewport:{width:844,height:390}}:
    {viewport:{width,height},deviceScaleFactor:1})
  const errors=[],reports=[]
  await mkdir(OUT,{recursive:true})
  await muteSpeakers(p,true)
  await watchGPU(p)
  p.on('console',m=>{if(m.type()==='error'||/unavailable|WebGPU error|Could not load|Keeping the current/.test(m.text()))errors.push(m.text().slice(0,360))})
  p.on('pageerror',e=>errors.push(String(e.stack||e)))
  p.on('crash',()=>errors.push('Page crashed'))
  p.setDefaultTimeout(85000)
  try{
    if(process.env.COLD_BOOT)await p.addInitScript(freshPrograms,seed)
    const beforeStart=Date.now()
    await p.goto(URL_BASE+'?clean&intro=0&quality='+QUALITY+'&car='+CAR+'&view=1&s=305'+(LIVE?'':'&paused'))
    await p.waitForFunction(()=>window.endlessRoad?.started||
      document.querySelector('#retry:not([hidden]),#recover[open]'))
    if(!await p.evaluate(()=>window.endlessRoad?.started)){
      const failure=await p.evaluate(()=>document.body.innerText.slice(0,530))
      assert.fail(failure)
    }
    await p.waitForFunction(()=>endlessRoad.settled||!endlessRoad.paused)
    assert.equal(await p.evaluate(()=>endlessRoad.quality),QUALITY)
    assert.equal(await p.evaluate(()=>endlessRoad.rt.world.views.compact),!!TOUCH)
    const startup=Date.now()-beforeStart
    if(LIVE){
      const {visible,programs}=await p.evaluate(()=>({visible:document.visibilityState,programs:window.coldPrograms?.newPrograms}))
      console.log('startup',startup+'ms',visible,programs??'')
      assert.equal(visible,'visible')
      if(process.env.COLD_BOOT)assert.ok(programs>0,'No shader variants compiled')
    }
    if(process.env.COLD_VARIANT)await p.evaluate(freshPrograms,seed)
    if(process.env.TRACE)await p.evaluate(()=>{
      const b=endlessRoad.rt.world.renderer.backend
      const old=b.createRenderPipeline
      const events=window.roadTrace=[]
      if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
        new PerformanceObserver(entries=>{
          for(const task of entries.getEntries())events.push({time:Math.round(task.startTime),task:Math.round(task.duration)})
        }).observe({type:'longtask'})
      }
      const frame=()=>endlessRoad.rt.profile.frame
      // Attribute stalls to actual queue fences. A long completion
      // can come from work scheduled between two driving exposures.
      const marker=(type,fields)=>{
        const now=performance.now()
        const entry={event:type,time:Math.round(now),n:frame(),...fields}
        events.push(entry)
        return ()=>entry.fence=Math.round((performance.now()-now)*10)/10
      }
      const {device}=b,queue=device.queue
      const mip=b.generateMipmaps
      b.generateMipmaps=function(map,...args){
        const done=marker('mips',{map:map.name,size:[map.image.width,map.image.height]})
        const result=mip.call(this,map,...args)
        queue.onSubmittedWorkDone().then(done,()=>{})
        return result
      }
      const finish=GPUCommandEncoder.prototype.finish
      const surveys=new WeakSet()
      GPUCommandEncoder.prototype.finish=function(desc){
        const result=finish.call(this,desc)
        if(this.label==='Film / surfaces')surveys.add(result)
        return result
      }
      const submit=queue.submit
      queue.submit=function(batch){
        const done=surveys.has(batch[0])&&marker('compress')
        const result=submit.call(this,batch)
        if(done)this.onSubmittedWorkDone().then(done,()=>{})
        return result
      }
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
    if(LIVE)await p.evaluate(()=>{
      // Submission increments profile.frame before the renderer awaits
      // GPU completion. Sampling ms on a change of frame can read the
      // preceding measurement twice or miss an expensive submission.
      const profile=endlessRoad.rt.profile
      let elapsed=profile.ms
      const trace=window.frameCompletions={frames:[],start:0}
      if(window.roadTrace)endlessRoad.detail?.then(()=>roadTrace.push({time:Math.round(performance.now()),event:'detailed'}))
      Object.defineProperty(profile,'ms',{enumerable:true,configurable:true,
        get:()=>elapsed,set(ms){
          elapsed=ms
          const sample={when:performance.now(),ms,cpu:profile.cpu}
          trace.frames.push(sample)
          // This submission's timestamp is assigned just after ms.
          queueMicrotask(()=>{
            sample.gpu=profile.gpu
            if(window.roadTrace&&ms>=55)roadTrace.push({event:'long exposure',time:Math.round(sample.when),
              n:profile.frame,ms:Math.round(ms),cpu:Math.round(sample.cpu),gpu:Math.round(sample.gpu)})
          })
        }})
    })
    if(process.env.AFTER_SURVEY)await p.evaluate(()=>endlessRoad.detail)
    for(const [name,where,view,u] of plan){
      await p.evaluate(async([id,view,u])=>{
        const a=endlessRoad
        window.roadTrace?.push({time:Math.round(performance.now()),event:'seek',n:a.rt.profile.frame})
        if(a.director.mode!==view)a.camera(view)
        if(id!=='drive')await (typeof id==='number'?a.seek(id):a.seek(0,id,u))
        const trace=window.frameCompletions
        if(trace){
          trace.frames.length=0
          trace.start=performance.now()
          trace.drops=a.cadence.drops
        }
        window.roadTrace?.push({time:Math.round(performance.now()),event:'arrived',n:a.rt.profile.frame})
      },[where,view,u])
      if(!LIVE)await p.waitForFunction(()=>endlessRoad.settled)
      await p.waitForTimeout(LIVE?1200:435)
      const report=await p.evaluate(async delay=>{
        const {rt,drive,cadence,quality,director}=endlessRoad
        function segment(frames,from,to,dropped){
          function percentile(k,fraction=.95){
            const values=frames.map(f=>f[k]).filter(Number.isFinite).sort((a,b)=>a-b)
            return values[Math.ceil(fraction*values.length)-1]??null
          }
          const gaps=frames.map((f,i)=>f.when-(i?frames[i-1].when:from))
          const wall=to-from
          gaps.push(to-(frames.at(-1)?.when??from))
          return {frames:frames.length,fps:Math.round(10000*frames.length/wall)/10,
            cpu:percentile('cpu'),gpu:percentile('gpu'),p95:percentile('ms'),max:percentile('ms',1),
            longestGap:Math.round(Math.max(...gaps)*10)/10,drops:dropped}
        }
        const trace=window.frameCompletions
        const start=performance.now(),drops=cadence.drops
        const arrival=delay?segment(trace.frames,trace.start,start,drops-trace.drops):null
        if(delay){
          trace.frames.length=0
          while(performance.now()-start<delay)await new Promise(requestAnimationFrame)
        }
        const {s,u,branch}=drive.state
        const {scale,width,height,w,h,draws}=rt.profile
        return {quality,s,u,branch,view:director.mode,width,height,w,h,draws,scale,
          ...(delay?{arrival,...segment(trace.frames,start,performance.now(),cadence.drops-drops)}:{})}
      },LIVE?+LIVE:0)
      if(typeof where!=='number'&&where!=='drive')assert.equal(report.branch,where)
      if(LIVE)assert.ok(report.frames>0,'No completed exposures at '+name)
      assert.deepEqual(errors,[])
      if(!seed)await p.screenshot({path:OUT+'/'+name+'.jpg',quality:97,scale:'css'})
      if(process.env.TRACE)await writeFile(OUT+'/'+name+'-timing.json',JSON.stringify(await p.evaluate(()=>roadTrace.splice(0)),null,1))
      reports.push({name,...report,...(reports.length?{}:{startup})})
      console.log(name,report.branch??'main',Math.round(report.u||report.s),report.view,report.w,report.h,report.scale,report.fps??'',report.p95?.toFixed(1)??'')
    }
  }finally{
    await writeFile(OUT+'/views.json',JSON.stringify({reports,errors},null,2))
    if(errors.length)console.error(errors)
  }
}finally{await browser.close()}
