// Captures before/after driving showcase screenshots, short MP4 clips,
// OfflineAudioContext engine audio comparison WAV/MP3s, and WebGL2 + Mobile/WebKit checks.
// Run each visual capture wrapped in gpu-lock.sh!
import {chromium,webkit} from 'playwright'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const TAG=process.argv[2]||'baseline'
const MODE=process.argv[3]||'all' // scenes | audio | compat | all
const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4331/'
const EXTRA_QUERY=process.env.EXTRA_QUERY||''
const OUT_DIR=process.env.OUT_DIR||path.join(process.env.HOME,'x_progress/realism_exp')
fs.mkdirSync(OUT_DIR,{recursive:true})

function withQuery(q){
  return URL_BASE+'?'+(EXTRA_QUERY?`${q}&${EXTRA_QUERY}`:q)
}

function encodeClip(frameDir,outMp4,fps=12){
  const r=spawnSync('ffmpeg',['-y','-framerate',String(fps),'-i',path.join(frameDir,'f_%03d.png'),
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-movflags','+faststart',outMp4],{stdio:'pipe'})
  if(r.status!==0)console.warn('ffmpeg clip warn:',r.stderr.toString().slice(-300))
}

function encodeMp3(wavPath,mp3Path){
  const r=spawnSync('ffmpeg',['-y','-i',wavPath,'-c:a','libmp3lame','-b:a','192k',mp3Path],{stdio:'pipe'})
  if(r.status!==0)console.warn('ffmpeg mp3 warn:',r.stderr.toString().slice(-300))
}

async function captureScenes(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const report={}
  try{
    const scenarios=[
      {
        id:'launch-dust-targa',
        query:'car=targa&color=1&s=955&view=1&quality=high&intro=0',
        setup:async p=>{
          // Position slightly onto the right gravel shoulder edge & do a hard neutral drop launch
          await p.evaluate(()=>{
            const {drive,rt}=window.longway
            drive.state.offset=2.95
            drive.state.steer=0
            drive.select(0)
          })
          await p.waitForFunction(()=>window.longway.drive.state.gear===0&&window.longway.drive.state.shift===1)
          await p.keyboard.down('w')
          await p.waitForFunction(()=>window.longway.drive.state.rpm>5500)
          await p.keyboard.press('1')
        },
        frames:28,
        keyFrame:14,
        cleanup:async p=>{await p.keyboard.up('w')}
      },
      {
        id:'gravel-slide-spyder',
        query:'car=spyder&color=0&s=960&view=1&quality=high&intro=0&rolling',
        setup:async p=>{
          // Steer onto wide gravel bay (s=941..1104) and kick the rear out with steering + throttle + brief handbrake
          await p.evaluate(()=>{
            const {drive}=window.longway
            drive.state.offset=3.45
            drive.state.longitudinal=drive.state.speed=16.5
            drive.state.gear=drive.state.shiftFrom=drive.state.shiftTo=2
          })
          await p.keyboard.down('w')
          await p.keyboard.down('d')
          await p.waitForTimeout(260)
          await p.keyboard.down('z')
          await p.waitForTimeout(220)
          await p.keyboard.up('z')
          await p.keyboard.up('d')
          await p.keyboard.down('a')
        },
        frames:28,
        keyFrame:12,
        cleanup:async p=>{await p.keyboard.up('w');await p.keyboard.up('a');await p.keyboard.up('d');await p.keyboard.up('z')}
      },
      {
        id:'wet-spray-targa',
        query:'car=targa&color=2&s=6935&view=1&quality=high&intro=0&rolling',
        setup:async p=>{
          // Approaching waterfall mist / wet stretch at s=6970 with high speed and wet screen/road
          await p.evaluate(()=>{
            const {drive}=window.longway
            drive.state.longitudinal=drive.state.speed=21.5
            drive.state.gear=drive.state.shiftFrom=drive.state.shiftTo=3
            drive.state.screen.wet=0.85
            drive.state.screen.mist=0.9
          })
          await p.keyboard.down('w')
        },
        frames:28,
        keyFrame:14,
        cleanup:async p=>{await p.keyboard.up('w')}
      },
      {
        id:'snow-slide-spyder',
        query:'car=spyder&color=2&branch=pass&u=1140&view=1&quality=high&intro=0&rolling',
        setup:async p=>{
          await p.evaluate(()=>{
            const {drive}=window.longway
            drive.state.offset=2.85
            drive.state.longitudinal=drive.state.speed=14.5
            drive.state.gear=drive.state.shiftFrom=drive.state.shiftTo=2
          })
          await p.keyboard.down('w')
          await p.keyboard.down('d')
          await p.waitForTimeout(250)
          await p.keyboard.down('z')
          await p.waitForTimeout(180)
          await p.keyboard.up('z')
        },
        frames:20,
        keyFrame:10,
        cleanup:async p=>{await p.keyboard.up('w');await p.keyboard.up('d');await p.keyboard.up('z')}
      }
    ]

    for(const sc of scenarios){
      console.log(`\n>>> Capturing scene [${TAG}]: ${sc.id}`)
      const p=await browser.newPage({viewport:{width:1280,height:720}})
      const errors=[]
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      p.on('pageerror',e=>errors.push(e.message))
      p.setDefaultTimeout(90000)
      await p.goto(withQuery(sc.query))
      await p.waitForFunction(()=>window.ready!==undefined)
      await p.evaluate(()=>window.ready)
      // Wait for traces optional visitor to attach if not already attached
      await p.evaluate(async()=>{
        const rt=window.longway?.rt
        if(rt?.world?.prepareTraces&&!rt.world.auto.traces){
          await rt.world.prepareTraces(rt.underCover)
        }
      })
      await p.waitForTimeout(250)
      await sc.setup(p)

      const tmpDir=path.join('/tmp',`realism-frames-${TAG}-${sc.id}`)
      fs.rmSync(tmpDir,{recursive:true,force:true})
      fs.mkdirSync(tmpDir,{recursive:true})

      const telemetry=[]
      for(let f=0;f<sc.frames;f++){
        await p.waitForTimeout(75)
        const framePath=path.join(tmpDir,`f_${String(f).padStart(3,'0')}.png`)
        await p.screenshot({path:framePath})
        const snap=await p.evaluate(()=>{
          const {drive,rt}=window.longway
          const v=drive.state
          return {
            s:+v.s.toFixed(1),speed:+v.speed.toFixed(2),rpm:Math.round(v.rpm),gear:v.gear,
            roll:+v.roll.toFixed(4),nod:+v.nod.toFixed(4),bob:+v.bob.toFixed(4),
            wheelspin:+(v.wheelspin||0).toFixed(2),rearSlip:+(v.rearSlip||0).toFixed(3),
            loose:+(v.loose||0).toFixed(2),
            draws:rt.profile.draws,gpu:rt.profile.gpu,cpu:+rt.profile.cpu.toFixed(2),
            tracesCount:rt.world.auto.traces?.count||0,
            realismParticles:rt.world.auto.traces?.realismCount||0,
            workerSteps:drive.realismStats?.workerSteps||0
          }
        })
        telemetry.push(snap)
        if(f===sc.keyFrame){
          const keyOut=path.join(OUT_DIR,`20270101-${sc.id}-${TAG}.png`)
          fs.copyFileSync(framePath,keyOut)
        }
      }
      await sc.cleanup(p)
      const clipOut=path.join(OUT_DIR,`20270101-${sc.id}-${TAG}.mp4`)
      encodeClip(tmpDir,clipOut,12)
      fs.rmSync(tmpDir,{recursive:true,force:true})
      report[sc.id]={errors,peakTelemetry:{
        maxSpeed:Math.max(...telemetry.map(t=>t.speed)),
        maxRoll:Math.max(...telemetry.map(t=>Math.abs(t.roll))),
        maxNod:Math.max(...telemetry.map(t=>Math.abs(t.nod))),
        maxWheelspin:Math.max(...telemetry.map(t=>t.wheelspin)),
        maxTraces:Math.max(...telemetry.map(t=>t.tracesCount)),
        maxRealismParticles:Math.max(...telemetry.map(t=>t.realismParticles)),
        avgDraws:+(telemetry.reduce((a,b)=>a+b.draws,0)/telemetry.length).toFixed(1),
      },samples:telemetry}
      console.log(`  captured ${sc.id}: errors=${errors.length}`,JSON.stringify(report[sc.id].peakTelemetry))
      await p.close()
    }
  }finally{
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT_DIR,`20270101-scenes-${TAG}.json`),JSON.stringify(report,null,2)+'\n')
}

async function captureAudio(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    for(const car of ['targa','spyder']){
      console.log(`\n>>> Rendering offline engine audio [${TAG}]: ${car}`)
      const p=await browser.newPage({viewport:{width:800,height:600}})
      p.setDefaultTimeout(90000)
      const q=`car=${car}&s=40&view=1&quality=low&intro=0&paused`+(EXTRA_QUERY?`&${EXTRA_QUERY}`:'')
      await p.goto(withQuery(q))
      await p.waitForFunction(()=>window.ready!==undefined)
      await p.evaluate(()=>window.ready)
      const wavB64=await p.evaluate(async({carId})=>{
        // Render 16s stereo 48kHz via OfflineAudioContext using the live module graph
        const sr=48000,duration=16
        const ctx=new OfflineAudioContext(2,sr*duration,sr)
        const sound=window.longway.sound
        // Open radio/engine modules via dynamic import from the loaded app
        // Use the live Sound.open path on an OfflineAudioContext-backed Sound clone!
        const offline=new sound.constructor()
        offline.car=carId
        offline.realismAudio=sound.realismAudio
        offline.enabled=true
        offline.radio=false
        offline.gain=0.92
        offline.nature=1.0
        await offline.open(ctx)
        const {drive}=window.longway
        const v=JSON.parse(JSON.stringify(drive.state))
        // Clean manual state for scripted 16s audio showcase
        const dt=1/60
        const steps=Math.round(duration/dt)
        const chassis=drive.state.chassis
        const redline=chassis?.redline??5800
        const idle=chassis?.idle??900
        let rpm=idle,gear=1,speed=0,throttle=0,load=0,overrun=0,shift=1,shiftFrom=1,shiftTo=1,shiftId=0,clutch=1,wheelspin=0
        let s=40
        for(let i=0;i<steps;i++){
          const t=i*dt
          let branch=null,u=0,tunnel=0,bridge=0,falls=0,snow=0,loose=0,wet=0,cockpit=false,open=true
          // 0..2s: Idle + short throttle blip
          if(t<1.0){throttle=0;gear=0;clutch=0;rpm=idle+15*Math.sin(t*7);speed=0;load=0.05;overrun=0}
          else if(t<1.7){throttle=0.72;gear=0;clutch=0;rpm=Math.min(redline-400,rpm+4200*dt);load=0.75;overrun=0}
          else if(t<2.4){throttle=0;gear=0;clutch=0;rpm=Math.max(idle,rpm-2800*dt);load=0;overrun=0.4}
          // 2.4..5.2s: Hard launch 1st -> 2nd -> 3rd on open road
          else if(t<3.9){
            throttle=1;gear=1;clutch=1;wheelspin=t<2.95?5.5*(1-(t-2.4)/0.55):0
            speed=Math.min(13,(t-2.4)*9.2);rpm=Math.min(redline-150,idle+1900+(speed+wheelspin)*320);load=0.95;overrun=0
          }else if(t<4.35){
            // Upshift 1 -> 2
            if(shift===1){shift=0;shiftFrom=1;shiftTo=2;shiftId++}
            shift=Math.min(1,(t-3.9)/0.45);gear=shift>0.55?2:0;clutch=shift>0.75?1:0
            rpm=Math.max(2400,rpm-5200*dt);throttle=0.2;load=0.08;overrun=0.25;wheelspin=0
          }else if(t<6.4){
            shift=1;gear=2;clutch=1;throttle=0.96;speed=Math.min(22,13+(t-4.35)*4.5)
            rpm=Math.min(redline-200,2600+(speed-13)*340);load=0.92;overrun=0
          }else if(t<6.85){
            // Upshift 2 -> 3
            if(shift===1){shift=0;shiftFrom=2;shiftTo=3;shiftId++}
            shift=Math.min(1,(t-6.4)/0.45);gear=shift>0.55?3:0;clutch=shift>0.75?1:0
            rpm=Math.max(3100,rpm-3800*dt);throttle=0.15;load=0.06;overrun=0.2
          }else if(t<7.8){
            shift=1;gear=3;clutch=1;throttle=0.9;speed=Math.min(26,22+(t-6.85)*4)
            rpm=Math.min(redline-250,3300+(speed-22)*420);load=0.88;overrun=0
          }else if(t<9.4){
            // Hard lift-off overrun (pops & crackles!)
            shift=1;gear=3;clutch=1;throttle=0;speed=Math.max(15,speed-5.5*dt)
            rpm=Math.max(2200,rpm-1400*dt);load=0.02;overrun=0.95
          }else if(t<10.0){
            // Downshift 3 -> 2 with rev-match blip!
            if(shift===1){shift=0;shiftFrom=3;shiftTo=2;shiftId++}
            shift=Math.min(1,(t-9.4)/0.6);gear=shift>0.55?2:0;clutch=shift>0.75?1:0
            const blip=Math.sin(Math.PI*Math.min(1,Math.max(0,(shift-0.2)/0.5)))
            rpm=Math.min(redline-400,2500+blip*2100);load=blip*0.8;overrun=shift>0.7?0.7:0.1
            v.blip=blip
          }else if(t<12.6){
            // Porto Lario village acoustics (stone canyon walls, moderate throttle + lift)
            branch='harbour';u=455+(t-10.0)*14;shift=1;gear=2;clutch=1;v.blip=0
            const pull=t<11.6
            throttle=pull?0.78:0;speed=pull?Math.min(19,15+(t-10.0)*2.5):Math.max(14,speed-4*dt)
            rpm=pull?Math.min(redline-500,3200+(t-10.0)*1100):Math.max(2400,rpm-1500*dt)
            load=pull?0.78:0.02;overrun=pull?0:0.88
          }else if(t<15.0){
            // Tunnel acoustics (s=12120, full tunnel reverb, WOT then lift-off)
            s=12120+(t-12.6)*20;tunnel=Math.min(1,(t-12.6)/0.25)*Math.min(1,(15.0-t)/0.25)
            shift=1;gear=3;clutch=1;v.blip=0
            const pull=t<14.0
            throttle=pull?0.95:0;speed=pull?Math.min(25,18+(t-12.6)*5):Math.max(18,speed-4.5*dt)
            rpm=pull?Math.min(redline-200,3400+(t-12.6)*1450):Math.max(2600,rpm-1300*dt)
            load=pull?0.94:0.02;overrun=pull?0:0.92
          }else{
            // Back on open road
            s=12300+(t-15.0)*18;tunnel=0;shift=1;gear=3;clutch=1;throttle=0.45
            speed=19;rpm=3300;load=0.42;overrun=0
          }
          const state={
            ...v,chassis,time:t,s,branch,u,speed,longitudinal:speed,rearSpeed:speed+wheelspin,
            rpm,gear,shift,shiftFrom,shiftTo,shiftId,shiftDuration:0.55,
            clutch,throwout:1-clutch,pedal:0,throttle,brake:0,load,overrun,wheelspin,
            loose,cockpit,open,ignition:5,player:true,assistance:false,
            screen:{wet,mist:falls,snow},
            tyres:[
              {surface:wet>.2?'wet':'asphalt',grip:.9,load:2.4,slipLat:0,slipLong:0,wetness:wet},
              {surface:wet>.2?'wet':'asphalt',grip:.9,load:2.5,slipLat:0,slipLong:wheelspin>0?.4:0,wetness:wet},
              {surface:wet>.2?'wet':'asphalt',grip:.9,load:2.4,slipLat:0,slipLong:0,wetness:wet},
              {surface:wet>.2?'wet':'asphalt',grip:.9,load:2.5,slipLat:0,slipLong:wheelspin>0?.4:0,wetness:wet}
            ]
          }
          const road={s,d:s,h:20,branch,u,tunnel,bridge,falls,snow,coast:0,lake:branch==='harbour'?1:0,
            cataract:null,crossing:null,left:0,right:0,notch:0,escarpment:0}
          offline.update(state,road,t)
        }
        const rendered=await ctx.startRendering()
        // Encode 16-bit PCM WAV
        const ch0=rendered.getChannelData(0),ch1=rendered.getChannelData(1)
        const n=rendered.length,buf=new ArrayBuffer(44+n*4),dv=new DataView(buf)
        const str=(o,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(o+i,s.charCodeAt(i))}
        str(0,'RIFF');dv.setUint32(4,36+n*4,true);str(8,'WAVE')
        str(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,2,true)
        dv.setUint32(24,sr,true);dv.setUint32(28,sr*4,true);dv.setUint16(32,4,true);dv.setUint16(34,16,true)
        str(36,'data');dv.setUint32(40,n*4,true)
        let peak=0,rmsSum=0
        for(let i=0;i<n;i++){
          const l=Math.max(-1,Math.min(1,ch0[i])),r=Math.max(-1,Math.min(1,ch1[i]))
          peak=Math.max(peak,Math.abs(l),Math.abs(r))
          rmsSum+=0.5*(l*l+r*r)
          dv.setInt16(44+i*4,Math.round(l*32767),true)
          dv.setInt16(46+i*4,Math.round(r*32767),true)
        }
        const bytes=new Uint8Array(buf)
        let bin=''
        for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192))
        return {b64:btoa(bin),peak:+peak.toFixed(4),rms:+Math.sqrt(rmsSum/n).toFixed(4)}
      },{carId:car})
      const wavPath=path.join(OUT_DIR,`20270101-audio-${car}-${TAG}.wav`)
      const mp3Path=path.join(OUT_DIR,`20270101-audio-${car}-${TAG}.mp3`)
      fs.writeFileSync(wavPath,Buffer.from(wavB64.b64,'base64'))
      encodeMp3(wavPath,mp3Path)
      console.log(`  audio ${car} [${TAG}]: peak=${wavB64.peak} rms=${wavB64.rms} -> ${path.basename(mp3Path)}`)
      await p.close()
    }
  }finally{
    await browser.close()
  }
}

