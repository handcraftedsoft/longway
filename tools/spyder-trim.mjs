// Source scans under CC0. See public/CREDITS.txt. Store reflectance
// variation, pore occlusion and two signed slopes on one texture unit.
import sharp from 'sharp'
import {mkdir,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'

const dir='.cache/v3/plates/'
await mkdir(dir,{recursive:true})
const byte=x=>Math.round(Math.min(255,Math.max(0,x)))
async function raw(name,component,rect){
  const file=name+'_'+component+'_1k.jpg'
  try{await access(dir+file)}catch{
    execFileSync('curl',['-fsSL','--retry','3','--max-time','75',
      'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+name+'/'+file,'-o',dir+file])
  }
  const image=sharp(dir+file)
  if(rect.left!==undefined)image.extract(rect)
  else image.resize(rect.width,rect.height)
  return image.removeAlpha().raw().toBuffer()
}

async function pack(name,id,rect,tone,slope){
  const {width,height}=rect
  const [rgb,arm,nrm]=await Promise.all(['diff','arm','nor_gl'].map(c=>raw(name,c,rect)))
  const out=Buffer.alloc(width*height*3)
  let ax=0,ay=0
  for(let j=0;j<out.length;j+=3){ax+=nrm[j];ay+=nrm[j+1]}
  ax/=width*height;ay/=width*height
  for(let j=0;j<out.length;j+=3){
    const light=.41*rgb[j]+.49*rgb[j+1]+.1*rgb[j+2]
    out[j]=byte(tone(light,arm[j],arm[j+1]))
    out[j+1]=byte(127.5+slope*(nrm[j]-ax))
    out[j+2]=byte(127.5+slope*(nrm[j+1]-ay))
  }
  // Preserve the paired tangents at full resolution. Chroma 4:2:0
  // would turn a bias in one channel into false colour in the others.
  await sharp(out,{raw:{width,height,channels:3}}).webp({lossless:true,effort:6})
    .toFile('public/textures/valdora-'+id+'.webp')
}

// The rim samples a 90 mm strip parallel to the direction of the grain.
// Retain some extra width so neighbouring plies can follow different runs.
await pack('natural_walnut_veneer','walnut',{width:1024,height:224,left:0,top:697},
  (v,ao,r)=>127.5+2.21*(v-130)+.47*(ao-240)-.21*(r-137),1.62)
await pack('leather_white','saddle',{width:512,height:512},
  (v,ao,r)=>127.5+3.9*(v-146)+1.49*(ao-221)-.48*(r-157),7.42)
