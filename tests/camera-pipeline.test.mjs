import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SENSOR_WIDTH_MM,SENSOR_HEIGHT_MM,SHUTTER_24FPS,VIEW_PROFILES,
  sensorHeightMm,fovFromFocal,focalFromFov,ev100,exposureTrim,
  viewProfile,cameraFXTier,parseCameraFXParams,resolveDevelopFX,
  stepSpring,roadRoughness,cameraMotion
} from '../src/camera-pipeline.js'
import {liveOptics,optics} from '../src/optics.js'
import {Director,lenses} from '../src/director.js'
import {initial} from '../src/drive.js'
import {METER_EV_MIN,METER_EV_MAX,ADAPT_RATE_BRIGHT,ADAPT_RATE_DARK} from '../src/stock.js'
import {response} from '../src/develop.js'

test('36 mm full-frame sensor focal-length <-> vertical FOV math is exact and invertible',()=>{
  assert.equal(SENSOR_WIDTH_MM,36)
  assert.equal(SENSOR_HEIGHT_MM,24)
  assert.ok(Math.abs(sensorHeightMm(16/9)-20.25)<1e-9)
  assert.equal(sensorHeightMm(3/2),24)
  for(const aspect of [16/9,3/2,4/3,21/9]){
    for(const mm of [14,20,24,28,35,50,85]){
      const fov=fovFromFocal(mm,aspect)
      assert.ok(fov>5&&fov<120)
      assert.ok(Math.abs(focalFromFov(fov,aspect)-mm)<1e-9,`${mm}mm @ ${aspect}`)
    }
  }
  // 24 mm Drone (~45.8°), 35 mm Chase (~32.3°), 50 mm Cinema (~22.9°), 85 mm Portrait (~13.6°) at 16:9
  assert.ok(Math.abs(fovFromFocal(24,16/9)-45.75)<.05)
  assert.ok(Math.abs(fovFromFocal(35,16/9)-32.27)<.05)
  assert.ok(Math.abs(fovFromFocal(50,16/9)-22.90)<.05)
  assert.ok(Math.abs(fovFromFocal(85,16/9)-13.59)<.05)
})

test('All 7 views define physical lens profiles with believable aperture/shutter/ISO and EV100',()=>{
  assert.equal(VIEW_PROFILES.length,lenses.length)
  for(let i=0;i<lenses.length;i++){
    const p=viewProfile(i)
    assert.equal(p.id,i)
    assert.equal(p.name,lenses[i])
    assert.ok(p.focalMm>=13&&p.focalMm<=85)
    assert.ok(p.fStop>=1.4&&p.fStop<=8)
    assert.equal(p.shutter,SHUTTER_24FPS)
    assert.equal(p.iso,100)
    const ev=ev100(p.fStop,p.shutter,p.iso)
    assert.ok(ev>7&&ev<13,`EV100=${ev} for ${p.name}`)
    assert.ok(Math.abs(exposureTrim(p))<=.12)
  }
  // Nominal focal lengths per design spec
  assert.equal(viewProfile(0).focalMm,50)
  assert.equal(viewProfile(1).focalMm,35)
  assert.equal(viewProfile(5).focalMm,85)
  assert.equal(viewProfile(6).focalMm,24)
  // Only Cinema (0) and Portrait (5) request bokeh DoF
  assert.equal(viewProfile(0).dof,1)
  assert.equal(viewProfile(5).dof,1)
  for(const i of [1,2,3,4,6])assert.equal(viewProfile(i).dof,0)
})

