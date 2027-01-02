// 480 Hz 4-corner car physics model for Endless Road realism experiment.
// Pure JS (zero DOM/Three dependencies) so the exact same solver runs inside
// src/realism.worker.js and on the main thread synchronous fallback.
//
// Incorporates MIT-licensed vehicle dynamics algorithms adapted from Rallybench
// (https://github.com/matthewthedude/rallybench):
//   Copyright (c) 2026 @matthewabides (https://x.com/matthewabides)
//   - Deterministic fdlibm math (src/realism-math.js, ported from src/physics/num.ts)
//   - Normalized combined-slip tire model with load-dependent peak growth and
//     post-peak isotropic sliding convergence (adapted from src/physics/tyre.ts)
//   - Implicit carcass deflection relaxation (bendX/bendY) with standstill inner
//     rubber damping, tread-depth hydroplaning (swim), standing-water/soft wash drag,
//     and low-speed soft-ground dig-in (DIG) (adapted from src/physics/car.ts)
//   - Velocity-digressive / deep-travel hydraulic dampers and asymmetric rubber
//     bump-stop return hysteresis + droop stops (adapted from src/physics/car.ts)
//   - Warm-started Projected Gauss-Seidel (PGS) friction coupling solver for
//     independent 4-wheel spin, 1.5-way ramp/preload/viscous RWD LSD, and brakes
//     (adapted for 1969 RWD classics from src/physics/powertrain.ts)
// See THIRD_PARTY_NOTICES.md and public/THIRD-PARTY.txt for full license text.
//
// Coordinate conventions (identical to src/handling.js):
// - longitudinal (ux): +forward
// - lateral (uy): +left
// - yawRate (spin): +CCW (turning left)
// - steering input: +right; rack/delta: +left, -right
// - roll: +lean left (during right turn); nod/pitch: +nose up (squat), -nose down (dive)
// - wheel indices: 0=LF, 1=LR, 2=RF, 3=RR

import {clamp,mix,noise,relax,smooth} from './math.js'
import {atan,atan2,cos,hypot,sin,tan} from './realism-math.js'
import {steeringRatio,wheelbase,wheelAngle} from './steering.js'
import {redline,shaftRPM,transmission,warm} from './gearbox.js'
import {rollingRadius} from './stance.js'
import {gravelBay} from './route.js'

const {abs,max,min,sign,sqrt}=Math
const G=9.81
const PI=3.141592653589793
const TWO_PI=6.283185307179586

export const PHYSICS_HZ=480
export const PHYSICS_DT=1/PHYSICS_HZ

// Low-speed soft-ground dig-in factor (Rallybench DIG = 0.6 below 6 m/s):
// crawling tyres bite through loose dirt/snow to firmer ground underneath so
// the car can climb out of off-road ditches without losing high-speed slip.
const SOFT_DIG=0.60

// 5 distinct physical surface profiles: asphalt, wet, gravel, snow, dirt.
// Parameterized with Rallybench's analytical peak-normalized combined-slip form:
//   stiff = tan(pi / (2 * shape)) pins peak friction exactly at normalized slip r = 1.
function makeSurface(id,name,mu,peakX,peakY,shape,roll,plough,roughness,relaxX,relaxY,waterDepth){
  const stiff=tan(PI/(2*shape))
  return Object.freeze({
    id,name,mu,muPeak:mu,
    peakX,peakY,shape,stiff,roll,
    plough,roughness,relaxX,relaxY,
    waterDepth,
    // Legacy compatibility aliases for existing diagnostics/tests
    relaxLat:relaxY,relaxLong:relaxX
  })
}

export const SURFACES=Object.freeze({
  asphalt:makeSurface(0,'asphalt',1.02,0.115,0.165,1.34,0.014,0.00,0.0035,0.12,0.28,0.000),
  wet:    makeSurface(1,'wet',    0.70,0.100,0.145,1.40,0.018,0.02,0.0040,0.14,0.34,0.016),
  gravel: makeSurface(2,'gravel', 0.59,0.210,0.270,1.20,0.036,0.32,0.0230,0.18,0.38,0.000),
  snow:   makeSurface(3,'snow',   0.39,0.260,0.310,1.14,0.062,0.38,0.0170,0.24,0.46,0.000),
  dirt:   makeSurface(4,'dirt',   0.52,0.250,0.300,1.16,0.048,0.42,0.0310,0.20,0.42,0.000)
})

export const SURFACE_LIST=[
  SURFACES.asphalt,SURFACES.wet,SURFACES.gravel,SURFACES.snow,SURFACES.dirt
]

