// Physics-driven layered & granular engine synthesis, gear-shift acoustics,
// heat-driven lift-off pops/crackle, surface-aware tire/spray/gravel audio,
// and 3-environment stereo reverb (tunnel, village, open road).
//
// Keeps flat-four.flac (Targa) and otto.flac (Valdora Spyder) sample character as
// the foundation while augmenting them with real-time Web Audio synthesis that works
// identically on Chrome, iPhone Safari/WebKit (preserving tap-to-unlock), and
// OfflineAudioContext.

import {clamp,hash,mix,rng,smooth} from './math.js'
import {band,envelope,fader,loop} from './mixer.js'
import {gate} from './gearbox.js'

const {abs,exp,max,min,PI,sin}=Math

// Classify acoustic environment weights [0..1] from route & branch geometry.
export function acousticEnvironment(v,r){
  const tunnel=clamp(r?.tunnel||0,0,1)
  let village=0
  if(r?.branch==='harbour'){
    // Porto Lario stone village walls & quay promenade (u=180..860, tightest 340..790).
    const u=r.u||v?.u||0
    const enter=smooth(160,340,u)
    const exit=1-smooth(770,900,u)
    village=clamp(enter*exit*0.95,0,1)
  }else if(r?.branch==='pass'){
    // Passo delle Torri stone refuge forecourt.
    const u=r.u||v?.u||0
    village=clamp(smooth(1255,1315,u)*(1-smooth(1415,1475,u))*0.58,0,1)
  }
  if(r?.bridge>0){
    village=max(village,clamp(r.bridge*0.44,0,1))
  }
  const walls=clamp(max(r?.notch||0,(r?.escarpment||0)*0.75,max(r?.left||0,r?.right||0)*0.55),0,1)
  const open=clamp(1-max(tunnel,village*0.85),0,1)
  return {tunnel,village,open,canyon:walls*open}
}

// Procedural stereo impulse responses (deterministic, zero network fetches, <2 ms build).
export function buildImpulseResponse(c,kind){
  const sr=c.sampleRate||48000
  const dur=kind==='tunnel'?1.45:kind==='village'?0.64:0.38
  const len=Math.max(128,Math.round(sr*dur))
  const buf=c.createBuffer(2,len,sr)
  const rand=rng(kind==='tunnel'?41077:kind==='village'?91823:55109)

  // Early discrete reflections (in seconds, [delay, gainL, gainR]).
  const taps=kind==='tunnel'
    ?[[0.011,0.55,0.48],[0.023,0.42,0.54],[0.039,0.48,0.38],[0.058,0.36,0.44],[0.083,0.32,0.30],[0.112,0.28,0.34]]
    :kind==='village'
      ?[[0.014,0.68,0.22],[0.024,0.24,0.64],[0.041,0.46,0.31],[0.062,0.28,0.42],[0.089,0.22,0.19]]
      :[[0.034,0.26,0.18],[0.068,0.16,0.24],[0.115,0.12,0.10]]

  for(let ch=0;ch<2;ch++){
    const out=buf.getChannelData(ch)
    for(const [d,gL,gR] of taps){
      const idx=Math.round(d*sr)
      if(idx<len)out[idx]+=(ch===0?gL:gR)*(0.85+0.3*rand())
    }
    // Filtered diffuse tail (simple 1-pole lowpass to tame harshness).
    const decay=kind==='tunnel'?3.1:kind==='village'?7.4:11.5
    const lpAlpha=kind==='tunnel'?0.22:kind==='village'?0.34:0.26
    const tailScale=kind==='tunnel'?0.34:kind==='village'?0.24:0.11
    let lp=0,lp2=0
    for(let i=0;i<len;i++){
      const t=i/sr
      const env=exp(-decay*t)*smooth(0.004,0.024,t)
      const w=(rand()*2-1)*env*tailScale
      lp+=lpAlpha*(w-lp)
      lp2+=0.12*(lp-lp2)
      // Tunnel boosts low-mid barrel resonance; village retains crisp mid stone bounce.
      out[i]+=kind==='tunnel'?(lp*0.75+lp2*0.65):lp
    }
    // Normalize IR to calibrated RMS energy so ConvolverNode never clips or pumps the master limiter.
    let energySum=0
    for(let i=0;i<len;i++)energySum+=out[i]*out[i]
    const targetNorm=kind==='tunnel'?0.92:kind==='village'?0.68:0.42
    const norm=energySum>1e-6?targetNorm/Math.sqrt(energySum):1
    for(let i=0;i<len;i++)out[i]*=norm
  }
  return buf
}

