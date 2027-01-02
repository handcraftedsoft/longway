// Captures matched side-by-side A/B comparison sheets (realism=0 OFF vs realism=1 ON)
// for Launch Dust, Gravel Slide + Bouncing Stones, Wet-Road Spray, Snow Powder,
// plus audio spectrogram comparison and manual touch-zone / A/B toggle verification.
import {chromium,webkit} from 'playwright'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4331/'
const OUT_DIR=process.env.OUT_DIR||path.join(process.env.HOME,'x_progress/realism_exp')
fs.mkdirSync(OUT_DIR,{recursive:true})

function encodeClip(frameDir,outMp4,fps=12){
  spawnSync('ffmpeg',['-y','-framerate',String(fps),'-i',path.join(frameDir,'f_%03d.png'),
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-movflags','+faststart',outMp4],{stdio:'pipe'})
}

async function runMatchedAB(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const cases=[
    {
      id:'launch-dust',
      title:'Targa Launch Dust, Tire Smoke and Squat (s=955)',
      query:'car=targa&color=1&s=955&view=1&quality=high&intro=0',
      frames:24,key:11,
      drive:async p=>{
        await p.evaluate(()=>{
          const {drive}=window.longway
          drive.state.offset=2.82
          drive.state.steer=0
          drive.select(0)
        })
        await p.waitForFunction(()=>window.longway.drive.state.gear===0&&window.longway.drive.state.shift===1)
        await p.keyboard.down('w')
        await p.waitForFunction(()=>window.longway.drive.state.rpm>5500)
        await p.keyboard.press('1')
      },
      end:async p=>{await p.keyboard.up('w')}
    },
    {
      id:'gravel-slide',
      title:'Spyder Gravel Bay Slide, Dust and Bouncing Stones (s=955)',
      query:'car=spyder&color=0&s=955&view=1&quality=high&intro=0&rolling',
      frames:24,key:6,
      drive:async p=>{
        // Slide cleanly down the open gravel shoulder bay (offset=3.75, clear of boulders)
        await p.evaluate(()=>{
          const {drive}=window.longway
          drive.state.offset=3.68
          drive.state.steer=0.08
          drive.state.longitudinal=drive.state.speed=18.0
          drive.state.gear=drive.state.shiftFrom=drive.state.shiftTo=2
          drive.state.yawRate=-0.16
          drive.state.lateral=2.4
        })
        await p.keyboard.down('w')
        await p.keyboard.down('d')
        await p.waitForTimeout(160)
        await p.keyboard.up('d')
        await p.keyboard.down('a')
      },
      end:async p=>{await p.keyboard.up('w');await p.keyboard.up('a');await p.keyboard.up('d')}
    },
    {
      id:'wet-spray',
      title:'Targa Wet-Road Rooster-Tail Spray (Waterfall Stretch s=6935)',
      query:'car=targa&color=2&s=6935&view=1&quality=high&intro=0&rolling&cruise=1&wet=1',
      frames:24,key:14,
      drive:async p=>{
        await p.evaluate(()=>{
          const {drive}=window.longway
          drive.state.speed=22.5
          drive.state.screen.wet=0.92
          drive.state.screen.mist=0.95
        })
      },
      end:async ()=>{}
    },
    {
      id:'snow-powder',
      title:'Spyder Alpine Snow Slide and Powder Plumes (Glacier Pass s=13820)',
      query:'car=spyder&color=2&s=13820&view=1&quality=high&intro=0&rolling',
      frames:24,key:6,
      drive:async p=>{
        // Glide along the open snowy right edge (clear of roadside rocks)
        await p.evaluate(()=>{
          const {drive}=window.longway
          drive.state.offset=3.95
          drive.state.steer=0.04
          drive.state.longitudinal=drive.state.speed=16.5
          drive.state.gear=drive.state.shiftFrom=drive.state.shiftTo=2
          drive.state.lateral=1.6
        })
        await p.keyboard.down('w')
        await p.keyboard.down('a')
      },
      end:async p=>{await p.keyboard.up('w');await p.keyboard.up('a')}
    }
  ]

  const meta={}
  try{
    for(const c of cases){
      meta[c.id]={}
      for(const mode of ['off','on']){
        const flag=mode==='off'?'realism=0':'realism=1'
        console.log(`\n>>> Matched A/B [${c.id}] mode=${mode}`)
        const p=await browser.newPage({viewport:{width:1280,height:720}})
        const errors=[]
        p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
        p.on('pageerror',e=>errors.push(e.message))
        p.setDefaultTimeout(90000)
        await p.goto(`${URL_BASE}?${c.query}&${flag}`)
        await p.waitForFunction(()=>window.ready!==undefined)
        await p.evaluate(()=>window.ready)
        await p.evaluate(async()=>{
          const rt=window.longway?.rt
          if(rt?.world?.prepareTraces&&!rt.world.auto.traces){
            await rt.world.prepareTraces(rt.underCover)
          }
        })
        await p.waitForTimeout(200)
        await c.drive(p)
        const tmpDir=`/tmp/realism-ab-${c.id}-${mode}`
        fs.rmSync(tmpDir,{recursive:true,force:true})
        fs.mkdirSync(tmpDir,{recursive:true})
        const snaps=[]
        for(let f=0;f<c.frames;f++){
          await p.waitForTimeout(75)
          const fp=path.join(tmpDir,`f_${String(f).padStart(3,'0')}.png`)
          await p.screenshot({path:fp})
          const s=await p.evaluate(()=>{
            const {drive,rt}=window.longway,v=drive.state
            return {
              speed:+v.speed.toFixed(1),roll:+v.roll.toFixed(4),nod:+v.nod.toFixed(4),
              wheelspin:+(v.wheelspin||0).toFixed(2),
              skids:rt.world.auto.traces?.skids||0,
              realismParticles:rt.world.auto.traces?.realismCount||0,
              draws:rt.profile.draws,
              workerStats:drive.realismStats,
              carHits:v.particleCarHits||0
            }
          })
          snaps.push(s)
          if(f===c.key){
            fs.copyFileSync(fp,path.join(OUT_DIR,`20270101-ab-${c.id}-${mode}.png`))
          }
        }
        await c.end(p)
        if(mode==='on'){
          encodeClip(tmpDir,path.join(OUT_DIR,`20270101-ab-${c.id}-on.mp4`),12)
        }
        fs.rmSync(tmpDir,{recursive:true,force:true})
        meta[c.id][mode]={
          errors,
          peakParticles:Math.max(...snaps.map(s=>s.realismParticles)),
          maxSkids:Math.max(...snaps.map(s=>s.skids)),
          maxRoll:Math.max(...snaps.map(s=>Math.abs(s.roll))),
          maxNod:Math.max(...snaps.map(s=>Math.abs(s.nod))),
          avgDraws:+(snaps.reduce((a,b)=>a+b.draws,0)/snaps.length).toFixed(1),
          carHits:Math.max(...snaps.map(s=>s.carHits)),
          workerStats:snaps.at(-1)?.workerStats
        }
        console.log('  ',JSON.stringify(meta[c.id][mode]))
        await p.close()
      }
    }
  }finally{
    await browser.close()
  }

  // Assemble clean 4x2 side-by-side comparison sheet (Baseline OFF | Realism ON)
  const tileW=640,tileH=360,pad=16,headerH=44,rowLabelH=26
  const W=tileW*2+pad*3
  const H=headerH+cases.length*(tileH+rowLabelH+pad)+pad
  const composites=[]
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`
  svg+=`<rect width="${W}" height="${H}" fill="#0f1217"/>`
  svg+=`<text x="${pad}" y="30" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="20" font-weight="700">Endless Road Realism Sim Experiment — Matched A/B Comparison (OFF vs ON)</text>`
  for(let row=0;row<cases.length;row++){
    const c=cases[row]
    const yTop=headerH+pad+row*(tileH+rowLabelH+pad)
    const mOff=meta[c.id].off,mOn=meta[c.id].on
    svg+=`<text x="${pad}" y="${yTop+18}" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="14" font-weight="600">${c.title.replace(/&/g,'&amp;')}   |   OFF draws=${mOff.avgDraws}   vs   ON particles=${mOn.peakParticles}, skids=${mOn.maxSkids}, draws=${mOn.avgDraws}, bodyHits=${mOn.carHits}</text>`
    const imgY=yTop+rowLabelH
    const offBuf=await sharp(path.join(OUT_DIR,`20270101-ab-${c.id}-off.png`)).resize(tileW,tileH).toBuffer()
    const onBuf=await sharp(path.join(OUT_DIR,`20270101-ab-${c.id}-on.png`)).resize(tileW,tileH).toBuffer()
    composites.push({input:offBuf,left:pad,top:imgY})
    composites.push({input:onBuf,left:pad*2+tileW,top:imgY})
  }
  svg+=`</svg>`
  await sharp(Buffer.from(svg)).composite(composites).png().toFile(path.join(OUT_DIR,'20270101-ab-comparison-sheet.png'))
  fs.writeFileSync(path.join(OUT_DIR,'20270101-ab-showcase.json'),JSON.stringify(meta,null,2)+'\n')
  console.log('\nSaved A/B sheet:',path.join(OUT_DIR,'20270101-ab-comparison-sheet.png'))
}

async function buildAudioSpectrogram(){
  const targaAfter=fs.existsSync(path.join(OUT_DIR,'20270101-audio-targa-after-v2.wav'))?'20270101-audio-targa-after-v2.wav':'20270101-audio-targa-after.wav'
  const spyderAfter=fs.existsSync(path.join(OUT_DIR,'20270101-audio-spyder-after-v2.wav'))?'20270101-audio-spyder-after-v2.wav':'20270101-audio-spyder-after.wav'
  const pairs=[
    ['Targa Flat-4 — Baseline (simAudio=0)','20270101-audio-targa-baseline.wav'],
    ['Targa Flat-4 — Realism Synth + Crackle + Reverb (simAudio=1)',targaAfter],
    ['Valdora Spyder V8 — Baseline (simAudio=0)','20270101-audio-spyder-baseline.wav'],
    ['Valdora Spyder V8 — Realism Synth + Crackle + Reverb (simAudio=1)',spyderAfter]
  ]
  const tmpImgs=[]
  for(let i=0;i<pairs.length;i++){
    const wav=path.join(OUT_DIR,pairs[i][1])
    if(!fs.existsSync(wav))return
    const out=`/tmp/realism-spec-${i}.png`
    spawnSync('ffmpeg',['-y','-i',wav,'-lavfi','showspectrumpic=s=960x200:legend=disabled:scale=log:color=magma',out],{stdio:'pipe'})
    tmpImgs.push(out)
  }
  const pad=18,w=960,h=200,lbl=24,hdr=44
  const W=w+pad*2,H=hdr+pairs.length*(h+lbl+pad)+pad
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`
  svg+=`<rect width="${W}" height="${H}" fill="#0f1217"/>`
  svg+=`<text x="${pad}" y="28" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="15" font-weight="700">Engine Audio Comparison (0-2.4s Idle/Blip | 2.4-7.8s Launch/Shifts | 7.8-10s Crackle/Downshift | 10-12.6s Village | 12.6-15s Tunnel | 15-16s Open)</text>`
  const composites=[]
  for(let i=0;i<pairs.length;i++){
    const y=hdr+pad+i*(h+lbl+pad)
    svg+=`<text x="${pad}" y="${y+16}" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="13" font-weight="600">${pairs[i][0]}</text>`
    composites.push({input:tmpImgs[i],left:pad,top:y+lbl})
  }
  svg+=`</svg>`
  await sharp(Buffer.from(svg)).composite(composites).png().toFile(path.join(OUT_DIR,'20270101-audio-spectrograms.png'))
  for(const f of tmpImgs)fs.rmSync(f,{force:true})
  console.log('Saved audio spectrograms:',path.join(OUT_DIR,'20270101-audio-spectrograms.png'))
}

async function verifyManualTouchAndToggles(){
  const out={}
  // Test manual mode touch zones + pedals + WebKit tap-to-unlock + Settings A/B toggles in Playwright WebKit
  const browser=await webkit.launch({headless:true})
  try{
    const ctx=await browser.newContext({
      viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    })
    const p=await ctx.newPage()
    const errors=[]
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(90000)
    await p.goto(`${URL_BASE}?car=targa&branch=harbour&u=455&view=1&quality=low&intro=0`)
    await p.waitForFunction(()=>window.ready!==undefined)
    await p.evaluate(()=>window.ready)
    await p.waitForTimeout(800)
    // Tap sound button (WebKit tap-to-unlock)
    await p.click('#sound',{force:true})
    await p.waitForTimeout(400)
    // Open settings and toggle all 3 realism switches + wet toggle
    await p.click('#settings',{force:true})
    await p.waitForTimeout(200)
    const beforeFlags=await p.evaluate(()=>({...window.longway.realism}))
    for(const id of ['#sim-physics','#sim-audio','#sim-particles','#sim-wet']){
      await p.click(id,{force:true})
    }
    const toggledFlags=await p.evaluate(()=>({...window.longway.realism}))
    for(const id of ['#sim-physics','#sim-audio','#sim-particles','#sim-wet']){
      await p.click(id,{force:true})
    }
    const restoredFlags=await p.evaluate(()=>({...window.longway.realism}))
    await p.click('#close',{force:true})
    await p.waitForTimeout(200)
    const touchInfo=await p.evaluate(()=>({
      touchClass:document.querySelector('#ui')?.classList.contains('touch'),
      pedalsHidden:document.querySelector('#pedals')?.hidden,
      zonesHidden:document.querySelector('#zones')?.hidden,
      steerPad:!!document.querySelector('#steer-pad'),
      lookZone:!!document.querySelector('#look-zone'),
      audioEnabled:window.longway.sound.enabled,
      audioState:window.longway.sound.ctx?.state||'none',
      workerStats:window.longway.drive.realismStats
    }))
    out.webkitManual={errors,beforeFlags,toggledFlags,restoredFlags,touchInfo}
    console.log('\nWebKit manual + toggles check:',JSON.stringify(out.webkitManual))
  }finally{
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT_DIR,'20270101-webkit-manual-toggles.json'),JSON.stringify(out,null,2)+'\n')
}

const mode=process.argv[2]||'all'
if(mode==='ab'||mode==='all')await runMatchedAB()
if(mode==='audio'||mode==='all')await buildAudioSpectrogram()
if(mode==='touch'||mode==='all')await verifyManualTouchAndToggles()
