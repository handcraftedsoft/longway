import {chromium} from 'playwright'
import sharp from 'sharp'
import {mkdirSync,writeFileSync,existsSync} from 'node:fs'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4196/'
const TAG=process.env.TAG||'25-iter25'
const OUT='.cache/v3/views/'+TAG
const SWEEP=OUT+'/sweep'
const COMP='.cache/v3/comparison'
mkdirSync(SWEEP,{recursive:true})
mkdirSync(COMP,{recursive:true})

// 12 ordinary gameplay stops (~150 m spacing) covering the whole Porto Lario
// harbour route (8 stops) and the coastal/approach main road (4 stops).
const STOPS=[
  {label:'Harbour u=110', s:5500, branch:'harbour', u:110},
  {label:'Harbour u=260', s:5500, branch:'harbour', u:260},
  {label:'Harbour u=410', s:5500, branch:'harbour', u:410},
  {label:'Harbour u=520', s:5500, branch:'harbour', u:520},
  {label:'Harbour u=640', s:5500, branch:'harbour', u:640},
  {label:'Harbour u=758', s:5500, branch:'harbour', u:758},
  {label:'Harbour u=890', s:5500, branch:'harbour', u:890},
  {label:'Harbour u=1020',s:5500, branch:'harbour', u:1020},
  {label:'Main s=4950',   s:4950},
  {label:'Main s=5250',   s:5250},
  {label:'Main s=5550',   s:5550},
  {label:'Main s=5850',   s:5850},
]

const VIEWS=[
  {id:'chase',  view:1, title:'Chase Gameplay Sweep'},
  {id:'cinema', view:0, title:'Cinema Gameplay Sweep'},
  {id:'driver', view:2, title:'Driver Gameplay Sweep'},
]

// Measure % of non-sky pixels crushed below luma < 8 (Rec.709).
// Sky exclusion: top 40% of image where B > R + 12 and luma > 70.
// Also tracks exteriorCrushPct over the top 55% (windscreen/horizon band) for Driver transparency.
async function measureShadowCrush(filePath){
  const {data,info}=await sharp(filePath).raw().toBuffer({resolveWithObject:true})
  const {width,height,channels}=info
  const skyLimit=Math.floor(height*0.40)
  const extLimit=Math.floor(height*0.55)
  let nonSky=0,crushed=0,extNonSky=0,extCrushed=0
  for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
      const k=(y*width+x)*channels
      const r=data[k],g=data[k+1],b=data[k+2]
      const luma=0.2126*r+0.7152*g+0.0722*b
      if(y<skyLimit&&b>r+12&&luma>70)continue
      nonSky++
      if(luma<8)crushed++
      if(y<extLimit){
        extNonSky++
        if(luma<8)extCrushed++
      }
    }
  }
  return {
    nonSky,crushed,crushPct:nonSky?crushed*100/nonSky:0,
    exteriorCrushPct:extNonSky?extCrushed*100/extNonSky:0,
  }
}

function pct(arr,p){
  if(!arr.length)return 0
  const s=[...arr].sort((a,b)=>a-b)
  return s[Math.min(s.length-1,Math.floor(p*(s.length-1)))]
}

const results={tag:TAG,timestamp:new Date().toISOString(),stops:STOPS.length,views:{}}
const buckets={chase:[],cinema:[],driver:[]}

