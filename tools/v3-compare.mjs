import {measureViews} from './v3-detail.mjs'
import {captureSet} from './v3-witness.mjs'
import sharp from 'sharp'
import {mkdirSync,existsSync} from 'node:fs'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4196/'
const TAG=process.env.TAG||'00-baseline'
const PREVIOUS=process.env.PREVIOUS
const OUT='.cache/v3/views/'+TAG
const COMP='.cache/v3/comparison'
// Keep the original photo library when available. A checkout can also
// provide the matching photos in the manifest's repo-local reference root.
const original='/Users/digital_den_agent/src/endless_ride_v3/references/v3'
const REF=existsSync(original)?original:'references/v3'
const REF2='/Users/digital_den_agent/src/endless_ride/references'
const DENIS_REF='/Users/digital_den_agent/bb_prompts/denis_feedback'
mkdirSync(OUT,{recursive:true})
mkdirSync(COMP,{recursive:true})

// Fixed 20-camera 1920x1080 High suite paired against photographs and Denis's targets.
const ALL_SHOTS=[
  {id:'porto-lario-turnoff',color:0,open:false,query:'car=targa&color=0&branch=harbour&u=22&view=1',ref:DENIS_REF+'/2026-12-30-porto-lario-turnoff-TARGET.png',label:'Porto Lario / Y junction, Chase',refLabel:'Denis Target / Porto Lario turn-off'},
  // Sheet 1: Porto Lario (5 views, lake-vista + drone views first)
  {id:'lake-vista',    query:'car=spyder&branch=harbour&u=565&view=6', override:{side:350,height:15,back:24,target:[-55,82,0],fov:48}, ref:REF+'/italy/Varenna_view_from_Lake_Como.jpg', label:'Porto Lario / Town & Mountain from Lake', refLabel:'Photo / Varenna from Lake Como'},
  {id:'quay-drone',    query:'car=spyder&branch=harbour&u=565&view=6', override:{side:-46,height:82,back:22,target:[16,2,-4],fov:50}, ref:REF+'/italy/Varenna_elevated_from_Vezio.jpg', label:'Porto Lario / Quay Drone', refLabel:'Photo / Varenna Elevated Waterfront'},
  {id:'hillside',      query:'car=spyder&branch=harbour&u=540&view=6', override:{side:220,height:375,back:-420,target:[-24,146,-40],fov:30}, ref:REF+'/italy/Castello_di_Vezio_e_Varenna.jpg', label:'Porto Lario / Hillside', refLabel:'Photo / Varenna Hillside & Lake Como'},
  {id:'quay-street',   query:'car=spyder&branch=harbour&u=462&view=1', override:{side:4.5,height:3.55,back:10.6,target:[3.2,-0.15,-22],fov:48}, ref:REF+'/italy/port0.jpg', label:'Porto Lario / Quay Street', refLabel:'Photo / Lake Como Waterfront'},
  {id:'harbour-water', query:'car=spyder&branch=harbour&u=555&view=6', override:{side:70,height:.6,back:24,target:[-6,15.5,-24],fov:46}, ref:REF+'/italy/lake-town.jpg', label:'Porto Lario / Harbour Water & Boats', refLabel:'Photo / Varenna Harbour & Water'},
  // Sheet 2: Passo delle Torri & Forest (4 views)
  {id:'hairpin',       query:'car=spyder&branch=pass&u=1150&view=1',   ref:REF+'/italy/pass1.jpg', label:'Passo delle Torri / Hairpin Snow', refLabel:'Photo / Passo Giau Snow Road'},
  {id:'summit-refuge', query:'car=spyder&branch=pass&u=1302&view=1',   ref:REF+'/italy/fedare0.jpg', label:'Passo delle Torri / Summit Refuge', refLabel:'Photo / Rifugio Fedare in Snow'},
  {id:'tower-closeup', query:'car=spyder&branch=pass&u=1240&view=3',   ref:REF+'/italy/pass0.jpg', label:'Passo delle Torri / Tower Close-up', refLabel:'Photo / Passo Giau & Ra Gusela'},
  {id:'forest',        query:'car=targa&s=16600&view=1',               ref:REF2+'/sierra/tioga-pines.jpg', label:'Silver Forest / Alpine Pines', refLabel:'Photo / Tioga Alpine Pine Road'},
  // Sheet 3: Cabins, Gloves & Wood UV Close-ups (4 views)
  {id:'spyder-cabin',  query:'car=spyder&branch=harbour&u=525&view=2', ref:REF+'/spyder/22.jpg', label:'Spyder Cabin / Driver View', refLabel:'Photo / 1969 Italian Spyder Cabin'},
  {id:'targa-cabin',   query:'car=targa&s=5400&view=2',                ref:REF2+'/cockpit/driver-912-1969.webp', label:'Targa Cabin / Driver View', refLabel:'Photo / 1969 912 Driver Cockpit'},
  {id:'glove-closeup', query:'car=spyder&branch=harbour&u=525&view=2', override:{cockpit:true,side:-.322,height:1.087,back:.253,tilt:-.545,turn:.238,fov:29}, ref:REF+'/spyder/28.jpg', label:'Glove-on-Wheel Close-up', refLabel:'Photo / Wheel Rim & Gauges Close-up'},
  {id:'wood-closeup',  query:'car=spyder&branch=harbour&u=525&view=2', override:{cockpit:true,side:-.322,height:1.087,back:.253,tilt:-.492,turn:-.277,fov:29}, ref:REF+'/spyder/94.jpg', label:'Wood Rim & Leather Close-up', refLabel:'Photo / Walnut Rim & Saddle Leather'},
  // Open-roof Targa carries the cream case on the rear deck. The drone
  // target shows the closed car with both cases on the roof.
  {id:'porto-lario-chase', color:1, open:true, query:'car=targa&color=1&branch=harbour&u=758&view=1', ref:DENIS_REF+'/2026-12-30-porto-lario-chase-TARGET.png', label:'Porto Lario / 0.8 km Chase', refLabel:'Denis Target / 0.8 km Chase'},
  {id:'quay-street-chase', color:1, open:true, query:'car=targa&color=1&branch=harbour&u=475&view=1', ref:DENIS_REF+'/2026-12-30-quay-street-chase-TARGET.png', label:'Porto Lario / Quay Street Chase', refLabel:'Denis Target / Quay Street Chase'},
  {id:'quay-drone-target', color:1, query:'car=targa&color=1&branch=harbour&u=466&view=6', override:{side:18,height:19.5,back:28,target:[-4.5,5.6,-32],fov:47}, ref:DENIS_REF+'/2026-12-30-quay-drone-TARGET.png', label:'Porto Lario / Quay Drone (Target Angle)', refLabel:'Denis Target / Quay Drone'},
  {id:'dolomites-pass-target', color:1, query:'car=spyder&color=1&branch=pass&u=1332&view=6', override:{side:-4.6,height:1.70,back:5.8,target:[6.2,1.8,-10.0],fov:38}, ref:DENIS_REF+'/2026-12-30-dolomites-pass-TARGET.png', label:'Passo delle Torri / Summit Refuge (Target Angle)', refLabel:'Denis Target / Dolomites Pass Summit'},
  {id:'dolomites-road-chase-target', color:1, open:true, query:'car=targa&color=1&branch=pass&u=1150&view=1', ref:DENIS_REF+'/2026-12-30-dolomites-road-chase-TARGET.png', label:'Passo delle Torri / Road Chase (Target)', refLabel:'Denis Target / Dolomites Road Chase'},
  {id:'kea-rack-target', color:1, open:true, kea:2.15, query:'car=targa&color=1&branch=pass&u=1150&view=0', ref:DENIS_REF+'/2026-12-30-kea-rack-TARGET.png', label:'Passo delle Torri / Kea on Luggage Rack', refLabel:'Denis Target / Kea on Luggage Rack'},
]

