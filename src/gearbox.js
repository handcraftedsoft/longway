// Type 902/16. Teeth on the input and pinion shafts, then the 6:29
// final drive. Use the same rolling radius as the visible wheels.
import {rollingRadius} from './stance.js'
import {clamp,mix,relax,smooth,band} from './math.js'

export const inputTeeth=[0,11,18,23,26,29]
const pinion=[0,34,32,28,25,23]
export const ratios=inputTeeth.map((teeth,i)=>teeth?pinion[i]/teeth:0)
const rpmPerMetre=60*29/(6*2*Math.PI*rollingRadius)
// The roadster's tooth counts, final drive and wheel radius travel with
// the selected vehicle. No second drivetrain or audio graph at startup.
export function shaftRPM(gear,speed,spec){
  if(gear===-1)gear=1
  if(!spec)return speed*ratios[gear]*rpmPerMetre
  const [crown,pinion]=spec.finalDrive
  return speed*spec.ratios[gear]*60*crown/(pinion*2*Math.PI*spec.rollingRadius)
}

// One clock for the clutch, lever, audio transients and both camera rigs.
// Phase 1 is at rest with both hands back on the rim. Gear 0 is neutral.
export const gate={release:.19,grip:.30,out:.42,across:.52,in:.63,letGo:.73,coupled:.84}
export const rail=[0,-1,0,0,1,1]
export const warm=4.6
export const idle=900,redline=5800,speedLimit=27.75

export function drivetrain(speed,gear=4,spec){
  return {gear,rpm:Math.max(spec?.idle??idle,shaftRPM(gear,speed,spec)),ignition:warm,
    shift:1,shiftId:0,shiftFrom:gear,shiftTo:gear,shiftDuration:1,shiftRPM:0,firstPending:false,reversePending:false,
    clutch:+!!gear,pedal:0,throwout:0,load:.14,overrun:0,blip:0,delayedBite:0,
    shake:1,mount:0,tremor:0,kick:0,recoil:0,recoilRate:0,surge:0}
}

export function ignition(v){
  Object.assign(v,drivetrain(0,0,v.chassis),{shake:v.shake,shiftId:v.shiftId+1,
    ignition:0,speed:0,rpm:0,load:0,accel:0})
}

function wrongDirection(v,to){
  return to===-1&&v.speed>.45||to>0&&v.longitudinal<-.45
}
// A second shift is valid once the lever is visibly in neutral.
// Accept only one, and never turn a through-shift into a reversal.
function neutralSlot(v){
  return v.player&&!v.assistance&&!v.automatic&&!v.firstPending&&!v.reversePending&&
    v.shift<1&&v.shift>=gate.out&&v.gear===0&&v.shiftTo===0
}
export function canPreselectFirst(v){
  return neutralSlot(v)&&!wrongDirection(v,1)&&
    shaftRPM(1,v.speed+.3,v.chassis)<=(v.chassis?.redline??redline)-100
}
export function canPreselectReverse(v){
  return neutralSlot(v)&&!wrongDirection(v,-1)
}
export function select(v,to){
  if(v.shift<1){
    if(to===1&&canPreselectFirst(v))v.firstPending=true
    else if(to===-1&&canPreselectReverse(v))v.reversePending=true
    else return false
    return true
  }
  if(!Number.isInteger(to)||to<(v.player?-1:0)||to>5)return false
  v.firstPending=v.reversePending=false
  if(to===v.gear)return true
  if(wrongDirection(v,to))return false
  // Leave room for acceleration during the reach and for a downhill
  // coast across neutral. A safe ratio now can overspeed at the bite.
  const reserve=to<v.gear?.72+.31*Math.max(0,v.accel):.3
  if(shaftRPM(to,v.speed+reserve,v.chassis)>(v.chassis?.redline??redline)-100)return false
  v.shift=0
  v.shiftId++
  v.delayedBite=0
  v.shiftFrom=v.gear
  v.shiftTo=to
  v.shiftRPM=v.rpm
  v.shiftDuration=(to===1&&v.gear===0?1.12:to<v.gear?1.04:.96)*(v.chassis?.94:1)
  return true
}

export function nextGear(v,step){
  if(step!==1&&step!==-1)return -1
  if(!v.gear&&step===1){
    // Neutral on a descent can carry the car beyond first gear.
    let to=1
    while(to<5&&shaftRPM(to,v.speed+.3,v.chassis)>(v.chassis?.redline??redline)-100)to++
    return to
  }
  return v.gear+step
}