// Distinct chassis, suspension, and 1.5-way RWD LSD specifications for
// the Targa (rear-engined lightweight coupe) and Valdora Spyder (heavier front-mid V8 GT).
export function chassisProfile(chassis){
  if(chassis){
    // Valdora Spyder (1969 V8 GT roadster — firmer GT LSD & higher inertia)
    return {
      id:'spyder',
      mass:1420,
      wb:chassis.wheelbase??2.55,
      frontTrack:chassis.frontTrack??1.44,
      rearTrack:chassis.rearTrack??1.42,
      frontShare:0.515,
      cgHeight:0.525,
      rollCentreH:0.095,
      pitchCentreH:0.095,
      steeringRatio:chassis.steeringRatio??13.5,
      tyreR:chassis.rollingRadius??rollingRadius,
      wheelInertia:1.26,
      engineInertia:0.18,
      yawInertia:1420*1.92,
      rollInertia:450,
      pitchInertia:1720,
      kFront:24200,kRear:22800,
      cBumpFront:2150,cRebFront:3550,
      cBumpRear:2040,cRebRear:3360,
      bumpDeep:2.8,reboundDeep:0.85,
      bumpStop:0.068,droopStop:0.078,
      bumpRate:310e3,bumpDamp:3600,stopReturn:0.18,droopRate:72e3,
      arbFront:14200,arbRear:10800,
      loadRef:3480,loadFade:0.082,
      lsd:{preload:42,ramp:0.38,coastRamp:0.18,viscous:11},
      lsdLock:0.38,
      brakeFront:1460,brakeRear:800,handbrakeRear:2950,
      brakeBias:0.62,brakePower:9.8,
      antiDive:0.12,antiSquat:0.12,
      rollMax:0.112,pitchMax:0.076,
      tireGripScale:1.03,
      rearGrip:1.03,
      coastDrag:0.42
    }
  }
  // Targa (1969 air-cooled rear-engined coupe — lighter open-biased LSD, playful lift-off rotation)
  return {
    id:'targa',
    mass:1080,
    wb:wheelbase,
    frontTrack:1.374,
    rearTrack:1.355,
    frontShare:0.434,
    cgHeight:0.495,
    rollCentreH:0.085,
    pitchCentreH:0.085,
    steeringRatio,
    tyreR:rollingRadius,
    wheelInertia:1.02,
    engineInertia:0.13,
    yawInertia:1080*1.46,
    rollInertia:315,
    pitchInertia:1120,
    kFront:19400,kRear:22200,
    cBumpFront:1720,cRebFront:2840,
    cBumpRear:1920,cRebRear:3180,
    bumpDeep:2.6,reboundDeep:0.80,
    bumpStop:0.068,droopStop:0.078,
    bumpRate:250e3,bumpDamp:3000,stopReturn:0.18,droopRate:58e3,
    arbFront:9800,arbRear:8500,
    loadRef:2650,loadFade:0.075,
    lsd:{preload:14,ramp:0.14,coastRamp:0.06,viscous:3.5},
    lsdLock:0.14,
    brakeFront:1100,brakeRear:600,handbrakeRear:2450,
    brakeBias:0.64,brakePower:9.6,
    antiDive:0.10,antiSquat:0.10,
    rollMax:0.122,pitchMax:0.082,
    tireGripScale:1.00,
    rearGrip:1.06,
    coastDrag:0.55
  }
}

export function createSuspensionState(){
  return {
    roll:0,rollRate:0,
    pitch:0,pitchRate:0,
    heave:0,heaveRate:0,
    slipLat:[0,0,0,0],
    slipLong:[0,0,0,0],
    comp:[0,0,0,0],
    roadPrev:[0,0,0,0],
    // Rallybench implicit rubber carcass deflections (m), per-wheel angular speeds (rad/s),
    // and warm-started PGS friction-coupling impulses [lsd, brake0, brake1, brake2, brake3].
    bendX:[0,0,0,0],
    bendY:[0,0,0,0],
    spinV:[0,0,0,0],
    pgsP:[0,0,0,0,0],
    spinInit:false,
    temp:[0.15,0.15,0.15,0.15],
    prevGrade:null
  }
}

// Pre-allocated zero-GC scratch buffers for the 480 Hz inner loop.
const SCR_F2=new Float64Array(2)
const SCR_COMP=new Float64Array(4)
const SCR_FZ=new Float64Array(4)
const SCR_FVERT=new Float64Array(4)
const SCR_MU=new Float64Array(4)
const SCR_ROADT=new Float64Array(4)
const SCR_BRAKET=new Float64Array(4)
const SCR_NOM=new Float64Array(4)
const SCR_WX=new Float64Array(4)
const SCR_WY=new Float64Array(4)
const SCR_DELTA=new Float64Array(4)
const SCR_SPIN=new Float64Array(4)
const SCR_SURFS=[null,null,null,null]

// Rallybench combined-slip tire force (adapted from src/physics/tyre.ts, MIT):
//   - Load sensitivity: mu * (1 - loadFade * min(over, 4))
//   - Load-dependent peak slip growth: grow = 1 + 0.10 * clamp(over, -0.8, 2)
//   - Post-peak isotropic sliding convergence: beyond r = 1, peakX/peakY blend toward
//     (px + py) / 2 so a sliding tyre pushes straight against its sliding velocity vector.
//   - Peak analytically pinned at r = 1 via stiff = tan(pi / (2 * shape)).
// Writes longitudinal force out[0] and lateral force out[1] (same units as N) and returns r.
export function combinedTyreForce(g,sx,sy,N,loadRef,loadFade,out){
  if(N<=0||g.mu<=0){out[0]=0;out[1]=0;return 0}
  const over=N/max(1e-3,loadRef)-1
  const mu=max(0.08,g.mu*(1-loadFade*min(over,4)))
  const grow=1+0.10*clamp(over,-0.8,2)
  let px=g.peakX*grow,py=g.peakY*grow
  let a=sx/px,b=sy/py,r=sqrt(a*a+b*b)
  if(r<1e-9){out[0]=0;out[1]=0;return 0}
  if(r>1){
    const k=min(1,(r-1)*0.35),m=(px+py)*0.5
    px+=(m-px)*k
    py+=(m-py)*k
    a=sx/px;b=sy/py
    r=sqrt(a*a+b*b)
  }
  const F=mu*N*sin(g.shape*atan(g.stiff*r))/r
  out[0]=F*a
  out[1]=F*b
  return r
}

// Single-axis helper delegating to the exact same combined-slip curve (preserves API & tests).
export function pacejkaForce(slip,normal,muPeak,surf,loadRatio=1,loadSens=0.075){
  if(normal<=0||muPeak<=0)return 0
  const s=surf??SURFACES.asphalt
  const peakY=s.peakY??0.165
  const shape=s.shape??1.38
  const stiff=s.stiff??tan(PI/(2*shape))
  const over=loadRatio-1
  const mu=max(0.08,muPeak*(1-loadSens*min(over,4)))
  const grow=1+0.10*clamp(over,-0.8,2)
  const r=abs(slip)/(peakY*grow)
  if(r<1e-9)return 0
  return sign(slip)*mu*normal*sin(shape*atan(stiff*r))
}

