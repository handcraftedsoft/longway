// End-to-end Chrome verification across spoofed Pixel 10 Pro XL (PowerVR D-series),
// Pixel 11 (PowerVR C-series), Desktop High, and failing WebGPU -> compatible mode UI.
import {chromium,devices} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/pixel10'}=process.env
await mkdir(OUT,{recursive:true})

const pixel10Profile={
  ...devices['Pixel 7'],
  userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro XL Build/CP2A.260705.006) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36',
  viewport:{width:956,height:440},
  deviceScaleFactor:3,
  isMobile:true,
  hasTouch:true
}
const pixel11Profile={
  ...pixel10Profile,
  userAgent:'Mozilla/5.0 (Linux; Android 17; Pixel 11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Mobile Safari/537.36'
}

const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
const summary=[]

async function withPage(profile,initFn,initArg,runFn){
  const context=await browser.newContext(profile)
  const page=await context.newPage()
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',e=>errors.push('pageerror: '+e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text().slice(0,400))})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  await muteSpeakers(page,true)
  if(initFn)await page.addInitScript(initFn,initArg)
  try{
    const res=await runFn(page,errors)
    summary.push(res)
    return res
  }finally{
    if(errors.length)console.log('Captured errors:',errors)
    await context.close()
  }
}

try{
  // 1. Pixel 10 Pro XL with spoofed GPUAdapterInfo (img-tec / d-series) + Dawn workgroup zero-init failure:
  //    Must fall back automatically in-place to Enhanced WebGL 2 High (shadows ON, 0 vertex color attributes, no error screen)
  //    and drive smoothly past 310+ frames (past the 295-frame PowerVR D-series hang threshold!).
  await withPage(pixel10Profile,mode=>{
    if(globalThis.GPUAdapter){
      Object.defineProperty(GPUAdapter.prototype,'info',{
        get(){return {vendor:'img-tec',architecture:'d-series',device:'DXT-48-1536',description:'PowerVR D-Series DXT-48-1536'}}
      })
    }
    if(mode==='buggy-dawn'&&globalThis.GPUDevice){
      const origModule=GPUDevice.prototype.createShaderModule
      GPUDevice.prototype.createShaderModule=function(desc){
        if(desc?.label==='SelfTest / workgroup zero-init'){
          // Simulate Dawn PowerVR D-series uninitialized workgroup memory garbage
          desc={...desc,code:desc.code.replace('clean[idx] + 19u','0xdeadbeefu')}
        }
        return origModule.call(this,desc)
      }
    }
    const origGetParam=WebGL2RenderingContext.prototype.getParameter
    const origGetExt=WebGL2RenderingContext.prototype.getExtension
    WebGL2RenderingContext.prototype.getExtension=function(name){
      if(name==='WEBGL_debug_renderer_info')return {UNMASKED_RENDERER_WEBGL:0x9246,UNMASKED_VENDOR_WEBGL:0x9245}
      return origGetExt.call(this,name)
    }
    WebGL2RenderingContext.prototype.getParameter=function(pname){
      if(pname===0x9246)return 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2 build 25.3@6908880)'
      if(pname===0x9245)return 'Google Inc. (Imagination Technologies)'
      return origGetParam.call(this,pname)
    }
  },'buggy-dawn',async(page,errors)=>{
    const navigations=[]
    page.on('framenavigated',f=>{if(f===page.mainFrame())navigations.push(f.url())})
    await page.goto(new URL('?intro=0&cruise=1&rolling&s=240',URL_BASE).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.rt.profile.frame>=310||
      document.querySelector('#problem')?.textContent,null,{timeout:120000})
    const state=await page.evaluate(()=>{
      const {quality,rt,drive,watchdog}=window.endlessRoad
      const {renderer,scene}=rt.world
      const {gl}=renderer.backend
      let coloredShadowReceivers=0,shadowReceivers=0,shadowCasters=0
      scene.traverse(o=>{
        if(!o.isMesh)return
        if(o.receiveShadow){
          shadowReceivers++
          if(o.geometry?.hasAttribute('color'))coloredShadowReceivers++
        }
        if(o.castShadow)shadowCasters++
      })
      return {
        started:window.endlessRoad.started,
        problem:document.querySelector('#problem')?.textContent||'',
        isWebGL:!!renderer.backend.isWebGLBackend,
        quality,
        shadowsEnabled:rt.shadowsEnabled,
        rendererShadowMap:renderer.shadowMap.enabled,
        resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],
        pixels:gl.drawingBufferWidth*gl.drawingBufferHeight,
        frames:rt.profile.frame,
        distance:drive.state.s-240,
        shadowReceivers,
        shadowCasters,
        coloredShadowReceivers,
        glError:gl.getError(),
        watchdog:watchdog.state
      }
    })
    console.log('1. Pixel 10 buggy Dawn -> Enhanced WebGL2 High (310+ frames):',JSON.stringify(state))
    await page.evaluate(()=>{endlessRoad.camera(1)})
    await page.waitForFunction(()=>!endlessRoad.drive.state.cockpit&&endlessRoad.rt.profile.frame>=318)
    await page.screenshot({path:OUT+'/pixel10-webgl2-high-chase.jpg',quality:92,scale:'css'})
    await page.evaluate(()=>{endlessRoad.camera(2)})
    await page.waitForFunction(()=>endlessRoad.drive.state.cockpit&&endlessRoad.rt.profile.frame>=330)
    await page.screenshot({path:OUT+'/pixel10-webgl2-high-cockpit.jpg',quality:92,scale:'css'})

    assert.equal(state.problem,'')
    assert.equal(navigations.length,1,'automatic fallback must happen in-place with no error page or reload')
    assert.equal(state.isWebGL,true)
    assert.equal(state.quality,'high')
    assert.equal(state.shadowsEnabled,true)
    assert.equal(state.rendererShadowMap,true)
    assert.ok(state.pixels>950000&&state.pixels<=1450000,'expected High iPhone-class pixel budget, got '+state.pixels)
    assert.ok(state.shadowReceivers>10&&state.shadowCasters>10)
    assert.equal(state.coloredShadowReceivers,0,'zero shadow-receiving meshes may carry a vertex color attribute')
    assert.equal(state.glError,0)
    assert.deepEqual(errors,[])

    // Exercise live Watchdog stall step-down -> sheds shadows & drops to Low without freezing
    await page.evaluate(()=>{
      const now=performance.now()
      endlessRoad.watchdog.heartbeat(now,20)
      endlessRoad.watchdog.poll(now+3200)
    })
    await page.waitForFunction(()=>endlessRoad.quality==='low'&&!endlessRoad.rt.shadowsEnabled&&
      endlessRoad.rt.profile.w*endlessRoad.rt.profile.h<=420000)
    const stepped=await page.evaluate(()=>({
      quality:endlessRoad.quality,
      shadows:endlessRoad.rt.shadowsEnabled,
      pixels:endlessRoad.rt.profile.w*endlessRoad.rt.profile.h,
      cascades:endlessRoad.rt.world.scene.children.filter(o=>o.isDirectionalLight&&o.castShadow)
        .map(o=>o.shadow.autoUpdate||o.shadow.needsUpdate)
    }))
    console.log('   Watchdog stall step-down verified:',JSON.stringify(stepped))
    assert.equal(stepped.quality,'low')
    assert.equal(stepped.shadows,false)
    assert.deepEqual(stepped.cascades,[false,false])
    assert.ok(stepped.pixels<=420000)
    await page.screenshot({path:OUT+'/pixel10-watchdog-stepdown-low.jpg',quality:90,scale:'css'})
    // A High trial started in this document must not poison the next
    // renderer's initial selection. An interrupted previous load must.
    for(const interrupted of [false,true]){
      await page.evaluate(()=>sessionStorage.removeItem('endlessroad.high.pending'))
      if(interrupted)await page.addInitScript(()=>sessionStorage.setItem('endlessroad.high.pending','1'))
      await page.goto(new URL('?intro=0&cruise=1&quality=high&rolling&s=240',URL_BASE).href,{waitUntil:'domcontentloaded'})
      await page.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.drive.state.s>245)
      assert.equal(await page.evaluate(()=>endlessRoad.quality),interrupted?'low':'high')
      assert.equal(await page.evaluate(()=>endlessRoad.rt.world.renderer.backend.isWebGLBackend),true)
    }
    assert.deepEqual(errors,[])
    return {case:'pixel10-buggy-dawn-fallback-and-watchdog',...state,stepped,explicitHigh:true,interruptedLow:true}
  })

  // 2. Pixel 10 Pro XL with Chrome-blocklisted WebGPU (requestAdapter -> null) + UNMASKED_RENDERER PowerVR D-Series,
  //    plus live WebGL context loss mid-drive triggering automatic station-preserving recovery!
  await withPage(pixel10Profile,()=>{
    if(globalThis.GPU)GPU.prototype.requestAdapter=async()=>null
    const origGetParam=WebGL2RenderingContext.prototype.getParameter
    const origGetExt=WebGL2RenderingContext.prototype.getExtension
    WebGL2RenderingContext.prototype.getExtension=function(name){
      if(name==='WEBGL_debug_renderer_info')return {UNMASKED_RENDERER_WEBGL:0x9246}
      return origGetExt.call(this,name)
    }
    WebGL2RenderingContext.prototype.getParameter=function(pname){
      if(pname===0x9246)return 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)'
      return origGetParam.call(this,pname)
    }
  },null,async(page,errors)=>{
    await page.goto(new URL('?intro=0&cruise=1&rolling&s=1240',URL_BASE).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.drive.state.s>1260||
      document.querySelector('#problem')?.textContent)
    assert.equal(await page.locator('#problem').textContent(),'')
    assert.equal(await page.evaluate(()=>endlessRoad.rt.world.renderer.backend.isWebGLBackend),true)
    assert.equal(await page.evaluate(()=>endlessRoad.quality),'high')
    assert.equal(await page.evaluate(()=>endlessRoad.rt.shadowsEnabled),true)

    // Verify Pixel Low preset via Settings works cleanly too
    await page.evaluate(()=>endlessRoad.preset('medium'))
    await page.waitForFunction(()=>endlessRoad.quality==='medium'&&endlessRoad.rt.profile.w*endlessRoad.rt.profile.h<=910000)

    // Trigger WebGL context loss while shadows are active -> watchdog automatically recovers in glSafe=1 mode at current station
    const lostAt=await page.evaluate(()=>{
      const stale=new URL(location.href)
      stale.searchParams.set('branch','harbour')
      stale.searchParams.set('u','450')
      history.replaceState(history.state,'',stale)
      const s=endlessRoad.drive.state.s
      endlessRoad.rt.world.renderer.backend.gl.getExtension('WEBGL_lose_context').loseContext()
      return s
    })
    await page.waitForFunction(s=>location.search.includes('glSafe=1')&&window.endlessRoad?.started&&endlessRoad.drive.state.s>s+5,lostAt)
    const recovered=await page.evaluate(()=>({
      url:location.search,
      quality:endlessRoad.quality,
      shadows:endlessRoad.rt.shadowsEnabled,
      s:endlessRoad.drive.state.s
    }))
    console.log('2. Pixel 10 blocklisted WebGPU + mid-drive context loss auto-recovery:',JSON.stringify(recovered))
    assert.equal(recovered.quality,'low')
    assert.equal(recovered.shadows,false)
    assert.equal(new URLSearchParams(recovered.url).has('branch'),false)
    assert.ok(recovered.s<lostAt+100)
    assert.deepEqual(errors,[])
    return {case:'pixel10-blocklisted-and-context-loss',...recovered}
  })

  // 3. Pixel 10 Pro XL when Dawn WebGPU PASSES the quick self-test (healthy future driver) + opening film Era 6 check
  await withPage(pixel10Profile,()=>{
    if(globalThis.GPUAdapter){
      Object.defineProperty(GPUAdapter.prototype,'info',{
        get(){return {vendor:'img-tec',architecture:'d-series',device:'DXT-48-1536',description:'PowerVR D-Series DXT-48-1536'}}
      })
    }
  },null,async(page,errors)=>{
    await watchGPU(page)
    await page.goto(new URL('?rehearse&cruise=1&quality=low&s=240',URL_BASE).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.roadIntro?.ready||document.querySelector('#problem')?.textContent)
    // Seek into Era 6 (t=44s) of the opening intro WebGL 2 canvas to verify shadowMap + gl_VertexID vertexColors texture
    await page.evaluate(()=>window.roadIntro.seek(44))
    await page.screenshot({path:OUT+'/pixel10-intro-era6.jpg',quality:90,scale:'css'})
    await page.locator('#intro-skip').tap()
    await page.waitForFunction(()=>window.endlessRoad?.started)
    const webgpuState=await page.evaluate(()=>({
      isWebGL:!!endlessRoad.rt.world.renderer.backend.isWebGLBackend,
      quality:endlessRoad.quality,
      problem:document.querySelector('#problem')?.textContent||''
    }))
    console.log('3. Pixel 10 healthy WebGPU self-test pass + Era 6 intro:',JSON.stringify(webgpuState))
    assert.equal(webgpuState.isWebGL,false,'healthy PowerVR D-series passing self-test must use WebGPU')
    assert.equal(webgpuState.quality,'low')
    assert.equal(webgpuState.problem,'')
    assert.deepEqual(errors,[])
    return {case:'pixel10-healthy-webgpu-and-era6',...webgpuState}
  })

  // 4. Pixel 11 (PowerVR C-series CXTP-48-1536) and Mac Desktop High non-regression
  await withPage(pixel11Profile,()=>{
    if(globalThis.GPUAdapter){
      Object.defineProperty(GPUAdapter.prototype,'info',{
        get(){return {vendor:'img-tec',architecture:'c-series',device:'CXTP-48-1536',description:'PowerVR C-Series CXTP-48-1536'}}
      })
    }
  },null,async(page,errors)=>{
    await watchGPU(page)
    await page.goto(new URL('?intro=0&cruise=1&rolling&quality=high&s=240',URL_BASE).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.drive.state.s>255)
    const p11=await page.evaluate(()=>({
      isWebGL:!!endlessRoad.rt.world.renderer.backend.isWebGLBackend,
      quality:endlessRoad.quality
    }))
    console.log('4. Pixel 11 (PowerVR C-series) non-regression:',JSON.stringify(p11))
    assert.equal(p11.isWebGL,false)
    assert.equal(p11.quality,'high')
    assert.deepEqual(errors,[])
    return {case:'pixel11-webgpu',...p11}
  })

  await withPage({viewport:{width:1920,height:1080},deviceScaleFactor:1},null,null,async(page,errors)=>{
    await watchGPU(page)
    await page.goto(new URL('?intro=0&cruise=1&rolling&quality=high&s=240',URL_BASE).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.drive.state.s>255)
    const desktop=await page.evaluate(()=>{
      const {cube,renderer}=endlessRoad.rt.world
      return {
        isWebGL:!!renderer.backend.isWebGLBackend,
        quality:endlessRoad.quality,
        cube:cube.width,
        scale:endlessRoad.rt.profile.scale,
        size:[endlessRoad.rt.profile.width,endlessRoad.rt.profile.height]
      }
    })
    console.log('5. Mac Desktop High non-regression:',JSON.stringify(desktop))
    assert.equal(desktop.isWebGL,false)
    assert.equal(desktop.quality,'high')
    assert.equal(desktop.cube,512)
    assert.equal(desktop.scale,1)
    assert.deepEqual(desktop.size,[1920,1080])
    assert.deepEqual(errors,[])
    return {case:'desktop-high-webgpu',...desktop}
  })

  // 6. Non-PowerVR device with broken WebGPU offers "Try compatible mode" (?renderer=webgl2) and launches cleanly
  await withPage({viewport:{width:1280,height:720}},()=>{
    if(globalThis.GPU)GPU.prototype.requestAdapter=async()=>null
  },null,async(page,errors)=>{
    await page.goto(new URL('?intro=0&cruise=1&rolling&s=240',URL_BASE).href,{waitUntil:'domcontentloaded'})
    const compatBtn=page.locator('#try-webgl')
    await compatBtn.waitFor({state:'visible'})
    const btnText=await compatBtn.textContent()
    const detail=await page.locator('#problem').textContent()
    console.log('6. Honest error screen button:',btnText,'| detail:',detail)
    assert.match(btnText,/Try compatible mode/i)
    assert.match(detail,/compatible mode/i)
    await page.screenshot({path:OUT+'/error-compatible-mode.jpg',quality:90,scale:'css'})
    await compatBtn.click()
    await page.waitForFunction(()=>location.search.includes('renderer=webgl2')&&window.endlessRoad?.started&&endlessRoad.drive.state.s>250)
    assert.equal(await page.evaluate(()=>endlessRoad.rt.world.renderer.backend.isWebGLBackend),true)
    assert.deepEqual(errors,[])
    return {case:'compatible-mode-button',button:btnText}
  })

  await writeFile(OUT+'/summary.json',JSON.stringify(summary,null,2))
  console.log('All Pixel 10, Pixel 11, Desktop High and Compatible Mode browser checks passed!')
}finally{
  await browser.close()
}
