import {createDropZoneBus} from '../contract.js'
import {destinationById,parkingPose} from './destinations.js'
import {dateTimeFor,isoTime,sunMoonAt} from './astronomy.js'
import {JUMP_ALTITUDE,TIMELINE,telemetryAt,sampleTimeline} from './physics.js'
import {atmosphereAt} from './atmosphere-model.js'
import {challengeSeed} from './params.js'

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const DT=1/24
// Capsule pick looks at the globe screen; hatch looks out toward Earth;
// freefall looks down at the planet.
const LOOK={
  capsule:[0,0.34],
  hatch:[0,-0.28],
  // Look down far enough to read the ground, and high enough that the
  // curved limb and horizon stay in the upper part of the frame.
  fall:[0,-0.55],
  // Canopy starts high above the lot. A steeper look keeps the rings
  // and parked cars in frame while the valley stays ahead.
  canopy:[0,-1.02],
  // After touchdown the lens lifts off the grass and frames the lot.
  cutaway:[0,-0.28]
}

function quatFromYawPitch(yaw,pitch,roll=0){
  const cy=Math.cos(yaw*.5),sy=Math.sin(yaw*.5)
  const cp=Math.cos(pitch*.5),sp=Math.sin(pitch*.5)
  const cr=Math.cos(roll*.5),sr=Math.sin(roll*.5)
  return [
    sr*cp*cy-cr*sp*sy,
    cr*sp*cy+sr*cp*sy,
    cr*cp*sy-sr*sp*cy,
    cr*cp*cy+sr*sp*sy
  ]
}