function makeDriveCurve(amount=2.4){
  const n=1025,curve=new Float32Array(n)
  for(let i=0;i<n;i++){
    const x=(i*2)/(n-1)-1
    // Gentle asymmetric tube/exhaust saturation (adds even + odd harmonics under throttle load).
    const asym=x+0.14*x*x
    curve[i]=Math.tanh(asym*amount)/Math.tanh(amount)
  }
  return curve
}

function makeCombustionWave(c,gt){
  if(typeof c.createPeriodicWave!=='function')return null
  // Real harmonic amplitudes (index = harmonic order of fundamental firing frequency).
  // Targa flat-4: strong 1x (2nd crank) + 0.5x boxer pulse (handled by sub osc) + warm mid orders.
  // Spyder cross-plane V8: rich 1x, 1.5x/2x, 3x metallic header snarl.
  const imag=gt
    ?new Float32Array([0,0.95,0.68,0.52,0.44,0.28,0.24,0.16,0.12,0.08])
    :new Float32Array([0,1.00,0.54,0.36,0.29,0.18,0.15,0.09,0.06,0.04])
  const real=new Float32Array(imag.length)
  return c.createPeriodicWave(real,imag,{disableNormalization:false})
}

// Compute surface audio cues from 4-corner physics telemetry.
export function summarizeSurfaceAudio(v,r){
  let wet=0,loose=0,snow=0,slip=0,loadSum=0
  const tyres=v?.tyres
  if(tyres?.length===4){
    for(let i=0;i<4;i++){
      const ty=tyres[i]
      wet+=(ty.wetness||0)*0.25
      loose+=(ty.soil||0)*0.25
      snow+=(ty.snowAmt||0)*0.25
      const s=Math.hypot(ty.slipLat||0,(ty.slipLong||0)*0.85)
      slip=max(slip,s)
      loadSum+=(ty.load||2.45)*0.25
    }
  }else{
    wet=clamp(max(r?.falls||0,v?.screen?.wet||0),0,1)
    loose=v?.loose||0
    snow=(r?.branch==='pass'?1:r?.snow||0)*loose
    slip=max(abs(v?.frontSlip||0),abs(v?.rearSlip||0))
    loadSum=2.45
  }
  const speed=v?.speed||0
  const wheelspin=v?.wheelspin||0
  return {
    wet:clamp(wet,0,1),
    loose:clamp(loose,0,1),
    snow:clamp(snow,0,1),
    slip,
    wheelspin,
    speed,
    loadNorm:clamp(loadSum/2.45,0.2,1.8)
  }
}

