// Fixed 9-camera cockpit witness capture & like-for-like comparison sheet builder
// for the Hair, Skin, Driver Gloves & Car Interiors R&D track.
//
// Usage:
//   URL_BASE=http://127.0.0.1:4198/ TAG=00-baseline node tools/hair-interior-witness.mjs
//   URL_BASE=http://127.0.0.1:4198/ TAG=01-round1 PREV=00-baseline node tools/hair-interior-witness.mjs
//   URL_BASE=http://127.0.0.1:4198/ TAG=01-round1 ONLY=hair-backlit,profile-neck,hair-macro node tools/hair-interior-witness.mjs
import {chromium} from 'playwright'
import sharp from 'sharp'
import {mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4198/'
const TAG=process.env.TAG||'00-baseline'
const PREV=process.env.PREV||''
const QUERY_EXTRA=process.env.QUERY_EXTRA||''
const SAMPLES=+(process.env.SAMPLES||12)
const MOTION_FRAMES=+(process.env.MOTION_FRAMES||18)
const OUT='.cache/hair-interior/views/'+TAG
const SHEETS='.cache/hair-interior/sheets'
const MANIFEST=JSON.parse(readFileSync('references/hair-interior/manifest.json','utf8'))
mkdirSync(OUT,{recursive:true})
mkdirSync(SHEETS,{recursive:true})

// Helper: compute cockpit (turn, tilt) in cell space from eye -> target
function aimCockpit(eye,target){
  const dx=target[0]-eye[0],dy=target[1]-eye[1],dz=target[2]-eye[2]
  const horiz=Math.hypot(dx,dz)
  return {
    side:eye[0],height:eye[1],back:eye[2],
    turn:Math.atan2(-dx,-dz),
    tilt:Math.atan2(dy,horiz)
  }
}

// Locked 9-camera native 1920x1080 High witness suite.
// Spyder cell = [-0.039, -0.116, +0.170]; passenger = [+0.039, -0.116, +0.170].
// Inside Spyder cell space, Sofia head origin is (+0.402, 1.013, +0.154).
// Inside Spyder body space, Sofia head origin is (+0.363, 0.897, +0.324).
const CAMERAS={
  'girl-portrait':{
    car:'spyder',branch:'harbour',u:525,wishes:true,speed:12,wishTime:1.6,
    cockpit:true,
    // Official Denis Portrait / passenger comparison matching src/camera-rig.js look-right across dash, VDO gauges & grab handle at Porto Lario lakeside
    shot:{cockpit:true,...aimCockpit([-0.244,1.055,-0.049],[0.35,0.89,0.14]),fov:56,aperture:0},
    label:'Official Girl Portrait & Cabin (Lakeside)'
  },
  'hair-backlit':{
    car:'spyder',s:25250,wishes:true,speed:24,wishTime:1.2,
    cockpit:false,
    // Rear-right 3/4 behind quarter-window looking forward-left into low golden coastal sun (-0.75, +0.09, -0.65)
    shot:{side:0.72,height:0.99,back:0.56,target:[0.36,0.93,0.28],fov:32,aperture:0},
    label:'Hair Backlit Golden Hour (24 m/s)'
  },
  'profile-neck':{
    car:'spyder',s:23500,wishes:true,speed:22,wishTime:4.2,
    cockpit:true,
    // 3/4 side profile clear of harness showing eye, nose, relaxed closed mouth, cheek blush & neck SSS
    shot:{cockpit:true,...aimCockpit([-0.04,0.985,-0.14],[0.37,0.96,0.15]),fov:30,aperture:0},
    label:'Profile, Face, Eyes & Neck Close-up'
  },
  'hair-macro':{
    car:'spyder',s:25250,wishes:true,speed:24,wishTime:1.2,
    cockpit:true,
    // Restored original adversarial tight close-up (~0.35 m) framing crown/temple locks, eyes AND mouth
    shot:{cockpit:true,...aimCockpit([0.09,1.06,0.03],[0.395,1.015,0.165]),fov:29,aperture:0},
    label:'Hair Macro / Card Edge & Expression Check (0.35 m)'
  },
  'cabin-wide':{
    car:'spyder',s:24500,wishes:true,speed:24,wishTime:2.0,
    cockpit:false,
    shot:{side:-0.78,height:1.30,back:0.94,target:[0.04,0.74,-0.04],fov:52,aperture:0},
    label:'Open Cabin Wide at Speed (Golden Hour)'
  },
  'driver-hands':{
    car:'spyder',branch:'harbour',u:525,wishes:false,speed:18,wheel:0.18,
    cockpit:true,
    shot:{cockpit:true,...aimCockpit([-0.32,0.99,0.22],[-0.322,0.82,-0.14]),fov:40,aperture:0},
    label:'Driver Gloves on Wheel Close-up'
  },
  'driver-gesture':{
    car:'spyder',branch:'harbour',u:525,wishes:false,speed:18,wheel:0.0,gesture:'tune',
    cockpit:true,
    // Original honest cockpit close-up of right gloved hand reaching radio & pleated shift boot
    shot:{cockpit:true,...aimCockpit([0.20,0.88,0.06],[-0.02,0.63,-0.20]),fov:44,aperture:0},
    label:'Driver Glove Radio Reach & Shift Boot'
  },
  'targa-dash':{
    car:'targa',s:1715,wishes:false,open:true,speed:18,wheel:0.0,
    cockpit:true,
    shot:{cockpit:true,...aimCockpit([-0.26,0.96,0.19],[-0.25,0.78,-0.32]),fov:46,aperture:0},
    label:'Targa Dashboard, Gauges & Basketweave'
  },
  'spyder-dash':{
    car:'spyder',branch:'harbour',u:525,wishes:false,speed:18,wheel:-0.08,
    cockpit:true,
    // Clear of driver right arm: centered above column looking down onto walnut rim, spokes & 8 gauges
    shot:{cockpit:true,...aimCockpit([-0.34,1.02,0.12],[-0.24,0.78,-0.32]),fov:48,aperture:0},
    label:'Spyder Walnut Wheel, Spokes & 8 Gauges'
  },
  'seat-leather':{
    car:'spyder',branch:'harbour',u:525,wishes:false,speed:14,
    cockpit:false,
    // Behind A-pillar above right sill looking cleanly onto pleated tan saddle leather seat bolster, piping & door card
    shot:{side:0.88,height:1.24,back:0.50,target:[0.34,0.52,0.24],fov:38,aperture:0},
    label:'Spyder Seat Leather, Pleats & Piping'
  },
  'targa-sheepskin':{
    car:'targa',s:24500,wishes:false,open:true,speed:18,
    cockpit:true,
    // Interior cockpit shot across open cabin directly onto passenger black leather bolster & Merino sheepskin pelt (0 glass/pillar)
    shot:{cockpit:true,...aimCockpit([-0.08,1.16,-0.20],[0.34,0.58,0.16]),fov:46,aperture:0},
    label:'Targa Leather Seat & Sheepskin Wool Insert'
  }
}

const filter=process.env.ONLY?new Set(process.env.ONLY.split(',')):null
const entries=MANIFEST.cameras.filter(c=>!filter||filter.has(c.id))

const metricsPath=`${OUT}/metrics.json`
const metrics=existsSync(metricsPath)?JSON.parse(readFileSync(metricsPath,'utf8')):{}

if(!process.env.SKIP_CAPTURE){
  if((TAG==='00-before-62b9868'||TAG==='00-baseline')&&existsSync(`${OUT}/metrics.json`)){
    throw new Error(`Refusing to overwrite immutable baseline ${TAG}; capture new framings under a separate TAG`)
  }
  // Group entries by car so we reuse one WebGPU page per car (2 loads instead of 9!)
  const byCar=new Map()
  for(const e of entries){
    const car=CAMERAS[e.id].car
    if(!byCar.has(car))byCar.set(car,[])
    byCar.get(car).push(e)
  }
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
  try{
    const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1})
    for(const [car,carEntries] of byCar){
      const first=CAMERAS[carEntries[0].id]
      const page=await context.newPage()
      page.setDefaultTimeout(120000)
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error'||/WebGPU Validation/.test(m.text()))errors.push(m.text().slice(0,300))})
      await page.addInitScript(({open})=>{
        localStorage.setItem('longway.prefs',JSON.stringify({muted:true,wishes:true,open:open!==false,color:0}))
      },{open:first.open})
      const loc=first.branch?`branch=${first.branch}&u=${first.u}`:`s=${first.s}`
      const url=`${URL_BASE}?car=${car}&${loc}&view=2&quality=high&intro=0&paused&clean&rolling${QUERY_EXTRA}`
      await page.goto(url,{waitUntil:'domcontentloaded'})
      await page.waitForFunction(()=>window.endlessRoad?.started&&!document.querySelector('#loader')&&window.endlessRoad.settled,null,{timeout:90000})
      await page.waitForFunction(()=>window.endlessRoad?.rt?.world?.auto?.companions?.ready,null,{timeout:60000})
      for(const entry of carEntries){
        const cfg=CAMERAS[entry.id]
        const errStart=errors.length
        // Navigate & let game.js settle completely first so its paused RAF loop is 100% idle!
        await page.evaluate(({cfg})=>{
          const a=window.endlessRoad
          const v=a.drive.state
          if(cfg.branch){
            a.drive.place(cfg.branch,cfg.u)
          }else{
            if(v.branch){v.branch=null;v.u=0}
            a.seek(cfg.s)
          }
          a.redraw()
        },{cfg})
        await page.waitForFunction(()=>window.endlessRoad?.settled,null,{timeout:60000})
        const info=await page.evaluate(async({cfg,samples,motionFrames})=>{
          const a=window.endlessRoad
          const v=a.drive.state
          // Toggle wishes visibility cleanly without reloading
          v.wishes=!!cfg.wishes
          v.speed=cfg.speed??18
          if(cfg.open!==undefined)v.open=cfg.open
          v.wheel=cfg.wheel??0
          if(cfg.wishTime!==undefined)v.wishTime=cfg.wishTime
          const applyGesture=()=>{
            v.hands.tune=null;v.hands.stalk=null;v.hands.wave=null;v.hands.point=null
            if(cfg.gesture==='tune'){
              v.hands.tune={t:0.484,direction:1}
            }else if(cfg.gesture==='stalk'){
              v.hands.stalk={t:0.335,from:0,side:-1,press:-1}
            }
          }
          v.cockpit=!!cfg.cockpit
          // Step motion frames so Verlet wind / hair physics / temporal history settle
          const dt=1/24
          const s0=v.s
          const u0=v.u
          const wt0=v.wishTime||0
          for(let f=0;f<motionFrames;f++){
            const back=(f-motionFrames+1)*dt
            if(cfg.branch)v.u=Math.max(0,u0+back*v.speed)
            else v.s=s0+back*v.speed
            if(cfg.wishTime!==undefined)v.wishTime=Math.max(0,wt0+back)
            applyGesture()
            await a.rt.render(v,cfg.shot,dt,f===0)
          }
          if(cfg.branch)v.u=u0
          else v.s=s0
          if(cfg.wishTime!==undefined)v.wishTime=wt0
          applyGesture()
          for(let i=1;i<=samples;i++){
            await a.rt.freeze(v,cfg.shot,i,samples)
          }
          return {
            w:a.rt.profile.w,h:a.rt.profile.h,width:a.rt.profile.width,height:a.rt.profile.height,
            draws:a.rt.profile.draws,gpu:a.rt.profile.gpu,cpu:a.rt.profile.cpu,
            wishesReady:!!a.rt.world.auto.companions?.ready
          }
        },{cfg,samples:SAMPLES,motionFrames:MOTION_FRAMES})
        const outPath=`${OUT}/${entry.id}.jpg`
        await page.screenshot({path:outPath,type:'jpeg',quality:95})
        const {data,info:im}=await sharp(outPath).raw().toBuffer({resolveWithObject:true})
        let rSum=0,gSum=0,bSum=0,clip=0,crush=0
        const px=im.width*im.height
        for(let i=0;i<data.length;i+=3){
          const r=data[i],g=data[i+1],b=data[i+2]
          rSum+=r;gSum+=g;bSum+=b
          if(r>=242&&g>=242&&b>=242)clip++
          if(r<=6&&g<=6&&b<=6)crush++
        }
        const shotErrors=errors.slice(errStart)
        metrics[entry.id]={
          ...info,errors:shotErrors,
          meanRGB:[+(rSum/px).toFixed(1),+(gSum/px).toFixed(1),+(bSum/px).toFixed(1)],
          clipPct:+(100*clip/px).toFixed(3),
          crushPct:+(100*crush/px).toFixed(3)
        }
        console.log(`captured ${entry.id}: ${info.w}x${info.h} draws=${info.draws} meanRGB=${metrics[entry.id].meanRGB.join('/')} clip=${metrics[entry.id].clipPct}% err=${shotErrors.length}`)
        if(shotErrors.length)console.error('  ERRORS:',shotErrors)
      }
      await page.close()
    }
    await context.close()
  }finally{await browser.close()}
  writeFileSync(metricsPath,JSON.stringify(metrics,null,2))
}