async function captureCompat(){
  const results={}
  // 1. Chrome WebGL2 fallback
  {
    const browser=await chromium.launch({channel:'chrome',headless:true})
    try{
      const p=await browser.newPage({viewport:{width:1280,height:720}})
      const errors=[]
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      p.on('pageerror',e=>errors.push(e.message))
      await p.addInitScript(()=>{Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true})})
      await p.goto(withQuery('car=targa&branch=harbour&u=710&view=1&quality=low&intro=0&rolling&cruise=1'))
      await p.waitForFunction(()=>window.ready!==undefined)
      await p.evaluate(()=>window.ready)
      await p.waitForTimeout(1800)
      const info=await p.evaluate(()=>({
        fps:+window.longway.cadence.fps.toFixed(2),
        draws:window.longway.rt.profile.draws,
        cpu:+window.longway.rt.profile.cpu.toFixed(2),
        speed:+window.longway.drive.state.speed.toFixed(2)
      }))
      await p.screenshot({path:path.join(OUT_DIR,`20270101-compat-webgl2-${TAG}.png`)})
      results.webgl2={errors,info}
      console.log('  compat webgl2:',JSON.stringify(results.webgl2))
    }finally{await browser.close()}
  }
  // 2. Chrome emulated compact mobile (iPhone 15 Pro viewport + UA + touch)
  {
    const browser=await chromium.launch({channel:'chrome',headless:true})
    try{
      const ctx=await browser.newContext({
        viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,
        userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
      })
      const p=await ctx.newPage()
      const errors=[]
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      p.on('pageerror',e=>errors.push(e.message))
      await p.goto(withQuery('car=targa&branch=harbour&u=710&view=1&quality=low&intro=0&rolling&cruise=1'))
      await p.waitForFunction(()=>window.ready!==undefined)
      await p.evaluate(()=>window.ready)
      await p.waitForTimeout(2500)
      const info=await p.evaluate(()=>({
        fps:+window.longway.cadence.fps.toFixed(2),
        draws:window.longway.rt.profile.draws,
        cpu:+window.longway.rt.profile.cpu.toFixed(2),
        gpu:window.longway.rt.profile.gpu,
        touchClass:document.querySelector('#ui')?.classList.contains('touch'),
        pedalsVisible:!document.querySelector('#pedals')?.hidden,
        zonesExist:!!document.querySelector('#steer-pad')&&!!document.querySelector('#look-zone')
      }))
      await p.screenshot({path:path.join(OUT_DIR,`20270101-compat-mobile-chrome-${TAG}.png`)})
      results.mobileChrome={errors,info}
      console.log('  compat mobile-chrome:',JSON.stringify(results.mobileChrome))
    }finally{await browser.close()}
  }
  // 3. Playwright WebKit 27.2 iPhone profile + tap-to-unlock audio check
  {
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
      await p.goto(withQuery('car=targa&branch=harbour&u=710&view=1&quality=low&intro=0&rolling&cruise=1'))
      await p.waitForFunction(()=>window.ready!==undefined)
      await p.evaluate(()=>window.ready)
      await p.waitForTimeout(1500)
      // Simulate user tap on the sound button to verify WebKit audio tap-to-unlock!
      await p.click('#sound',{force:true})
      await p.waitForTimeout(1000)
      const info=await p.evaluate(()=>({
        fps:+window.longway.cadence.fps.toFixed(2),
        draws:window.longway.rt.profile.draws,
        cpu:+window.longway.rt.profile.cpu.toFixed(2),
        audioEnabled:window.longway.sound.enabled,
        audioState:window.longway.sound.ctx?.state||'none',
        touchClass:document.querySelector('#ui')?.classList.contains('touch'),
        pedalsVisible:!document.querySelector('#pedals')?.hidden
      }))
      await p.screenshot({path:path.join(OUT_DIR,`20270101-compat-mobile-webkit-${TAG}.png`)})
      results.mobileWebkit={errors,info}
      console.log('  compat mobile-webkit:',JSON.stringify(results.mobileWebkit))
    }catch(e){
      results.mobileWebkit={error:e.message}
      console.log('  compat mobile-webkit err:',e.message)
    }finally{await browser.close()}
  }
  fs.writeFileSync(path.join(OUT_DIR,`20270101-compat-${TAG}.json`),JSON.stringify(results,null,2)+'\n')
}

if(MODE==='scenes'||MODE==='all')await captureScenes()
if(MODE==='audio'||MODE==='all')await captureAudio()
if(MODE==='compat'||MODE==='all')await captureCompat()
