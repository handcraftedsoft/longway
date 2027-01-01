import {clamp,hash,hypot3,mix} from './math.js'

export const TRAFFIC_TYPES=[
  'rocket','stratospheric-balloon','supersonic','airliner','fighter',
  'helicopter','hot-air-balloon','eagle'
]

const BANDS=[
  {type:'rocket',min:30000,max:40000,count:2,speed:40,duration:12},
  {type:'stratospheric-balloon',min:21000,max:29000,count:1,speed:6,duration:10},
  {type:'supersonic',min:15000,max:21000,count:1,speed:220,duration:7},
  {type:'airliner',min:9800,max:12800,count:2,speed:180,duration:8},
  {type:'fighter',min:6200,max:9200,count:2,speed:200,duration:7},
  {type:'helicopter',min:1600,max:3200,count:1,speed:42,duration:8},
  {type:'hot-air-balloon',min:900,max:1800,count:1,speed:5,duration:10},
  {type:'eagle',min:380,max:950,count:3,speed:16,duration:7}
]

// CORE opens the canopy near 2.6 km AGL, so the low flyers have to
// appear during late freefall and the cloud deck rather than below 1 km.
const CHAPTER_BANDS=[
  {type:'rocket',min:30000,max:40000,count:2,speed:40,duration:22},
  {type:'stratospheric-balloon',min:21000,max:29000,count:1,speed:6,duration:16},
  {type:'supersonic',min:15000,max:21000,count:1,speed:220,duration:12},
  {type:'airliner',min:9800,max:12800,count:2,speed:180,duration:8},
  {type:'fighter',min:6200,max:9200,count:2,speed:200,duration:7},
  {type:'helicopter',min:3400,max:5400,count:1,speed:42,duration:8},
  {type:'hot-air-balloon',min:2900,max:4000,count:1,speed:5,duration:10},
  {type:'eagle',min:2580,max:3400,count:3,speed:16,duration:8}
]

const SAFE={
  rocket:180,supersonic:150,airliner:170,fighter:90,
  helicopter:70,'hot-air-balloon':55,'stratospheric-balloon':120,eagle:52
}

export function safeDistance(type){
  return SAFE[type]??80
}

export function bandForAltitude(altitude){
  if(altitude>=30000)return 'rocket'
  if(altitude>=21000)return 'stratospheric-balloon'
  if(altitude>=15000)return 'supersonic'
  if(altitude>=9800)return 'airliner'
  if(altitude>=6200)return 'fighter'
  if(altitude>=1600)return 'helicopter'
  if(altitude>=900)return 'hot-air-balloon'
  return 'eagle'
}

export function trafficActive(state){
  if(!state)return false
  const chute=state.chute?.state
  if(chute==='open'||chute==='cutaway'||chute==='landed'||chute==='deploying')return false
  if(['canopy','cutaway','handoff','driving','loading','capsule','hatch'].includes(state.phase))return false
  return state.phase==='freefall'||state.phase==='clouds'
}

function makeActor(band,index,state,seed){
  const side=index%2===0?1:-1
  const jitter=hash(seed*17+index*9+band.type.length)
  const clearance=safeDistance(band.type)+14+jitter*18
  // CORE's default freefall camera looks toward -Z, so flybys start ahead
  // and stay in that forward hemisphere instead of slipping behind the player.
  const zLead=-(safeDistance(band.type)+90+index*24)
  const yOff=band.type==='rocket'?-28-index*10:band.type==='eagle'?16+index*6:-6+index*4
  const xOff=band.type==='eagle'?side*(clearance+46+index*12):side*clearance
  const rel=[xOff,yOff,zLead-(band.type==='eagle'?26+index*10:0)]
  const position=[
    state.playerPosition[0]+rel[0],
    state.playerPosition[1]+rel[1],
    state.playerPosition[2]+rel[2]
  ]
  const climb=band.type==='rocket'?7+index*1.5:band.type.includes('balloon')?0.6:0
  const along=band.type==='rocket'?-3:band.type.includes('balloon')?-1.2:-4
  const velocity=[
    side*(band.type==='fighter'?-6:band.type==='rocket'?1.5:2),
    climb,
    along
  ]
  return {
    id:`${band.type}-${index}`,
    type:band.type,
    age:0,
    duration:band.duration,
    position,
    velocity,
    rel,
    origin:position.slice(),
    rotor:band.type==='helicopter',
    vapor:band.type==='fighter',
    contrail:band.type==='airliner',
    plume:band.type==='rocket'
  }
}

