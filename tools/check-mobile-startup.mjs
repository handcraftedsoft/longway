// Cold WebKit handoff. The mobile viewport alone would still expose the
// Mac's BC textures and hardware timestamps. Exercise the uncompressed
// surfaces and queue-fence path with the real remaining WebGPU device.
import {webkit,devices} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
import {captions,modern} from '../src/intro/timeline.js'
import {FPS} from '../src/cadence.js'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/mobile-startup',ONLY,THROTTLE='2.4',STEP='5',WISHES}=process.env
await mkdir(OUT,{recursive:true})
const budget=1000/FPS
const browser=await webkit.launch()
async function cold(mode){
  const context=await browser.newContext({...devices['iPhone 15'],viewport:{width:393,height:852},deviceScaleFactor:3})
  const page=await context.newPage()
  page.setDefaultTimeout(180000)
  const errors=[],pages=[],scripts=[],starts=[],marks=[],lake=[],optional=[]
  let metrics
  const preflight=mode==='preflight'
  const recovery=preflight||['loss','reload','evict'].includes(mode)
  const shot=name=>page.screenshot({path:OUT+'/'+mode+'-'+name+'.jpg',quality:88,scale:'css'})
  page.on('request',r=>{
    if(r.isNavigationRequest())pages.push(r.url())
    if(/\/(?:sofia\.glb|labradoodle\.glb|bark\.mp3|(?:passengers|portrait\.worker)-[^/]+\.js)\b/.test(r.url()))optional.push(r.url())
    if(/\/(?:needles\.bin|cascades-[^/]+\.js)\b/.test(r.url()))lake.push(r.url())
  })
  page.on('response',r=>{
    if(r.status()>=400)errors.push(r.status()+' '+r.url())
    if(r.url().includes('/assets/index-'))scripts.push(r.url())
  })
  page.on('crash',()=>errors.push('Tab crashed'))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text().slice(0,500))
    if(m.text().startsWith('FILM '))starts.push(m.text())
    if(m.text().startsWith('LOAD '))marks.push(m.text())
  })
  await watchGPU(page)
  await muteSpeakers(page)
  if(WISHES)await page.addInitScript(()=>localStorage.setItem('longway.prefs',JSON.stringify({wishes:true,color:3,muted:true})))
  // Share one bandwidth allowance across concurrent responses. Recovery
  // still gets a fresh context, but let WebKit handle its reload cache.
  let next=0
  if(!recovery&&+THROTTLE)await page.route('**/*',async route=>{
    if(!/^https?:/.test(route.request().url()))return route.continue()
    try{
      const response=await route.fetch({timeout:90000})
      const body=await response.body()
      next=Math.max(Date.now()+65,next)+body.length/(+THROTTLE*1000)
      await new Promise(resolve=>setTimeout(resolve,next-Date.now()))
      await route.fulfill({response,body})
    }catch{await route.abort().catch(()=>{})}
  })
  await page.addInitScript(({step,gate,preflight,modern})=>{
    const m=window.handoff={gaps:[],times:[],pipelines:0,live:0,peak:0,titles:[],estimates:[]}
    addEventListener('click',e=>{
      if(e.target.closest?.('#intro-skip'))m.tap=performance.now()
    },true)
    const adapter=GPU.prototype.requestAdapter,request=GPUAdapter.prototype.requestDevice
    GPU.prototype.requestAdapter=async function(...args){
      const a=await adapter.apply(this,args)
      if(a)Object.defineProperty(a,'features',{value:new Set([...a.features].filter(
        f=>f!=='timestamp-query'&&f!=='texture-compression-bc'))})
      return a
    }
    GPUAdapter.prototype.requestDevice=async function(...args){
      const device=await request.apply(this,args)
      m.lose=()=>device.destroy()
      return device
    }
    // Only count requested resource sizes. This excludes the compositor,
    // GL and driver-owned memory and isn't an estimate of process RSS.
    for(const [method,type] of [['createBuffer',GPUBuffer],['createTexture',GPUTexture]]){
      const bytes=new WeakMap(),destroy=type.prototype.destroy,create=GPUDevice.prototype[method]
      type.prototype.destroy=function(){
        m.live-=bytes.get(this)||0
        bytes.delete(this)
        return destroy.call(this)
      }
      GPUDevice.prototype[method]=function(...args){
        const item=create.apply(this,args)
        let size=item.size||0
        if(item.format){
          const channels=/^(rgba|bgra)/.test(item.format)?4:/^rg/.test(item.format)?2:1
          const bpp=item.format.includes('depth')?4:channels*Number(item.format.match(/\d+/)?.[0]||32)/8
          for(let i=0;i<item.mipLevelCount;i++)size+=Math.max(1,item.width>>i)*Math.max(1,item.height>>i)*
            bpp*item.depthOrArrayLayers*item.sampleCount
        }
        bytes.set(item,size)
        m.live+=size
        m.peak=Math.max(m.peak,m.live)
        return item
      }
    }
    const compile=GPUDevice.prototype.createRenderPipelineAsync
    GPUDevice.prototype.createRenderPipelineAsync=async function(...args){
      m.pipelines++
      if(m.blocking)m.compiledDuringStall=true
      const result=await compile.apply(this,args)
      // Force a late first compile in the lens case without changing
      // the animation clock or fast-forwarding any part of the title.
      const delay=gate-performance.now()
      if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay))
      return result
    }
    const done=GPUQueue.prototype.onSubmittedWorkDone
    GPUQueue.prototype.onSubmittedWorkDone=async function(...args){
      const fence=done.apply(this,args)
      if(m.block){
        m.blocking=true
        await Promise.all([fence,m.block.promise])
      }else await fence
    }
    new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes)
        if(node.id==='screening')console.log('FILM '+location.href)
    }).observe(document,{subtree:true,childList:true})
    addEventListener('DOMContentLoaded',()=>{
      const el=document.querySelector('#percent')
      new MutationObserver(()=>{
        // At 99% the automatic graphics retry owns the navigation.
        // Trigger at the DOM boundary, before the ready promise settles.
        if(preflight&&el.textContent==='99%'&&!m.lost&&!new URLSearchParams(location.search).has('gpuRetry')){
          m.lost=true
          console.log('LOAD 99% loss')
          m.lose()
        }
        if(el.textContent==='100%')console.log('LOAD 100% '+Math.round(performance.now()))
      }).observe(el,{childList:true})
    })
    let last=0,prior
    function frame(){
      const intro=window.roadIntro,g=window.endlessRoad
      if(intro){
        const now=performance.now()
        if(intro.time<last)m.rewound=true
        last=intro.time
        if(intro.ready)m.readyAt??=now
        if(intro.time>=modern)m.liveAt??=now
        const title=document.querySelector('#screening .supers p')?.textContent
        if(title&&title!==m.titles.at(-1))m.titles.push(title)
        if(now>=(m.next??0)){
          m.next=now+500
          m.estimates.push([now,intro.remaining])
        }
      }
      if(g?.started&&!m.started){
        m.started=performance.now()
        const render=g.rt.render
        g.rt.render=function(...args){
          const now=performance.now()
          if(prior)m.gaps.push(now-prior)
          prior=now
          const work=render.apply(this,args)
          work.then(()=>m.times.push(performance.now()-now),()=>{})
          return work
        }
      }
      const end=performance.now()+step
      while(performance.now()<end){}
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  },{step:+STEP,gate:mode==='lens'?(modern-2)*1000:0,preflight,modern})
  try{
    await page.goto(URL_BASE,{waitUntil:'domcontentloaded'})
    if(preflight){
      await page.waitForURL(url=>url.searchParams.has('gpuRetry'),{waitUntil:'domcontentloaded'})
      assert.equal(marks[0],'LOAD 99% loss')
    }else{
      await page.waitForFunction(t=>window.roadIntro?.ready&&roadIntro.time>=t||
        document.querySelector('#recover').open||document.querySelector('#problem').textContent,
        mode==='lens'?modern+.25:0)
      assert.equal(await page.evaluate(()=>window.roadIntro?.ready),true)
      assert.equal(await page.locator('#percent').textContent(),'100%')
      assert.equal(starts.length,1)
      assert.equal(pages.length,1)
      assert.deepEqual(optional,[],'Passenger content requested during the intro')
      console.log(mode,'ready',await page.evaluate(()=>[roadIntro.time,Math.round(handoff.peak/2**20)]),scripts[0])
    }
    if(mode==='loss'){
      await page.evaluate(()=>handoff.lose())
      await page.waitForURL(url=>url.searchParams.has('gpuRetry'),{waitUntil:'domcontentloaded'})
    }
    if(mode==='reload'||mode==='evict'){
      await page.evaluate(evict=>{
        // A killed content process cannot send pagehide or device.lost.
        // Some restores also discard the old history entry's state.
        addEventListener('pagehide',e=>e.stopImmediatePropagation(),true)
        if(evict)history.replaceState(null,'')
      },mode==='evict')
      // replaceState itself fires Playwright's framenavigated event.
      // Wait for the new document, never the old film's DOM.
      await page.reload({waitUntil:'domcontentloaded'})
    }
    if(recovery){
      assert.equal(await page.locator('#screening').count(),0)
      assert.ok(await page.locator('html').evaluate(el=>el.classList.contains('recovering')))
    }else if(mode!=='full'){
      await page.touchscreen.tap(90,160)
      await page.locator('#intro-skip').tap()
    }
    await page.waitForFunction(()=>window.handoff.started||document.querySelector('#recover')?.open||
      document.querySelector('#problem')?.textContent)
    assert.equal(await page.locator('#problem').textContent(),'')
    assert.ok(await page.evaluate(()=>window.endlessRoad?.started))
    // The cold engine spends most of its first six seconds stationary.
    // Follow the late Skip through acceleration and moving scenery too.
    await page.waitForFunction(ms=>performance.now()-handoff.started>=ms,mode==='lens'?18000:6000)
    metrics=await page.evaluate(()=>{
      const {gaps,times,peak,rewound,started,pipelines}=handoff
      const {quality,drive,rt}=endlessRoad
      const p95=a=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1]
      return {quality,rewound:!!rewound,elapsed:performance.now()-started,frames:times.length,
        driveAt:started,readyAt:handoff.readyAt,liveAt:handoff.liveAt,
        skipMs:handoff.tap===undefined?null:Math.round(started-handoff.tap),
        p95:p95(times),maxGap:Math.max(...gaps),peakMiB:Math.ceil(peak/2**20),pipelines,
        station:drive.state.s,slots:rt.world.renderer.backend.device.limits.maxSampledTexturesPerShaderStage,
        marked:!!(history.state?.endlessRoadOpening||sessionStorage.endlessRoadOpening)}
    })
    console.log(mode,JSON.stringify(metrics))
    if(mode==='full'){
      const film=await page.evaluate(()=>({titles:handoff.titles,estimates:handoff.estimates}))
      await writeFile(OUT+'/timeline.json',JSON.stringify(film,null,2))
      assert.deepEqual(film.titles,captions.map(c=>c.title))
      assert.ok(metrics.readyAt<=metrics.liveAt&&metrics.liveAt<metrics.driveAt)
      if(!+THROTTLE||+THROTTLE>=2.4)assert.ok(metrics.driveAt<=60000,'Opening exceeded one minute')
      assert.ok(film.estimates.slice(-8).every(([ms,left])=>
        left!=null&&Math.abs(ms+left*1000-metrics.driveAt)<1000),'Countdown out of sync with handoff')
    }
    if(WISHES){
      assert.ok(await page.evaluate(()=>endlessRoad.rt.world.auto.companions?.root.visible&&endlessRoad.drive.state.wishTime>0))
      assert.equal(optional.filter(url=>url.includes('.glb')).length,2)
      assert.ok(!optional.some(url=>url.includes('bark.mp3')))
    }else assert.deepEqual(optional,[],'Passenger content requested while disabled')
    await shot('drive')
    // Stall only the fence callbacks in a separate interval. The timer
    // used to see an old frame as idle and submit work into a full queue.
    if(mode==='early'){
      assert.deepEqual(lake,[],'An immediate Skip started loading the lake')
      assert.ok(metrics.skipMs!==null&&metrics.skipMs<1000,'Slow handoff on an immediate Skip')
      await page.evaluate(()=>{handoff.block=Promise.withResolvers()})
      await page.waitForFunction(()=>handoff.blocking)
      await page.waitForTimeout(350)
      await page.evaluate(()=>{handoff.compiledDuringStall=false})
      await page.waitForTimeout(1200)
      const busy=await page.evaluate(()=>{
        handoff.blocking=false
        handoff.block.resolve()
        handoff.block=null
        return !!handoff.compiledDuringStall
      })
      assert.ok(!busy,'Submitted speculative pipelines while driving frames were blocked')
      await page.waitForFunction(n=>handoff.times.length>n+12,metrics.frames)
    }
    if(mode==='lens'){
      assert.ok(metrics.skipMs!==null&&metrics.skipMs<4500,'Slow handoff from the lake')
      assert.ok(metrics.station>40&&metrics.station<600,'Skip did not drive away in the starting valley')
    }
    if(mode==='lens'||mode==='full')assert.ok(lake.length,'The live lake sequence was never loaded')
    assert.equal(starts.length,1,'Opening film started more than once')
    assert.equal(pages.length,recovery?2:1)
    assert.equal(marks.length,pages.length)
    assert.match(marks.at(-1),/^LOAD 100% /)
    assert.equal(metrics.rewound,false)
    assert.equal(metrics.marked,false)
    assert.equal(metrics.quality,'low')
    if(recovery)assert.equal(metrics.slots,16)
    assert.ok(metrics.frames>=metrics.elapsed/budget*.92,'Drive fell below 92% of the 24 fps target')
    assert.ok(metrics.p95<=budget,'Driving frame exceeded the 24 fps budget at p95')
    assert.ok(metrics.maxGap<budget*5,'Visible stall after handoff')
    assert.ok(metrics.peakMiB<560,'Mobile allocation budget exceeded')
    assert.deepEqual(errors,[])
  }finally{
    await writeFile(OUT+'/'+mode+'.json',JSON.stringify({pages,scripts,starts,marks,optional,metrics,errors},null,2))
    await context.close()
  }
}
try{
  console.log('WebKit',browser.version(),URL_BASE)
  for(const mode of ONLY?.split(',')??['preflight','reload','evict','loss','early','lens','full'])await cold(mode)
}finally{await browser.close()}