// Assemble numbered like-for-like comparison sheets
const TW=800,TH=450,PAD=16,HEAD=32
async function tile(file,label){
  const img=await sharp(file).resize(TW,TH,{fit:'cover'}).jpeg({quality:93}).toBuffer()
  const safe=label.replace(/&/g,'&amp;').replace(/</g,'&lt;')
  const svg=Buffer.from(`<svg width="${TW}" height="${HEAD}"><rect width="${TW}" height="${HEAD}" fill="#121316"/><text x="10" y="22" fill="#eceae4" font-family="system-ui,sans-serif" font-size="14" font-weight="600">${safe}</text></svg>`)
  return sharp({create:{width:TW,height:TH+HEAD,channels:3,background:'#121316'}})
    .composite([{input:svg,top:0,left:0},{input:img,top:HEAD,left:0}])
    .png().toBuffer()
}

async function buildSheet(sheetName){
  const rows=MANIFEST.cameras.filter(c=>c.sheet===sheetName&&existsSync(`${OUT}/${c.id}.jpg`))
  if(!rows.length)return
  const hasPrev=!!PREV&&rows.some(c=>existsSync(`.cache/hair-interior/views/${PREV}/${c.id}.jpg`))
  const cols=hasPrev?3:2
  const composites=[]
  for(let i=0;i<rows.length;i++){
    const c=rows[i]
    const top=PAD+i*(TH+HEAD+PAD)
    const refFile=existsSync(c.reference)?c.reference:`${OUT}/${c.id}.jpg`
    const curFile=`${OUT}/${c.id}.jpg`
    composites.push({input:await tile(refFile,c.referenceLabel),top,left:PAD})
    if(hasPrev){
      const prevFile=existsSync(`.cache/hair-interior/views/${PREV}/${c.id}.jpg`)
        ?`.cache/hair-interior/views/${PREV}/${c.id}.jpg`:curFile
      composites.push({input:await tile(prevFile,`Prev (${PREV}) / ${CAMERAS[c.id].label}`),top,left:PAD*2+TW})
      composites.push({input:await tile(curFile,`Curr (${TAG}) / ${CAMERAS[c.id].label}`),top,left:PAD*3+TW*2})
    }else{
      composites.push({input:await tile(curFile,`${TAG} / ${CAMERAS[c.id].label}`),top,left:PAD*2+TW})
    }
  }
  const outFile=`${SHEETS}/${TAG}-${sheetName}.jpg`
  await sharp({create:{width:cols*TW+(cols+1)*PAD,height:rows.length*(TH+HEAD+PAD)+PAD,channels:3,background:'#121316'}})
    .composite(composites).jpeg({quality:92}).toFile(outFile)
  console.log('sheet:',outFile)
}

await buildSheet('hair-skin')
await buildSheet('gloves-interiors')