const catchTime=1.32
const upshift=[0,3150,3260,3110,2810,Infinity],downshift=[0,0,1350,1670,1820,2110]
function assisted(v,grade,power){
  const n=v.gear,rpm=shaftRPM(n,v.speed,v.chassis)
  if(v.speed<2&&n!==1)return select(v,1)
  if(!n)return select(v,v.speed>14?4:v.speed>8?3:v.speed>4?2:1)
  const braking=v.brake>.15
  // Shift earlier on a light pedal. Leave a wide dead band after a
  // change, particularly where the road turns downhill over a crest.
  const hill=clamp((grade-.018)/.066)
  const up=(v.chassis?.up[n]??upshift[n])+power*795+hill*(n>=3?1260:670)
  const down=(v.chassis?.down[n]??downshift[n])+hill*(v.chassis?510:n===4?1120:870)+(braking?460:0)
  if(!braking&&rpm>up)select(v,n+1)
  else if(n>1&&rpm<down)select(v,n-1)
}

function coldRPM(t){
  // Compression strokes, first firing, fast idle, then choke backing off.
  const crank=smooth(.08,.26,t)*(218+32*Math.sin(42*t))
  const catchRPM=950+1190*band(.71,2.13,2.13,3.96,t)+120*Math.exp(-((t-1)**2)/.03)
  return mix(crank,catchRPM,smooth(.63,.94,t))
}

