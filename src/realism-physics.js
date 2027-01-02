// 480 Hz 4-corner car physics model for Endless Road realism experiment.
// Pure JS (zero DOM/Three dependencies) so the exact same solver runs inside
// src/realism.worker.js and on the main thread synchronous fallback.
//
// Coordinate conventions (identical to src/handling.js):
// - longitudinal (ux): +forward
// - lateral (uy): +left
// - yawRate (spin): +CCW (turning left)
// - steering input: +right; rack/delta: +left, -right
// - roll: +lean left (during right turn); nod/pitch: +nose up (squat), -nose down (dive)
// - wheel indices: 0=LF, 1=LR, 2=RF, 3=RR

import {clamp,mix,noise,relax,smooth} from './math.js'
import {steeringRatio,wheelbase,wheelAngle} from './steering.js'
import {transmission,warm} from './gearbox.js'
import {gravelBay} from './route.js'

const {abs,atan,atan2,cos,hypot,max,min,sign,sin,sqrt,tan}=Math
const G=9.81

export const PHYSICS_HZ=480
export const PHYSICS_DT=1/PHYSICS_HZ

// 5 distinct physical surface profiles: asphalt, wet, gravel, snow, dirt.
// Pacejka Magic Formula parameters (B stiffness, C shape, E curvature),
// peak & sliding friction, rolling/ploughing drag, suspension micro-roughness,
// relaxation lengths (m), and wet hydroplaning coefficient.
export const SURFACES=Object.freeze({
  asphalt:Object.freeze({
    id:0,name:'asphalt',
    muPeak:0.99,muSlide:0.84,B:10.4,C:1.54,E:-0.38,
    rollRes:0.132,plough:0.00,roughness:0.0035,
    relaxLat:0.24,relaxLong:0.14,hydroplane:0.0
  }),
  wet:Object.freeze({
    id:1,name:'wet',
    muPeak:0.66,muSlide:0.70,B:7.8,C:1.44,E:-0.62,
    rollRes:0.175,plough:0.03,roughness:0.0040,
    relaxLat:0.32,relaxLong:0.19,hydroplane:0.00038
  }),
  gravel:Object.freeze({
    id:2,name:'gravel',
    muPeak:0.61,muSlide:0.88,B:5.5,C:1.30,E:-1.12,
    rollRes:0.265,plough:0.36,roughness:0.023,
    relaxLat:0.39,relaxLong:0.22,hydroplane:0.0
  }),
  snow:Object.freeze({
    id:3,name:'snow',
    muPeak:0.39,muSlide:0.86,B:4.4,C:1.26,E:-1.28,
    rollRes:0.325,plough:0.44,roughness:0.017,
    relaxLat:0.47,relaxLong:0.28,hydroplane:0.0
  }),
  dirt:Object.freeze({
    id:4,name:'dirt',
    muPeak:0.52,muSlide:0.84,B:5.0,C:1.29,E:-1.18,
    rollRes:0.295,plough:0.48,roughness:0.031,
    relaxLat:0.43,relaxLong:0.25,hydroplane:0.0
  })
})

export const SURFACE_LIST=[
  SURFACES.asphalt,SURFACES.wet,SURFACES.gravel,SURFACES.snow,SURFACES.dirt
]

