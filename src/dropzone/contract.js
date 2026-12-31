// Drop Zone shared state and event bus. CORE owns this module.
// FX and HUD consume it; they must not create a second copy on merge.

export const DROPZONE_VERSION=1

export const PHASES=Object.freeze([
  'loading','capsule','hatch','freefall','clouds','canopy','cutaway','handoff','driving','error'
])
export const DESTINATIONS=Object.freeze(['nz','lakes','dolomites'])
export const CARS=Object.freeze(['targa','spyder'])
export const CHUTE_STATES=Object.freeze(['stowed','deploying','open','cutaway','landed'])
export const TIMES_OF_DAY=Object.freeze(['dawn','day','sunset','night'])
export const WEATHERS=Object.freeze(['clear','cloudy','overcast','rain','snow'])
export const SCENE_MODES=Object.freeze(['planet','terrain'])

const PHASE_SET=new Set(PHASES)
const DESTINATION_SET=new Set(DESTINATIONS)
const CAR_SET=new Set(CARS)
const CHUTE_SET=new Set(CHUTE_STATES)
const TIME_SET=new Set(TIMES_OF_DAY)
const WEATHER_SET=new Set(WEATHERS)
const SCENE_SET=new Set(SCENE_MODES)

const vec3=(value,fallback=[0,0,0])=>{
  if(!Array.isArray(value))return fallback.slice()
  return [Number(value[0])||0,Number(value[1])||0,Number(value[2])||0]
}
const quat=(value,fallback=[0,0,0,1])=>{
  if(!Array.isArray(value))return fallback.slice()
  const w=value.length>3?Number(value[3]):1
  return [Number(value[0])||0,Number(value[1])||0,Number(value[2])||0,Number.isFinite(w)?w:1]
}
const pair=(value,fallback=[0,0])=>{
  if(!Array.isArray(value))return fallback.slice()
  return [Number(value[0])||0,Number(value[1])||0]
}
const cloneRings=rings=>Array.isArray(rings)?rings.map(ring=>({
  car:CAR_SET.has(ring?.car)?ring.car:'targa',
  position:vec3(ring?.position),
  reachable:ring?.reachable!==false
})):[]

export function defaultDropZoneState(overrides={}){
  const state={
    version:DROPZONE_VERSION,
    phase:'loading',
    paused:false,
    time:0,
    frame:0,
    altitude:0,
    altitudeAGL:0,
    speed:0,
    verticalSpeed:0,
    mach:0,
    airDensity:0,
    dynamicPressure:0,
    gForce:1,
    heartRate:80,
    breath:0,
    spin:{active:false,rate:0,angle:0,recoveryHint:''},
    chute:{state:'stowed',progress:0,position:null},
    destination:null,
    chosenCar:null,
    targetCar:null,
    playerPosition:[0,0,0],
    playerVelocity:[0,0,0],
    playerOrientation:[0,0,0,1],
    steer:[0,0],
    look:[0,0],
    landingRing:null,
    carRings:[],
    cloud:{coverage:0,passed:false},
    sceneMode:'planet',
    loading:{stage:'capsule',progress:0,error:null},
    dateTime:'',
    timeOfDay:'day',
    weather:'clear',
    sunDirection:[0,1,0],
    moonDirection:[0,1,0],
    fade:0,
    landingError:null,
    seed:1,
    reducedMotion:false
  }
  return normalizeDropZoneState({...state,...overrides,spin:{...state.spin,...overrides.spin},
    chute:{...state.chute,...overrides.chute},cloud:{...state.cloud,...overrides.cloud},
    loading:{...state.loading,...overrides.loading}})
}