function trafficHeight(state,profile){
  if(profile==='chapter'&&Number.isFinite(state?.altitudeAGL))return state.altitudeAGL
  return state?.altitude??0
}

export function createTrafficDirector({seed=1,bus=null,profile='mock'}={}){
  const bands=profile==='chapter'?CHAPTER_BANDS:BANDS
  const spawned=new Set()
  let live=[]
  const history=[]
  const ended=new Set()

  function emit(status,actor){
    bus?.emit?.('traffic',{
      id:actor.id,type:actor.type,status,
      position:actor.position.slice(),
      velocity:actor.velocity.slice()
    })
  }

  function spawnBand(band,state){
    for(let i=0;i<band.count;i++){
      const id=`${band.type}-${i}`
      if(spawned.has(id))continue
      spawned.add(id)
      const actor=makeActor(band,i,state,seed)
      live.push(actor)
      history.push({id:actor.id,type:actor.type})
      emit('start',actor)
    }
  }

  function separate(actor,player){
    const dist=hypot3(actor.position,player)
    const need=safeDistance(actor.type)
    if(dist>=need||dist<1e-6)return
    const push=(need-dist)/dist
    actor.position[0]+=(actor.position[0]-player[0])*push
    actor.position[1]+=(actor.position[1]-player[1])*push
    actor.position[2]+=(actor.position[2]-player[2])*push
  }

  function lockToPlayer(state){
    const player=state?.playerPosition
    if(!player)return
    for(const actor of live){
      actor.position[0]=player[0]+actor.rel[0]
      actor.position[1]=player[1]+actor.rel[1]
      actor.position[2]=player[2]+actor.rel[2]
    }
  }

  function update(dt,state){
    // Pause freezes the flyby clock, but the compressed descent can still
    // move the player during a seek. Keep actors on the current pose.
    if(state?.paused){
      lockToPlayer(state)
      return live
    }
    if(!trafficActive(state)){
      for(const actor of live){
        if(!ended.has(actor.id)){ended.add(actor.id);emit('end',actor)}
      }
      live=[]
      return live
    }
    const height=trafficHeight(state,profile)
    for(const band of bands){
      if(height<=band.max+400 && height>=band.min-800)spawnBand(band,state)
    }
    const next=[]
    for(const actor of live){
      actor.age+=dt
      actor.rel[0]+=actor.velocity[0]*dt
      actor.rel[1]+=actor.velocity[1]*dt
      actor.rel[2]+=actor.velocity[2]*dt
      actor.position[0]=state.playerPosition[0]+actor.rel[0]
      actor.position[1]=state.playerPosition[1]+actor.rel[1]
      actor.position[2]=state.playerPosition[2]+actor.rel[2]
      separate(actor,state.playerPosition)
      actor.rel[0]=actor.position[0]-state.playerPosition[0]
      actor.rel[1]=actor.position[1]-state.playerPosition[1]
      actor.rel[2]=actor.position[2]-state.playerPosition[2]
      if(actor.age>=actor.duration){
        if(!ended.has(actor.id)){ended.add(actor.id);emit('end',actor)}
      }else next.push(actor)
    }
    live=next
    return live
  }

  function reset(){
    spawned.clear()
    ended.clear()
    live=[]
    history.length=0
  }

  function seek(time,state,sampleState=null){
    reset()
    const dt=1/24
    if(typeof sampleState==='function'){
      for(let t=0;t<time-1e-9;t+=dt)update(dt,sampleState(t))
      update(0,state)
      return live
    }
    // Without a sampler, replay a linear altitude so CORE can still jump.
    let t=10
    const dummy={...state}
    while(t<time-1e-9){
      const start=trafficHeight(state,profile)
      const altitude=mix(start,39000,clamp((time-t)/Math.max(time-10,1e-3),0,1))
      dummy.altitude=altitude
      dummy.altitudeAGL=altitude
      dummy.playerPosition=[state.playerPosition[0],altitude,state.playerPosition[2]]
      dummy.phase=t<74?'freefall':state.phase
      dummy.chute=t<76?{state:'stowed',progress:0,position:null}:state.chute
      dummy.paused=false
      update(dt,dummy)
      t+=dt
    }
    update(0,state)
    return live
  }

  return {
    update,
    seek,
    reset,
    actors:()=>live,
    history:()=>history.slice()
  }
}