// Warm-started Projected Gauss-Seidel (PGS) friction-coupling solver for RWD 4-wheel
// rotational dynamics (adapted from Rallybench src/physics/powertrain.ts, MIT).
// Solves rear ramp+preload+viscous LSD coupling and 4 independent wheel brakes/rolling
// resistances simultaneously in 5 iterations with zero oscillation at lockup or standstill.
export function solveDrivetrainPGS(spinV,pgsP,roadT,brakeT,axleDriveTorque,lsd,wheelInertia,dt,rearCoast=false,reflectedInertia=0){
  const iW=1/wheelInertia
  // When the clutch is engaged in a gear, the common rear-axle mode carries reflected
  // engine+flywheel inertia (0.5 * I_eng * G^2 per wheel) while the differential mode
  // (w1 - w3) and front/handbrake wheels act on naked wheel inertia.
  const iCommon=1/(wheelInertia+max(0,reflectedInertia))
  // Free angular speeds before friction couplings (RWD: 50/50 base split to rear wheels 1 & 3).
  let w0=spinV[0]+roadT[0]*iW*dt
  let w2=spinV[2]+roadT[2]*iW*dt
  const rearSumT=roadT[1]+roadT[3]+axleDriveTorque
  const rearDiffT=roadT[1]-roadT[3]
  const dwCommon=0.5*rearSumT*iCommon*dt
  const dwDiff=0.5*rearDiffT*iW*dt
  let w1=spinV[1]+dwCommon+dwDiff
  let w3=spinV[3]+dwCommon-dwDiff

  // 1.5-way torque-sensing + preload + viscous rear LSD limit (N*m*s impulse).
  const ramp=rearCoast?(lsd.coastRamp??lsd.ramp*0.5):lsd.ramp
  const cR=(lsd.preload+ramp*abs(axleDriveTorque)+lsd.viscous*abs(w1-w3))*dt
  const b0=brakeT[0]*dt,b1=brakeT[1]*dt,b2=brakeT[2]*dt,b3=brakeT[3]*dt

  // Warm start from previous 480 Hz substep (decayed 0.9x for stability).
  for(let k=0;k<5;k++)pgsP[k]*=0.9
  pgsP[0]=clamp(pgsP[0],-cR,cR)
  pgsP[1]=clamp(pgsP[1],-b0,b0)
  pgsP[2]=clamp(pgsP[2],-b1,b1)
  pgsP[3]=clamp(pgsP[3],-b2,b2)
  pgsP[4]=clamp(pgsP[4],-b3,b3)

  w0-=pgsP[1]*iW
  w1+=(-pgsP[0]-pgsP[2])*iW
  w2-=pgsP[3]*iW
  w3+=(pgsP[0]-pgsP[4])*iW

  for(let iter=0;iter<5;iter++){
    // Rear LSD lock coupling: brings w1 - w3 toward 0 within +/- cR.
    let o=pgsP[0],x=clamp(o+(w1-w3)*0.5/iW,-cR,cR)
    pgsP[0]=x
    const d=(x-o)*iW
    w1-=d;w3+=d

    // Independent service/handbrake/rolling-resistance couplings on all 4 wheels.
    o=pgsP[1];x=clamp(o+w0/iW,-b0,b0);pgsP[1]=x;w0-=(x-o)*iW
    o=pgsP[2];x=clamp(o+w1/iW,-b1,b1);pgsP[2]=x;w1-=(x-o)*iW
    o=pgsP[3];x=clamp(o+w2/iW,-b2,b2);pgsP[3]=x;w2-=(x-o)*iW
    o=pgsP[4];x=clamp(o+w3/iW,-b3,b3);pgsP[4]=x;w3-=(x-o)*iW
  }

  spinV[0]=w0;spinV[1]=w1;spinV[2]=w2;spinV[3]=w3
}

// Rallybench tread-depth hydroplaning factor (adapted from src/physics/tyre.ts, MIT):
// standing water deeper than 4 mm lifts a fast tyre above 9 m/s, cutting grip up to 62%.
export function hydroplaneFactor(waterDepth,speed){
  const swim=clamp((waterDepth-0.004)/0.020,0,1)*clamp((speed-9)/20,0,1)
  return 1-0.62*swim
}

// Determine per-tyre surface classification and smoothly blended GripSet parameters.
export function classifyTyreSurface(v,r,tyre,forcedWet=false){
  const soil=clamp(tyre?.soil??0,0,1)
  const off=abs(tyre?.offset??v.offset??0)
  const snowRoute=r?.branch==='pass'?1:clamp(r?.snow??0,0,1)
  const mist=v?.screen?.mist??0
  const screenWet=v?.screen?.wet??0
  const falls=r?.falls??0
  // Meltwater seams on Passo delle Torri + waterfall mist zones + coastal spray + optional ?wet=1.
  const meltWet=r?.branch==='pass'?0.28:snowRoute*0.18
  const roadWet=clamp(max(forcedWet?0.88:0,falls*0.96,mist*0.92,screenWet*0.86,meltWet),0,1)
  const groundDepth=v?.ground?.depth??0

  let name='asphalt'
  let wetness=roadWet
  let snowAmt=0

  if(soil>0.32){
    const rawOff=tyre?.offset??v.offset??0
    const bay=!r?.branch&&rawOff>0&&rawOff<6.0&&gravelBay(r?.d??0)>0.08
    if(snowRoute>0.35){
      name='snow'
      snowAmt=clamp(soil*(0.55+0.45*snowRoute),0,1)
      wetness=max(wetness*0.35,0.12*snowAmt)
    }else if(v?.ground&&off>5.1&&!bay){
      name='dirt'
      wetness=clamp(max(wetness*0.5,groundDepth>0.02?0.9:0),0,1)
    }else{
      name='gravel'
      wetness=clamp(max(wetness*0.45,groundDepth>0.02?0.85:0),0,1)
    }
  }else{
    // On paved road or stone quay.
    const snowEdge=r?.branch==='pass'&&off>2.75?smooth(2.75,3.4,off):0
    if(snowEdge>0.45){
      name='snow'
      snowAmt=snowEdge
      wetness=max(wetness,0.25)
    }else if(roadWet>=0.22){
      name='wet'
      wetness=roadWet
    }else{
      name='asphalt'
      wetness=roadWet
    }
  }

  // Smoothly blend GripSet properties across asphalt/wet and loose surface (gravel/snow/dirt)
  // so crossing road shoulders never introduces an artificial force discontinuity.
  const sealBase=SURFACES.asphalt
  const wetBase=SURFACES.wet
  const looseBase=name==='snow'?SURFACES.snow:name==='dirt'?SURFACES.dirt:SURFACES.gravel
  const wetMix=smooth(0.08,0.82,wetness)
  const looseBlend=name==='snow'&&soil<=0.32?snowAmt:soil

  const muSeal=mix(sealBase.mu,wetBase.mu,wetMix)
  const pxSeal=mix(sealBase.peakX,wetBase.peakX,wetMix)
  const pySeal=mix(sealBase.peakY,wetBase.peakY,wetMix)
  const shSeal=mix(sealBase.shape,wetBase.shape,wetMix)
  const rlSeal=mix(sealBase.roll,wetBase.roll,wetMix)
  const rxSeal=mix(sealBase.relaxX,wetBase.relaxX,wetMix)
  const rySeal=mix(sealBase.relaxY,wetBase.relaxY,wetMix)

  const shape=mix(shSeal,looseBase.shape,looseBlend)
  const mu=mix(muSeal,looseBase.mu,looseBlend)
  const waterFilm=clamp(max(groundDepth,wetBase.waterDepth*wetMix*(1-0.65*looseBlend)),0,0.032)
  // Rallybench soft-ground factor applies to deep off-road dirt/snow, not compacted gravel bays.
  const softAmt=(name==='dirt'||name==='snow')?looseBlend:0

  return {
    name,
    id:SURFACES[name].id,
    wetness,
    snowAmt,
    looseAmt:looseBlend,
    softAmt,
    mu,
    muPeak:mu,
    peakX:mix(pxSeal,looseBase.peakX,looseBlend),
    peakY:mix(pySeal,looseBase.peakY,looseBlend),
    shape,
    stiff:tan(PI/(2*shape)),
    roll:mix(rlSeal,looseBase.roll,looseBlend),
    plough:mix(wetBase.plough*wetMix,looseBase.plough,looseBlend),
    roughness:mix(sealBase.roughness,looseBase.roughness,looseBlend),
    relaxX:mix(rxSeal,looseBase.relaxX,looseBlend),
    relaxY:mix(rySeal,looseBase.relaxY,looseBlend),
    relaxLat:mix(rySeal,looseBase.relaxY,looseBlend),
    relaxLong:mix(rxSeal,looseBase.relaxX,looseBlend),
    waterDepth:waterFilm
  }
}

