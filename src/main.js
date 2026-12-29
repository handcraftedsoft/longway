import {loader} from './loader.js'
import {showBrowserHelp,webGPUMissing} from './browser-help.js'
import {GraphicsError,WebGPUUnavailable,graphicsFailure} from './graphics.js'
import loadingCSS from './loading.css?inline'
import filmCSS from './intro/screening.css?inline'

// The disk prompt is complete in the first kilobytes of HTML. Keep
// later styles with the loader so a cold CSS request cannot block it.
const styles=document.createElement('style')
styles.textContent=loadingCSS+'\n'+filmCSS
document.head.append(styles)

const params=new URLSearchParams(location.search)
const canvas=document.querySelector('#road')
async function main(){
  const width=+params.get('w')||1920,height=+params.get('h')||1080
  if(params.has('film')){
    const {cinema}=await import('./film.js')
    window.film=await cinema(canvas,width,height)
  }else if(params.has('lab')){
    const {realtime}=await import('./realtime.js')
    window.lab=await realtime(canvas,width,height,undefined,params.get('quality')||'high')
  }else{
    // The film itself uses newer APIs and arms the tab recovery marker.
    // Offer a way out before starting either on older browsers.
    if(webGPUMissing(navigator))return showBrowserHelp()
    const loading=loader(params)
    if(loading.presented?.interrupted){
      loading.fail('Graphics interrupted','The browser closed the drive while resuming. Close other graphics-heavy tabs, then retry in Low quality.')
      return
    }
    try{
      const {game}=await import('./game.js')
      // Keep the existing diagnostics handle for saved capture scripts.
      window.endlessRoad=window.longway=await game(canvas,params,loading)
    }catch(error){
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
