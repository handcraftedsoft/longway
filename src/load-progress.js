import {clamp,mix} from './math.js'

// Only the requested view gates the drive. A Driver start has two
// additional reflection passes. Optional work never moves the meter.
const outside={chunks:0,probe:.06,shaders:.36,frame:.94}
const inside={chunks:0,probe:.04,rear:.14,wing:.43,shaders:.64,frame:.94}
export function viewProgress(cockpit,phase,loaded=0,total=0){
  const steps=cockpit?inside:outside
  const next=Object.values(steps).find(value=>value>steps[phase])??1
  const fraction=mix(steps[phase],next,total?clamp(loaded/total):0)
  return mix(68,98,fraction)
}

export function downloadProgress({loaded,total,decoded,count}){
  return 2+45*clamp(loaded/total)+3*clamp(decoded/count)
}

// Estimate seconds from bytes in flight, then from the pace of the actual
// preflight. Cache hits count towards completion but never network speed.
export class Estimate {
  constructor(previous){
    this.setPrior(previous)
    this.progress=0
  }
  setPrior(previous){
    this.prior=Number.isFinite(previous)&&previous>0&&previous<300?previous:8
  }
  download({loaded,total,cached},now){
    this.bytesLeft=total-loaded
    const bytes=loaded-cached
    if(!bytes||bytes===this.lastBytes)return
    this.lastBytes=bytes
    // Waiting for the first packet (or for a connection to recover)
    // doesn't tell us how fast the rest of the data can travel.
    if(this.sampleAt===undefined||now-this.lastByteAt>7){
      this.sampleAt=now
      this.sampleBytes=bytes
      this.rate=this.seconds=undefined
    }
    this.lastByteAt=now
    const elapsed=now-this.sampleAt
    if(elapsed>=1&&bytes>this.sampleBytes){
      const rate=(bytes-this.sampleBytes)/elapsed
      this.rate=this.rate?mix(this.rate,rate,.25):rate
      this.sampleAt=now
      this.sampleBytes=bytes
    }
  }
  measure(progress,now){
    this.began??=now
    if(progress>this.progress){
      this.progress=progress
      this.lastChange=now
    }
    if(progress>=50&&this.warmAt===undefined){
      this.warmAt=now
      this.seconds=undefined
    }
  }
  remaining(now){
    const stale=now-(this.lastChange??this.began??now)
    if(stale>7)return null
    let target
    if(this.warmAt===undefined){
      if(!this.rate&&this.bytesLeft!==0)return null
      target=this.prior+(this.bytesLeft?this.bytesLeft/this.rate:0)
    }else{
      const fraction=clamp((this.progress-50)/50)
      const elapsed=now-this.warmAt
      // Don't extrapolate the first texture upload across every shader.
      const pace=elapsed/Math.max(.1,fraction)
      const duration=mix(this.prior,pace,clamp((fraction-.1)*2.5))
      target=duration*(1-fraction)
    }
    // Smooth a predicted finish time, not a countdown detached from work.
    const dt=now-(this.updated??now)
    this.updated=now
    this.seconds=this.seconds===undefined?target:
      mix(Math.max(0,this.seconds-dt),target,1-Math.exp(-dt/1.65))
    return this.seconds
  }
  label(now){
    if(this.progress>=100)return 'Ready'
    const seconds=this.remaining(now)
    if(seconds===null){
      if(now-(this.lastChange??this.began)>7)return Math.floor(now-this.began)+'s elapsed'
      return 'Estimating…'
    }
    if(this.progress>=98||this.progress>=91&&seconds<4)return 'Almost ready'
    if(seconds>=120)return '~'+Math.round(seconds/60)+' min left'
    const step=seconds>=45?10:seconds>=15?5:1
    return '~'+Math.max(3,Math.round(seconds/step)*step)+'s left'
  }
}
