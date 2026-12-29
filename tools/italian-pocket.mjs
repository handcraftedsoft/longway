// Bake a small, one-draw version of the desktop town during the build.
// Keep type and painted openings sharp. The photographs have one or
// two phone pixels per stone, so bake relief into the reflected colour.
// Never upload a second atlas, a second material or separate shadow map.
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
import {pattern as P,pocket as Q} from '../src/italy/patterns.js'

const {columns,rows,unit}=Q
const width=columns*unit,height=rows*unit
const clamp=n=>Math.max(0,Math.min(255,Math.round(n)))
const at=(x,y,w)=>3*(y*w+x)
const photos=name=>sharp(fileURLToPath(new URL('../public/textures/'+name+'.webp',import.meta.url)))
const rgb=(name,w,h)=>photos(name).resize(w,h).removeAlpha().raw().toBuffer()
export async function districtSheet(base){
  const plate=Buffer.alloc(width*height*3)
  const top=await sharp(base).resize(width,4*unit).removeAlpha().raw().toBuffer()
  top.copy(plate)
  function cell(id,sampler){
    const left=(id%columns)*unit,top=(id>>3)*unit
    for(let y=0;y<unit;y++)for(let x=0;x<unit;x++){
      const t=at(x+left,y+top,width),c=sampler(x,y)
      for(let j=0;j<3;j++)plate[t+j]=clamp(c[j])
    }
  }
  const stone=await rgb('intonaco',4*unit,2*unit)
  const heightMap=await rgb('intonaco-n',4*unit,2*unit)
  const gain=[1.047,1.079,1.246,1.266,1.145,1.101,1.061,1.046]
  for(const [i,slot] of [P.plaster,P.wall,P.paving,P.coppi,P.timber,P.tidal,P.bark,P.setts].entries()){
    cell(slot,(x,y)=>{
      const k=at((i%4)*unit+x,(i>>2)*unit+y,4*unit)
      const lift=gain[i]*(1+.0016*(heightMap[k+1]-heightMap[k]))
      return [0,1,2].map(j=>stone[k+j]*lift)
    })
  }
  // Soot and gravel in a bank of ploughed snow. The dark and light
  // grains are also a mask for diffuse blue bounce in the material.
  const snow=await rgb('powder',unit,unit)
  const salt=await rgb('shale',unit,unit)
  const mean=buf=>buf.reduce((s,v)=>s+v,0)/buf.length
  const ice=mean(snow),rock=mean(salt)
  cell(Q.firn,(x,y)=>{
    const i=at(x,y,unit)
    const s=228+.84*(snow[i+1]-ice)+1.283*(salt[i]-rock)
    return [s-12,s-3,s+5]
  })
  // Alpha on the shop atlas is irradiance, not transparency.
  const shops=await rgb('botteghe',4*unit,4*unit)
  for(let j=0;j<=Q.shopCount;j++){
    const tile=j===Q.shopCount?12:4+j
    cell(j===Q.shopCount?Q.menu:Q.shop+j,(x,y)=>{
      const i=at((tile%4)*unit+x,(tile>>2)*unit+y,4*unit)
      return shops.subarray(i,i+3)
    })
  }
  // Collapse aligned slices of each scanned crown. Encode occlusion
  // in the density. A cool black key permits one shared RGB sampler.
  const leaf=await photos('fronde').resize(width,width).ensureAlpha().raw().toBuffer()
  function leaves(slot,entries){
    cell(slot,(x,y)=>{
      let cover=0,r=0,g=0,b=0
      for(const [col,row,scale=1] of entries){
        const k=4*(Math.floor(col*unit+x*scale)+width*Math.floor(row*unit+y*scale))
        const t=(1-cover)*(leaf[k+3]/255)
        r+=leaf[k]*t;g+=leaf[k+1]*t;b+=leaf[k+2]*t;cover+=t
      }
      const v=Math.min(3,1.36/Math.max(.05,cover))*(cover<.11?0:1)
      return [r*v,g*v,b*v]
    })
  }
  leaves(Q.twig,[[2,0,2]])
  for(const [id,row] of [[Q.oak,4],[Q.ash,5],[Q.cedar,7]])leaves(id,[[0,row],[1,row],[2,row]])
  leaves(Q.crown,[[7,4],[6,4]])
  return sharp(plate,{raw:{width,height,channels:3}}).jpeg({quality:96,chromaSubsampling:'4:4:4'}).toBuffer()
}
