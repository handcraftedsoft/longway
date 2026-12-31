import {isPowerVRDSeries,readWebGLRenderer} from './gpu-detect.js'

// An embedded Safari sheet can have exactly the same UA as Safari.
// Never infer the graphics API from the device or browser name.
export function webGPUMissing(browser){
  try{return browser.gpu==null}catch{return false}
}
export function useWebGL(browser,params){
  return params?.get('renderer')==='webgl2'||webGPUMissing(browser)
}
export function openWebGL(canvas,antialias=true){
  // The same context is passed to Three. A probe canvas would tie up
  // another context for the whole opening on older iOS devices.
  // A driver can reject the requested default framebuffer but still
  // accept a single sample. Never open a second canvas to probe.
  for(const aa of antialias?[true,false]:[false]){
    try{
      const gl=canvas.getContext('webgl2',{
        alpha:false,antialias:aa,depth:true,stencil:false,powerPreference:'low-power'
      })
      if(gl)return gl.isContextLost()?null:gl
    }catch{}
  }
  return null
}

export let webgl=typeof window!=='undefined'&&useWebGL(navigator,new URLSearchParams(location.search))
export let powervrD=false
export let enhancedWebGL=false
export let webglRenderer=''

export function markPowerVRDSeries(detected=true){
  powervrD=!!detected
  return powervrD
}

export function configureWebGLPath(gl,params){
  webgl=true
  webglRenderer=readWebGLRenderer(gl)
  if(isPowerVRDSeries({rendererString:webglRenderer}))powervrD=true
  const requestedQuality=params?.get('quality')
  enhancedWebGL=!params?.has('glSafe')&&(powervrD||requestedQuality==='high'||requestedQuality==='medium')
  return {webgl,powervrD,enhancedWebGL,webglRenderer}
}

export function resetRenderPathState(browser=globalThis.navigator,params=new URLSearchParams(globalThis.location?.search)){
  webgl=typeof window!=='undefined'&&useWebGL(browser,params)
  powervrD=false
  enhancedWebGL=false
  webglRenderer=''
}
