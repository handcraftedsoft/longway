// Run with "node tools/italian-surfaces.mjs". Only the derived two-map
// shelf ships. Source photographs are CC0, credited in public/CREDITS.txt.
import {mkdir,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import sharp from 'sharp'
import {plate} from './canopy-masters.mjs'

const dir='.cache/v3/plates'
await mkdir(dir,{recursive:true})
const res='1k',span=1024,rim=16,side=span-2*rim
const byte=x=>Math.min(255,Math.max(0,Math.round(x)))
async function get(id,channel){
  const f=`${id}_${channel}_${res}.jpg`,file=dir+'/'+f
  try{await access(file)}catch{
    execFileSync('curl',['-fsSL','--retry','2','--max-time','60',
      `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/${res}/${id}/${f}`,'-o',file])
  }
  return sharp(file).resize(side,side).removeAlpha().raw().toBuffer()
}
// Mean reflectance (sRGB), tint retention, relief, shadow in pores.
// Make terracotta paler before the individual roof's tint is applied.
const stone=[
  ['red_plaster_weathered',226,.095,.68,.74],
  ['rustic_stone_wall',154,.43,1.1,1.19],
  ['patterned_cobblestone',157,.35,.95,.64],
  ['clay_roof_tiles_02',135,.69,1.,.77],
  ['wood_shutter',186,.216,.85,.82],
  ['mossy_stone_wall',138,.837,.87,.88],
  ['bark_platanus',154,.54,.86,.92],
  ['pavement_05',176,.527,.861,.953]
]
const out=()=>Buffer.alloc(8*span*span*3)
const albedo=out(),surface=out()
for(const [slot,[name,target,tint,relief,contact]] of stone.entries()){
  const [colors,normal,arm]=await Promise.all(['diff','nor_gl','arm'].map(k=>get(name,k)))
  if(name==='bark_platanus'){
    // Weathered grey-green exfoliation over the photographed bark.
    // Preserve the fissures, fine colour detail and normal scan.
    const flakes=await (await plate('plane','bark_color')).resize(side,side).removeAlpha().raw().toBuffer()
    const blurred=await sharp(colors,{raw:{width:side,height:side,channels:3}}).blur(4).raw().toBuffer()
    for(let i=0;i<colors.length;i++){
      const grain=colors[i]-blurred[i]
      colors[i]=byte(.39*colors[i]+.46*flakes[i]+.51*grain)
    }
  }
  const base=i=>.272*colors[i]+.663*colors[i+1]+.065*colors[i+2]
  let avg=0
  for(let i=0;i<colors.length;i+=3)avg+=base(i)
  const gain=target/(avg/(side*side))
  // Wrap sixteen texels all around the cell, so oblique anisotropic
  // filtering and full gradients can reach across the repeat seam.
  for(let y=0;y<span;y++){
    for(let x=0;x<span;x++){
      const s=3*(side*((y+side-rim)%side)+(x+side-rim)%side)
      const t=3*((y+(slot>>2)*span)*span*4+(slot%4)*span+x)
      const l=base(s),k=gain*Math.pow((arm[s]+.5)/255,.526*contact)
      for(let j=0;j<3;j++)albedo[t+j]=byte(k*(l+tint*(colors[s+j]-l)))
      surface[t]=byte(127.5+(normal[s]-127.5)*relief)
      surface[t+1]=byte(127.5+(normal[s+1]-127.5)*relief)
      surface[t+2]=byte(39+.81*arm[s+1])
    }
  }
}
for(const [array,name,q] of [[albedo,'intonaco',90],[surface,'intonaco-n',94]]){
  const img='public/textures/'+name+'.webp'
  const {size}=await sharp(array,{raw:{width:span*4,height:span*2,channels:3}})
    .webp({quality:q,effort:5,smartSubsample:true}).toFile(img)
  console.log(img,size)
}
