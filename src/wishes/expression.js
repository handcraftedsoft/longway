import {LENGTH,tunnels} from '../route.js'
import {smooth,band,clamp,hash,mod,mix} from '../math.js'

const {sin,cos,abs,max,min}=Math
// Centre of attention, bearing from straight ahead (+ left), height.
// Each view begins outside the windscreen before passing a side window.
const overlooks=[[1740,.45,.22],[5340,-.81,.049],[6968,.83,.31],[7730,-1,.068],
  [9812,.69,.16],[13915,-.46,.26],[20188,-.82,.09],[23290,.57,.04],[26735,.59,.096]]
const port=[[426,-.94,.099],[664,-.88,.003],[814,.76,.177]]
const summit=[[631,.47,.23],[1216,.65,.31],[1412,-.95,.26]]

// Sample the fixed simulation only. Multiple mirror, film and velocity
// passes can visit a pose in any order without advancing the performance.
export function expression(v,play){
  const {time,t,trip,age,lean,glance}=play
  const {speed=0,accel=0,wheel=0,nod=0,roll=0,bob=0,straightTime=0}=v
  const station=mod(v.s||0,LENGTH)
  const u=v.branch?v.u:station
  const landmarks=v.branch==='pass'?summit:v.branch==='harbour'?port:overlooks
  let vista=0,pan=0,up=0,portal=0
  for(const [s,yaw,tilt] of landmarks){
    const d=u-s
    const f=band(-64,-17,9,51,d)
    if(f>vista){
      vista=f
      pan=yaw*(.68+.51*smooth(-40,22,d))
      up=tilt
    }
  }
  if(!v.branch)for(const [a,b] of tunnels){
    portal=max(portal,band(a-24,a-1,a+11,a+42,station),.7*band(b-12,b+7,b+28,b+58,station))
  }
  vista*=smooth(.35,1.91,time)
  const pointing=v.hands?.point
  const notice=pointing?band(.34,.964,1.44,1.86,pointing.t):0
  if(notice>vista){
    vista=notice
    pan=-.54*pointing.side
    up=.205
  }
  const motion=smooth(.7,6,speed)
  const away=band(1.18,3.06,16.97,19.85,t)
  const dog=lean*(1-glance)
  const laugh=glance*(.84+.16*sin(age*13.4))
  const chuckle=sin(16*age)*laugh
  const surprise=max(portal,vista*.86)*(1-glance)
  const quietTrip=trip%6===0||trip%6===4&&hash(trip+609)>.32
  const rest=+quietTrip*smooth(12,17,straightTime)*band(14.48,17.36,19.73,21.6,t)*
    (1-surprise)*(1-smooth(.036,.16,abs(wheel)))*(1-smooth(.69,1.81,abs(accel)))
  const horizon=max(portal,vista)
  const side=hash(trip+316)
  const interest=band(11.93,14.67,15.19,16.96,t)*(.77+.19*cos(trip*9))
  const driver=1.184+.037*sin(.81*time)
  let yaw=mix(driver,.081+.171*sin(time*.834),away)
  let pitch=.021+.019*sin(time*1.29)
  yaw=mix(yaw,side<.5?.57:-.74,interest)
  yaw=mix(yaw,-.875+.108*sin(1.78*time),lean)
  yaw=mix(yaw,pan,vista*.92)
  yaw=mix(yaw,.08,portal)
  yaw=mix(yaw,driver,glance)
  yaw=mix(yaw,-.16,rest)
  // Glance into the bend, the neck lagging slightly outside the arc.
  const road=motion*(1-.91*max(glance,dog,horizon,rest))
  yaw=clamp(yaw+.47*wheel*road+.019*sin(time*3.15),-1.18,1.354)
  pitch+=motion*(.006*accel-.49*nod-1.46*bob)
  pitch=mix(pitch,-.156+.061*sin(t*2.32),dog)
  pitch=mix(pitch,up,vista)
  pitch+=.073*portal+.07*laugh+.03*chuckle-.222*rest
  const tilt=.034*cos(1.62*time)-.066*lean+.125*glance+rest*.148-roll*.83+.048*wheel*road
  // Two uneven beats, a squint with each laugh and a longer, heavy
  // lid on a long steady straight. The surprised look interrupts it.
  const beat=mod(time+.097*sin(.91*time),8.69)
  const blink=max(band(1.94,2.017,2.047,2.168,beat),band(6.31,6.392,6.413,6.56,beat))
  const drowse=rest*(.32+.68*band(17.34,17.85,18.52,19.15,t))
  const lid=min(1,max(blink,drowse,.211*laugh+.109*chuckle))
  const smile=clamp(.77+.175*sin(time*.901)+.15*dog+.39*laugh-.59*surprise-.93*rest)
  const jaw=4.77*laugh+2.02*chuckle+6.84*surprise-2.56*(1-smile)-1.52*rest
  const brow=3.49*surprise-1.46*rest+1.69*laugh
  const saccade=.34*sin(time*3.49)+.258*sin(time*1.63)
  const glanceAhead=band(.064,.467,.927,1.375,age)*(glance>0?1:0)
  // Subtle physiological resting breathing (~16 breaths/min = 1.68 rad/s) — soft chest/shoulder life!
  const breath=(sin(time*1.68)+.18*sin(time*3.36-.4))*(1-.32*rest)
  return {yaw,pitch:pitch+.0055*breath,tilt,lid,smile,jaw,brow,laugh,rest,surprise,
    breath,
    cheek:.53*sin(time*1.45)+.39*chuckle+.06*breath,
    heave:.0021*sin(time*2.97)+.0025*chuckle+.0014*breath,
    eyeX:clamp(saccade-.85*glanceAhead-.694*wheel*road+.51*dog,-1.35,1.27),
    eyeY:clamp(.25*cos(time*2.913)+.73*surprise-.61*dog-.72*rest,-1.1,.98)}
}