// Single 480 Hz physics substep loop covering `totalDt`.
// Mutates `v` in-place with zero per-substep heap allocations and returns yaw delta `dYaw`.
export function integrateRealism(v,r,totalDt,clutch=0,opts={}){
  const forcedWet=!!opts.wet
  const spec=chassisProfile(v.chassis)
  const substeps=max(1,Math.round(totalDt*PHYSICS_HZ))
  const dt=totalDt/substeps
  if(!v.susp)v.susp=createSuspensionState()
  const susp=v.susp
  if(!susp.bendX){
    susp.bendX=[0,0,0,0];susp.bendY=[0,0,0,0]
    susp.spinV=[0,0,0,0];susp.pgsP=[0,0,0,0,0];susp.spinInit=false
  }

  const {mass,wb,frontTrack,rearTrack,frontShare,cgHeight,rollCentreH,pitchCentreH,
    tyreR,wheelInertia,engineInertia,yawInertia,rollInertia,pitchInertia,kFront,kRear,
    cBumpFront,cRebFront,cBumpRear,cRebRear,bumpDeep,reboundDeep,
    bumpStop,droopStop,bumpRate,bumpDamp,stopReturn,droopRate,
    arbFront,arbRear,loadRef,loadFade,lsd,
    brakeFront,brakeRear,handbrakeRear,brakeBias,brakePower,
    antiDive,antiSquat,rollMax,pitchMax,tireGripScale,rearGrip,coastDrag}=spec

  if(!susp.spinInit){
    const w0=v.longitudinal/tyreR
    susp.spinV[0]=w0;susp.spinV[1]=w0;susp.spinV[2]=w0;susp.spinV[3]=w0
    susp.spinInit=true
  }

  const b=frontShare*wb,a=wb-b
  const plane=v.ground
  const tread=plane?.tread??1
  const grade=plane?sin(plane.pitch)*tread:sin(r.pitch)*cos(v.steer)
  const crossSlope=plane?G*cos(plane.pitch)*sin(plane.bank)*tread:0
  const weightG=G*(plane?cos(plane.pitch)*cos(plane.bank):cos(r.pitch))
  SCR_NOM[0]=weightG*frontShare*0.5
  SCR_NOM[1]=weightG*(1-frontShare)*0.5
  SCR_NOM[2]=weightG*frontShare*0.5
  SCR_NOM[3]=weightG*(1-frontShare)*0.5

  // Classify each wheel's surface once per outer tick (road/terrain geometry is fixed over 1/240s).
  for(let i=0;i<4;i++){
    const t=v.tyres[i]
    const s=SCR_SURFS[i]=classifyTyreSurface(v,r,t,forcedWet)
    t.surface=s.name
    t.surfaceId=s.id
    t.wetness=s.wetness
    t.snowAmt=s.snowAmt
  }

  // Individual Ackermann front wheel steering angles.
  SCR_WX[0]=a; SCR_WX[1]=-b; SCR_WX[2]=a; SCR_WX[3]=-b
  SCR_WY[0]=frontTrack*0.5; SCR_WY[1]=rearTrack*0.5
  SCR_WY[2]=-frontTrack*0.5; SCR_WY[3]=-rearTrack*0.5
  SCR_DELTA[0]=wheelAngle(v.rack,-frontTrack*0.5,v.chassis)
  SCR_DELTA[1]=0
  SCR_DELTA[2]=wheelAngle(v.rack,frontTrack*0.5,v.chassis)
  SCR_DELTA[3]=0
  const deltaAvg=v.rack/spec.steeringRatio

  let totalAngle=0
  const gradeNow=plane?.pitch??r.pitch
  const prevGrade=susp.prevGrade??gradeNow
  const gradeRate=clamp((gradeNow-prevGrade)/max(1e-4,totalDt),-2.7,2.7)
  susp.prevGrade=gradeNow

  // Gear-specific redline wheel speed cap so wheels spinning on snow/gravel respect engine redline.
  const activeGear=v.gear
  const gearRatio=activeGear?(shaftRPM(activeGear,1,v.chassis)/60)*TWO_PI*tyreR:0
  const maxRedlineW=gearRatio>0?(((v.chassis?.redline??redline)+250)/30*PI)/gearRatio:260

  for(let sub=0;sub<substeps;sub++){
    const ux=v.longitudinal,uy=v.lateral,spin=v.yawRate
    const speed=hypot(ux,uy)
    const engine=transmission(v,dt,0,0,grade,clutch,true)
    const rolling=sign(ux)
    const handbrake=v.handbrake||0
    const braking=v.brake||0

    // Lift-off engine braking emphasis on rear axle (Rallybench COAST.drag concept,
    // modulated down while service brakes are pressed) for natural trailing-throttle turn-in.
    const liftCoast=activeGear>0&&v.throttle<0.06&&braking<0.15&&ux>2.5?coastDrag*smooth(2.5,12,ux):0
    const driven=(engine<0?rolling*(engine*(1+liftCoast)):activeGear===-1?-engine:engine)

    // --- 1. 4-corner suspension geometry, digressive hydraulic dampers & normal loads ---
    const longTransfer=(cgHeight*clamp(v.accel+grade*G,-9,7))/wb
    const latTransfer=(cgHeight*clamp(v.lateralG*G,-11,11))/((frontTrack+rearTrack)*0.5)

    const microGain=min(1,speed/2.6)
    const rollDist=v.rolling+sub*ux*dt
    for(let i=0;i<4;i++){
      const front=(i&1)===0
      const surf=SCR_SURFS[i]
      const micro=surf.roughness*microGain*(
        (noise(rollDist*0.62+i*3.17,1.41+i*2.3)-0.5)+
        0.45*(noise(rollDist*2.15+i*7.9,9.31+i*1.7)-0.5)
      )
      const roadZ=(v.tyres[i].bump||0)+micro
      const roadVel=clamp((roadZ-susp.roadPrev[i])/dt,-2.5,2.5)
      susp.roadPrev[i]=roadZ

      // Compression positive when wheel moves up into chassis.
      const z=clamp(roadZ-susp.heave-SCR_WX[i]*susp.pitch+SCR_WY[i]*susp.roll,-0.095,0.115)
      const zdot=roadVel-susp.heaveRate-SCR_WX[i]*susp.pitchRate+SCR_WY[i]*susp.rollRate
      SCR_COMP[i]=z
      susp.comp[i]=z

      // Rallybench travel-progressive + velocity-digressive hydraulic dampers & asymmetric rubber stops.
      const k=front?kFront:kRear
      const deep=clamp((z-0.015)/0.065,0,1)
      const cBase=zdot>=0
        ?(front?cBumpFront:cBumpRear)*(1+bumpDeep*deep)
        :(front?cRebFront:cRebRear)*(1+reboundDeep*deep)
      const dampF=cBase*zdot/(1+abs(zdot)*0.25)
      let fv=k*z+dampF
      if(z>bumpStop){
        fv+=(z-bumpStop)*bumpRate*(zdot>0?1:stopReturn)+max(0,zdot)*bumpDamp
      }else if(z<-droopStop){
        fv+=(z+droopStop)*droopRate
      }
      SCR_FVERT[i]=fv
    }

    // Front & rear anti-roll bar coupling between left (0,1) and right (2,3) wheels.
    const arbF=arbFront*(SCR_COMP[0]-SCR_COMP[2])/frontTrack
    const arbR=arbRear*(SCR_COMP[1]-SCR_COMP[3])/rearTrack
    SCR_FVERT[0]+=arbF; SCR_FVERT[2]-=arbF
    SCR_FVERT[1]+=arbR; SCR_FVERT[3]-=arbR

    const rollBiasF=arbFront/(arbFront+arbRear)
    const rollBiasR=1-rollBiasF
    let sumFz=0
    for(let i=0;i<4;i++){
      const front=(i&1)===0
      const left=i<2
      const longShare=front?-0.5*longTransfer:0.5*longTransfer
      const latShare=(left?-0.5:0.5)*latTransfer*(front?rollBiasF:rollBiasR)
      const elastic=(SCR_FVERT[i]/mass)*0.22
      const load=max(0,SCR_NOM[i]+longShare+latShare+elastic)*tread
      SCR_FZ[i]=load
      sumFz+=load
    }
    const targetSum=weightG*tread
    if(sumFz>1e-4&&targetSum>0){
      const norm=targetSum/sumFz
      for(let i=0;i<4;i++)SCR_FZ[i]*=norm
    }

    const frontLoad=SCR_FZ[0]+SCR_FZ[2],rearLoad=SCR_FZ[1]+SCR_FZ[3]
    const rightLoad=sumFz>1e-4?clamp((SCR_FZ[2]+SCR_FZ[3])/max(1e-4,frontLoad+rearLoad),0.08,0.92):0.5
    v.frontLoad=frontLoad
    v.rearLoad=rearLoad
    v.rightLoad=rightLoad

    // --- 2. 4-corner combined-slip tire forces with implicit carcass deflection ---
    let fxTotalN=0,fyTotalN=0,mzTotalNm=0
    let alphaFSum=0,alphaRSum=0

    for(let i=0;i<4;i++){
      const front=(i&1)===0
      const surf=SCR_SURFS[i]
      const N=SCR_FZ[i]*mass
      const hydro=hydroplaneFactor(surf.waterDepth,speed)
      // Rallybench low-speed soft-ground dig-in (gets the car out of deep off-road dirt/snow ditches).
      const dig=(speed<6&&surf.softAmt>0)?(1+SOFT_DIG*surf.softAmt*(1-speed/6)):1
      const kerbDrop=v.kerb>0&&v.tyres[i].grip<0.72?0.88:1
      const muEff=surf.mu*tireGripScale*(front?1:rearGrip)*hydro*dig*kerbDrop*tread
      SCR_MU[i]=muEff
      v.tyres[i].grip=muEff
      v.tyres[i].muEff=muEff
      v.tyres[i].load=SCR_FZ[i]

      const d=SCR_DELTA[i]
      const cd=cos(d),sd=sin(d)
      const vxBody=ux-spin*SCR_WY[i]
      const vyBody=uy+spin*SCR_WX[i]
      const vxW=vxBody*cd+vyBody*sd
      const vyW=-vxBody*sd+vyBody*cd

      const U=susp.spinV[i]*tyreR
      const slipXVel=U-vxW
      const Vt=sqrt(max(vxW*vxW,U*U)+vyW*vyW)

      // Rallybench implicit carcass deflection (bendX, bendY): unconditionally stable
      // from 0.0 m/s standstill to highway speed with zero low-speed singularity.
      let fxW=0,fyW=0,sx=0,sy=0
      if(N>1){
        const X=susp.bendX[i]=(susp.bendX[i]+dt*slipXVel)/(1+dt*Vt/surf.relaxX)
        const Y=susp.bendY[i]=(susp.bendY[i]-dt*vyW)/(1+dt*Vt/surf.relaxY)
        sx=X/surf.relaxX
        sy=Y/surf.relaxY
        // Evaluate Rallybench normalized combined-slip tire force in Newtons.
        // Slightly broader rear peak slip angle preserves positive directional stability
        // on rear-biased classics so drifts stay playful and catchable on release.
        const gLocal={mu:muEff,peakX:surf.peakX,peakY:front?surf.peakY:surf.peakY*1.08,shape:surf.shape,stiff:surf.stiff}
        combinedTyreForce(gLocal,sx,sy,N,loadRef,loadFade,SCR_F2)
        fxW=SCR_F2[0]; fyW=SCR_F2[1]
        // Standstill inner rubber damping (Rallybench car.ts: matters only when Vt < 4 m/s).
        if(Vt<4){
          const k=1-Vt/4,lim=muEff*N
          fxW=clamp(fxW+1500*slipXVel*k,-lim,lim)
          fyW=clamp(fyW-5000*vyW*k,-lim,lim)
        }
        // Road torque resisting wheel spin (applied to wheel inertia in PGS solver below).
        SCR_ROADT[i]=-fxW*tyreR

        // Standing-water & soft-ground wash drag opposing contact velocity (Rallybench car.ts,
        // scaled for 1969 naturally aspirated road cars so off-road meadows remain drivable).
        const V2=sqrt(vxW*vxW+vyW*vyW)
        if(V2>0.05){
          const soft=surf.softAmt
          const gravelSide=surf.looseAmt*(1-soft)
          const wash=62*surf.waterDepth*vxW*vxW
            +soft*N*0.022*min(1,V2*0.5)
            +soft*soft*(11*V2+125*abs(vyW))
            +gravelSide*110*abs(vyW)
          const kDrag=-min(wash,N*0.45+600*soft+300*gravelSide)/V2
          fxW+=kDrag*vxW
          fyW+=kDrag*vyW
        }
        SCR_BRAKET[i]=surf.roll*N*tyreR+2.5
      }else{
        susp.bendX[i]*=0.9;susp.bendY[i]*=0.9
        SCR_ROADT[i]=0;SCR_BRAKET[i]=1
      }

      // Service brakes + rear handbrake torque limits (N*m).
      SCR_BRAKET[i]+=braking*(front?brakeFront:brakeRear)+(front?0:handbrake*handbrakeRear)

      // Rotate wheel force back to body frame (+forward, +left).
      const fxB=fxW*cd-fyW*sd
      const fyB=fxW*sd+fyW*cd
      fxTotalN+=fxB
      fyTotalN+=fyB
      mzTotalNm+=SCR_WX[i]*fyB-SCR_WY[i]*fxB

      const alpha=atan2(-vyW,max(1.85,abs(vxW)))
      susp.slipLat[i]=sy
      susp.slipLong[i]=sx
      if(front)alphaFSum+=alpha*0.5
      else alphaRSum+=alpha*0.5

      const ty=v.tyres[i]
      ty.slipLat=alpha
      ty.slipLong=clamp(sx,-1.5,1.5)
      ty.compression=SCR_COMP[i]
      const wheelExcess=max(0,U-vxW)
      SCR_SPIN[i]=front?0:wheelExcess*(1-handbrake)
      ty.spin=SCR_SPIN[i]
      ty.skidEnergy=hypot(sy,sx)*clamp(SCR_FZ[i]/max(0.2,SCR_NOM[i]),0,2)*clamp(speed/4+wheelExcess*0.45,0,3)
    }

    // --- 3. Warm-started PGS RWD wheel / ramp-preload-viscous LSD / brake solver ---
    // Convert transmission drive acceleration into rear axle torque (N*m); open when handbrake pulled.
    const axleDriveTorque=driven*(1-handbrake)*mass*tyreR
    const rearCoast=driven<0
    // Reflected flywheel/engine inertia carried on rear-axle common mode while clutch is engaged.
    const reflected=(activeGear&&!handbrake&&braking<0.15)?v.clutch*min(11,0.5*engineInertia*gearRatio*gearRatio):0
    solveDrivetrainPGS(susp.spinV,susp.pgsP,SCR_ROADT,SCR_BRAKET,axleDriveTorque,lsd,wheelInertia,dt,rearCoast,reflected)

    // Keep rear wheel spin within physical geared engine redline when clutch is engaged.
    if(activeGear>0&&v.clutch>0.15&&!handbrake){
      const avgW=0.5*(susp.spinV[1]+susp.spinV[3])
      if(avgW>maxRedlineW){
        const cut=avgW-maxRedlineW
        susp.spinV[1]-=cut;susp.spinV[3]-=cut
      }
    }else if(activeGear===-1&&v.clutch>0.15&&!handbrake){
      const avgW=0.5*(susp.spinV[1]+susp.spinV[3])
      if(avgW<-maxRedlineW){
        const cut=avgW+maxRedlineW
        susp.spinV[1]-=cut;susp.spinV[3]-=cut
      }
    }

    // Report aggregate rear wheelspin (m/s) for audio rev-flare, rubber marks & launch smoke.
    const rearMeanU=0.5*(susp.spinV[1]+susp.spinV[3])*tyreR
    v.wheelspin=(!plane||plane.tread>0.05)&&!handbrake?max(0,rearMeanU-ux):0

    // --- 4. Semi-implicit Euler chassis integration (body frame + heading) ---
    const fxAcc=fxTotalN/mass
    const fyAcc=fyTotalN/mass
    const yawDamp=-spin*(0.42+0.12*clamp(speed/15,0,2))*(1-0.45*handbrake)*tread
    const sideForce=fyAcc+crossSlope
    v.lateralG=relax(v.lateralG,sideForce/G,14,dt)

    const aeroDrag=0.00067*ux*ux+(plane?plane.immersed*(2.8+abs(ux)*2.31):0)
    const resist=aeroDrag+tread*(0.34*v.kerb)
    const gravity=-grade*G
    const longForce=fxAcc+gravity

    let forward=ux+dt*longForce
    const frontMu=(SCR_MU[0]+SCR_MU[2])*0.5
    const rearMu=(SCR_MU[1]+SCR_MU[3])*0.5
    const brakeHold=min(brakeBias*braking*brakePower,frontLoad*frontMu)+
      mix(min((1-brakeBias)*braking*brakePower,rearLoad*rearMu),rearLoad*rearMu,handbrake)
    const holding=abs(ux)<0.12&&max(braking,handbrake)>0.2
    if((holding||ux*forward<=0)&&abs(driven*(1-handbrake)+gravity)<=brakeHold+resist+0.25){
      forward=0
    }
    forward=sign(forward)*max(0,abs(forward)-resist*dt)
    if(!forward&&v.throttle<=0.035&&max(braking,handbrake)>0.2){
      v.parked=true
      susp.spinV[0]=susp.spinV[1]=susp.spinV[2]=susp.spinV[3]=0
      susp.bendX[0]=susp.bendX[1]=susp.bendX[2]=susp.bendX[3]=0
      susp.bendY[0]=susp.bendY[1]=susp.bendY[2]=susp.bendY[3]=0
      susp.pgsP[0]=susp.pgsP[1]=susp.pgsP[2]=susp.pgsP[3]=susp.pgsP[4]=0
    }
    if(v.parked){
      const pulling=activeGear&&v.throttle>0.035&&v.clutch>0.05&&v.ignition>=warm&&(v.shift>=1||v.shiftTo!==0)
      if(pulling||abs(gravity)>frontLoad*frontMu+rearLoad*rearMu+resist+0.25){
        v.parked=false
      }else{
        forward=0
      }
    }

    const rest=1+0.09*v.loose*(1-smooth(0.5,1.2,speed))*tread*(1-0.6*v.screen.wet)
    const slidingDown=abs(crossSlope)>rest*(frontLoad*frontMu+rearLoad*rearMu)
    const dynamic=slidingDown?1:max(1-tread,smooth(0.65,3.2,speed))

    const slowYaw=forward*tan(deltaAvg)/wb
    const yawAccel=(mzTotalNm/yawInertia)+yawDamp
    const nextSpin=mix(slowYaw,spin+yawAccel*dt,dynamic)
    const angle=0.5*(spin+nextSpin)*dt
    totalAngle+=angle

    const sidewaysDrag=(plane?.immersed??0)*(2.8+abs(uy)*2.31)
    const sideways=sign(uy+dt*sideForce)*max(0,abs(uy+dt*sideForce)-dt*sidewaysDrag)
    const u=forward*cos(angle)+sideways*sin(angle)
    const w=sideways*cos(angle)-forward*sin(angle)

    v.longitudinal=mix(forward,u,dynamic)
    v.lateral=mix(slowYaw*b,w,dynamic)
    v.yawRate=nextSpin
    v.frontSlip=alphaFSum
    v.rearSlip=alphaRSum
    const instAccel=(forward-ux)/dt
    v.accel=relax(v.accel,instAccel,16,dt)

    // --- 5. 4-corner sprung-body Roll, Pitch & Heave dynamics (480 Hz) ---
    const rollMoment=(-mass*v.lateralG*G*(cgHeight-rollCentreH))
      -(SCR_FVERT[0]*SCR_WY[0]+SCR_FVERT[1]*SCR_WY[1]+SCR_FVERT[2]*SCR_WY[2]+SCR_FVERT[3]*SCR_WY[3])
    const rollAcc=rollMoment/rollInertia-susp.rollRate*4.2
    susp.rollRate=clamp(susp.rollRate+rollAcc*dt,-2.5,2.5)
    susp.roll=clamp(susp.roll+susp.rollRate*dt,-rollMax,rollMax)

    const pitchAnti=v.accel>=0?antiSquat:antiDive
    const pitchMoment=(mass*clamp(v.accel,-10,7)*(cgHeight-pitchCentreH)*(1-pitchAnti))
      +(SCR_FVERT[0]*SCR_WX[0]+SCR_FVERT[1]*SCR_WX[1]+SCR_FVERT[2]*SCR_WX[2]+SCR_FVERT[3]*SCR_WX[3])
      -mass*gradeRate*0.18*wb
    const pitchAcc=pitchMoment/pitchInertia-susp.pitchRate*4.6
    susp.pitchRate=clamp(susp.pitchRate+pitchAcc*dt,-2.2,2.2)
    susp.pitch=clamp(susp.pitch+susp.pitchRate*dt,-pitchMax,pitchMax)

    const heaveForce=(SCR_FVERT[0]+SCR_FVERT[1]+SCR_FVERT[2]+SCR_FVERT[3])-mass*clamp(0.065*gradeRate*speed,-0.6,0.6)
    const heaveAcc=heaveForce/mass-susp.heaveRate*3.6
    susp.heaveRate=clamp(susp.heaveRate+heaveAcc*dt-(plane?.landing?plane.landing*1.4*dt*PHYSICS_HZ*0.025:0),-1.8,1.8)
    susp.heave=clamp(susp.heave+susp.heaveRate*dt,-0.075,0.085)
  }

  // Write physical sprung pose to vehicle state (preserving engine mount tremor & shift kick).
  v.roll=susp.roll
  v.nod=susp.pitch+(v.kick||0)*0.005+(v.tremor||0)*0.00043
  v.bob=susp.heave+(v.tremor||0)*0.00067
  return totalAngle
}