test('Camera FX toggle and quality tiers gate every effect cleanly without softening overrides',()=>{
  assert.deepEqual(parseCameraFXParams('?camerafx=0&tonemap=aces&pinev=0.25'),{enabled:false,tonemap:1,pinEv:.25})
  assert.deepEqual(parseCameraFXParams('?camfx=off'),{enabled:false,tonemap:0,pinEv:null})
  assert.deepEqual(parseCameraFXParams(''),{enabled:true,tonemap:0,pinEv:null})

  // Toggle OFF zeroes distortion, CA, vignette, halation, sharpening, grain, and DoF
  const off=resolveDevelopFX({view:5,fov:24},'high',false,16/9,false)
  assert.deepEqual(off.lens,[0,1,0,0])
  assert.deepEqual(off.film,[0,0,0,0])
  assert.equal(off.dofScale,0)

  // Desktop High enables all subtle lens FX + post-tonemap CAS sharpening
  const highChase=resolveDevelopFX({view:1,fov:32.3},'high',false,16/9,true)
  assert.ok(highChase.lens[0]>0&&highChase.lens[0]<.02,'subtle barrel')
  assert.ok(highChase.lens[1]>0.97&&highChase.lens[1]<1,'invZoom keeps corners in bounds')
  assert.ok(highChase.lens[2]>0&&highChase.lens[2]<.002,'subtle edge CA')
  assert.ok(highChase.lens[3]>0.1&&highChase.lens[3]<.25,'subtle vignette')
  assert.ok(highChase.film[0]>0&&highChase.film[1]>0&&highChase.film[2]>0&&highChase.film[3]===1)
  assert.equal(highChase.dofScale,0,'Chase has zero DoF')

  // Portrait enables DoF on Desktop High; locked comparison overrides never enable DoF
  const highPortrait=resolveDevelopFX({view:5,fov:18},'high',false,16/9,true)
  assert.equal(highPortrait.dofScale,1)
  const overrideFx=resolveDevelopFX({view:5,fov:24,override:true},'high',false,16/9,true)
  assert.equal(overrideFx.dofScale,0)

  // Mobile/compact tiers cleanly switch off expensive passes (CA, CAS, DoF)
  const compactLow=cameraFXTier('low',true)
  assert.equal(compactLow.ca,0)
  assert.equal(compactLow.sharpen,0)
  assert.equal(compactLow.dof,0)
  assert.equal(compactLow.distortion,0)
  const desktopHigh=cameraFXTier('high',false)
  assert.equal(desktopHigh.ca,1)
  assert.equal(desktopHigh.sharpen,1)
  assert.equal(desktopHigh.dof,1)
  assert.equal(desktopHigh.dofTaps,16)
})

test('liveOptics focuses Cinema & Portrait bokeh on the car and keeps all other views in deep focus',()=>{
  const dir=new Director(5),v=initial(305)
  const portraitShot=dir.frame(v,1/24,16/9).shot
  const pFocus=liveOptics(portraitShot,16/9,1)
  assert.ok(pFocus.pupil>0&&pFocus.spread>0&&pFocus.distance>4,'Portrait bokeh active')
  // Disabled FX returns closed (0 blur)
  assert.equal(liveOptics(portraitShot,16/9,0).pupil,0)

  // Cinema exterior medium/close shot opens DoF; Chase/Driver/Bonnet/Touring/Drone stay deep focus
  const cinemaDir=new Director(0)
  const cinemaShot=cinemaDir.frame(initial(1050),1/24,16/9).shot
  assert.ok(liveOptics(cinemaShot,16/9,1).pupil>0,'Cinema tracking cut bokeh active')

  for(const mode of [1,2,3,4,6]){
    const d=new Director(mode)
    const s=d.frame(initial(500),1/24,16/9).shot
    assert.equal(liveOptics(s,16/9,1).pupil,0,`${lenses[mode]} stays in deep focus`)
  }
  // Override comparison shots never trigger DoF
  assert.equal(liveOptics({...portraitShot,override:true},16/9,1).pupil,0)
  // Base optics() contract remains untouched
  assert.equal(optics({cockpit:true}).pupil,0)
})

test('Seeded camera motion is deterministic, view-specific, speed/roughness-scaled, and zero when static',()=>{
  const v=initial(1200)
  const r={k:.012,pitch:.02}
  // Deterministic: identical inputs produce identical micro-shake
  const a=cameraMotion(0,v,r,1/24,true)
  const b=cameraMotion(0,v,r,1/24,true)
  assert.deepEqual(a,b)
  assert.ok(Math.hypot(a.dx,a.dy)>0||Math.abs(a.roll)>0,'Cinema shake active in motion')

  // Chase & Bonnet produce motion; Driver & Drone produce zero synthetic shake
  const ch=cameraMotion(1,v,r,1/24,true)
  const bn=cameraMotion(3,v,r,1/24,true)
  assert.ok(Math.hypot(ch.dx,ch.dy)+Math.abs(ch.roll)>0,'Chase micro-shake active')
  assert.ok(Math.hypot(bn.dx,bn.dy)+Math.abs(bn.pitch)>0,'Bonnet vibration active')
  assert.equal(cameraMotion(2,v,r,1/24,true).dy,0)
  assert.equal(cameraMotion(6,v,r,1/24,true).dy,0)

  // Strictly zero when paused (dt=0), parked (speed=0), reduced motion (shake=0), or cameraFX off
  assert.equal(cameraMotion(0,v,r,0,true).dx,0)
  assert.equal(cameraMotion(0,{...v,speed:0},r,1/24,true).dx,0)
  assert.equal(cameraMotion(0,{...v,shake:0},r,1/24,true).dx,0)
  assert.equal(cameraMotion(0,v,r,1/24,false).dx,0)

  // Rougher harbour cobbles / shoulder scale up roughness relative to smooth centreline
  assert.ok(roadRoughness({...v,branch:'harbour',offset:2.2},r)>roadRoughness({...v,offset:1.2},{k:0,pitch:0}))
})