// Distinct chassis & suspension specifications for Targa (rear-engined lightweight coupe)
// and Valdora Spyder (heavier front-mid V8 GT roadster).
export function chassisProfile(chassis){
  if(chassis){
    // Valdora Spyder (1969 V8 GT)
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
      yawInertia:1420*1.92,
      rollInertia:450,
      pitchInertia:1720,
      kFront:22800,kRear:21600,
      cBumpFront:2350,cRebFront:3600,
      cBumpRear:2220,cRebRear:3420,
      arbFront:14200,arbRear:10800,
      loadSens:0.115,
      lsdLock:0.36,
      brakeBias:0.62,
      brakePower:9.8,
      antiDive:0.12,antiSquat:0.12,
      rollMax:0.112,pitchMax:0.076,
      tireGripScale:1.03,
      inertiaRatioBase:0.148,inertiaRatioBite:0.140,
      spinDrag:1.02
    }
  }
  // Targa (1969 air-cooled rear-engined coupe)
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
    yawInertia:1080*1.46,
    rollInertia:315,
    pitchInertia:1120,
    kFront:18200,kRear:20800,
    cBumpFront:1840,cRebFront:2860,
    cBumpRear:2080,cRebRear:3240,
    arbFront:9800,arbRear:8500,
    loadSens:0.105,
    lsdLock:0.26,
    brakeBias:0.64,
    brakePower:9.6,
    antiDive:0.10,antiSquat:0.10,
    rollMax:0.122,pitchMax:0.082,
    tireGripScale:1.00,
    inertiaRatioBase:0.168,inertiaRatioBite:0.295,
    spinDrag:0.49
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
    temp:[0.15,0.15,0.15,0.15],
    prevGrade:null
  }
}

// Evaluate Pacejka-inspired tire force with rounded peak, sliding decay,
// load sensitivity, and friction-circle coupling.
export function pacejkaForce(slip,normal,muPeak,surf,loadRatio=1,loadSens=0.11){
  if(normal<=0||muPeak<=0)return 0
  // Tire load sensitivity: grip efficiency drops slightly as vertical load rises.
  const sens=1-loadSens*clamp(loadRatio-1,-0.45,1.25)
  const muEff=max(0.08,muPeak*sens)
  const {B,C,E,muSlide}=surf
  const x=B*slip
  const raw=sin(C*atan(x-E*(x-atan(x))))
  // Smooth plateau decay from peak to sliding friction at extreme slip angles.
  const slideFade=mix(1,muSlide,smooth(0.19,0.72,abs(slip)))
  return normal*muEff*raw*slideFade
}