const pull=[0,4.22,3.43,2.8,2.43,1.99]
export function transmission(v,dt,demand,resistance,grade,clutch,axle=false){
  const {throttle,chassis}=v
  // The tachometer follows the driven axle. On a slipping tyre its
  // circumferential speed can be much higher than road speed.
  const spin=axle?v.wheelspin||0:0
  const speed=axle?Math.abs(v.longitudinal+spin):v.speed
  const idleRPM=chassis?.idle??idle,limit=chassis?.redline??redline
  v.ignition=Math.min(warm,v.ignition+dt)
  v.pedal=relax(v.pedal,clamp(clutch),28,dt)
  // A driver can open the throttle as soon as the engine catches,
  // even while the unhurried starter recording is still playing.
  if(axle&&throttle>.035&&v.ignition>=catchTime)v.ignition=warm
  const running=v.ignition>=warm
  if((v.firstPending||v.reversePending)&&v.shift===1){
    // Recheck the sign of travel and safe input-shaft speed in select.
    // The car may have rolled while the driver was reaching for the lever.
    const to=v.reversePending?-1:1
    v.firstPending=v.reversePending=false
    if(axle&&!v.assistance&&!v.automatic&&!v.gear)select(v,to)
  }
  if(running&&(v.assistance||v.automatic&&v.gear>=0)&&v.shift===1&&v.pedal<.1)assisted(v,grade,throttle)

  const shifting=v.shift<1
  const p=v.shift=Math.min(1,v.shift+dt/v.shiftDuration)
  if(shifting&&p>=gate.out){
    // The car can roll on a grade during the neutral traverse.
    if(axle&&p>=gate.in&&!v.gear&&wrongDirection(v,v.shiftTo))v.shiftTo=0
    v.gear=p<gate.in?0:v.shiftTo
  }
  const n=Math.abs(v.gear),shaft=shaftRPM(n,speed,chassis)
  const torque=chassis?chassis.pull[n]*(.78+.22*smooth(680,3500,shaft)-.15*smooth(4400,limit,shaft)):
    pull[n]*(.7+.3*smooth(700,2950,shaft)-.18*smooth(3900,redline,shaft))
  const sustain=n?clamp(resistance/torque):0
  const driver=axle?throttle:mix(throttle,Math.min(sustain,throttle),smooth(speedLimit-1,speedLimit,speed))
  const gas=v.cruise?(n?clamp((demand+resistance)/torque):0):driver
  const cut=band(gate.release,gate.grip,gate.in,gate.coupled,p)
  const was=v.throwout
  v.throwout=Math.max(v.pedal,cut)
  // Feather the friction plate to launch. In the tall ratios the driver
  // must select a lower gear instead of slipping it all the way from rest.
  const takeup=n<=2?mix(.74*smooth(0,.36,gas),1,smooth(650,1350,shaft)):smooth(560,940,shaft)
  v.clutch=n?(1-v.throwout)*takeup:0
  // Wind-up and release of the rubber mounts, including a pedal-only
  // clutch kick. No duplicate jolt on shifting with the pedal held down.
  if(n&&running)v.recoilRate+=(was-v.throwout)*(was<v.throwout?25:52)*
    (.42+.58*smooth(750,3600,shaft))*(.61+.39*gas)
  const limiter=1-smooth(limit-225,limit,shaft)
  const launchShift=axle&&shifting&&v.shiftFrom===0&&v.shiftTo===1
  const opening=gas*(launchShift?1:1-cut)*limiter
  const target=shaftRPM(v.shiftTo,speed,chassis)
  const down=v.shiftTo&&(v.shiftTo<v.shiftFrom||!v.shiftFrom&&target>v.shiftRPM+90)
  const match=down?clamp((target-v.shiftRPM+220)/1700):0
  v.blip=match*band(.315,.46,.49,.63,p)
  const drift=10*Math.sin(v.time*4.28)+7*Math.sin(v.time*7.71)
  const launch=idleRPM+drift+gas*(chassis?590:725)
  const free=v.assistance&&!n?launch:idleRPM+drift+throttle*(limit-idleRPM)
  let rpm=mix(free,Math.max(launch,shaft),n?1-v.pedal:0)
  if(launchShift){
    // In neutral a held throttle keeps the flywheel at speed until
    // the pressure plate bites. Do not rev-match down to a stopped axle.
    rpm=mix(free,rpm,smooth(gate.in,gate.coupled,p))
  }else if(shifting){
    const fall=smooth(.226,.65,p)
    const drop=mix(v.shiftRPM,Math.max(idleRPM,target-65),fall)
    const blip=mix(v.shiftRPM,Math.max(idleRPM,target+match*260),smooth(.336,.55,p))
    rpm=mix(rpm,down?blip:drop,band(.19,.32,.625,.79,p))
  }
  if(!running)rpm=mix(coldRPM(v.ignition)*(chassis?.877:1),rpm,smooth(3.7,warm,v.ignition))
  v.rpm=relax(v.rpm,clamp(rpm,0,limit),shifting?37:n&&v.pedal<.05?29:7.2,dt)
  const lift=smooth(1170,2350,v.rpm)*(1-smooth(.015,.135,gas))*v.clutch
  v.overrun=relax(v.overrun,lift,lift>v.overrun?10:18,dt)
  const load=Math.max(opening*(.44+.56*v.clutch),.82*v.blip)
  v.load=relax(v.load,running?load:0,load<v.load?20:11,dt)

  // Only engine torque crosses the clutch. The tyres can still brake and
  // the hill can still pull the car while the lever is between gates.
  const drive=running?gas*limiter*torque*v.clutch:0
  const coast=v.cruise?Math.min(0,demand+resistance):
    -lift*(.22+.24*(chassis?.ratios??ratios)[n])-smooth(limit-100,limit,shaft)*v.clutch
  // If the optional clutch pedal is still down when the lever enters
  // first, the flywheel is free until the driver releases it. Give it
  // a single engagement interval, even if the lever has long settled.
  if(!axle||!running||v.gear!==1||v.shiftTo!==1)v.delayedBite=0
  else if(launchShift&&p<gate.in+dt/v.shiftDuration&&v.pedal>.72)v.delayedBite=gate.in
  if(v.delayedBite){
    if(v.delayedBite===gate.in)v.shiftRPM=v.rpm
    if(v.pedal<=.72||v.delayedBite>gate.in)v.delayedBite+=dt/v.shiftDuration
    if(v.delayedBite>=gate.coupled)v.delayedBite=0
  }
  if((launchShift||v.delayedBite)&&running&&n===1){
    // Angular momentum released during engagement, referred to the
    // contact patch. Limit transmitted torque and stop feeding the axle
    // when it catches the engine, the pedal opens or the driver lifts.
    const reserve=smooth(.56,.95,v.shiftRPM/limit)*smooth(.42,.9,gas)
    const bite=band(gate.in,.724,.766,gate.coupled,v.delayedBite||p)
    const mismatch=Math.max(0,(v.shiftRPM-shaft)/shaftRPM(1,1,chassis))
    const dump=Math.min(chassis?14:17,mismatch*(chassis?.75:2.7))
    return drive+coast+dump*bite*reserve*(1-v.pedal)
  }
  if(axle)return drive+coast
  return drive+coast-resistance-(v.cruise?0:5.7*v.brake)
}

// The body responds to the beating of the rubber mounts, below the film
// Nyquist limit. Sampling the actual firing rate at 24 Hz aliases badly.
export function mounts(v,dt){
  const rev=clamp(v.rpm/(v.chassis?.redline??redline))
  v.mount=(v.mount+dt*(v.chassis?7.66+2.6*rev:6.35+3.6*rev)*2*Math.PI)%(2*Math.PI)
  const low=1-smooth(950,1730,v.rpm)
  const catchKick=band(.59,.78,.85,1.32,v.ignition)
  const strength=(.23+.56*low+.56*rev+.39*v.load+1.43*catchKick)*smooth(30,300,v.rpm)
  v.tremor=v.shake*(v.chassis?.72:1)*strength*(.68*Math.sin(v.mount)+.32*Math.sin(v.time*31.7))
  v.recoilRate-=(36*36*v.recoil+25*v.recoilRate)*dt
  v.recoil+=v.recoilRate*dt
  v.kick=v.shake*v.recoil
  v.surge=v.kick*.010+v.tremor*.00036
}
