// Pack four CC0 radiance probes as linear radiance with a simple
// square-root compander. Glass applies the room exposure per building.
import {mkdir,readFile,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {HDRLoader} from 'three/examples/jsm/loaders/HDRLoader.js'
import {FloatType} from 'three'
import sharp from 'sharp'

const dir='.cache/v3/plates'
await mkdir(dir,{recursive:true})
const loader=new HDRLoader().setDataType(FloatType)
const frames=[]
for(const id of ['comfy_cafe','decor_shop','warm_restaurant','wooden_lounge']){
  const file=dir+'/'+id+'.hdr'
  try{await access(file)}catch{
    execFileSync('curl',['-fsSL','--retry','2','--max-time','60',
      `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/${id}_1k.hdr`,'-o',file])
  }
  const raw=await readFile(file)
  const {width,height,data}=loader.parse(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength))
  const light=[]
  for(let i=1;i<data.length;i+=16)light.push(data[i])
  light.sort((a,b)=>a-b)
  const mid=light[light.length>>1]
  const rgb=Buffer.alloc(width*height*3)
  for(let i=0,j=0;i<data.length;i+=4)for(let k=0;k<3;k++){
    rgb[j++]=Math.round(255*Math.sqrt(Math.min(1,.069*data[i+k]/mid)))
  }
  frames.push({input:rgb,raw:{width,height,channels:3},left:0,top:frames.length*512})
}
await sharp({create:{width:1024,height:2048,channels:3,background:'#302821'}})
  .composite(frames).removeAlpha().webp({quality:93,smartSubsample:true}).toFile('public/textures/saloni.webp')