// Determine per-tyre surface classification and blended physical parameters.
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
  const waterDepth=v?.ground?.depth??0

  let name='asphalt'
  let wetness=roadWet
  let snowAmt=0
  let looseAmt=soil

  if(soil>0.32){
    const rawOff=tyre?.offset??v.offset??0
    const bay=!r?.branch&&rawOff>0&&rawOff<6.0&&gravelBay(r?.d??0)>0.08
    if(snowRoute>0.35){
      name='snow'
      snowAmt=clamp(soil*(0.55+0.45*snowRoute),0,1)
      wetness=max(wetness*0.35,0.12*snowAmt)
    }else if(v?.ground&&off>5.1&&!bay){
      name='dirt'
      wetness=clamp(max(wetness*0.5,waterDepth>0.02?0.9:0),0,1)
    }else{
      name='gravel'
      wetness=clamp(max(wetness*0.45,waterDepth>0.02?0.85:0),0,1)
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

  // Blend smoothly between asphalt/wet and loose surface (gravel/snow/dirt) so
  // crossing the painted edge never creates an instantaneous force discontinuity.
  const sealBase=SURFACES.asphalt
  const wetBase=SURFACES.wet
  const looseBase=name==='snow'?SURFACES.snow:name==='dirt'?SURFACES.dirt:SURFACES.gravel
  const wetMix=smooth(0.08,0.82,wetness)
  const muSeal=mix(sealBase.muPeak,wetBase.muPeak,wetMix)
  const muSlideSeal=mix(sealBase.muSlide,wetBase.muSlide,wetMix)
  const bSeal=mix(sealBase.B,wetBase.B,wetMix)
  const cSeal=mix(sealBase.C,wetBase.C,wetMix)
  const eSeal=mix(sealBase.E,wetBase.E,wetMix)
  const rrSeal=mix(sealBase.rollRes,wetBase.rollRes,wetMix)
  const relaxLatSeal=mix(sealBase.relaxLat,wetBase.relaxLat,wetMix)
  const relaxLongSeal=mix(sealBase.relaxLong,wetBase.relaxLong,wetMix)
  const hydroSeal=wetBase.hydroplane*wetMix

  const looseBlend=name==='snow'&&soil<=0.32?snowAmt:soil
  return {
    name,
    id:SURFACES[name].id,
    wetness,
    snowAmt,
    looseAmt:looseBlend,
    muPeak:mix(muSeal,looseBase.muPeak,looseBlend),
    muSlide:mix(muSlideSeal,looseBase.muSlide,looseBlend),
    B:mix(bSeal,looseBase.B,looseBlend),
    C:mix(cSeal,looseBase.C,looseBlend),
    E:mix(eSeal,looseBase.E,looseBlend),
    rollRes:mix(rrSeal,looseBase.rollRes,looseBlend),
    plough:mix(wetBase.plough*wetMix,looseBase.plough,looseBlend),
    roughness:mix(sealBase.roughness,looseBase.roughness,looseBlend),
    relaxLat:mix(relaxLatSeal,looseBase.relaxLat,looseBlend),
    relaxLong:mix(relaxLongSeal,looseBase.relaxLong,looseBlend),
    hydroplane:mix(hydroSeal,0,looseBlend)
  }
}

// Single 480 Hz physics substep (or N substeps covering `totalDt`).
// Mutates `v` in-place and returns the yaw angle delta `dYaw` for road integration.
export function integrateRealism(v,r,totalDt,clutch=0,opts={}){
  const forcedWet=!!opts.wet
  const spec=chassisProfile(v.chassis)
  const substeps=max(1,Math.round(totalDt*PHYSICS_HZ))
  const dt=totalDt/substeps
  if(!v.susp)v.susp=createSuspensionState()
  const susp=v.susp

  const {mass,wb,frontTrack,rearTrack,frontShare,cgHeight,rollCentreH,pitchCentreH,
    yawInertia,rollInertia,pitchInertia,kFront,kRear,
    cBumpFront,cRebFront,cBumpRear,cRebRear,arbFront,arbRear,
    loadSens,lsdLock,brakeBias,brakePower,antiDive,antiSquat,
    rollMax,pitchMax,tireGripScale,inertiaRatioBase,inertiaRatioBite,spinDrag}=spec
  const b=frontShare*wb,a=wb-b
  const plane=v.ground
  const tread=plane?.tread??1
  const grade=plane?sin(plane.pitch)*tread:sin(r.pitch)*cos(v.steer)
  const crossSlope=plane?G*cos(plane.pitch)*sin(plane.bank)*tread:0
  const weightG=G*(plane?cos(plane.pitch)*cos(plane.bank):cos(r.pitch))
  const nomLoad=[
    weightG*frontShare*0.5,
    weightG*(1-frontShare)*0.5,
    weightG*frontShare*0.5,
    weightG*(1-frontShare)*0.5
  ]

  // Classify each wheel's surface once per outer step (terrain/road geometry is fixed within 1/240s).
  const surfs=[null,null,null,null]
  for(let i=0;i<4;i++){
    const t=v.tyres[i]
    const s=surfs[i]=classifyTyreSurface(v,r,t,forcedWet)
    t.surface=s.name
    t.surfaceId=s.id
    t.wetness=s.wetness
    t.snowAmt=s.snowAmt
  }

  // Individual Ackermann front wheel steering angles.
  const deltaL=wheelAngle(v.rack,-frontTrack*0.5,v.chassis)
  const deltaR=wheelAngle(v.rack,frontTrack*0.5,v.chassis)
  const deltaAvg=v.rack/spec.steeringRatio
  const wheelX=[a,-b,a,-b]
  const wheelY=[frontTrack*0.5,rearTrack*0.5,-frontTrack*0.5,-rearTrack*0.5] // +left, -right
  const wheelDelta=[deltaL,0,deltaR,0]

  let totalAngle=0
  const gradeNow=plane?.pitch??r.pitch
  const prevGrade=susp.prevGrade??gradeNow
  const gradeRate=clamp((gradeNow-prevGrade)/max(1e-4,totalDt),-2.7,2.7)
  susp.prevGrade=gradeNow

  for(let sub=0;sub<substeps;sub++){
    const ux=v.longitudinal,uy=v.lateral,spin=v.yawRate
    const speed=hypot(ux,uy)
    const engine=transmission(v,dt,0,0,grade,clutch,true)
    const rolling=sign(ux)
    const driven=(engine<0?rolling:v.gear===-1?-1:1)*engine

    // --- 1. 4-corner suspension geometry & dynamic normal loads ---
    // Geometric weight transfer (through roll/pitch centres) + sprung body spring/damper/ARB forces.
    const longTransfer=(cgHeight*clamp(v.accel+grade*G,-9,7))/wb
    const latTransfer=(cgHeight*clamp(v.lateralG*G,-11,11))/((frontTrack+rearTrack)*0.5)

    // Sprung corner deflections from current body pose + road/surface bumps.
    const comp=[0,0,0,0],Fz=[0,0,0,0],fVert=[0,0,0,0]
    const microGain=min(1,speed/2.6)
    const rollDist=v.rolling+sub*ux*dt
    for(let i=0;i<4;i++){
      const front=i%2===0
      const surf=surfs[i]
      // High-frequency washboard & soil roughness felt by each independent corner.
      const micro=surf.roughness*microGain*(
        (noise(rollDist*0.62+i*3.17,1.41+i*2.3)-0.5)+
        0.45*(noise(rollDist*2.15+i*7.9,9.31+i*1.7)-0.5)
      )
      const roadZ=(v.tyres[i].bump||0)+micro
      const roadVel=clamp((roadZ-susp.roadPrev[i])/dt,-2.5,2.5)
      susp.roadPrev[i]=roadZ
      // Compression positive when wheel pushes up into body.
      const z=clamp(roadZ-susp.heave-wheelX[i]*susp.pitch+wheelY[i]*susp.roll,-0.095,0.115)
      const zdot=roadVel-susp.heaveRate-wheelX[i]*susp.pitchRate+wheelY[i]*susp.rollRate
      comp[i]=z
      susp.comp[i]=z

      const k=front?kFront:kRear
      const c=zdot>=0?(front?cBumpFront:cBumpRear):(front?cRebFront:cRebRear)
      // Progressive rubber bump stop past 65 mm travel.
      const stopExcess=max(0,abs(z)-0.065)
      const stopForce=sign(z)*stopExcess*stopExcess*1.6e6
      fVert[i]=k*z+c*zdot+stopForce
    }
    // Anti-roll bar coupling between left (0,1) and right (2,3) wheels.
    const arbF=arbFront*(comp[0]-comp[2])/frontTrack
    const arbR=arbRear*(comp[1]-comp[3])/rearTrack
    fVert[0]+=arbF; fVert[2]-=arbF
    fVert[1]+=arbR; fVert[3]-=arbR

    // Combine static weight + geometric transfer + elastic suspension force per unit mass.
    const rollBiasF=arbFront/(arbFront+arbRear)
    const rollBiasR=1-rollBiasF
    let sumFz=0
    for(let i=0;i<4;i++){
      const front=i%2===0
      const left=i<2
      const longShare=front?-0.5*longTransfer:0.5*longTransfer
      // Turning right: lateralG < 0 -> latTransfer < 0 -> left (+1) gains load (-latTransfer > 0), right loses load!
      const latShare=(left?-1:1)*latTransfer*(front?rollBiasF:rollBiasR)
      // Blend sprung force gently with geometric load so loads stay smooth and bounded.
      const elastic=(fVert[i]/mass)*0.32
      const load=max(0,nomLoad[i]+longShare+latShare+elastic)*tread
      Fz[i]=load
      sumFz+=load
    }
    // Normalize vertical load sum to physical weight*tread so total grip cannot exceed gravity.
    const targetSum=weightG*tread
    if(sumFz>1e-4&&targetSum>0){
      const norm=targetSum/sumFz
      for(let i=0;i<4;i++)Fz[i]*=norm
    }

    const frontLoad=Fz[0]+Fz[2],rearLoad=Fz[1]+Fz[3]
    const rightLoad=sumFz>1e-4?clamp((Fz[2]+Fz[3])/max(1e-4,frontLoad+rearLoad),0.08,0.92):0.5
    v.frontLoad=frontLoad
    v.rearLoad=rearLoad
    v.rightLoad=rightLoad

    // --- 2. 4-corner Pacejka tire forces with relaxation length & hydroplaning ---
    const braking=v.brake*brakePower
    const handbrake=v.handbrake||0
    const slipSpin=v.wheelspin||0

    // Effective grip per wheel (surface + kerb/tyre contact + hydroplaning + slight warmth).
    const muWheel=[0,0,0,0]
    for(let i=0;i<4;i++){
      const surf=surfs[i]
      // Hydroplaning film wedge reduces effective friction above ~15 m/s on wet asphalt.
      const hydro=surf.hydroplane>0?max(0.46,1-surf.hydroplane*max(0,speed-11)**2):1
      // Keep kerb grip alignment with readContacts while preserving surface character.
      const kerbDrop=v.kerb>0&&v.tyres[i].grip<0.72?0.88:1
      muWheel[i]=surf.muPeak*tireGripScale*hydro*kerbDrop*tread
      v.tyres[i].grip=muWheel[i]
      v.tyres[i].load=Fz[i]
    }

    // Rear differential torque distribution (LSD transfers torque toward loaded tyre).
    const rearSumMuLoad=max(1e-4,Fz[1]*muWheel[1]+Fz[3]*muWheel[3])
    const equalTorque=0.5
    const gripShareL=(Fz[1]*muWheel[1])/rearSumMuLoad
    const torqueShareL=mix(equalTorque,gripShareL,lsdLock)
    const torqueShareR=1-torqueShareL

    const rearLimitTotal=Fz[1]*muWheel[1]+Fz[3]*muWheel[3]
    const brakeRTotal=min((1-brakeBias)*braking,rearLimitTotal)
    const motorNet=driven-(slipSpin>0?1:rolling)*brakeRTotal
    const rearSliding=v.gear===1&&(slipSpin>0||motorNet>rearLimitTotal)

    let fxTotal=0,fyTotal=0,mzTotal=0
    let alphaFSum=0,alphaRSum=0,driveRTotal=0

    for(let i=0;i<4;i++){
      const front=i%2===0
      const surf=surfs[i]
      const d=wheelDelta[i]
      const cd=cos(d),sd=sin(d)
      // Wheel hub velocity in body axes (+forward, +left).
      const vxBody=ux-spin*wheelY[i]
      const vyBody=uy+spin*wheelX[i]
      // Transform into wheel heading frame.
      const vxW=vxBody*cd+vyBody*sd
      const vyW=-vxBody*sd+vyBody*cd

      // Target slip angle (positive when wheel velocity points right of wheel heading -> lateral force left).
      const rawAlpha=atan2(-vyW,max(1.85,abs(vxW)))
      // First-order tire carcass relaxation length: makes steering feel weighty and organic.
      const relaxRate=clamp(max(abs(vxW),2.2)/surf.relaxLat,4,140)
      const alpha=susp.slipLat[i]=susp.slipLat[i]+(rawAlpha-susp.slipLat[i])*min(1,relaxRate*dt)
      if(front)alphaFSum+=alpha*0.5
      else alphaRSum+=alpha*0.5

      const fz=Fz[i],mu=muWheel[i],loadRatio=fz/max(0.2,nomLoad[i])
      let fxW=0,fyW=0,slipLong=0

      if(front){
        const brakeShare=fz/max(1e-4,frontLoad)
        const fBrake=min(brakeBias*braking*brakeShare,fz*mu)
        fxW=-rolling*fBrake
        slipLong=fz*mu>1e-3?-fxW/(fz*mu):0
        const availLat=sqrt(max(0,(fz*mu)**2-fxW*fxW))
        const rawLat=pacejkaForce(alpha,fz,mu,surf,loadRatio,loadSens)
        fyW=clamp(rawLat,-availLat,availLat)
      }else{
        const share=i===1?torqueShareL:torqueShareR
        const wheelMotor=driven*share-(slipSpin>0?1:rolling)*(brakeBias<1?(1-brakeBias)*braking*(fz/max(1e-4,rearLoad)):0)
        const loss=smooth(0.06,3.8,slipSpin)
        const wheelPeak=fz*mu*(1-0.16*loss)
        const thrust=rearSliding?wheelPeak:clamp(wheelMotor,-wheelPeak,wheelPeak)
        const corner=pacejkaForce(alpha,fz,mu,surf,loadRatio,loadSens)*(1-0.42*loss)
        const ellipScale=min(1,wheelPeak/max(1e-4,hypot(thrust,corner)))
        const driveW=thrust*ellipScale
        const locked=-fz*mu/max(0.14,hypot(vxW,vyW))
        fxW=mix(driveW,vxW*locked,handbrake)
        fyW=mix(corner*ellipScale,vyW*locked,handbrake)
        driveRTotal+=driveW
        slipLong=handbrake>0.2?handbrake:clamp((slipSpin+abs(wheelMotor-driveW)*0.25)/max(2.5,speed+3.5),0,1.5)
      }

      // Rotate wheel force back to body frame (+forward, +left).
      const fxB=fxW*cd-fyW*sd
      const fyB=fxW*sd+fyW*cd
      fxTotal+=fxB
      fyTotal+=fyB
      // Yaw moment (positive CCW / left): front fyB > 0 pushes nose left (+a * fyB);
      // right wheel fxB > 0 (y < 0) pushes right side forward -> CCW (+|y| * fxB = -wheelY * fxB).
      mzTotal+=wheelX[i]*fyB-wheelY[i]*fxB

      // Expose rich per-wheel telemetry for audio & particle systems.
      const ty=v.tyres[i]
      ty.slipLat=alpha
      ty.slipLong=slipLong
      ty.compression=comp[i]
      ty.spin=front?0:slipSpin*(1-handbrake)
      ty.skidEnergy=hypot(alpha,slipLong)*clamp(fz/max(0.2,nomLoad[i]),0,2)*clamp(speed/4+slipSpin*0.4,0,3)
    }

    // Gentle caster/pneumatic-trail yaw damping for intuitive, catchable drifts on all input devices.
    const yawDamp=-spin*(0.42+0.12*clamp(speed/15,0,2))*(1-0.45*handbrake)*tread
    const sideForce=fyTotal+crossSlope
    v.lateralG=relax(v.lateralG,sideForce/G,14,dt)

    // Surface-specific rolling resistance & loose-material ploughing drag.
    let avgRR=0,avgPlough=0
    for(let i=0;i<4;i++){avgRR+=surfs[i].rollRes*0.25;avgPlough+=surfs[i].plough*0.25}
    const aeroDrag=0.00067*ux*ux+(plane?plane.immersed*(2.8+abs(ux)*2.31):0)
    // Sideways ploughing in gravel/dirt/snow digs the tyre edges in naturally,
    // while straight-line rolling stays realistic rather than acting as extra brake force.
    const lateralPlough=avgPlough*(0.16+0.18*smooth(0.75,4.2,speed)+0.028*speed+0.42*abs(uy))
    const resist=aeroDrag+tread*(avgRR+lateralPlough+0.34*v.kerb)
    const gravity=-grade*G
    const longForce=fxTotal+gravity

    let forward=ux+dt*longForce
    const brakeHold=min(brakeBias*braking,frontLoad*(muWheel[0]+muWheel[2])*0.5)+
      mix(brakeRTotal,rearLimitTotal,handbrake)
    const holding=abs(ux)<0.12&&max(v.brake,handbrake)>0.2
    if((holding||ux*forward<=0)&&abs(driven*(1-handbrake)+gravity)<=brakeHold+resist)forward=0
    forward=sign(forward)*max(0,abs(forward)-resist*dt)
    if(!forward&&v.throttle<=0.035&&max(v.brake,handbrake)>0.2)v.parked=true
    if(v.parked){
      const pulling=v.gear&&v.throttle>0.035&&v.clutch>0.05&&v.ignition>=warm&&(v.shift>=1||v.shiftTo!==0)
      if(pulling||abs(gravity)>frontLoad*(muWheel[0]+muWheel[2])*0.5+rearLimitTotal+resist)v.parked=false
      else forward=0
    }

    const rest=1+0.09*v.loose*(1-smooth(0.5,1.2,speed))*tread*(1-0.6*v.screen.wet)
    const slidingDown=abs(crossSlope)>rest*(frontLoad*(muWheel[0]+muWheel[2])*0.5+rearLimitTotal)
    const dynamic=slidingDown?1:max(1-tread,smooth(1.05,4.6,speed))

    const slowYaw=forward*tan(deltaAvg)/wb
    const yawAccel=(mzTotal*mass/yawInertia)+yawDamp
    const nextSpin=mix(slowYaw,spin+yawAccel*dt,dynamic)
    const angle=0.5*(spin+nextSpin)*dt
    totalAngle+=angle

    const sidewaysDrag=(plane?.immersed??0)*(2.8+abs(uy)*2.31)+avgPlough*0.55*tread*abs(uy)
    const sideways=sign(uy+dt*sideForce)*max(0,abs(uy+dt*sideForce)-dt*sidewaysDrag)
    const u=forward*cos(angle)+sideways*sin(angle)
    const w=sideways*cos(angle)-forward*sin(angle)

    if(rearSliding&&(!plane||plane.tread>0.05)){
      const inertiaRatio=inertiaRatioBase+inertiaRatioBite*smooth(0.75,0.94,v.delayedBite||v.shift)
      const gain=(motorNet-driveRTotal)/inertiaRatio-slipSpin*spinDrag
      v.wheelspin=max(0,slipSpin+gain*dt-(forward-ux)-dt*handbrake*103)
    }else v.wheelspin=0

    v.longitudinal=mix(forward,u,dynamic)
    v.lateral=mix(slowYaw*b,w,dynamic)
    v.yawRate=nextSpin
    v.frontSlip=alphaFSum
    v.rearSlip=alphaRSum
    const instAccel=(forward-ux)/dt
    v.accel=relax(v.accel,instAccel,16,dt)

    // --- 3. 4-corner sprung-body Roll, Pitch & Heave dynamics (480 Hz) ---
    // Roll moment: centrifugal torque pushes sprung body opposite to lateralG.
    const rollMoment=(-mass*v.lateralG*G*(cgHeight-rollCentreH))
      -(fVert[0]*wheelY[0]+fVert[1]*wheelY[1]+fVert[2]*wheelY[2]+fVert[3]*wheelY[3])
    const rollAcc=rollMoment/rollInertia-susp.rollRate*4.2
    susp.rollRate=clamp(susp.rollRate+rollAcc*dt,-2.5,2.5)
    susp.roll=clamp(susp.roll+susp.rollRate*dt,-rollMax,rollMax)

    // Pitch moment: positive accel pitches nose UP (squat); braking pitches nose DOWN (dive).
    const pitchAnti=v.accel>=0?antiSquat:antiDive
    const pitchMoment=(mass*clamp(v.accel,-10,7)*(cgHeight-pitchCentreH)*(1-pitchAnti))
      +(fVert[0]*wheelX[0]+fVert[1]*wheelX[1]+fVert[2]*wheelX[2]+fVert[3]*wheelX[3])
      -mass*gradeRate*0.18*wb
    const pitchAcc=pitchMoment/pitchInertia-susp.pitchRate*4.6
    susp.pitchRate=clamp(susp.pitchRate+pitchAcc*dt,-2.2,2.2)
    susp.pitch=clamp(susp.pitch+susp.pitchRate*dt,-pitchMax,pitchMax)

    // Heave: average vertical spring force + crest vertical acceleration + landing compression.
    const heaveForce=(fVert[0]+fVert[1]+fVert[2]+fVert[3])-mass*clamp(0.065*gradeRate*speed,-0.6,0.6)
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

// Compact serialization for Web Worker offload (no GC-heavy structured clones of terrain/THREE objects).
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
