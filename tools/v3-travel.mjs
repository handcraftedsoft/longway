// Review every ordinary driving view beside the closest art direction.
// Only the matched hero boards claim an exact camera. Main-road images
// provide surface, light and landscape references for their own regions.
import {homedir} from 'node:os'
import {readFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {tunnels} from '../src/route.js'
import {stops,views} from './v3-witness.mjs'

const tag=process.env.TAG
assert.ok(tag,'Set TAG to the recorded sweep')
const source='.cache/v3/views/'+tag,dir='.cache/v3/comparison/'+tag+'-drive'
const samples=JSON.parse(await readFile(source+'/sweep-metrics.json'))
const root=homedir()+'/src/endless_ride/references/'
const target=homedir()+'/bb_prompts/denis_feedback/2026-12-30-'
const routes=stops()
assert.equal(samples.tag,tag)
assert.equal(samples.stops,routes.length)
await mkdir(dir,{recursive:true})

function reference({branch,u,s}){
  if(branch==='harbour'&&u<155||!branch&&s>=5250&&s<=5550){
    return [target+'porto-lario-turnoff-TARGET.png','Denis  /  Porto Lario junction']
  }
  if(branch||s>=5250&&s<=6480){
    if(branch&&u>=360&&u<700)return [target+'quay-street-chase-TARGET.png','Denis  /  Quay street']
    return [target+'porto-lario-chase-TARGET.png','Denis  /  Harbour road']
  }
  if(tunnels.some(([a,b])=>s>=a-56&&s<=b+24))return [root+'tunnels/south-tyrol-reflectors.jpg','Tunnel light']
  if(s<5400)return [root+'nz_south_island/nz_01_mt_cook_road.jpg','Tasman Valley']
  if(s<10800)return [root+'nz_south_island/nz_02_glacial_river_lake.jpg','Lake and river']
  if(s<16200)return [target+'dolomites-road-chase-TARGET.png','Denis  /  Winter road']
  if(s<21600)return [root+'sierra/tioga-pines.jpg','Silver Forest']
  if(s<30200)return [root+'coast/road.jpg','Coastal road']
  return [root+'nz_south_island/nz_03_tussock_glaciers.jpg','Valley return']
}
const width=576,height=324,head=31,gap=8,perPage=6
const refs=new Map()
function tile(file){
  return sharp(file).rotate().resize(width,height,{fit:'contain',background:'#111313'}).jpeg({quality:93}).toBuffer()
}
for(let i=0;i<routes.length;i+=perPage){
  const items=[]
  const end=Math.min(routes.length,i+perPage)
  for(let j=i;j<end;j++){
    const p=routes[j]
    const [photo,caption]=reference(p)
    if(!refs.has(photo))refs.set(photo,await tile(photo))
    const row=[[caption,refs.get(photo)]]
    for(const v of views){
      const info=samples.views[v.id].items[j]
      assert.equal(info.label,p.label)
      assert.equal(info.errors,0)
      row.push([p.label+'  /  '+v.id+'  •  '+info.crushPct.toFixed(2)+'% < 8',await tile(source+'/sweep/'+info.file)])
    }
    for(const [col,[label,image]] of row.entries()){
      const top=gap+(j-i)*(head+height+gap),left=gap+col*(width+gap)
      const input=Buffer.from(`<svg width="${width}" height="${head}"><text font-family="Helvetica" font-size="17" x="7" y="22" fill="#eae6da">${label.replaceAll('<','&lt;')}</text></svg>`)
      items.push({left,top,input},{left,top:top+head,input:image})
    }
  }
  const file=dir+'/'+String(1+i/perPage).padStart(2,'0')+'.jpg'
  await sharp({create:{width:4*(width+gap)+gap,height:(end-i)*(height+head+gap)+gap,channels:3,background:'#111313'}})
    .composite(items).jpeg({quality:92}).toFile(file)
  console.log(file)
}
