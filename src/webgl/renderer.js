import * as T from 'three/webgpu'
import {vehicleFrame} from '../turnoffs.js'
import {originAt} from '../route.js'
import {frameCar} from '../lens.js'
import {GraphicsError} from '../graphics.js'
import {enhancedWebGL} from '../render-path.js'
import {assets} from './assets.js'
import {glDimensions,glPreset} from './budget.js'
import {opening} from './opening.js'
import {daylight} from './surfaces.js'
import {valley} from './valley.js'
import {targa} from './targa.js'
import {traces} from '../traces.js'
import {glFinish} from './traces.js'

export const dimensions=(quality='low')=>glDimensions(innerWidth,innerHeight,devicePixelRatio||1,enhancedWebGL?quality:'low')

export async function realtime(canvas,width,height,loading,initialQuality='low'){
  const {context,onDeviceLost,signal:loadingSignal}=loading
  const enhanced=!!loading.enhancedWebGL||enhancedWebGL
  const tier=glPreset(enhanced?initialQuality:'low',enhanced)
  const life=new AbortController()
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,width/height,.059,41000)
  const profile={scale:1,frame:0,gpu:null,cpu:0,ms:0,draws:0,paving:0,width,height,w:width,h:height}
  let renderer,terrain,auto,light,fault
  function onContextLost(event){
    event.preventDefault()
    if(life.signal.aborted)return
    fault=new GraphicsError('The WebGL 2 context was lost.')
    if(loadingSignal.aborted)onDeviceLost?.(fault)
  }
  canvas.addEventListener('webglcontextlost',onContextLost,{signal:life.signal})
  function dispose(){
    if(life.signal.aborted)return
    life.abort()
    terrain?.dispose()
    auto?.dispose?.()
    light?.dispose?.()
    scene.traverse(o=>{
      o.dispose()
      o.geometry?.dispose()
      o.material?.dispose()
    })
    scene.clear()
    renderer?.dispose().catch(error=>console.warn('Renderer cleanup failed',error))
  }
  function applyResolution(w,h,factor=profile.scale){
    const sw=Math.max(2,2*Math.round(w*factor/2))
    const sh=Math.max(2,2*Math.round(h*factor/2))
    Object.assign(profile,{width:w,height:h,w:sw,h:sh,scale:factor})
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    renderer.setSize(sw,sh,false)
  }
  function resize(w,h){
    applyResolution(w,h,1)
  }
  function scale(factor=1){
    if(!enhanced)return
    const clamped=Math.max(.55,Math.min(1,factor))
    if(Math.abs(clamped-profile.scale)<.01)return
    applyResolution(profile.width,profile.height,clamped)
  }
  function check(){
    if(fault)throw fault
    if(context.isContextLost())throw new GraphicsError('The WebGL 2 context was lost.')
  }
  try{
    await loading.stage('webgl')
    renderer=new T.WebGPURenderer({canvas,context,forceWebGL:true,alpha:false,antialias:false,
      logarithmicDepthBuffer:true,outputBufferType:T.UnsignedByteType})
    renderer.outputColorSpace=T.LinearSRGBColorSpace
    if(enhanced){
      renderer.shadowMap.enabled=true
      renderer.shadowMap.type=T.PCFShadowMap
      renderer.shadowMap.autoUpdate=tier.shadows
    }
    renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
      fault=new GraphicsError([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),
        gl.getShaderInfoLog(fragment)].filter(Boolean).join(' ')||'A WebGL 2 shader failed.')
    }
    renderer.onDeviceLost=info=>{
      if(life.signal.aborted)return
      fault=new GraphicsError('WebGL 2 was interrupted. '+(info.message||''))
      if(loadingSignal.aborted)onDeviceLost?.(fault)
    }
    await renderer.init()
    // r188 polls KHR_parallel_shader_compile forever when a lost
    // context returns null. Its regular, time-sliced compile path
    // still yields between objects and lets us interrupt on loss.
    renderer.backend.parallel=null
    resize(width,height)
    check()
  }catch(error){
    dispose()
    throw new GraphicsError(error.message)
  }
  light=daylight(scene,{enhanced,...tier})
  try{
    const a=await assets(loading,enhanced,renderer)
    check()
    await loading.stage('landscape')
    terrain=valley(scene,a,light)
    await loading.stage('car')
    auto=targa(scene,a,light,loading.coach)
    auto.traces=traces({auto,assets:a,light,glFinish,realism:loading.realism,realismWorker:loading.realismWorker},'low')
    scene.add(auto.traces.group)
    await loading.stage('camera')
    check()
  }catch(error){
    dispose()
    throw error
  }

  function preset(nextQuality){
    if(!enhanced)return
    light.applyPreset(renderer,glPreset(nextQuality,true))
  }
  function disableShadows(){
    if(!enhanced)return
    light.disableShadows(renderer)
  }
  function aim(v,shot){
    check()
    v.cockpit=!!shot.cockpit
    v.origin=originAt(v.s)
    const r=vehicleFrame(v)
    auto.car.visible=!shot.forward
    auto.update(v,r)
    light.update(r,auto,v)
    auto.traces.update(v,r,v.time,'low')
    frameCar(camera,v,shot)
    terrain.update(v.s,v.origin,camera,v.ground)
  }
  async function render(v,shot,_dt=1/24,cut=false,refresh=false){
    const started=performance.now()
    aim(v,shot)
    light.reflect?.(renderer,auto,cut||refresh||profile.frame===0)
    renderer.render(scene,camera)
    check()
    profile.frame++
    profile.cpu=profile.ms=performance.now()-started
    profile.draws=renderer.info.render.drawCalls
    return {ms:profile.ms,cpu:profile.cpu,gpu:null}
  }
  async function preflight(v,shot,report){
    await terrain.stream(v.s,(i,n)=>report('chunks',i,n))
    aim(v,shot)
    await report('shaders')
    await renderer.compileAsync(scene,camera,null,({loaded,total})=>{
      check()
      report('shaders',loaded,total)
    })
    check()
    await report('frame')
    await render(v,shot,1/24,true,true)
    const error=context.getError()
    if(error===context.OUT_OF_MEMORY)throw new GraphicsError('There isn’t enough memory to draw this view.')
    if(error!==context.NO_ERROR)throw new GraphicsError('WebGL 2 could not draw the first frame ('+error+').')
  }
  return {profile,opening,resize,scale,preset,disableShadows,preflight,render,freeze:render,
    get shadowsEnabled(){return !!light.shadowsEnabled},
    stream:terrain.stream,get streaming(){return terrain.streaming},
    suspend:terrain.suspend,resume:terrain.resume,
    world:{auto,scene,camera,floor:terrain.floor,renderer,light,dispose,signal:life.signal}}
}
