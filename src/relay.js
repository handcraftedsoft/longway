// A thermal flasher closes against the armature, then releases with
// a lighter, higher tap. Render each impulse once, only on first use.
export function clickRate(rate,on){
  const x=new Float32Array(Math.ceil(rate*.093))
  let bits=on?697:331
  for(let i=0;i<x.length;i++){
    const t=i/rate
    bits=(bits*16807)%2147483647
    const noise=2*bits/2147483647-1
    const contact=s=>{
      if(s<0)return 0
      const w=2*Math.PI*s*(on?1:1.29)
      const snap=noise*.37*Math.exp(-520*s)
      const body=.37*Math.sin(w*498)*Math.exp(-97*s)+.22*Math.sin(w*1143)*Math.exp(-164*s)
      return snap+body+.123*Math.cos(w*2441)*Math.exp(-218*s)
    }
    x[i]=contact(t)+.36*contact(t-(on?.0083:.0051))
  }
  return x
}

export function flasher(sound){
  const buffers=[]
  let last=0
  return v=>{
    const next=v.hands?.lamp||0
    if(last===next)return
    last=next
    const ctx=sound.ctx
    if(!ctx||!sound.enabled||!sound.nature||sound.screening||sound.stopped)return
    const strike=+!!next
    if(!buffers[strike]){
      const impulse=clickRate(ctx.sampleRate,strike)
      const clip=ctx.createBuffer(1,impulse.length,ctx.sampleRate)
      clip.getChannelData(0).set(impulse)
      buffers[strike]=clip
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain()
    gain.gain.value=sound.nature*(v.cockpit?.39:.207)
    source.buffer=buffers[strike]
    source.connect(gain)
    gain.connect(sound.bus)
    source.onended=()=>gain.disconnect()
    source.start()
  }
}
