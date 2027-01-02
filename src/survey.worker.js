import {channelStrip,occlusionStrip} from './survey-strip.js'

// Uploading a single 19 megapixel ImageBitmap can block the driving
// thread for several exposures. Decode away from it and transfer at
// most one small, 4-row-aligned strip per request (<= 768 KiB RGBA).
let image,context,mask,blue,y=0
self.onmessage=async({data})=>{
  try{
    if(!image){
      mask=!!data.mask
      blue=!!data.blue
      image=await createImageBitmap(data.blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
      const maxPixels=data.maxPixels??196608
      let rows=Math.max(1,Math.floor(maxPixels/image.width))
      if(image.height>=4&&rows>=4)rows=Math.floor(rows/4)*4
      context=new OffscreenCanvas(image.width,rows).getContext('2d',{willReadFrequently:true})
    }
    const {width,height}=image
    const rows=Math.min(context.canvas.height,height-y)
    context.drawImage(image,0,y,width,rows,0,0,width,rows)
    const rgba=context.getImageData(0,0,width,rows).data
    const pixels=mask?occlusionStrip(rgba):rgba
    const aux=blue&&!mask?channelStrip(rgba,2):null
    const transfer=aux?[pixels.buffer,aux.buffer]:[pixels.buffer]
    self.postMessage(aux?{width,height,y,rows,pixels,blue:aux}:{width,height,y,rows,pixels},transfer)
    y+=rows
    if(y===height){
      image.close()
      image=context=null
      mask=blue=false
      y=0
    }
  }catch(error){
    self.postMessage({error:error.message})
  }
}
