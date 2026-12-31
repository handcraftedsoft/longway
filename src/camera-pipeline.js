// Physical 36 mm full-frame photographic camera model, per-view lens specs,
// quality-tier FX switches, deterministic seeded motion, and runtime toggle.
// Pure math module (WebGL2-safe: zero WebGPU / TSL imports).
import {clamp,mix,smooth,hash} from './route.js'

// 36 x 24 mm full-frame 35 mm film / digital gate, cropped cleanly to the
// display aspect ratio (36 x 20.25 mm at 16:9, matching optics.js gate = .036).
export const SENSOR_WIDTH_MM=36
export const SENSOR_HEIGHT_MM=24
export const SHUTTER_24FPS=1/48
export const BASE_ISO=100

// Active vertical gate height in mm on a 36 mm full-frame sensor.
export function sensorHeightMm(aspect=16/9){
  const a=Math.max(1e-3,aspect)
  return a>=1.5?SENSOR_WIDTH_MM/a:SENSOR_HEIGHT_MM
}

// Rectilinear vertical FOV (degrees) from full-frame focal length (mm).
export function fovFromFocal(focalMm,aspect=16/9){
  return 2*Math.atan(sensorHeightMm(aspect)/(2*Math.max(4,focalMm)))*180/Math.PI
}

// Full-frame focal length (mm) corresponding to a vertical FOV (degrees).
export function focalFromFov(fovDeg,aspect=16/9){
  return sensorHeightMm(aspect)/(2*Math.tan(Math.max(1,fovDeg)*Math.PI/360))
}

// Standard photographic EV100 from aperture (f-stop), shutter (s) and ISO.
export function ev100(fStop,shutter=SHUTTER_24FPS,iso=BASE_ISO){
  return Math.log2((fStop*fStop)/Math.max(1e-5,shutter))-Math.log2(Math.max(25,iso)/100)
}

// Exposure compensation relative to the f/5.6, 1/48 s, ISO 100 daylight baseline.
// Subtle physical trim (±0.08 EV) so faster lenses feel slightly brighter while
// auto-exposure maintains balanced dynamic range across all 7 views.
export function exposureTrim(profile){
  if(!profile)return 0
  const base=ev100(5.6,SHUTTER_24FPS,BASE_ISO)
  const delta=base-ev100(profile.fStop??5.6,profile.shutter??SHUTTER_24FPS,profile.iso??BASE_ISO)
  return clamp(delta*.025,-.08,.08)+(profile.evTrim||0)
}

// Per-view physical camera profiles matching director.js lenses[0..6]:
// 0 Cinema, 1 Chase, 2 Driver, 3 Bonnet, 4 Touring, 5 Portrait, 6 Drone.
export const VIEW_PROFILES=Object.freeze([
  Object.freeze({
    id:0,name:'Cinema',focalMm:50,fStop:2.8,shutter:SHUTTER_24FPS,iso:100,evTrim:0,
    dof:1,distortion:.0045,ca:.00046,vignette:.135,halation:.034,grain:.0075,sharpen:.48,
    shake:1,spring:.85,bonnetVib:0
  }),
  Object.freeze({
    id:1,name:'Chase',focalMm:35,fStop:5.6,shutter:SHUTTER_24FPS,iso:100,evTrim:0,
    dof:0,distortion:.0060,ca:.00050,vignette:.140,halation:.032,grain:.0074,sharpen:.50,
    shake:.72,spring:1,bonnetVib:0
  }),
  Object.freeze({
    id:2,name:'Driver',focalMm:13.5,fStop:5.6,shutter:SHUTTER_24FPS,iso:100,evTrim:-.01,
    dof:0,distortion:.0065,ca:.00042,vignette:.125,halation:.028,grain:.0068,sharpen:.48,
    shake:0,spring:0,bonnetVib:0
  }),
  Object.freeze({
    id:3,name:'Bonnet',focalMm:20,fStop:5.6,shutter:SHUTTER_24FPS,iso:100,evTrim:0,
    dof:0,distortion:.0070,ca:.00046,vignette:.130,halation:.032,grain:.0070,sharpen:.48,
    shake:0,spring:0,bonnetVib:1
  }),
  Object.freeze({
    id:4,name:'Touring',focalMm:28,fStop:5.6,shutter:SHUTTER_24FPS,iso:100,evTrim:0,
    dof:0,distortion:.0065,ca:.00050,vignette:.135,halation:.032,grain:.0072,sharpen:.50,
    shake:.32,spring:1,bonnetVib:0
  }),
  Object.freeze({
    id:5,name:'Portrait',focalMm:85,fStop:2.0,shutter:SHUTTER_24FPS,iso:100,evTrim:.02,
    dof:1,distortion:.0020,ca:.00034,vignette:.155,halation:.036,grain:.0072,sharpen:.44,
    shake:.22,spring:.55,bonnetVib:0
  }),
  Object.freeze({
    id:6,name:'Drone',focalMm:24,fStop:5.6,shutter:SHUTTER_24FPS,iso:100,evTrim:0,
    dof:0,distortion:.0065,ca:.00048,vignette:.120,halation:.026,grain:.0066,sharpen:.52,
    shake:0,spring:0,bonnetVib:0
  })
])

