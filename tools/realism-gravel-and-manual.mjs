// Captures crisp Valdora Spyder gravel-slide hero shot + clip (ochre dust + bouncing stones)
// AND runs an interleaved warm same-session A/B benchmark (realism=0 vs realism=1) with
// ALL THREE realism features active (480 Hz worker physics + engine synth/reverb + particles)
// for both Targa and Valdora Spyder at native 1920x1080 Desktop High.
import {chromium} from 'playwright'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4331/'
const OUT_DIR=process.env.OUT_DIR||path.join(process.env.HOME,'x_progress/realism_exp')
fs.mkdirSync(OUT_DIR,{recursive:true})

function q(arr,p){
  const a=arr.filter(Number.isFinite).sort((x,y)=>x-y)
  return a.length?a[Math.round(p*(a.length-1))]:0
}
function avg(arr){
  const a=arr.filter(Number.isFinite)
  return a.length?a.reduce((s,v)=>s+v,0)/a.length:0
}

function encodeClip(frameDir,outMp4,fps=12){
  spawnSync('ffmpeg',['-y','-framerate',String(fps),'-i',path.join(frameDir,'f_%03d.png'),
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','19','-movflags','+faststart',outMp4],{stdio:'pipe'})
}

async function captureGravelHero(browser){
  const ctx=await browser.newContext({viewport:{width:1920,height:1080}})
  const p=await ctx.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.goto(`${URL_BASE}?car=spyder&color=0&s=950&view=1&quality=high&intro=0&rolling&realism=1`)
  await p.waitForFunction(()=>window.ready!==undefined,{timeout:90000})
  await p.evaluate(()=>window.ready)
  await p.waitForTimeout(800)

  // Place Spyder deep on the wide ochre gravel turnout (s=955..1020, offset=4.15m)
  // sliding sideways under full throttle so dust plume + bouncing stones fill frame.
  await p.evaluate(()=>{
    const {drive}=window.longway
    drive.state.offset=4.15
    drive.state.steer=0.22
    drive.state.longitudinal=19.5
    drive.state.lateral=-3.2
    drive.state.speed=19.8
    drive.state.yawRate=0.28
    drive.state.gear=drive.state.shiftFrom=drive.state.shiftTo=2
    drive.state.rpm=5800
  })
  await p.keyboard.down('w')
  await p.keyboard.down('a')

  const dir=path.join('/tmp','realism-gravel-hero')
  fs.rmSync(dir,{recursive:true,force:true})
  fs.mkdirSync(dir,{recursive:true})
  let peakParticles=0,carHits=0,maxRoll=0,keyIdx=12,bestScore=-1
  const snaps=[]
  for(let i=0;i<24;i++){
    await p.waitForTimeout(83)
    const fp=path.join(dir,`f_${String(i).padStart(3,'0')}.png`)
    await p.screenshot({path:fp})
    const st=await p.evaluate(()=>{
      const lw=window.longway,v=lw.drive.state,tr=lw.rt.world.auto.traces
      return {
        particles:tr?.realismCount||0,
        skids:tr?.skids||0,
        carHits:v.particleCarHits||0,
        loose:+(v.loose||0).toFixed(2),
        offset:+(v.offset||0).toFixed(2),
        roll:+(Math.abs(v.roll||0)).toFixed(4),
        speed:+(v.speed||0).toFixed(1),
        draws:lw.rt.world.renderer.info.render.calls
      }
    })
    snaps.push(st)
    peakParticles=Math.max(peakParticles,st.particles)
    carHits=Math.max(carHits,st.carHits)
    maxRoll=Math.max(maxRoll,st.roll)
    if(i>=4&&i<=18){
      const score=st.particles+(st.loose>0.4?80:0)+st.roll*600
      if(score>bestScore){bestScore=score;keyIdx=i}
    }
    if(i===9){await p.keyboard.up('a');await p.keyboard.down('d')}
  }
  await p.keyboard.up('w');await p.keyboard.up('a');await p.keyboard.up('d')
  const heroPng=path.join(OUT_DIR,'20270101-gravel-slide-hero-on.png')
  const heroMp4=path.join(OUT_DIR,'20270101-gravel-slide-hero-on.mp4')
  fs.copyFileSync(path.join(dir,`f_${String(keyIdx).padStart(3,'0')}.png`),heroPng)
  encodeClip(dir,heroMp4,12)
  await ctx.close()
  return {heroPng,heroMp4,keyIdx,peakParticles,carHits,maxRoll,errors,keySnap:snaps[keyIdx]}
}

async function runManualAll3AB(browser,car,query){
  const ctx=await browser.newContext({viewport:{width:1920,height:1080}})
  const p=await ctx.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.goto(`${URL_BASE}?${query}`)
  await p.waitForFunction(()=>window.ready!==undefined,{timeout:90000})
  await p.evaluate(()=>window.ready)
  // Unlock Web Audio so Feature 2 (engine synth + granular + 3-env reverb) is live!
  await p.mouse.click(960,540)
  if(await p.evaluate(()=>!window.longway.sound.enabled))await p.keyboard.press('m')
  // Wait 6.5s so background world.refine() 100 MB texture upgrade settles before warm A/B measurement
  await p.waitForTimeout(6500)

  async function measurePhase(on,secs=6){
    await p.evaluate(en=>{
      const lw=window.longway
      lw.setRealism({physics:en,audio:en,particles:en,wet:true})
      const v=lw.drive.state
      v.offset=2.65;v.steer=0.05;v.longitudinal=v.speed=18.5;v.lateral=0.6
      v.gear=v.shiftFrom=v.shiftTo=2;v.rpm=5100
      v.screen.wet=0.92;v.screen.mist=0.85
    },on)
    await p.keyboard.down('w')
    const data=await p.evaluate(async durationMs=>{
      const {rt,drive,sound}=window.longway
      const orig=rt.render
      const samples=[]
      const t0=performance.now()
      let doneResolve
      const done=new Promise(r=>doneResolve=r)
      rt.render=function(...args){
        const now=performance.now()
        const res=orig.apply(this,args)
        const s={t:now-t0,cpu:rt.profile.cpu,gpu:rt.profile.gpu,draws:rt.profile.draws,
          particles:rt.world.auto.traces?.realismCount||0,
          skids:rt.world.auto.traces?.skids||0,
          roll:Math.abs(drive.state.roll||0)}
        samples.push(s)
        res.then(()=>{if(Number.isFinite(rt.profile.gpu))s.gpu=rt.profile.gpu;if(Number.isFinite(rt.profile.draws))s.draws=rt.profile.draws})
        if(now-t0>=durationMs){
          rt.render=orig
          setTimeout(()=>doneResolve(),120)
        }
        return res
      }
      await done
      return {
        samples,
        audioState:sound.ctx?.state||'none',
        audioEnabled:!!sound.enabled,
        workerStats:drive.realismStats,
        particleWorkerSteps:rt.world.realismWorker?.stats.particleWorkerSteps||0,
        workerParticlesAvgMs:+(rt.world.realismWorker?.stats.workerParticlesAvgMs||0).toFixed(3),
        carHits:drive.state.particleCarHits||0
      }
    },secs*1000)
    await p.keyboard.up('w')
    const s=data.samples
    const periods=s.slice(1).map((x,i)=>x.t-s[i].t)
    const span=(s[s.length-1].t-s[0].t)/1000
    return {
      frames:s.length,
      fps:+((s.length-1)/Math.max(0.1,span)).toFixed(2),
      gpuAvg:+avg(s.map(x=>x.gpu)).toFixed(2),
      gpuP95:+q(s.map(x=>x.gpu),0.95).toFixed(2),
      cpuAvg:+avg(s.map(x=>x.cpu)).toFixed(2),
      cpuP95:+q(s.map(x=>x.cpu),0.95).toFixed(2),
      drawsAvg:+avg(s.map(x=>x.draws)).toFixed(1),
      maxGap:+q(periods,1).toFixed(1),
      peakParticles:Math.max(0,...s.map(x=>x.particles)),
      maxRoll:+Math.max(0,...s.map(x=>x.roll)).toFixed(4),
      audioState:data.audioState,
      workerStats:data.workerStats,
      particleWorkerSteps:data.particleWorkerSteps,
      workerParticlesAvgMs:data.workerParticlesAvgMs,
      carHits:data.carHits
    }
  }

  // Interleaved OFF -> ON -> OFF -> ON to cancel any host drift
  const off1=await measurePhase(false,6)
  const on1=await measurePhase(true,6)
  const off2=await measurePhase(false,6)
  const on2=await measurePhase(true,6)
  await ctx.close()
  return {car,errors,off:[off1,off2],on:[on1,on2]}
}

const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const gravelHero=await captureGravelHero(browser)
  console.log('Gravel hero:',JSON.stringify(gravelHero,null,2))
  const targa=await runManualAll3AB(browser,'targa','car=targa&color=1&s=950&view=1&quality=high&intro=0&rolling&wet=1')
  console.log('Targa warm manual all-3 A/B:',JSON.stringify(targa,null,2))
  const spyder=await runManualAll3AB(browser,'spyder','car=spyder&color=0&s=950&view=1&quality=high&intro=0&rolling&wet=1')
  console.log('Spyder warm manual all-3 A/B:',JSON.stringify(spyder,null,2))
  const out=path.join(OUT_DIR,'20270101-manual-all3-ab.json')
  fs.writeFileSync(out,JSON.stringify({timestamp:new Date().toISOString(),gravelHero,targa,spyder},null,2)+'\n')
  console.log('Saved:',out)
}finally{
  await browser.close()
}