if(!process.env.SKIP_CAPTURE){
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']})
  try{
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1})
    const page=await context.newPage()
    page.setDefaultTimeout(180000)
    await page.addInitScript(()=>localStorage.setItem('longway.prefs',JSON.stringify({color:1})))
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})

    const initial=`${URL_BASE}?car=targa&branch=harbour&u=${STOPS[0].u}&view=1&quality=high&intro=0&paused&clean&rolling`
    await page.goto(initial,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started&&!document.querySelector('#loader')&&window.endlessRoad.settled,null,{timeout:180000})

    for(let i=0;i<STOPS.length;i++){
      const stop=STOPS[i]
      const nn=String(i+1).padStart(2,'0')
      if(i>0){
        await page.evaluate(({s,branch,u})=>window.endlessRoad.seek(s,branch,u),stop)
        await page.waitForFunction(()=>window.endlessRoad?.started&&window.endlessRoad.settled,null,{timeout:180000})
      }
      for(const v of VIEWS){
        const before=errors.length
        await page.evaluate(m=>{
          window.endlessRoad.director.override=null
          window.endlessRoad.camera(m)
          window.endlessRoad.redraw()
        },v.view)
        await page.waitForFunction(()=>window.endlessRoad?.started&&window.endlessRoad.settled,null,{timeout:180000})
        let exteriorOverride=false
        if(v.id==='cinema'){
          const isCockpit=await page.evaluate(()=>!!window.endlessRoad.drive.state.cockpit||window.endlessRoad.director.previous==='driver')
          if(isCockpit){
            exteriorOverride=true
            await page.evaluate(()=>{
              window.endlessRoad.director.override={side:2.34,height:1.59,back:9.13,target:[0.4,0.85,-14],fov:28}
              window.endlessRoad.redraw()
            })
            await page.waitForFunction(()=>window.endlessRoad?.started&&window.endlessRoad.settled,null,{timeout:180000})
          }
        }
        await page.waitForTimeout(150)
        await page.evaluate(()=>document.querySelectorAll('#notice,.notice').forEach(el=>{el.style.opacity='0'}))
        const outPath=`${SWEEP}/${v.id}-${nn}.jpg`
        await page.screenshot({path:outPath,type:'jpeg',quality:93})
        const m=await measureShadowCrush(outPath)
        const shotErrs=errors.slice(before)
        buckets[v.id].push({index:i+1,file:`${v.id}-${nn}.jpg`,label:stop.label,exteriorOverride,errors:shotErrs.length,...m})
        console.log(`sweep ${v.id}-${nn} ${stop.label}${exteriorOverride?' [ext-override]':''}: crush=${m.crushPct.toFixed(2)}% ext=${m.exteriorCrushPct.toFixed(2)}%${shotErrs.length?' ERRORS: '+shotErrs.join('; '):''}`)
      }
    }
    await page.close()
    await context.close()
  }finally{await browser.close()}
}else{
  for(const v of VIEWS){
    for(let i=0;i<STOPS.length;i++){
      const nn=String(i+1).padStart(2,'0')
      const outPath=`${SWEEP}/${v.id}-${nn}.jpg`
      if(!existsSync(outPath))continue
      const m=await measureShadowCrush(outPath)
      buckets[v.id].push({index:i+1,file:`${v.id}-${nn}.jpg`,label:STOPS[i].label,errors:0,...m})
    }
  }
}

for(const v of VIEWS){
  const frames=buckets[v.id]
  const list=frames.map(f=>f.crushPct)
  results.views[v.id]={
    frames:frames.length,
    meanCrushPct:list.length?list.reduce((a,b)=>a+b,0)/list.length:0,
    p95CrushPct:pct(list,0.95),
    maxCrushPct:list.length?Math.max(...list):0,
    items:frames,
  }
}

writeFileSync(`${OUT}/sweep-metrics.json`,JSON.stringify(results,null,2)+'\n')

// Assemble 3-column × 4-row contact sheets per view
const COLS=3,ROWS=4,W=640,H=360,PAD=16,HEAD=32
async function tile(file,label){
  const img=await sharp(file).resize(W,H,{fit:'cover'}).jpeg({quality:90}).toBuffer()
  const safe=label.replace(/&/g,'&amp;').replace(/</g,'&lt;')
  const svg=Buffer.from(`<svg width="${W}" height="${HEAD}"><rect width="${W}" height="${HEAD}" fill="#141416"/><text x="10" y="22" fill="#e8e6e0" font-family="system-ui,sans-serif" font-size="15" font-weight="600">${safe}</text></svg>`)
  return sharp({create:{width:W,height:H+HEAD,channels:3,background:'#141416'}})
    .composite([{input:svg,top:0,left:0},{input:img,top:HEAD,left:0}])
    .png().toBuffer()
}

for(const v of VIEWS){
  const items=results.views[v.id]?.items||[]
  if(!items.length)continue
  const composites=[]
  for(let i=0;i<items.length;i++){
    const f=items[i]
    const col=i%COLS,row=Math.floor(i/COLS)
    const buf=await tile(`${SWEEP}/${f.file}`,`${f.label} | crush ${f.crushPct.toFixed(2)}%`)
    composites.push({input:buf,left:PAD+col*(W+PAD),top:PAD+row*(H+HEAD+PAD)})
  }
  const sheetPath=`${COMP}/${TAG}-sweep-${v.id}.jpg`
  await sharp({create:{width:COLS*W+(COLS+1)*PAD,height:ROWS*(H+HEAD)+(ROWS+1)*PAD,channels:3,background:'#141416'}})
    .composite(composites).jpeg({quality:90}).toFile(sheetPath)
  console.log('sheet',sheetPath,`maxCrush=${results.views[v.id].maxCrushPct.toFixed(2)}% mean=${results.views[v.id].meanCrushPct.toFixed(2)}%`)
}