export function viewProfile(view=1){
  const i=Number.isFinite(view)?clamp(Math.floor(view),0,VIEW_PROFILES.length-1):1
  return VIEW_PROFILES[i]
}

// Quality-tier FX switches so every camera effect is cleanly toggleable for
// desktop and future iPhone/mobile tiers without shader recompilation.
const TIERS=Object.freeze({
  desktop:Object.freeze({
    high:Object.freeze({distortion:1,ca:1,vignette:1,halation:1,grain:1,chromaGrain:1,sharpen:1,dof:1,dofTaps:16,shake:1}),
    medium:Object.freeze({distortion:1,ca:.85,vignette:1,halation:1,grain:1,chromaGrain:0,sharpen:1,dof:.85,dofTaps:12,shake:1}),
    low:Object.freeze({distortion:.8,ca:0,vignette:1,halation:.8,grain:.8,chromaGrain:0,sharpen:0,dof:0,dofTaps:0,shake:1}),
    film:Object.freeze({distortion:1,ca:1,vignette:1,halation:1,grain:1,chromaGrain:1,sharpen:1,dof:1,dofTaps:16,shake:0})
  }),
  compact:Object.freeze({
    high:Object.freeze({distortion:.85,ca:0,vignette:1,halation:.9,grain:.85,chromaGrain:0,sharpen:.85,dof:.75,dofTaps:10,shake:1}),
    medium:Object.freeze({distortion:0,ca:0,vignette:1,halation:.7,grain:.75,chromaGrain:0,sharpen:0,dof:0,dofTaps:0,shake:1}),
    low:Object.freeze({distortion:0,ca:0,vignette:.85,halation:0,grain:.6,chromaGrain:0,sharpen:0,dof:0,dofTaps:0,shake:.5})
  })
})

export function cameraFXTier(quality='high',compact=false){
  const group=compact&&quality!=='film'?TIERS.compact:TIERS.desktop
  return group[quality]||group.high
}

// Parse URL query parameter (?camerafx=0|off|false|1|on|true and ?tonemap=agx|aces).
export function parseCameraFXParams(search=''){
  const params=typeof search==='string'?new URLSearchParams(search):search
  const raw=(params?.get?.('camerafx')??params?.get?.('camfx')??'').toLowerCase()
  const enabled=!(raw==='0'||raw==='off'||raw==='false'||raw==='no')
  const tm=(params?.get?.('tonemap')||'agx').toLowerCase()
  const tonemap=tm==='aces'?1:0
  const pinRaw=params?.get?.('pinev')
  const pinEv=pinRaw!==null&&pinRaw!==''&&Number.isFinite(+pinRaw)?+pinRaw:null
  return {enabled,tonemap,pinEv}
}

// Pack resolved shader uniforms for develop.js given view, tier, aspect, and toggle.
// Returns {lens:[k1,invZoom,ca,vignette], film:[halation,sharpen,grain,chroma], evBias, dofScale}.
export function resolveDevelopFX(shot={},quality='high',compact=false,aspect=16/9,enabled=true){
  if(!enabled){
    return {
      lens:[0,1,0,0],
      film:[0,0,0,0],
      evBias:0,
      dofScale:0,
      dofTaps:0,
      focalMm:focalFromFov(shot.fov||36,aspect),
      fStop:5.6
    }
  }
  const view=shot.view??(shot.cockpit?2:shot.forward?3:shot.drone?6:1)
  const prof=viewProfile(view)
  const tier=cameraFXTier(quality,compact)
  const activeFov=shot.fov||fovFromFocal(prof.focalMm,aspect)
  const effFocal=shot.focalMm||focalFromFov(activeFov,aspect)
  // Scale subtle distortion inversely with actual focal length so telephoto
  // shots stay crisp and rectilinear while wide lenses show gentle curvature.
  const wideFactor=clamp((42-effFocal)/22,0,1.25)
  const k1=(prof.distortion*(.45+.55*wideFactor))*tier.distortion
  // Keep corners strictly inside [0, 1] with zero black border after barrel warp.
  const invZoom=1/(1+Math.max(0,k1))
  const ca=prof.ca*(.55+.45*wideFactor)*tier.ca
  const vignette=prof.vignette*tier.vignette
  const halation=prof.halation*tier.halation
  const sharpen=prof.sharpen*tier.sharpen
  const grain=prof.grain*tier.grain
  const chroma=tier.chromaGrain
  // Only Cinema (0) and Portrait (5) carry real-time bokeh DoF; locked overrides
  // and wide road/cabin/drone views stay 100% razor-sharp deep focus.
  const allowDof=(view===0||view===5)&&!shot.cockpit&&!shot.forward&&!shot.drone&&!shot.override&&!shot.boom
  const dofScale=allowDof?prof.dof*tier.dof:0
  return {
    lens:[k1,invZoom,ca,vignette],
    film:[halation,sharpen,grain,chroma],
    evBias:exposureTrim(prof),
    dofScale,
    dofTaps:allowDof?tier.dofTaps:0,
    focalMm:effFocal,
    fStop:shot.fStop||prof.fStop
  }
}