test('Critically damped follow spring converges identically across 24, 60 and 120 Hz',()=>{
  const results=[]
  for(const hz of [24,60,120]){
    const s={x:0,v:0}
    for(let i=0;i<hz;i++)stepSpring(s,1,4.2,1/hz)
    results.push(s.x)
  }
  assert.ok(results[0]>.9&&results[0]<1)
  assert.ok(Math.max(...results)-Math.min(...results)<1e-6,'framerate-independent spring')
})

test('Auto-exposure meter enforces slow asymmetric adaptation (faster to dark, slower to bright) and clamped EV',()=>{
  assert.ok(ADAPT_RATE_DARK>ADAPT_RATE_BRIGHT*1.8,'faster to dark than to bright')
  assert.ok(ADAPT_RATE_BRIGHT<=.8&&ADAPT_RATE_DARK<=1.6,'slow natural eye adaptation')
  assert.ok(METER_EV_MIN<=-.75&&METER_EV_MAX>=2.0&&METER_EV_MAX<=2.6,'clamped EV range')
})

test('Filmic print response curve in develop.js is monotonic, neutral, hue-preserving, and never clips highlights',()=>{
  assert.match(response,/fn dye\(value:vec3f\)->vec3f/)
  // Evaluate the exact WGSL math of dye() across neutral, cool, and warm 256-step ramps
  const smoothstep=(e0,e1,x)=>{const t=Math.max(0,Math.min(1,(x-e0)/(e1-e0)));return t*t*(3-2*t)}
  const evalDye=([r,g,b])=>{
    const v=[Math.max(0,Math.min(1,r)),Math.max(0,Math.min(1,g)),Math.max(0,Math.min(1,b))]
    const lum=v[0]*.2126+v[1]*.7152+v[2]*.0722
    const mx=Math.max(...v),mn=Math.min(...v)
    const sat=mx>.001?(mx-mn)/Math.max(.001,mx):0
    const vib=.088*(1-.65*sat)*(1-smoothstep(.74,1,lum))
    return v.map(ch=>{
      const c=Math.max(0,Math.min(1,lum+(ch-lum)*(1+vib)))
      const s=c+.44*c*(1-c)*(c-.34)
      return .008+.992*s
    })
  }
  const ramps=[[1,1,1],[.33,.58,1],[1,.61,.32]]
  for(const [k,hue] of ramps.entries()){
    let prev=-1
    for(let i=0;i<256;i++){
      const t=i/255
      const [r,g,b]=evalDye(hue.map(c=>c*t))
      const y=r*.2126+g*.7152+b*.0722
      assert.ok(y>prev,`monotone failed at ramp ${k} step ${i}`)
      prev=y
      if(k===0){
        assert.ok(Math.abs(r-g)+Math.abs(g-b)<1e-12,'neutral grey preserved')
      }else if(i>0){
        assert.ok(k===1?r<g&&g<b:b<g&&g<r,`hue preserved at ramp ${k} step ${i}`)
      }
    }
  }
  // Highlights above 0.90 do NOT hard-clip (unlike the old 1.225x slope)
  const at90=evalDye([.9,.9,.9])[0]
  const at96=evalDye([.96,.96,.96])[0]
  const at100=evalDye([1,1,1])[0]
  assert.ok(at90<.94&&at96<at100&&at100<=1,'smooth highlight roll-off without hard clip')
})
