import {deltaSurface} from '../floodplain.js'
import {turnForTile} from '../turnoffs.js'
import {scenery} from './scenery.js'

let delta
function send(output){
  const buffers=[]
  for(const item of Object.values(output)){
    if(ArrayBuffer.isView(item))buffers.push(item.buffer)
    else if(Array.isArray(item))for(const part of item)for(const view of Object.values(part.data||{}))if(ArrayBuffer.isView(view))buffers.push(view.buffer)
    else if(item&&typeof item==='object')for(const view of Object.values(item))if(ArrayBuffer.isView(view))buffers.push(view.buffer)
  }
  self.postMessage(output,buffers)
}
self.onmessage=({data})=>{
  if(data.delta){delta=deltaSurface(data.delta);return}
  if(Number.isInteger(data)&&turnForTile(data)){
    import('../italy/scene.js')
      .then(italy=>send(scenery(data,delta,italy.earthworks(data,true),italy)))
      .catch(error=>setTimeout(()=>{throw error}))
    return
  }
  send(scenery(data,delta))
}