export function createDropZoneSimulation(options={}){
  const reducedMotion=!!options.reducedMotion
  const bus=options.bus||createDropZoneBus({
    reducedMotion,
    seed:options.seed??1,
    timeOfDay:options.timeOfDay||'day',
    weather:options.weather||'clear',
    destination:options.destination||null,
    look:LOOK.capsule.slice()
  })
  const input={steer:[0,0],look:LOOK.capsule.slice(),highlightCar:options.car||null}
  let destination=options.destination||null
  let configuredCar=options.car||null
  let phase='loading'
  let time=0
  let frame=0
  let hatch=0
  let spinRate=0
  let spinAngle=0
  let spinActive=false
  let spinAge=0
  let machCalled=false
  let chute='stowed'
  let chuteProgress=0
  let chosenCar=null
  let targetCar=configuredCar
  let fade=0
  let landed=false
  let landingError=null
  let lateral=[0,0]
  let cloudPassed=false
  let worldReady=!!options.worldReady
  let events=[]

  function pose(){
    return parkingPose(destination||'nz')
  }

  function rings(){
    const park=pose()
    if(!park)return []
    return ['targa','spyder'].map(car=>({
      car,
      position:[park.cars[car].x,park.cars[car].y+18,park.cars[car].z],
      reachable:true
    }))
  }

  function landingRing(){
    if(!destination)return null
    if(!cloudPassed)return [0,0,0]
    const park=pose()
    if(!park)return null
    return [park.lot.x,park.lot.y+900,park.lot.z]
  }

  function playerPosition(altitude){
    const park=pose()
    const ground=park?park.lot.y:0
    // Planet phases stay in a local frame: capsule near the origin,
    // Earth surface at y=0. Terrain phases use the route parking lot.
    if(!cloudPassed){
      if(phase==='capsule'||phase==='hatch'||phase==='loading')return [0,JUMP_ALTITUDE,0]
      return [lateral[0],Math.max(0,altitude-ground),lateral[1]]
    }
    if(!park)return [lateral[0],Math.max(0,altitude-ground),lateral[1]]
    return [park.lot.x+lateral[0],Math.max(ground,altitude),park.lot.z+lateral[1]]
  }

  let skyCache=null
  function applyAstronomy(){
    const dest=destination||'nz'
    const timeOfDay=bus.getState().timeOfDay
    const key=dest+'|'+timeOfDay
    if(skyCache?.key===key)return skyCache.sky
    const date=dateTimeFor(dest,timeOfDay)
    const vectors=sunMoonAt(date,dest,JUMP_ALTITUDE)
    const sky={dateTime:isoTime(date),sunDirection:vectors.sun,moonDirection:vectors.moon}
    skyCache={key,sky}
    return sky
  }

  // Aim the hatch between the Sun and the Moon so both stay in the
  // cabin frame with the Earth limb. Pitch stays with the phase look.
  function skyLook(pitch){
    const sky=applyAstronomy()
    const x=sky.sunDirection[0]+sky.moonDirection[0]
    const z=sky.sunDirection[2]+sky.moonDirection[2]
    return [Math.atan2(-x,-z),pitch]
  }

  function publish(extra={}){
    const tel=telemetryAt(Math.max(0,time-(phase==='capsule'||phase==='loading'?0:0)))
    const park=pose()
    const ground=park?.lot.y??0
    // Timeline heights are AGL. HUD altitude is ASL at the chosen lot.
    const agl=phase==='driving'||phase==='handoff'||phase==='cutaway'
      ?0
      : (phase==='loading'||phase==='capsule'||phase==='hatch'?JUMP_ALTITUDE:tel.altitude)
    const altitude=ground+agl
    const speed=phase==='freefall'||phase==='clouds'||phase==='canopy'?tel.speed:0
    const vertical=phase==='freefall'||phase==='clouds'?-(sampleTimeline(time).altitude-sampleTimeline(Math.max(0,time-DT)).altitude)/DT
      :phase==='canopy'?-Math.max(4,speed*.35):0
    const air=atmosphereAt(altitude)
    const pos=playerPosition(altitude)
    // Capsule pick happens before a destination exists, but the hatch
    // still has to show the Sun and Moon at their real directions.
    const sky=applyAstronomy()
    // Stay inside a dense deck until the terrain swap. Thinning early
    // left a clear planet, then the canopy fade snapped back to white.
    const cloudCover=phase==='clouds'
      ?clamp((time-TIMELINE.clouds)/Math.max(.8,(TIMELINE.cloudExit-TIMELINE.clouds)*.55),0,1)
      :0
    bus.replace({
      ...bus.getState(),
      phase,
      paused:extra.paused??bus.getState().paused,
      time,
      frame,
      altitude,
      altitudeAGL:agl,
      speed,
      verticalSpeed:vertical,
      mach:speed>0?tel.mach:0,
      airDensity:air.density,
      dynamicPressure:0.5*air.density*speed*speed,
      gForce:phase==='canopy'&&chute==='deploying'?2.4:phase==='freefall'?1+Math.min(1.8,tel.dynamicPressure/18000):1,
      heartRate:78+Math.round((phase==='freefall'?18:6)+tel.mach*8),
      breath:(Math.sin(time*1.7)+1)/2,
      spin:{
        active:spinActive,
        rate:spinRate,
        angle:spinAngle,
        recoveryHint:spinActive?(spinRate>0?'Steer left to recover':'Steer right to recover'):''
      },
      chute:{
        state:chute,
        progress:chuteProgress,
        position:chute==='cutaway'||chute==='landed'?[pos[0]+2,ground+0.4,pos[2]+6]:chute==='open'||chute==='deploying'?[pos[0],pos[1]+6,pos[2]]:null
      },
      destination,
      chosenCar,
      targetCar,
      playerPosition:pos,
      playerVelocity:[lateral[0]*0.02,vertical,lateral[1]*0.02],
      playerOrientation:quatFromYawPitch(bus.getState().look[0]+spinAngle,bus.getState().look[1],spinAngle*.15),
      steer:input.steer,
      look:bus.getState().look,
      landingRing:destination?landingRing():null,
      carRings:destination&&(phase==='canopy'||phase==='cutaway'||phase==='handoff'||phase==='driving')?rings():[],
      cloud:{coverage:clamp(cloudCover,0,1),passed:cloudPassed},
      sceneMode:cloudPassed||phase==='canopy'||phase==='cutaway'||phase==='handoff'||phase==='driving'?'terrain':'planet',
      loading:extra.loading||bus.getState().loading,
      dateTime:sky.dateTime,
      timeOfDay:bus.getState().timeOfDay,
      weather:bus.getState().weather,
      sunDirection:sky.sunDirection,
      moonDirection:sky.moonDirection,
      fade,
      landingError,
      seed:bus.getState().seed,
      reducedMotion
    })
  }

  function setPhase(next){
    if(next===phase)return
    const from=phase
    phase=next
    bus.emit('phase',{from,to:next,time})
  }

  function selectDestination(id){
    if(!destinationById(id))return false
    if(phase!=='capsule'&&phase!=='loading')return false
    destination=id
    bus.patch({destination:id})
    bus.emit('destination',{destination:id})
    setPhase('hatch')
    hatch=0
    bus.patch({look:skyLook(LOOK.hatch[1])})
    bus.emit('hatch-open',{time})
    publish()
    return true
  }

  function configure(command={}){
    if(command.destination&&destinationById(command.destination)&&!destination){
      destination=command.destination
      bus.patch({destination})
    }
    if(command.car==='targa'||command.car==='spyder'){
      configuredCar=command.car
      targetCar=command.car
      bus.patch({targetCar})
    }
    if(command.timeOfDay)bus.patch({timeOfDay:command.timeOfDay})
    if(command.weather)bus.patch({weather:command.weather})
    if(Number.isFinite(command.seed))bus.patch({seed:command.seed>>>0})
    else if(typeof command.seed==='string'&&command.seed)bus.patch({seed:challengeSeed(command.seed)})
    publish()
  }

  function applyInput(command={}){
    if(command.type==='select-destination')return selectDestination(command.destination)
    if(command.type==='steer'){
      input.steer=[clamp(+command.x||0,-1,1),clamp(+command.y||0,-1,1)]
      return true
    }
    if(command.type==='look'){
      const look=bus.getState().look
      bus.patch({look:[look[0]+(+command.dx||0),clamp(look[1]+(+command.dy||0),-1.2,1.2)]})
      return true
    }
    if(command.type==='pause'){
      bus.patch({paused:!!command.paused})
      bus.emit('pause',{paused:!!command.paused})
      return true
    }
    if(command.type==='configure'){
      configure(command)
      return true
    }
    if(command.type==='retry'||command.type==='replay'){
      bus.emit(command.type,{})
      return true
    }
    return false
  }

  function markReady(what='capsule'){
    if(phase==='loading'){
      setPhase('capsule')
      bus.patch({look:skyLook(LOOK.capsule[1])})
    }
    bus.patch({loading:{stage:what,progress:1,error:null}})
    bus.emit('ready',{what})
    if(destination&&phase==='capsule')selectDestination(destination)
    else publish()
  }

  function setWorldReady(ready=true){
    worldReady=!!ready
  }

  function fail(message){
    if(phase==='error')return bus.getState()
    setPhase('error')
    publish({loading:{stage:bus.getState().loading.stage||'world',progress:0,error:String(message||'Drop Zone failed')}})
    return bus.getState()
  }

  function step(dt=DT){
    if(bus.getState().paused){
      publish()
      return bus.getState()
    }
    const stepDt=Math.max(0,dt)
    frame++
    if(phase==='loading'||phase==='capsule'||phase==='error'){
      publish()
      return bus.getState()
    }
    time+=stepDt
    if(phase==='hatch'){
      hatch+=stepDt
      if(hatch>=TIMELINE.hatch){
        setPhase('freefall')
        bus.patch({look:LOOK.fall.slice()})
        bus.emit('step-off',{time})
      }
    }
    if(phase==='freefall'||phase==='clouds'||phase==='canopy'){
      const steer=input.steer
      const authority=phase==='canopy'?18:phase==='clouds'?4:9
      lateral[0]=clamp(lateral[0]+steer[0]*authority*stepDt,-420,420)
      lateral[1]=clamp(lateral[1]+steer[1]*authority*stepDt,-420,420)
      // Gentle assist so the destination cannot be lost.
      lateral[0]*=1-0.12*stepDt
      lateral[1]*=1-0.12*stepDt
    }
    if(phase==='freefall'){
      const tel=telemetryAt(time)
      if(!spinActive&&!reducedMotion&&time>=TIMELINE.spin&&tel.mach>0.95){
        spinActive=true
        spinRate=2.4
        spinAge=0
        bus.emit('spin-start',{time})
      }
      if(spinActive){
        spinAge+=stepDt
        spinRate+=(-input.steer[0]*3.2-spinRate*0.35)*stepDt
        spinAngle+=spinRate*stepDt
        if(Math.abs(spinRate)<0.18||spinAge>4.2){
          spinActive=false
          spinRate=0
          bus.emit('spin-end',{time})
        }
      }
      if(!machCalled&&tel.mach>=1.25){
        machCalled=true
        bus.emit('mach-peak',{mach:1.25,time})
      }
      if(time>=TIMELINE.clouds){
        setPhase('clouds')
        bus.emit('cloud-enter',{time})
      }
    }
    if(phase==='clouds'){
      if(time>=TIMELINE.cloudExit&&worldReady){
        cloudPassed=true
        bus.emit('cloud-exit',{time})
        bus.emit('scene-swap',{time})
        setPhase('canopy')
        bus.patch({look:LOOK.canopy.slice()})
      }
    }
    if(phase==='canopy'){
      if(chute==='stowed'){
        chute='deploying'
        chuteProgress=0
        bus.emit('chute',{state:chute,time})
      }else if(chute==='deploying'){
        chuteProgress=clamp(chuteProgress+stepDt/1.6,0,1)
        if(chuteProgress>=1){
          chute='open'
          bus.emit('chute',{state:chute,time})
        }
      }
      const carRings=rings()
      let best=targetCar||configuredCar||'targa',bestD=Infinity
      const park=pose()
      const px=park.lot.x+lateral[0],pz=park.lot.z+lateral[1]
      for(const ring of carRings){
        const d=Math.hypot(px-ring.position[0],pz-ring.position[2])
        if(d<bestD){bestD=d;best=ring.car}
      }
      if(best!==targetCar){
        targetCar=best
      }
      const tel=telemetryAt(time)
      if(tel.altitude<=6){
        landed=true
        chosenCar=targetCar||'targa'
        landingError=bestD
        chute='landed'
        bus.emit('landed',{car:chosenCar,landingError,time})
        setPhase('cutaway')
        bus.patch({look:LOOK.cutaway.slice()})
        bus.emit('cutaway',{car:chosenCar,time})
        fade=0
      }
    }
    if(phase==='cutaway'){
      fade=clamp(fade+stepDt/1.4,0,1)
      chute='cutaway'
      if(fade>=1){
        setPhase('handoff')
      }
    }
    if(phase==='handoff'){
      fade=clamp(fade-stepDt/1.1,0,1)
      if(fade<=0){
        setPhase('driving')
        bus.emit('driving-start',{car:chosenCar,time})
      }
    }
    publish()
    return bus.getState()
  }

  function seek(target){
    const goal=Math.max(0,target)
    time=0
    frame=0
    hatch=0
    spinRate=spinAngle=spinAge=0
    spinActive=false
    machCalled=false
    chute='stowed'
    chuteProgress=0
    chosenCar=null
    landingError=null
    lateral=[0,0]
    cloudPassed=false
    fade=0
    landed=false
    if(destination){
      phase='hatch'
      bus.patch({look:skyLook(LOOK.hatch[1])})
    }else{
      phase='capsule'
      bus.patch({look:skyLook(LOOK.capsule[1])})
    }
    bus.emit('seek',{time:goal,reset:true})
    while(time<goal&&phase!=='driving')step(DT)
    return bus.getState()
  }

  publish({loading:{stage:'capsule',progress:0,error:null}})

  return {
    bus,
    getState:()=>bus.getState(),
    input:applyInput,
    step,
    seek,
    markReady,
    setWorldReady,
    fail,
    selectDestination,
    configure,
    get destination(){return destination},
    get chosenCar(){return chosenCar},
    get targetCar(){return targetCar}
  }
}

export const SIM_DT=DT