// Compact serialization for Web Worker offload (preserves full carcass deflection,
// per-wheel spin velocities, and PGS warm-start impulses for bit-exact worker/fallback parity).
export function packPhysicsRequest(v,r,dt,clutch,wet){
  const tyres=v.tyres
  return {
    dt,clutch,wet:!!wet,
    chassis:v.chassis?{
      wheelbase:v.chassis.wheelbase,frontTrack:v.chassis.frontTrack,rearTrack:v.chassis.rearTrack,
      steeringRatio:v.chassis.steeringRatio,ratios:v.chassis.ratios,finalDrive:v.chassis.finalDrive,
      rollingRadius:v.chassis.rollingRadius,redline:v.chassis.redline,idle:v.chassis.idle,
      pull:v.chassis.pull,up:v.chassis.up,down:v.chassis.down
    }:null,
    v:{
      s:v.s,u:v.u,branch:v.branch,time:v.time,offset:v.offset,steer:v.steer,rolling:v.rolling,
      speed:v.speed,longitudinal:v.longitudinal,lateral:v.lateral,yawRate:v.yawRate,
      lateralG:v.lateralG,accel:v.accel,rack:v.rack,wheel:v.wheel,
      steering:v.steering,throttle:v.throttle,brake:v.brake,handbrake:v.handbrake||0,
      parked:v.parked,loose:v.loose||0,kerb:v.kerb||0,wheelspin:v.wheelspin||0,
      player:v.player,assistance:v.assistance,automatic:v.automatic,cruise:v.cruise,
      gear:v.gear,rpm:v.rpm,ignition:v.ignition,shift:v.shift,shiftId:v.shiftId,
      shiftFrom:v.shiftFrom,shiftTo:v.shiftTo,shiftDuration:v.shiftDuration,shiftRPM:v.shiftRPM,
      firstPending:v.firstPending,reversePending:v.reversePending,
      clutch:v.clutch,pedal:v.pedal,throwout:v.throwout,load:v.load,overrun:v.overrun,
      blip:v.blip,delayedBite:v.delayedBite,kick:v.kick||0,tremor:v.tremor||0,
      recoil:v.recoil||0,recoilRate:v.recoilRate||0,shake:v.shake||1,
      frontLoad:v.frontLoad||0,rearLoad:v.rearLoad||0,rightLoad:v.rightLoad??0.5,
      frontSlip:v.frontSlip||0,rearSlip:v.rearSlip||0,
      screen:{wet:v.screen?.wet||0,mist:v.screen?.mist||0,snow:v.screen?.snow||0},
      ground:v.ground?{
        pitch:v.ground.pitch,bank:v.ground.bank,tread:v.ground.tread,
        immersed:v.ground.immersed,depth:v.ground.depth,landing:v.ground.landing
      }:null,
      susp:v.susp?{
        roll:v.susp.roll,rollRate:v.susp.rollRate,pitch:v.susp.pitch,pitchRate:v.susp.pitchRate,
        heave:v.susp.heave,heaveRate:v.susp.heaveRate,
        slipLat:v.susp.slipLat.slice(),slipLong:v.susp.slipLong.slice(),
        comp:v.susp.comp.slice(),roadPrev:v.susp.roadPrev.slice(),
        bendX:(v.susp.bendX||[0,0,0,0]).slice(),bendY:(v.susp.bendY||[0,0,0,0]).slice(),
        spinV:(v.susp.spinV||[0,0,0,0]).slice(),pgsP:(v.susp.pgsP||[0,0,0,0,0]).slice(),
        spinInit:!!v.susp.spinInit,
        temp:v.susp.temp.slice(),prevGrade:v.susp.prevGrade
      }:null,
      tyres:tyres.map(t=>({
        offset:t.offset||0,bump:t.bump||0,grip:t.grip||0,soil:t.soil||0
      }))
    },
    r:{
      s:r.s,d:r.d,h:r.h,yaw:r.yaw,pitch:r.pitch,branch:r.branch||null,u:r.u||0,
      falls:r.falls||0,snow:r.snow||0,tunnel:r.tunnel||0,bridge:r.bridge||0
    }
  }
}

