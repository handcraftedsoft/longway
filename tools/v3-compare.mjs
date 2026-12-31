import {chromium} from 'playwright'
import sharp from 'sharp'
import {mkdirSync,existsSync} from 'node:fs'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4196/'
const TAG=process.env.TAG||'03-iter3'
const OUT='.cache/v3/views/'+TAG
const COMP='.cache/v3/comparison'
const REF='/Users/digital_den_agent/src/endless_ride_v3/references/v3'
const REF2='/Users/digital_den_agent/src/endless_ride/references'
const DENIS_REF='/Users/digital_den_agent/bb_prompts/denis_feedback'
mkdirSync(OUT,{recursive:true})
mkdirSync(COMP,{recursive:true})

// Fixed 19-camera 1920x1080 High suite paired like-for-like against real photographs + Denis targets.
const ALL_SHOTS=[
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
  {id:'glove-closeup', from:'spyder-cabin', crop:{left:430,top:620,width:720,height:405}, ref:REF+'/spyder/28.jpg', label:'Glove-on-Wheel Close-up (1:1 Crop)', refLabel:'Photo / Wheel Rim & Gauges Close-up'},
  {id:'wood-closeup',  from:'spyder-cabin', crop:{left:800,top:580,width:720,height:405}, ref:REF+'/spyder/94.jpg', label:'Wood Rim & Leather Close-up (1:1 Crop)', refLabel:'Photo / Walnut Rim & Saddle Leather'},
  // Sheet 4: Denis Official Porto Lario Target Pairs (3 views)
  {id:'porto-lario-chase', color:1, query:'car=targa&color=1&branch=harbour&u=758&view=1', ref:DENIS_REF+'/2026-12-30-porto-lario-chase-TARGET.png', label:'Porto Lario / 0.8 km Chase', refLabel:'Denis Target / 0.8 km Chase'},
  {id:'quay-street-chase', color:1, query:'car=targa&color=1&branch=harbour&u=475&view=1', ref:DENIS_REF+'/2026-12-30-quay-street-chase-TARGET.png', label:'Porto Lario / Quay Street Chase', refLabel:'Denis Target / Quay Street Chase'},
  {id:'quay-drone-target', color:1, query:'car=targa&color=1&branch=harbour&u=462&view=6', override:{side:15,height:18.5,back:24,target:[-4.5,4.0,-24],fov:44}, ref:DENIS_REF+'/2026-12-30-quay-drone-TARGET.png', label:'Porto Lario / Quay Drone (Target Angle)', refLabel:'Denis Target / Quay Drone'},
  {id:'dolomites-pass-target', color:1, query:'car=spyder&color=1&branch=pass&u=1332&view=6', override:{side:-4.6,height:1.70,back:5.8,target:[6.2,1.8,-10.0],fov:38}, ref:DENIS_REF+'/2026-12-30-dolomites-pass-TARGET.png', label:'Passo delle Torri / Summit Refuge (Target Angle)', refLabel:'Denis Target / Dolomites Pass Summit'},
  {id:'dolomites-road-chase-target', color:1, query:'car=targa&color=1&branch=pass&u=1150&view=1', ref:DENIS_REF+'/2026-12-30-dolomites-road-chase-TARGET.png', label:'Passo delle Torri / Road Chase (Target)', refLabel:'Denis Target / Dolomites Road Chase'},
  {id:'kea-rack-target', color:1, open:true, kea:2.15, query:'car=targa&color=1&branch=pass&u=1150&view=0', ref:DENIS_REF+'/2026-12-30-kea-rack-TARGET.png', label:'Passo delle Torri / Kea on Luggage Rack', refLabel:'Denis Target / Kea on Luggage Rack'},
]

const filter=process.env.ONLY?new Set(process.env.ONLY.split(',')):null
const shots=filter?ALL_SHOTS.filter(s=>filter.has(s.id)):ALL_SHOTS

if(!process.env.SKIP_CAPTURE){
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']})
  try{
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1})
    for(const shot of shots){
      if(shot.from)continue
      const page=await context.newPage()
      page.setDefaultTimeout(120000)
      if(shot.color!==undefined||shot.open){
        const prefs={}
        if(shot.color!==undefined)prefs.color=shot.color
        if(shot.open)prefs.open=true
        await page.addInitScript(p=>localStorage.setItem('longway.prefs',JSON.stringify(p)),prefs)
      }
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
      const url=URL_BASE+'?'+shot.query+'&quality=high&intro=0&paused&clean&rolling'
      await page.goto(url,{waitUntil:'domcontentloaded'})
      await page.waitForFunction(()=>window.endlessRoad?.started&&!document.querySelector('#loader')&&window.endlessRoad.settled,null,{timeout:180000})
      if(shot.kea){
        await page.evaluate(()=>{window.endlessRoad.drive.state.visits.ready('kea')})
        await page.waitForFunction(()=>window.endlessRoad.drive.state.visits.ready('kea')===true,null,{timeout:60000})
        await page.evaluate(age=>{
          const v=window.endlessRoad.drive.state
          v.open=true;v.speed=0
          v.visits.kea={age,leaving:null}
          v.visits.look=1
          window.endlessRoad.redraw()
        },shot.kea)
        await page.waitForTimeout(450)
      }
      if(shot.override){
        await page.evaluate(ov=>{window.endlessRoad.director.override=ov;window.endlessRoad.redraw()},shot.override)
        await page.waitForTimeout(450)
      }
      await page.waitForTimeout(250)
      const outPath=OUT+'/'+shot.id+'.jpg'
      await page.screenshot({path:outPath,type:'jpeg',quality:95})
      console.log('captured',shot.id,errors.length?'ERRORS: '+errors.join('; '):'ok')
      await page.close()
    }
    await context.close()
  }finally{await browser.close()}
}

// Generate 1:1 close-up crops from native 1920x1080 cabin captures
for(const shot of shots){
  if(!shot.from)continue
  const src=OUT+'/'+shot.from+'.jpg'
  if(existsSync(src)){
    await sharp(src).extract(shot.crop).resize(960,540,{kernel:'lanczos3'}).jpeg({quality:94}).toFile(OUT+'/'+shot.id+'.jpg')
    console.log('cropped',shot.id)
  }
}

const W=960,H=540,PAD=20,HEAD=36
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

await sheet('village',['lake-vista','quay-drone','hillside','quay-street','harbour-water'])
await sheet('pass-forest',['hairpin','summit-refuge','tower-closeup','forest'])
await sheet('cabins',['spyder-cabin','targa-cabin','glove-closeup','wood-closeup'])
await sheet('targets',['porto-lario-chase','quay-street-chase','quay-drone-target','dolomites-pass-target','dolomites-road-chase-target','kea-rack-target'])
