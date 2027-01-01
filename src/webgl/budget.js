import {TILE} from '../route.js'
import {neighborhood} from '../requests.js'

// Keep the default 'low' compatible tier within 414,720 pixels for older
// 80 MB iPadOS Safari devices. Modern mobile GPUs running enhanced WebGL 2
// (such as Pixel 10 PowerVR D-series) match the iPhone Medium/High pixel caps.
const pixelCaps={
  low:[414720,1280],
  medium:[900000,1600],
  high:[1440000,2048]
}
export function glDimensions(w=innerWidth,h=innerHeight,dpr=devicePixelRatio||1,quality='low'){
  const [area,edge]=pixelCaps[quality]||pixelCaps.low
  const dpi=Math.min(dpr,Math.sqrt(area/Math.max(1,w*h)),edge/Math.max(w,h))
  return {width:Math.max(2,2*Math.round(w*dpi/2)),height:Math.max(2,2*Math.round(h*dpi/2)),scale:1}
}
export function glPreset(quality='low',enhanced=false){
  if(!enhanced||quality==='low'){
    return {quality:'low',shadows:false,carShadow:0,valleyShadow:0,cube:0}
  }
  return quality==='high'?
    {quality:'high',shadows:true,carShadow:1024,valleyShadow:2048,cube:256}:
    {quality:'medium',shadows:true,carShadow:512,valleyShadow:1024,cube:128}
}
export function corridor(s){
  const i=Math.floor(s/TILE)
  return neighborhood(s,true).filter(job=>!job.torri&&(typeof job!=='number'||job>=i-3&&job<=i+9))
}
