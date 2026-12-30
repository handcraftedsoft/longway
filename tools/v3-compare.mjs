import {chromium} from 'playwright'
import sharp from 'sharp'
import {mkdirSync,existsSync} from 'node:fs'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4196/'
const TAG=process.env.TAG||'01-baseline'
const OUT='.cache/v3/views/'+TAG
const COMP='.cache/v3/comparison'
const REF='/Users/digital_den_agent/src/endless_ride_v3/references/v3'
mkdirSync(OUT,{recursive:true})
mkdirSync(COMP,{recursive:true})

const ALL_SHOTS=[
  {id:'porto-quay',   query:'car=spyder&branch=harbour&u=454&view=1', ref:REF+'/italy/port0.jpg', label:'Porto Lario / Quay (Desktop High)', refLabel:'Photo / Lake Como'},
  {id:'porto-drone',  query:'car=spyder&branch=harbour&u=520&view=6', ref:REF+'/italy/Varenna_view_from_Lake_Como.jpg', label:'Porto Lario / Drone (Desktop High)', refLabel:'Photo / Varenna'},
  {id:'porto-driver', query:'car=spyder&branch=harbour&u=525&view=2', ref:REF+'/spyder/33.jpg', label:'Spyder Cabin / Porto Lario (Desktop High)', refLabel:'Photo / Period Cabin'},
  {id:'pass-summit',  query:'car=spyder&branch=pass&u=1302&view=1',   ref:REF+'/italy/pass0.jpg', label:'Passo delle Torri / Summit (Desktop High)', refLabel:'Photo / Passo Giau'},
  {id:'pass-bend',    query:'car=spyder&branch=pass&u=1150&view=1',   ref:REF+'/italy/pass1.jpg', label:'Passo delle Torri / Bend & Trees (Desktop High)', refLabel:'Photo / Passo Giau Bend'},
  {id:'targa-cabin',  query:'car=targa&s=5400&view=2',                ref:REF+'/spyder/35.jpg', label:'Targa Cabin / Lake (Desktop High)', refLabel:'Photo / Classic Cabin'},
  {id:'forest-trees', query:'car=targa&s=16600&view=1',               ref:REF+'/italy/shade1.jpg', label:'Silver Forest / Trees (Desktop High)', refLabel:'Photo / Alpine Trees'},
]

const filter=process.env.ONLY?new Set(process.env.ONLY.split(',')):null
const shots=filter?ALL_SHOTS.filter(s=>filter.has(s.id)):ALL_SHOTS

if(!process.env.SKIP_CAPTURE){
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  for(const shot of shots){
    const page=await context.newPage()
    page.setDefaultTimeout(120000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
    const url=URL_BASE+'?'+shot.query+'&quality=high&intro=0&paused&clean&rolling'
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started&&!document.querySelector('#loader')&&window.endlessRoad.settled,null,{timeout:90000})
    await page.waitForTimeout(300)
    const outPath=OUT+'/'+shot.id+'.jpg'
    await page.screenshot({path:outPath,type:'jpeg',quality:93})
    console.log('captured',shot.id,errors.length?'ERRORS: '+errors.join('; '):'ok')
    await page.close()
  }
  await context.close()
}finally{await browser.close()}
}

// Build side-by-side comparison sheets (render left, photo right)
const W=960,H=540,PAD=24,HEAD=36
async function tile(file,label){
  const img=await sharp(file).resize(W,H,{fit:'cover'}).jpeg({quality:92}).toBuffer()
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
  for(let i=0;i<rows.length;i++){
    const s=ALL_SHOTS.find(x=>x.id===rows[i])
    const left=await tile(OUT+'/'+s.id+'.jpg',s.label)
    const right=existsSync(s.ref)?await tile(s.ref,s.refLabel):left
    const top=PAD+i*(H+HEAD+PAD)
    composites.push({input:left,top,left:PAD},{input:right,top,left:PAD*2+W})
  }
  const outFile=COMP+'/'+TAG+'-'+name+'.jpg'
  await sharp({create:{width:W*2+PAD*3,height:rows.length*(H+HEAD+PAD)+PAD,channels:3,background:'#141416'}})
    .composite(composites).jpeg({quality:92}).toFile(outFile)
  console.log('sheet',outFile)
}

await sheet('village-pass',['porto-quay','porto-drone','pass-summit','pass-bend'])
await sheet('cabins-trees',['porto-driver','targa-cabin','forest-trees'])
