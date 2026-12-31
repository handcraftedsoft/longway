// Documented FX mock of CORE's `src/dropzone/contract.js`.
// CORE owns the real bus. This file exists so the FX stream can run
// end to end before the branches merge. Field names and event payloads
// match the shared contract; `setState` is a mock-only helper.
import {clamp,mix,smoothstep} from './math.js'

export const MOCK_DURATION=90
export const MOCK_CONTRACT_NOTES=`
FX mock contract (until CORE ships src/dropzone/contract.js):
- createDropZoneBus(initialState) matches the shared bus API.
- setState(partial) is mock-only and notifies subscribers.
- sampleMockState(time, seed) is a deterministic 90 s compressed descent
  from 39 km used by the standalone FX demo and unit tests.
- Coordinates are metres, Y-up, chapter-space absolute.
`

const PHASES=[
  [0,'loading'],[1.5,'capsule'],[9.4,'hatch'],[10,'freefall'],
  [74,'clouds'],[76.2,'canopy'],[87,'cutaway'],[89.2,'handoff'],[90,'driving']
]

export function defaultDropZoneState(overrides={}){
  return {
    version:1,
    phase:'loading',
    paused:false,
    time:0,
    frame:0,
    altitude:39000,
    altitudeAGL:38600,
    speed:0,
    verticalSpeed:0,
    mach:0,
    airDensity:0.018,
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
    dateTime:'2026-12-31T22:00:00.000Z',
    timeOfDay:'day',
    weather:'clear',
    sunDirection:[0.35,0.82,0.45],
    moonDirection:[-0.2,0.4,-0.88],
    fade:0,
    landingError:null,
    seed:1,
    reducedMotion:false,
    ...overrides
  }
}

export function createDropZoneBus(initialState={}){
  let state=defaultDropZoneState(initialState)
  const listeners=new Set()
  const events=new Map()
  return {
    getState(){return state},
    subscribe(listener){
      listeners.add(listener)
      return ()=>listeners.delete(listener)
    },
    on(eventName,listener){
      if(!events.has(eventName))events.set(eventName,new Set())
      events.get(eventName).add(listener)
      return ()=>events.get(eventName)?.delete(listener)
    },
    emit(eventName,payload){
      const set=events.get(eventName)
      if(!set)return
      for(const listener of set)listener(payload)
    },
    setState(partial){
      const previous=state
      state={...state,...partial,spin:{...state.spin,...partial.spin},chute:{...state.chute,...partial.chute},cloud:{...state.cloud,...partial.cloud}}
      for(const listener of listeners)listener(state,previous)
    }
  }
}

function phaseAt(time){
  let phase='loading'
  for(const [mark,name] of PHASES)if(time>=mark)phase=name
  return phase
}

const ALTITUDE_KEYS=[
  [0,39000],[10,39000],[18,32800],[26,24200],[34,17600],[44,11000],
  [52,7600],[60,2600],[66,1350],[72,620],[76,500],[88,420],[90,418]
]
function altitudeAt(time){
  const t=clamp(time,0,MOCK_DURATION)
  for(let i=1;i<ALTITUDE_KEYS.length;i++){
    const [t1,h1]=ALTITUDE_KEYS[i]
    if(t<=t1){
      const [t0,h0]=ALTITUDE_KEYS[i-1]
      return mix(h0,h1,smoothstep(t0,t1,t))
    }
  }
  return 418
}

function machAt(time){
  if(time<10||time>70)return time>=76?0.08:0
  if(time<=42)return 1.25*smoothstep(10,42,time)
  if(time<=64)return mix(1.25,0.32,smoothstep(42,64,time))
  return mix(0.32,0.12,smoothstep(64,70,time))
}

function densityAt(altitude){
  return 1.225*Math.exp(-Math.max(0,altitude)/8500)
}

function soundSpeed(altitude){
  if(altitude>32000)return 305
  if(altitude>20000)return 295
  if(altitude>11000)return 295
  return mix(340,295,smoothstep(0,11000,altitude))
}