// Build and attach the enhanced realism engine synth + acoustic reverb layer onto
// the existing Web Audio graph inside src/engine.js.
// Returns an update function `(v, r, t, rejoin, enabled) => void` + telemetry accessor.
export function createRealismAudio(c,samples,exhaustIn,dryOut,envOut,noiseBuffer,isSpyder){
  const activeBus=fader(c,envOut,0)

  // --- 1. 3-Environment Stereo Reverb Sends (Tunnel / Village / Open Road) ---
  const reverbIn=fader(c,activeBus,0) // dummy tap; actual feed comes from dryOut -> revPre
  reverbIn.disconnect()
  const revPre=fader(c,activeBus,0) // isolated pre-send bus
  revPre.disconnect()
  dryOut.connect(revPre)

  const makeReverbBranch=(kind,hpFreq,lpFreq)=>{
    const send=fader(c,activeBus,0)
    if(typeof c.createConvolver==='function'){
      const conv=c.createConvolver()
      conv.buffer=buildImpulseResponse(c,kind)
      const hp=band(c,conv,'highpass',hpFreq,0.7)
      const lp=band(c,hp,'lowpass',lpFreq,0.7)
      conv.connect(send)
      revPre.connect(lp)
    }else{
      // Minimal mock-AudioContext fallback for Node unit tests
      const d=c.createDelay?c.createDelay(0.25):fader(c,send,0)
      if(d.delayTime)d.delayTime.value=kind==='tunnel'?0.11:kind==='village'?0.032:0.055
      d.connect(send)
      revPre.connect(d)
    }
    return send
  }
  const tunnelRev=makeReverbBranch('tunnel',95,2800)
  const villageRev=makeReverbBranch('village',190,4600)
  const openRev=makeReverbBranch('open',240,3400)

  // Fast stone-wall stereo early-reflection slap for Porto Lario village streets.
  const villageSlap=fader(c,activeBus,0)
  if(typeof c.createDelay==='function'&&typeof c.createStereoPanner==='function'){
    const dL=c.createDelay(0.1),dR=c.createDelay(0.1)
    dL.delayTime.value=0.019; dR.delayTime.value=0.033
    const pL=c.createStereoPanner(),pR=c.createStereoPanner()
    pL.pan.value=-0.78; pR.pan.value=0.78
    const toneL=band(c,pL,'bandpass',1150,0.9),toneR=band(c,pR,'bandpass',980,0.9)
    revPre.connect(dL); dL.connect(toneL); pL.connect(villageSlap)
    revPre.connect(dR); dR.connect(toneR); pR.connect(villageSlap)
  }

  // --- 2. Physics-Driven Harmonic Combustion & Induction Synth ---
  const synthBus=fader(c,exhaustIn,0)
  const shaper=typeof c.createWaveShaper==='function'?c.createWaveShaper():fader(c,synthBus,1)
  if(shaper.curve!==undefined)shaper.curve=makeDriveCurve(isSpyder?2.8:2.3)
  const exhaustLP=band(c,synthBus,'lowpass',950,0.85)
  const headerPeak=band(c,exhaustLP,'peaking',isSpyder?145:195,1.4)
  headerPeak.gain.value=isSpyder?5.5:4.2
  const snarlPeak=band(c,headerPeak,'peaking',isSpyder?1450:1150,1.2)
  snarlPeak.gain.value=0
  shaper.connect(snarlPeak)

  let fundOsc=null,subOsc=null,fanOsc=null
  const fundGain=fader(c,shaper,0)
  const subGain=fader(c,shaper,0)
  const fanGain=fader(c,exhaustIn,0)
  const fanFilter=band(c,fanGain,'bandpass',isSpyder?680:940,2.2)

  if(typeof c.createOscillator==='function'){
    const wave=makeCombustionWave(c,isSpyder)
    fundOsc=c.createOscillator()
    if(wave)fundOsc.setPeriodicWave(wave)
    else fundOsc.type='sawtooth'
    fundOsc.frequency.value=60
    fundOsc.connect(fundGain)
    fundOsc.start()

    // Uneven firing / boxer-burble or cross-plane V8 half-order sub-harmonic.
    subOsc=c.createOscillator()
    subOsc.type='triangle'
    subOsc.frequency.value=30
    subOsc.connect(subGain)
    subOsc.start()

    // Air-cooled cooling fan (Targa) or overhead-cam mechanical whir (Spyder).
    fanOsc=c.createOscillator()
    fanOsc.type='triangle'
    fanOsc.frequency.value=120
    fanOsc.connect(fanFilter)
    fanOsc.start()
  }

  // Throttle-modulated intake/carburetor induction roar (filtered noise).
  const intakeGain=fader(c,exhaustIn,0)
  const intakeBP=band(c,intakeGain,'bandpass',540,1.35)
  if(noiseBuffer)loop(c,noiseBuffer,intakeBP,1.13)

  // --- 3. Surface-Aware Tire, Wet-Spray, Gravel & Drift Scrub Audio ---
  const surfaceBus=fader(c,activeBus,0)
  const wetGain=fader(c,surfaceBus,0)
  const wetBP=band(c,wetGain,'bandpass',3100,0.68)
  if(noiseBuffer)loop(c,noiseBuffer,wetBP,2.19)

  const gravelGain=fader(c,surfaceBus,0)
  const gravelBP=band(c,gravelGain,'bandpass',1750,0.85)
  if(noiseBuffer)loop(c,noiseBuffer,gravelBP,3.77)

  const snowGain=fader(c,surfaceBus,0)
  const snowBP=band(c,snowGain,'bandpass',620,0.95)
  if(noiseBuffer)loop(c,noiseBuffer,snowBP,4.85)

  const scrubGain=fader(c,surfaceBus,0)
  const scrubBP=band(c,scrubGain,'bandpass',860,6.5)
  if(noiseBuffer)loop(c,noiseBuffer,scrubBP,0.42)

  // --- 4. Granular Combustion, Shift Thump, Lift-Off Crackle & Stone-Ping Schedulers ---
  let exhaustHeat=0.15
  let lastT=null
  let nextGrainAt=0
  let nextCrackleAt=0
  let crackleCount=0
  let grainCount=0
  let pingCount=0
  let lastShiftId=-1
  let prevGear=1
  let lastCarHits=0
  const grainSources=['pulling','high','inlet','coast']

  function triggerGrain(t,rpm,load,overrun,running){
    if(typeof c.createBufferSource!=='function')return
    const pickName=overrun>0.45?'coast':rpm>(isSpyder?3800:3400)?'high':load>0.55?'pulling':'inlet'
    const buf=samples[pickName]||samples.pulling||samples.cruise
    if(!buf||!buf.duration)return
    const refRpm=samples.cuts?.[pickName]?.[2]||(isSpyder?2760:3000)
    const src=c.createBufferSource()
    src.buffer=buf
    const jitter=1+(hash(++grainCount*73.1)-0.5)*0.026
    src.playbackRate.value=clamp((rpm/refRpm)*jitter,0.38,2.65)
    const g=c.createGain()
    const dur=clamp(0.052+0.032*(1-clamp(rpm/6000,0,1)),0.036,0.088)
    const peak=(0.032+0.068*load+0.038*overrun)*running
    const offset=hash(grainCount*131.7)*max(0,buf.duration-dur-0.05)
    src.connect(g)
    g.connect(exhaustIn)
    g.gain.setValueAtTime(0.0001,t)
    g.gain.linearRampToValueAtTime(peak,t+dur*0.32)
    g.gain.linearRampToValueAtTime(0.0001,t+dur)
    src.start(t,offset,dur+0.01)
    src.stop(t+dur+0.015)
  }

  function triggerCrackle(t,intensity,rpm){
    if(typeof c.createBufferSource!=='function')return
    const u=hash(++crackleCount*47.3)
    const useSample=samples.pop&&samples.puff&&u<0.62
    if(useSample){
      const src=c.createBufferSource()
      src.buffer=u<0.32?samples.pop:samples.puff
      src.playbackRate.value=(isSpyder?0.84:0.96)+0.34*hash(crackleCount*19.7)
      const g=c.createGain()
      const gain=clamp((0.12+0.19*u)*intensity,0.04,0.36)
      src.connect(g)
      g.connect(exhaustIn)
      g.gain.setValueAtTime(0.0001,t)
      g.gain.linearRampToValueAtTime(gain,t+0.004)
      g.gain.exponentialRampToValueAtTime(0.001,t+0.11+0.06*u)
      src.start(t)
      src.stop(t+0.19)
    }else if(noiseBuffer){
      // Synthesized tailpipe detonation burst (tight bandpass crack + low exhaust thump).
      const src=c.createBufferSource()
      src.buffer=noiseBuffer
      const bp=band(c,exhaustIn,'bandpass',isSpyder?420+520*u:560+740*u,2.4)
      const g=c.createGain()
      const dur=0.032+0.038*u
      const gain=clamp((0.16+0.22*u)*intensity*smooth(1600,4200,rpm),0.04,0.40)
      src.connect(g); g.connect(bp)
      g.gain.setValueAtTime(0.0001,t)
      g.gain.linearRampToValueAtTime(gain,t+0.003)
      g.gain.exponentialRampToValueAtTime(0.001,t+dur)
      src.start(t,hash(crackleCount*89)*max(0,noiseBuffer.duration-0.2),dur+0.02)
      src.stop(t+dur+0.025)
    }
  }

  function triggerShiftThump(t,downshift,strength){
    if(typeof c.createOscillator!=='function')return
    const osc=c.createOscillator()
    const g=c.createGain()
    osc.type='sine'
    const fStart=downshift?(isSpyder?112:128):(isSpyder?82:96)
    osc.frequency.setValueAtTime(fStart,t)
    osc.frequency.exponentialRampToValueAtTime(34,t+0.085)
    const peak=clamp(0.11*strength,0.02,0.16)
    g.gain.setValueAtTime(0.0001,t)
    g.gain.linearRampToValueAtTime(peak,t+0.006)
    g.gain.exponentialRampToValueAtTime(0.0008,t+0.095)
    osc.connect(g); g.connect(exhaustIn)
    osc.start(t); osc.stop(t+0.105)
  }

  function triggerStonePing(t,speed){
    if(typeof c.createBufferSource!=='function'||!noiseBuffer)return
    const u=hash(++pingCount*61.7)
    const src=c.createBufferSource()
    src.buffer=noiseBuffer
    const bp=band(c,surfaceBus,'bandpass',2400+2600*u,9.5)
    const g=c.createGain()
    const gain=clamp((0.035+0.045*u)*smooth(2,18,speed),0.01,0.09)
    src.connect(g); g.connect(bp)
    g.gain.setValueAtTime(0.0001,t)
    g.gain.linearRampToValueAtTime(gain,t+0.002)
    g.gain.exponentialRampToValueAtTime(0.0008,t+0.024+0.016*u)
    src.start(t,u*max(0,noiseBuffer.duration-0.1),0.05)
    src.stop(t+0.055)
  }

  const telemetry={
    enabled:true,
    exhaustHeat:0,
    env:{tunnel:0,village:0,open:1,canyon:0},
    crackles:0,
    grains:0,
    pings:0
  }

  function update(v,r,t,rejoin,enabled,running){
    telemetry.enabled=!!enabled
    const dt=lastT===null||rejoin?1/24:clamp(t-lastT,0,0.2)
    lastT=t
    const set=(p,val,tau=0.06)=>envelope(p,val,t,tau)

    if(!enabled){
      set(activeBus.gain,0,0.04)
      set(synthBus.gain,0,0.04)
      set(fanGain.gain,0,0.04)
      set(intakeGain.gain,0,0.04)
      set(revPre.gain,0,0.04)
      return telemetry
    }

    const rpm=max(650,v.rpm||800)
    const load=clamp(v.load??v.throttle??0,0,1)
    const coast=clamp(v.overrun||0,0,1)
    const blip=clamp(v.blip||0,0,1)
    const out=v.cockpit?(v.open?0.62:0.22):1.0
    const gear=abs(v.gear||0)
    const lowGearBoost=gear===1?1.18:gear===2?1.08:gear===3?1.0:0.92
    const lugging=gear>=4?load*(1-smooth(1400,2900,rpm)):0

    // --- 1. Combustion harmonic oscillators ---
    // Firing frequency: flat-4 fires 2x/rev (rpm/30); V8 fires 4x/rev (rpm/15).
    const f0=isSpyder?rpm/15:rpm/30
    const revNorm=clamp((rpm-750)/(isSpyder?5550:5050),0,1)
    if(fundOsc){
      set(fundOsc.frequency,f0*(1+0.002*sin(t*11.3)),0.022)
      set(subOsc.frequency,f0*0.5,0.024)
      set(fanOsc.frequency,(isSpyder?rpm*0.032:rpm*0.046)+45,0.032)
    }
    const synthLevel=(0.032+0.068*load+0.042*blip+0.024*revNorm+0.022*lugging)*lowGearBoost*(1-0.28*coast)*running
    set(synthBus.gain,1,0.04)
    set(fundGain.gain,synthLevel,0.035)
    // Sub-harmonic gives Targa its flat-4 boxer pulse and Spyder its V8 burble.
    set(subGain.gain,(isSpyder?0.054:0.046)*(0.45+0.55*load+0.35*coast)*(1-0.4*revNorm)*running,0.04)
    set(exhaustLP.frequency,(isSpyder?480:540)+1850*revNorm+1450*load+750*blip,0.045)
    set(headerPeak.frequency,(isSpyder?125:175)+140*revNorm,0.06)
    set(snarlPeak.gain,(isSpyder?5.2:3.8)*smooth(0.45,0.95,revNorm)*(0.4+0.6*load),0.06)
    // Cooling fan (Targa) / cam drive (Spyder) + dual-carb/open-top induction roar.
    set(fanGain.gain,(isSpyder?0.008:0.018)*(0.35+0.65*revNorm)*running*(0.65+0.35*out),0.05)
    set(fanFilter.frequency,(isSpyder?620:820)+rpm*0.18,0.05)
    set(intakeGain.gain,(0.012+0.058*max(load,blip))*(0.35+0.65*revNorm)*running*(0.55+0.45*out),0.035)
    set(intakeBP.frequency,(isSpyder?340:420)+rpm*0.21+380*load,0.04)

    // --- 2. Granular combustion micro-pulses ---
    if(running>0.4&&(load>0.18||coast>0.3||blip>0.15)&&t>=nextGrainAt){
      triggerGrain(t+0.008,rpm,max(load,blip),coast,running)
      // Grain density tracks crank firing cadence smoothly while staying strictly bounded.
      const interval=clamp(0.082-0.044*revNorm,0.036,0.082)
      nextGrainAt=t+interval
      telemetry.grains=grainCount
    }

    // --- 3. Gear-shift acoustic transients ---
    if(v.shiftId!==undefined&&v.shiftId!==lastShiftId&&v.shift<0.35){
      const down=v.shiftTo>0&&v.shiftTo<prevGear
      if(running>0.5&&(load>0.25||rpm>1900))triggerShiftThump(t+0.01,down,0.5+0.5*load)
      lastShiftId=v.shiftId
    }
    if(v.shift>=gate.in&&v.gear>0)prevGear=v.gear

    // --- 4. Exhaust heat buildup & physics-driven lift-off pops/crackle ---
    const heatIn=load*smooth(1500,4700,rpm)*0.65+blip*0.45
    exhaustHeat=clamp(exhaustHeat+(heatIn-0.16)*dt,0.08,1.0)
    telemetry.exhaustHeat=exhaustHeat
    const overrunReady=running>0.6&&coast>0.36&&rpm>(isSpyder?1750:1900)&&v.clutch>0.5&&exhaustHeat>0.18
    if(overrunReady&&t>=nextCrackleAt){
      const intensity=clamp(exhaustHeat*coast*smooth(1600,4200,rpm)*(0.55+0.45*out),0.15,1.0)
      triggerCrackle(t+0.005,intensity,rpm)
      // Stochastic bursty spacing (tighter crackle at high RPM, slower burble as revs drop).
      const u=hash((crackleCount+1)*97.1)
      const gap=mix(0.19,0.055,clamp((rpm-1800)/3600,0,1))*(0.55+1.15*u)
      nextCrackleAt=t+gap
      exhaustHeat=max(0.08,exhaustHeat-0.045)
      telemetry.crackles=crackleCount
    }

    // --- 5. Acoustic environment reverb (Tunnel / Village / Open Road) ---
    const env=acousticEnvironment(v,r)
    telemetry.env=env
    set(activeBus.gain,1,0.05)
    set(revPre.gain,0.68+0.24*out,0.06)
    const revScale=mix(0.52,0.95,out)
    set(tunnelRev.gain,env.tunnel*0.58*revScale,0.09)
    set(villageRev.gain,env.village*0.38*revScale,0.09)
    set(villageSlap.gain,env.village*0.18*revScale,0.07)
    set(openRev.gain,(0.035+0.10*env.canyon)*env.open*revScale,0.12)

    // --- 6. Surface-aware tire spray, gravel, snow & slip scrub ---
    const surf=summarizeSurfaceAudio(v,r)
    const speedNorm=clamp(surf.speed/22,0,1.4)
    set(surfaceBus.gain,0.55+0.45*out,0.06)
    // Wet road spray sizzle scales superlinearly with speed.
    set(wetGain.gain,surf.wet*(speedNorm**1.35)*0.24,0.06)
    set(wetBP.frequency,2100+1900*speedNorm+850*surf.wet,0.07)
    // Gravel / dirt crunch.
    const dryLoose=surf.loose*(1-surf.snow*0.75)
    set(gravelGain.gain,dryLoose*(0.06+0.19*speedNorm+0.08*smooth(0.5,5,surf.wheelspin)),0.06)
    set(gravelBP.frequency,1200+1150*speedNorm,0.07)
    // Snow pack crunch.
    set(snowGain.gain,surf.snow*(0.05+0.15*speedNorm),0.06)
    // Asphalt / wet lateral slip scrub & tire howl.
    const asphaltMask=1-surf.loose
    const scrubAmt=asphaltMask*smooth(0.14,0.42,surf.slip+surf.wheelspin*0.05)*smooth(3.5,14,surf.speed+surf.wheelspin)*surf.loadNorm*(1-0.45*surf.wet)
    set(scrubGain.gain,scrubAmt*0.14,0.05)
    set(scrubBP.frequency,(isSpyder?780:840)+240*clamp(surf.slip,0,1),0.05)

    // Metallic underbody/fender stone pings fed from Feature 3 bouncing gravel!
    const hits=v.particleCarHits||0
    if(hits>lastCarHits&&surf.speed>1.5){
      const burst=min(3,hits-lastCarHits)
      for(let i=0;i<burst;i++)triggerStonePing(t+0.004+i*0.018,surf.speed)
      telemetry.pings=pingCount
    }
    lastCarHits=hits

    return telemetry
  }

  return {update,telemetry}
}
