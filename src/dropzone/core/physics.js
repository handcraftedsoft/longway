import {atmosphereAt,machNumber,dynamicPressure} from './atmosphere-model.js'

// Compressed Stratos-like schedule. Real jump is ~39 km and ~4 min of
// freefall; the chapter maps that onto about 72 s after hatch.
export const JUMP_ALTITUDE=38969
export const CHUTE_ALTITUDE=2567
export const TIMELINE={
  hatch:2.4,
  stepOff:2.4,
  rockets:8,
  spin:27,
  mach:32.2,
  subsonic:38,
  clouds:67,
  cloudExit:74.2,
  chute:76
}

const KEYS=[
  [0,JUMP_ALTITUDE,0],
  [TIMELINE.stepOff,JUMP_ALTITUDE,0],
  [12,36800,180],
  [20,33446,310],
  [TIMELINE.mach,27833,377.1],
  [TIMELINE.subsonic,22961,250],
  [50,14000,120],
  [60,7619,79],
  [TIMELINE.clouds,5200,62],
  [TIMELINE.chute,CHUTE_ALTITUDE,53],
  [92,900,18],
  [104,40,8],
  [110,6,5],
  [114,1.5,3]
]

function lerp(a,b,t){return a+(b-a)*t}

export function sampleTimeline(time){
  const t=Math.max(0,time)
  if(t<=KEYS[0][0])return {altitude:KEYS[0][1],speed:KEYS[0][2]}
  for(let i=1;i<KEYS.length;i++){
    if(t<=KEYS[i][0]){
      const [t0,a0,s0]=KEYS[i-1],[t1,a1,s1]=KEYS[i]
      const u=(t-t0)/Math.max(1e-6,t1-t0)
      const s=u*u*(3-2*u)
      return {altitude:lerp(a0,a1,s),speed:lerp(s0,s1,s)}
    }
  }
  const last=KEYS[KEYS.length-1]
  return {altitude:last[1],speed:last[2]}
}

export function telemetryAt(time,speedOverride){
  const sample=sampleTimeline(time)
  const altitude=sample.altitude
  const speed=speedOverride??sample.speed
  const air=atmosphereAt(altitude)
  const mach=machNumber(speed,altitude)
  const q=dynamicPressure(speed,altitude)
  return {
    altitude,
    speed,
    mach,
    airDensity:air.density,
    dynamicPressure:q,
    temperature:air.temperature,
    sound:air.sound
  }
}

export function compressHint(){
  return {jump:JUMP_ALTITUDE,chute:CHUTE_ALTITUDE,machPeak:1.25,timeline:TIMELINE}
}