const filter=process.env.ONLY?new Set(process.env.ONLY.split(',')):null
const shots=filter?ALL_SHOTS.filter(s=>filter.has(s.id)):ALL_SHOTS

if(!shots.length)throw Error('No matching cameras')
if(!process.env.SKIP_CAPTURE)await captureSet(shots,URL_BASE,OUT)

const W=960,H=540,PAD=20,HEAD=36
async function tile(file,label){
  const img=await sharp(file).resize(W,H,{fit:'contain',background:'#141416'}).jpeg({quality:92}).toBuffer()
  const safe=label.replace(/&/g,'&amp;').replace(/</g,'&lt;')
  const svg=Buffer.from(`<svg width="${W}" height="${HEAD}"><rect width="${W}" height="${HEAD}" fill="#141416"/><text x="12" y="24" fill="#e8e6e0" font-family="system-ui,sans-serif" font-size="16" font-weight="600">${safe}</text></svg>`)
  return sharp({create:{width:W,height:H+HEAD,channels:3,background:'#141416'}})
    .composite([{input:svg,top:0,left:0},{input:img,top:HEAD,left:0}])
    .png().toBuffer()
}

async function sheet(name,ids){
  const rows=ids.filter(id=>existsSync(OUT+'/'+id+'.jpg'))
  if(!rows.length)return
  const composites=[]
  const columns=PREVIOUS?3:2
  for(let i=0;i<rows.length;i++){
    const s=ALL_SHOTS.find(x=>x.id===rows[i])
    const top=PAD+i*(H+HEAD+PAD)
    const files=[[s.ref,s.refLabel]]
    if(PREVIOUS)files.push(['.cache/v3/views/'+PREVIOUS+'/'+s.id+'.jpg',PREVIOUS+'  /  '+s.label])
    files.push([OUT+'/'+s.id+'.jpg',TAG+'  /  '+s.label])
    for(let j=0;j<files.length;j++){
      const [path,label]=files[j]
      composites.push({input:await tile(path,label),top,left:PAD+j*(W+PAD)})
    }
  }
  const outFile=COMP+'/'+TAG+'-'+name+'.jpg'
  await sharp({create:{width:W*columns+PAD*(columns+1),height:rows.length*(H+HEAD+PAD)+PAD,channels:3,background:'#141416'}})
    .composite(composites).jpeg({quality:92}).toFile(outFile)
  console.log('sheet',outFile)
}

await sheet('village',['lake-vista','quay-drone','hillside','quay-street','harbour-water'])
await sheet('pass-forest',['hairpin','summit-refuge','tower-closeup','forest'])
await sheet('cabins',['spyder-cabin','targa-cabin','glove-closeup','wood-closeup'])
await sheet('targets',['porto-lario-turnoff','porto-lario-chase','quay-street-chase','quay-drone-target','dolomites-pass-target','dolomites-road-chase-target','kea-rack-target'])
await sheet('turnoff',['porto-lario-turnoff'])
await measureViews(shots,TAG,PREVIOUS,'.cache/v3/views',COMP+'/'+TAG+'-detail')
