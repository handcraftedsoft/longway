import {clamp,hypot3,saturate} from './math.js'

export function windGain(dynamicPressure){
  if(!(dynamicPressure>0))return 0
  return saturate(Math.pow(dynamicPressure/4200,0.62))
}

export function dopplerRatio({listener,listenerVel,source,sourceVel,speedOfSound=340}){
  const dx=source[0]-listener[0],dy=source[1]-listener[1],dz=source[2]-listener[2]
  const dist=Math.hypot(dx,dy,dz)||1e-6
  const nx=dx/dist,ny=dy/dist,nz=dz/dist
  const vs=(sourceVel[0]-listenerVel[0])*nx+(sourceVel[1]-listenerVel[1])*ny+(sourceVel[2]-listenerVel[2])*nz
  const c=Math.max(50,speedOfSound)
  return clamp((c)/(c+vs),0.5,1.8)
}

export function duckAmount(voiceActive){
  return voiceActive?0.28:1
}

export function heartbeatPeriod(bpm){
  return 60/Math.max(1,bpm)
}

export function breathGain(breath,density){
  return saturate(0.08+breath*0.12)*saturate(0.35+density)
}

export function flybyGain({distance,density,type}){
  if(!(density>0.02))return 0
  const reach=type==='rocket'?2400:type==='eagle'?180:1400
  const near=saturate(1-distance/reach)
  const air=saturate((density-0.02)/0.35)
  const body=type==='helicopter'?0.42:type==='eagle'?0.08:type==='rocket'?0.22:0.32
  return near*near*air*body
}

export function playsSonicBoom(){
  return false
}

function noiseBuffer(context,seconds=1.2){
  const buffer=context.createBuffer(1,Math.floor(context.sampleRate*seconds),context.sampleRate)
  const data=buffer.getChannelData(0)
  let brown=0
  for(let i=0;i<data.length;i++){
    brown=(brown+0.02*(Math.random()*2-1))/1.02
    data[i]=brown*3.2
  }
  return buffer
}