// Smooth 1D seeded value noise in [-1, 1] using route.js integer hash (deterministic).
function valueNoise1D(x,seed){
  const i=Math.floor(x)
  const f=x-i
  const u=f*f*(3-2*f)
  const a=hash(i*37+seed*131)*2-1
  const b=hash((i+1)*37+seed*131)*2-1
  return mix(a,b,u)
}

function fbm1D(t,seed){
  return .62*valueNoise1D(t,seed)+.27*valueNoise1D(t*2.13+17.4,seed+19)+.11*valueNoise1D(t*4.37+53.1,seed+41)
}

// Critically damped second-order spring step (framerate-independent for 24/60/120 Hz).
export function stepSpring(state,target,omega,dt){
  if(!dt||dt<=0||dt>.25){
    state.x=target
    state.v=0
    return target
  }
  const e=Math.exp(-omega*dt)
  const dx=state.x-target
  const c2=state.v+omega*dx
  state.x=target+(dx+c2*dt)*e
  state.v=(state.v-omega*c2*dt)*e
  return state.x
}

// Estimate normalized road surface roughness in [0.25, 1.35] from car/road state.
export function roadRoughness(v={},r={}){
  const shoulder=clamp((Math.abs(v.offset||0)-1.95)*2.4)
  const branchBoost=v.branch==='harbour'?.42:v.branch==='pass'?.32:0
  const pitchWave=Math.min(.45,Math.abs(r.k||0)*14+Math.abs(r.pitch||0)*2.2)
  return .28+shoulder*.62+branchBoost+pitchWave
}

const ZERO_MOTION=Object.freeze({dx:0,dy:0,dz:0,pitch:0,yaw:0,roll:0})

// Deterministic seeded camera motion:
// - Low-frequency handheld / car-mount micro-shake in Cinema (0) & Chase (1) (and mild Touring 4)
// - Subtle road-vibration micro-jitter in Bonnet (3)
// Strictly 0 when paused/static (dt <= 0 or speed < 0.25), reduced-motion (v.shake === 0), or fx disabled.
export function cameraMotion(view,v={},r={},dt=0,fxEnabled=true,quality='high',compact=false){
  if(!fxEnabled||!dt||dt<=0||dt>.25)return ZERO_MOTION
  const speed=v.speed||0
  if(speed<.25)return ZERO_MOTION
  const userShake=typeof v.shake==='number'?clamp(v.shake):1
  if(userShake<=0)return ZERO_MOTION
  const prof=viewProfile(view)
  const tier=cameraFXTier(quality,compact)
  const scale=userShake*tier.shake
  if(scale<=0)return ZERO_MOTION
  const rough=roadRoughness(v,r)
  const pace=smooth(.5,14,speed)
  const t=(v.time??0)
  const d=(v.travel??v.s??0)

  // Bonnet (view 3): higher-frequency rigid-mount road vibration jitter.
  if(prof.bonnetVib>0){
    const amp=prof.bonnetVib*scale*pace*(.55+.45*rough+(v.tremor||0)*.25)
    const ph=d*.42+t*6.8
    const vibY=.55*valueNoise1D(ph*1.35,701)+.45*Math.sin(ph*2.9+1.1)
    const vibX=.6*valueNoise1D(ph*1.12+9.3,733)+.4*Math.cos(ph*2.4+.7)
    const vibR=valueNoise1D(ph*1.68+4.1,769)
    return {
      dx:vibX*.0024*amp,
      dy:vibY*.0038*amp,
      dz:0,
      pitch:vibY*.00125*amp,
      yaw:vibX*.00065*amp,
      roll:vibR*.00135*amp
    }
  }

  // Cinema (0), Chase (1), Touring (4), Portrait (5): low-frequency seeded handheld / tracking rig sway.
  if(prof.shake>0){
    const amp=prof.shake*scale*pace*(.52+.48*rough)
    const baseT=t*1.15+d*.028
    const nX=fbm1D(baseT,101+view*23)
    const nY=fbm1D(baseT*1.08+11.7,211+view*29)
    const nP=fbm1D(baseT*.92+23.4,307+view*31)
    const nW=fbm1D(baseT*.84+37.9,401+view*37)
    const nR=fbm1D(baseT*.76+51.2,503+view*41)
    return {
      dx:nX*.026*amp,
      dy:nY*.020*amp,
      dz:0,
      pitch:nP*.0019*amp,
      yaw:nW*.0015*amp,
      roll:nR*.0024*amp
    }
  }

  return ZERO_MOTION
}