export function normalizeDropZoneState(input={}){
  const phase=PHASE_SET.has(input.phase)?input.phase:'loading'
  const destination=DESTINATION_SET.has(input.destination)?input.destination:null
  const chosenCar=CAR_SET.has(input.chosenCar)?input.chosenCar:null
  const targetCar=CAR_SET.has(input.targetCar)?input.targetCar:null
  const chuteState=CHUTE_SET.has(input.chute?.state)?input.chute.state:'stowed'
  const timeOfDay=TIME_SET.has(input.timeOfDay)?input.timeOfDay:'day'
  const weather=WEATHER_SET.has(input.weather)?input.weather:'clear'
  const sceneMode=SCENE_SET.has(input.sceneMode)?input.sceneMode:'planet'
  const chutePosition=input.chute?.position==null?null:vec3(input.chute.position)
  return {
    version:DROPZONE_VERSION,
    phase,
    paused:!!input.paused,
    time:Number(input.time)||0,
    frame:Number(input.frame)||0,
    altitude:Number(input.altitude)||0,
    altitudeAGL:Number(input.altitudeAGL)||0,
    speed:Number(input.speed)||0,
    verticalSpeed:Number(input.verticalSpeed)||0,
    mach:Number(input.mach)||0,
    airDensity:Number(input.airDensity)||0,
    dynamicPressure:Number(input.dynamicPressure)||0,
    gForce:Number.isFinite(input.gForce)?Number(input.gForce):1,
    heartRate:Number.isFinite(input.heartRate)?Number(input.heartRate):80,
    breath:Math.max(0,Math.min(1,Number(input.breath)||0)),
    spin:{
      active:!!input.spin?.active,
      rate:Number(input.spin?.rate)||0,
      angle:Number(input.spin?.angle)||0,
      recoveryHint:typeof input.spin?.recoveryHint==='string'?input.spin.recoveryHint:''
    },
    chute:{
      state:chuteState,
      progress:Math.max(0,Math.min(1,Number(input.chute?.progress)||0)),
      position:chutePosition
    },
    destination,
    chosenCar,
    targetCar,
    playerPosition:vec3(input.playerPosition),
    playerVelocity:vec3(input.playerVelocity),
    playerOrientation:quat(input.playerOrientation),
    steer:pair(input.steer).map(n=>Math.max(-1,Math.min(1,n))),
    look:pair(input.look),
    landingRing:input.landingRing==null?null:vec3(input.landingRing),
    carRings:cloneRings(input.carRings),
    cloud:{
      coverage:Math.max(0,Math.min(1,Number(input.cloud?.coverage)||0)),
      passed:!!input.cloud?.passed
    },
    sceneMode,
    loading:{
      stage:typeof input.loading?.stage==='string'?input.loading.stage:'capsule',
      progress:Math.max(0,Math.min(1,Number(input.loading?.progress)||0)),
      error:input.loading?.error==null?null:String(input.loading.error)
    },
    dateTime:typeof input.dateTime==='string'?input.dateTime:'',
    timeOfDay,
    weather,
    sunDirection:vec3(input.sunDirection,[0,1,0]),
    moonDirection:vec3(input.moonDirection,[0,1,0]),
    fade:Math.max(0,Math.min(1,Number(input.fade)||0)),
    landingError:input.landingError==null?null:Number(input.landingError),
    seed:Number.isFinite(input.seed)?input.seed>>>0:1,
    reducedMotion:!!input.reducedMotion
  }
}

function freezeState(state){
  Object.freeze(state.spin)
  Object.freeze(state.chute)
  Object.freeze(state.cloud)
  Object.freeze(state.loading)
  Object.freeze(state.playerPosition)
  Object.freeze(state.playerVelocity)
  Object.freeze(state.playerOrientation)
  Object.freeze(state.steer)
  Object.freeze(state.look)
  Object.freeze(state.sunDirection)
  Object.freeze(state.moonDirection)
  if(state.landingRing)Object.freeze(state.landingRing)
  if(state.chute.position)Object.freeze(state.chute.position)
  for(const ring of state.carRings){
    Object.freeze(ring.position)
    Object.freeze(ring)
  }
  Object.freeze(state.carRings)
  return Object.freeze(state)
}

function snapshot(state){
  return freezeState(normalizeDropZoneState(state))
}

export function createDropZoneBus(initialState={}){
  let state=snapshot(defaultDropZoneState(initialState))
  const listeners=new Set()
  const events=new Map()

  function getState(){
    return state
  }

  function subscribe(listener){
    if(typeof listener!=='function')throw new TypeError('subscribe listener must be a function')
    listeners.add(listener)
    return ()=>listeners.delete(listener)
  }

  function on(eventName,listener){
    if(typeof eventName!=='string'||!eventName)throw new TypeError('event name must be a non-empty string')
    if(typeof listener!=='function')throw new TypeError('event listener must be a function')
    let bucket=events.get(eventName)
    if(!bucket)events.set(eventName,bucket=new Set())
    bucket.add(listener)
    return ()=>{
      bucket.delete(listener)
      if(!bucket.size)events.delete(eventName)
    }
  }

  function emit(eventName,payload){
    const bucket=events.get(eventName)
    if(!bucket)return
    for(const listener of [...bucket])listener(payload)
  }

  function publish(next){
    const previous=state
    state=snapshot(next)
    for(const listener of [...listeners])listener(state,previous)
    return state
  }

  // CORE writes the live simulation through replace(); consumers only read.
  function replace(next){
    return publish(next)
  }

  function patch(partial){
    return publish({...state,...partial,
      spin:partial.spin?{...state.spin,...partial.spin}:state.spin,
      chute:partial.chute?{...state.chute,...partial.chute}:state.chute,
      cloud:partial.cloud?{...state.cloud,...partial.cloud}:state.cloud,
      loading:partial.loading?{...state.loading,...partial.loading}:state.loading
    })
  }

  return {getState,subscribe,on,emit,replace,patch}
}

export function isDropZoneDestination(value){
  return DESTINATION_SET.has(value)
}
export function isDropZoneCar(value){
  return CAR_SET.has(value)
}
