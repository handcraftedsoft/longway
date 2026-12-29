import {stroke} from './weather.js'

// Rubber flips at the reversal, then makes a wetter, broadband swish.
// A small resonant motor in the scuttle follows the speed of the arm.
// Build at the first audible sweep. Both mono half-strokes take 105 KiB.
export const rate=22050
export function strokeSound(back){
  const samples=new Float32Array(Math.round(rate*stroke))
  let low=0,body=0,rubber=0,rotor=0,bits=back?19445:712
  for(let i=0;i<samples.length;i++){
    const t=i/rate,u=t/stroke,speed=Math.sin(Math.PI*u)
    bits=Math.imul(16807,bits)&0x7fffffff
    const air=bits/1073741824-1
    body+=.29*(air-body)
    low+=.063*(body-low)
    rotor+=(117+speed*35)*Math.PI*2/rate
    rubber+=(back?531:396)*(1+.55*speed+.074*Math.sin(84*t))*Math.PI*2/rate
    const flip=(Math.sin(rubber)*.095+Math.cos(1030*t)*.143+low*1.21)*Math.exp(-38*t)
    const drag=(body-low)*(.21+.14*speed)+.18*low
    const motor=.024*Math.sin(rotor)+.012*Math.sin(2.07*rotor+.71)+.01*Math.sin(6*rotor)
    samples[i]=(flip+speed*(drag+motor))*Math.min(1,t*537)*(back?.93:1)
  }
  return samples
}
export function wiperSound(sound,sources){
  const sides=[]
  let prior,edge
  return (v,now)=>{
    const s=v.screen
    if(!s||s.age>=2)return
    const back=+(s.age>=1)
    const next=2*s.count+back
    if(prior===s&&edge===next)return
    prior=s
    edge=next
    const c=sound.ctx
    if(!c||!sound.enabled||!sound.nature||sound.screening||sound.stopped)return
    if(!sides[back]){
      const air=strokeSound(back)
      const b=c.createBuffer(1,air.length,rate)
      b.getChannelData(0).set(air)
      sides[back]=b
    }
    const gain=c.createGain(),source=c.createBufferSource()
    gain.gain.value=(v.cockpit?.454:.193)*sound.nature
    source.buffer=sides[back]
    source.connect(gain)
    gain.connect(sound.bus)
    sources.set(source,{gain,name:'wiper'})
    source.onended=()=>{sources.delete(source);gain.disconnect()}
    source.start(now,Math.max(0,(s.age-back-.033)*stroke))
  }
}