export function applyPhysicsResult(v,res){
  const src=res.v
  v.longitudinal=src.longitudinal
  v.lateral=src.lateral
  v.yawRate=src.yawRate
  v.lateralG=src.lateralG
  v.accel=src.accel
  v.parked=src.parked
  v.wheelspin=src.wheelspin
  v.frontLoad=src.frontLoad
  v.rearLoad=src.rearLoad
  v.rightLoad=src.rightLoad
  v.frontSlip=src.frontSlip
  v.rearSlip=src.rearSlip
  v.roll=src.roll
  v.nod=src.nod
  v.bob=src.bob
  v.gear=src.gear
  v.rpm=src.rpm
  v.ignition=src.ignition
  v.shift=src.shift
  v.shiftId=src.shiftId
  v.shiftFrom=src.shiftFrom
  v.shiftTo=src.shiftTo
  v.shiftDuration=src.shiftDuration
  v.shiftRPM=src.shiftRPM
  v.firstPending=src.firstPending
  v.reversePending=src.reversePending
  v.clutch=src.clutch
  v.pedal=src.pedal
  v.throwout=src.throwout
  v.load=src.load
  v.overrun=src.overrun
  v.blip=src.blip
  v.delayedBite=src.delayedBite
  v.recoil=src.recoil
  v.recoilRate=src.recoilRate
  v.susp=src.susp
  for(let i=0;i<4;i++){
    const dst=v.tyres[i],t=src.tyres[i]
    dst.grip=t.grip
    dst.muEff=t.muEff??t.grip
    dst.surface=t.surface
    dst.surfaceId=t.surfaceId
    dst.wetness=t.wetness
    dst.snowAmt=t.snowAmt
    dst.load=t.load
    dst.slipLat=t.slipLat
    dst.slipLong=t.slipLong
    dst.compression=t.compression
    dst.spin=t.spin
    dst.skidEnergy=t.skidEnergy
  }
  return res.angle
}
