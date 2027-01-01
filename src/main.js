import {loader} from './loader.js'
import {showBrowserHelp} from './browser-help.js'
import {configureWebGLPath,enhancedWebGL,openWebGL,powervrD,webgl} from './render-path.js'
import {GraphicsError,PowerVRFallbackError,WebGPUUnavailable,graphicsDetail,graphicsFailure,restartGraphics} from './graphics.js'
import {safeWebGLRecoveryURL} from './watchdog.js'
import loadingCSS from './loading.css?inline'
import filmCSS from './intro/screening.css?inline'

// The disk prompt is complete in the first kilobytes of HTML. Keep
// later styles with the loader so a cold CSS request cannot block it.
const styles=document.createElement('style')
styles.textContent=loadingCSS+'\n'+filmCSS
document.head.append(styles)

const params=new URLSearchParams(location.search)
const initialCanvas=document.querySelector('#road')

async function startWebGL(activeCanvas,initialLoading=null){
  if(initialLoading){
    // This is the same startup, not an interrupted High trial. Preserve
    // a real interruption from the previous document across the switch.
    if(initialLoading.trial.interrupted)params.set('quality','low')
    initialLoading.trial.clear()
    initialLoading.stop()
    initialLoading.sound.toggle(false)
    const fresh=activeCanvas.cloneNode(false)
    activeCanvas.replaceWith(fresh)
    activeCanvas=fresh
  }
  const context=openWebGL(activeCanvas,!params.has('gpuRetry'))
  if(!context)return showBrowserHelp({triedCompatible:true})
  configureWebGLPath(context,params)
  const loading=loader(params,context)
  if(loading.presented?.interrupted){
    loading.fail('Graphics interrupted','The browser closed the drive while resuming. Close other graphics-heavy tabs, then retry in Low quality.')
    return
  }
  try{
    const [{game},backend]=await Promise.all([import('./game.js'),import('./webgl/renderer.js')])
    window.endlessRoad=window.longway=await game(activeCanvas,params,loading,backend)
  }catch(error){
    if(enhancedWebGL&&!params.has('glSafe')&&(graphicsFailure(error)||context.isContextLost())){
      loading.trial.clear()
      loading.stop()
      loading.sound.toggle(false)
      loading.presented?.allowRetry()
      return restartGraphics(safeWebGLRecoveryURL(location.href,loading.start,{quality:'low',disableShadows:true}),graphicsDetail(error))
    }
    if(graphicsFailure(error)||context.isContextLost()){
      loading.stop()
      loading.sound.toggle(false)
      loading.presented?.allowRetry()
      const lost=context.isContextLost()
      return showBrowserHelp({reason:lost?'':graphicsDetail(error),triedCompatible:true})
    }
    if(loading.signal.aborted)return
    loading.fail('Unable to start',error.message||String(error))
  }
}

async function main(){
  const width=+params.get('w')||1920,height=+params.get('h')||1080
  if(params.has('film')){
    const {cinema}=await import('./film.js')
    window.film=await cinema(initialCanvas,width,height)
  }else if(params.has('lab')){
    const {realtime}=await import('./realtime.js')
    window.lab=await realtime(initialCanvas,width,height,undefined,params.get('quality')||'high')
  }else if(webgl){
    await startWebGL(initialCanvas)
  }else{
    const loading=loader(params,null)
    if(loading.presented?.interrupted){
      loading.fail('Graphics interrupted','The browser closed the drive while resuming. Close other graphics-heavy tabs, then retry in Low quality.')
      return
    }
    try{
      // Keep the raw compute kernels out of the WebGL download.
      const [{game},backend]=await Promise.all([import('./game.js'),import('./realtime.js')])
      // Keep the existing diagnostics handle for saved capture scripts.
      window.endlessRoad=window.longway=await game(initialCanvas,params,loading,backend)
    }catch(error){
      // On PowerVR D-series (Pixel 10), automatically fall back to WebGL 2
      // in-place with no error screen whenever WebGPU fails its self-test or startup.
      if(error instanceof PowerVRFallbackError||powervrD){
        console.warn('PowerVR D-series WebGPU unavailable; switching to WebGL 2.',graphicsDetail(error))
        return await startWebGL(initialCanvas,loading)
      }
      if(!loading.signal.aborted&&graphicsFailure(error))loading.onDeviceLost?.(error)
      // The device callback can win the race with a rejected readback.
      // Never replace its retry or open a second failure screen.
      if(loading.signal.aborted)return
      const title=error instanceof WebGPUUnavailable?'WebGPU needed':
        error instanceof GraphicsError?'Graphics unavailable':'Unable to start'
      loading.fail(title,error.message||String(error))
    }
  }
}
window.ready=main()
window.ready.catch(e=>{
  console.error(e)
  document.querySelector('#problem').textContent=e.message
})