export function createFxAudio(audio={}){
  const bag=audio
  let voiceActive=false
  let boom=0
  let windNode=null
  let started=false
  let starting=null
  let breathNode=null
  let breathGainNode=null
  let heartGain=null
  let crackGain=null
  let master=null
  let flybys=new Map()
  let nextHeart=0
  let noise=null

  function context(){
    return bag.context||null
  }

  function destination(){
    const ctx=context()
    return bag.effects||ctx?.destination||null
  }

  async function ensure(){
    const ctx=context()
    if(!ctx||started)return
    if(starting)return starting
    starting=(async()=>{
      started=true
      master=ctx.createGain()
      master.gain.value=1
      const dest=destination()
      if(dest)master.connect(dest)
      noise=noiseBuffer(ctx)
      try{
        await ctx.audioWorklet.addModule(new URL('./wind.worklet.js',import.meta.url))
        windNode=new AudioWorkletNode(ctx,'dz-fx-wind')
        windNode.connect(master)
      }catch{
        windNode=null
      }
      breathGainNode=ctx.createGain()
      breathGainNode.gain.value=0
      breathNode=ctx.createOscillator()
      breathNode.type='sine'
      breathNode.frequency.value=180
      const breathFilter=ctx.createBiquadFilter()
      breathFilter.type='bandpass'
      breathFilter.frequency.value=420
      breathFilter.Q.value=0.7
      breathNode.connect(breathFilter)
      breathFilter.connect(breathGainNode)
      breathGainNode.connect(master)
      breathNode.start()
      heartGain=ctx.createGain()
      heartGain.gain.value=0
      heartGain.connect(master)
      crackGain=ctx.createGain()
      crackGain.gain.value=0
      crackGain.connect(master)
    })()
    try{await starting}finally{starting=null}
  }

  function setWind(gain){
    windNode?.port?.postMessage({gain})
  }

  function thump(ctx,time){
    if(!heartGain)return
    const osc=ctx.createOscillator()
    const gain=ctx.createGain()
    osc.type='sine'
    osc.frequency.setValueAtTime(62,time)
    osc.frequency.exponentialRampToValueAtTime(38,time+0.12)
    gain.gain.setValueAtTime(0.0001,time)
    gain.gain.exponentialRampToValueAtTime(0.22,time+0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001,time+0.16)
    osc.connect(gain)
    gain.connect(heartGain)
    osc.start(time)
    osc.stop(time+0.18)
  }

  function crack(ctx){
    if(!crackGain||!noise)return
    const src=ctx.createBufferSource()
    src.buffer=noise
    const filter=ctx.createBiquadFilter()
    filter.type='highpass'
    filter.frequency.value=900
    const gain=ctx.createGain()
    const t=ctx.currentTime
    gain.gain.setValueAtTime(0.0001,t)
    gain.gain.exponentialRampToValueAtTime(0.7,t+0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001,t+0.28)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(crackGain)
    src.start(t)
    src.stop(t+0.3)
  }

  function ensureFlyby(ctx,actor){
    let voice=flybys.get(actor.id)
    if(voice)return voice
    const src=ctx.createBufferSource()
    src.buffer=noise
    src.loop=true
    const filter=ctx.createBiquadFilter()
    filter.type=actor.type==='helicopter'?'lowpass':'bandpass'
    filter.frequency.value=actor.type==='helicopter'?180:actor.type==='rocket'?90:720
    const gain=ctx.createGain()
    gain.gain.value=0
    const pan=ctx.createStereoPanner()
    src.connect(filter)
    filter.connect(gain)
    gain.connect(pan)
    pan.connect(master)
    src.start()
    voice={src,filter,gain,pan}
    flybys.set(actor.id,voice)
    return voice
  }

  function stopFlyby(id){
    const voice=flybys.get(id)
    if(!voice)return
    try{voice.src.stop()}catch{}
    try{voice.pan.disconnect()}catch{}
    flybys.delete(id)
  }

  return {
    async start(){await ensure()},
    update(dt,state,actors=[]){
      const ctx=context()
      if(ctx&&!started)ensure()
      const ducked=duckAmount(voiceActive)*(bag.muted?0:1)
      if(master)master.gain.value=ducked
      if(bag.effects?.gain)bag.effects.gain.value=ducked
      const densityGate=saturate((state.airDensity||0)/0.08)
      const wind=windGain(state.dynamicPressure)*densityGate*ducked
      setWind(windGain(state.dynamicPressure)*densityGate)
      const breath=breathGain(state.breath||0,state.airDensity||0)
      if(breathGainNode)breathGainNode.gain.value=breath
      if(breathNode)breathNode.frequency.value=160+(state.breath||0)*90
      if(ctx&&heartGain){
        const now=ctx.currentTime
        if(now>=nextHeart){
          thump(ctx,now)
          nextHeart=now+heartbeatPeriod(state.heartRate||80)
        }
        heartGain.gain.value=0.55
      }
      const live=new Set()
      if(ctx&&master&&noise){
        for(const actor of actors){
          live.add(actor.id)
          const voice=ensureFlyby(ctx,actor)
          const distance=hypot3(actor.position,state.playerPosition)
          const gain=flybyGain({distance,density:state.airDensity||0,type:actor.type})
          const ratio=dopplerRatio({
            listener:state.playerPosition,
            listenerVel:state.playerVelocity||[0,0,0],
            source:actor.position,
            sourceVel:actor.velocity||[0,0,0]
          })
          voice.gain.gain.value=gain
          voice.src.playbackRate.value=ratio
          const dx=actor.position[0]-state.playerPosition[0]
          voice.pan.pan.value=clamp(dx/Math.max(40,distance),-1,1)
        }
      }
      for(const id of [...flybys.keys()])if(!live.has(id))stopFlyby(id)
      if(this.crack&&ctx){
        crack(ctx)
        this.crack=false
      }
      this.last={
        wind,
        breath:breath*ducked,
        heart:heartbeatPeriod(state.heartRate||80),
        flybys:actors.length,
        duck:ducked
      }
    },
    onEvent(name,payload){
      if(name==='voice')voiceActive=!!payload?.active
      if(name==='mach-peak'){
        // The jumper cannot hear the boom. Intentionally silent.
        if(playsSonicBoom())boom++
      }
      if(name==='chute'&&payload?.state==='open')this.crack=true
      if(name==='audio-ready'&&payload?.audio){
        if(payload.audio.context)bag.context=payload.audio.context
        if(payload.audio.effects)bag.effects=payload.audio.effects
        if(payload.audio.voice)bag.voice=payload.audio.voice
        started=false
        ensure()
      }
    },
    boomCount:()=>boom,
    dispose(){
      try{windNode?.disconnect()}catch{}
      try{breathNode?.stop()}catch{}
      for(const id of [...flybys.keys()])stopFlyby(id)
      try{master?.disconnect()}catch{}
      windNode=null
      breathNode=null
      master=null
      started=false
    }
  }
}