function chuteAt(time,player){
  if(time<76.2)return {state:'stowed',progress:0,position:null}
  if(time<78.6)return {state:'deploying',progress:clamp((time-76.2)/2.4,0,1),position:null}
  if(time<87)return {state:'open',progress:1,position:null}
  if(time<89.2){
    const fall=clamp((time-87)/2.2,0,1)
    return {
      state:'cutaway',
      progress:fall,
      position:[player[0]-1.8-fall*2.4,player[1]-1.2-fall*6,player[2]-3.5-fall*4]
    }
  }
  return {state:'landed',progress:1,position:[player[0]-6,420.4,player[2]-9]}
}

export function sampleMockState(time,seed=1){
  const t=clamp(time,0,MOCK_DURATION)
  const altitude=altitudeAt(t)
  const altitudeAGL=Math.max(0,altitude-400)
  const mach=machAt(t)
  const airDensity=densityAt(altitude)
  const speed=mach*soundSpeed(altitude)+(t>76?8:0)
  const dt=1/48
  const prev=altitudeAt(Math.max(0,t-dt))
  const next=altitudeAt(Math.min(MOCK_DURATION,t+dt))
  const verticalSpeed=(next-prev)/(2*dt)
  const playerPosition=[
    Math.sin(t*0.07)*18,
    altitude,
    Math.cos(t*0.05)*12
  ]
  const playerVelocity=[
    Math.cos(t*0.07)*18*0.07,
    verticalSpeed,
    -Math.sin(t*0.05)*12*0.05
  ]
  const chute=chuteAt(t,playerPosition)
  const phase=phaseAt(t)
  const spinActive=t>=35&&t<39.5
  const cloudCover=smoothstep(73.2,75.2,t)*(1-smoothstep(76.4,78.2,t))
  return defaultDropZoneState({
    phase,
    time:t,
    frame:Math.round(t*24),
    altitude,
    altitudeAGL,
    speed:Math.hypot(...playerVelocity)||speed,
    verticalSpeed,
    mach,
    airDensity,
    dynamicPressure:0.5*airDensity*speed*speed,
    gForce:t>76.3&&t<77.1?2.4:1+Math.abs(verticalSpeed)/180,
    heartRate:Math.round(78+42*smoothstep(10,42,t)-18*smoothstep(78,86,t)),
    breath:0.5+0.5*Math.sin(t*1.7),
    spin:{
      active:spinActive,
      rate:spinActive?2.4:0,
      angle:spinActive?(t-35)*2.4:0,
      recoveryHint:spinActive?'Counter-steer':' '
    },
    chute,
    destination:'nz',
    playerPosition,
    playerVelocity,
    cloud:{coverage:cloudCover,passed:t>=76.4},
    sceneMode:t>=76.4?'terrain':'planet',
    loading:{stage:t<1.5?'capsule':'world',progress:clamp(t/1.5,0,1),error:null},
    seed
  })
}

export function createMockDescent({seed=1}={}){
  const bus=createDropZoneBus(sampleMockState(0,seed))
  let time=0
  const apply=next=>{
    time=clamp(next,0,MOCK_DURATION)
    const previous=bus.getState()
    const state=sampleMockState(time,seed)
    bus.setState(state)
    if(previous.phase!==state.phase)bus.emit('phase',{from:previous.phase,to:state.phase,time})
    if(previous.phase!=='hatch'&&state.phase==='hatch')bus.emit('hatch-open',{time})
    if(previous.phase!=='freefall'&&state.phase==='freefall')bus.emit('step-off',{time})
    if(previous.mach<1.25&&state.mach>=1.25)bus.emit('mach-peak',{mach:state.mach,time})
    if(previous.chute.state!==state.chute.state)bus.emit('chute',{state:state.chute.state,time})
    if(previous.chute.state!=='cutaway'&&state.chute.state==='cutaway')bus.emit('cutaway',{car:state.chosenCar,time})
    return state
  }
  return {
    bus,
    get time(){return time},
    seek(next){return apply(next)},
    step(dt){return apply(time+dt)}
  }
}
