// The field is shared by the visible deck, the sun shadow receiver and the
// indirect light probes. One chart is 32.4 km. Use the same footprint
// in metres for the 1536-wide master and the reduced mobile chart.
import {wgslFn} from 'three/tsl'

// Origin of the weather chart in km and advection in metres/second.
// The volume marcher and both shadow evaluations follow the same track.
export const weatherX=.8703*32.4+1.047,weatherZ=.6376*32.4+9.25
export const windX=-2.7,windZ=1.18
// Drier air across the high saddle breaks up the cumulus and lets
// more sun reach both the direct and bounced light receivers.
export const drying=.144
export const weatherBias=name=>'log2(f32(textureDimensions('+name+',0).x)/1536.)'
export const cloudProfile=`
fn shadowInAir(p:vec3f,sun:vec3f,advection:vec2f,highland:f32,clouds:texture_2d<f32>,sm:sampler)->f32{
  let height=max(0.,2830.-p.y);
  let spot=(p.xz+sun.xz*(height/max(.107,sun.y)))/32400.+advection;
  let bias=${weatherBias('clouds')};
  let density=textureSampleLevel(clouds,sm,spot,5.71+bias).rgb;
  let detail=textureSampleLevel(clouds,sm,spot*3.+vec2f(.23,.32),4.57+bias).g;
  let water=dot(density,vec3f(.807,.344,.139))+.116*(detail-.5)-highland*${drying};
  let altitude=smoothstep(.024,.392,sun.y)*smoothstep(.0,780.,height);
  return 1.-.823*smoothstep(.731,.981,water)*altitude;
}`
export const shadeClouds=wgslFn(cloudProfile)
