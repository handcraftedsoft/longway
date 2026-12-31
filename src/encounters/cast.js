import {Group,Vector3} from 'three/webgpu'

// Stream optional geometry on the approach. Never hold up first light,
// assign a second car to the hero's rig, or let an optional download
// failure stop the drive.
const load={
  kea:()=>import('./kea.js'),
  flock:()=>import('./flock.js'),
  other:()=>import('./traveller.js')
}

export function cast(world,prepareVisitor,modules=load){
  const {auto,scene}=world
  const roadside=new Group()
  roadside.visible=false
  scene.add(roadside)
  const actors=new Map()
  const sight=new Vector3()
  const requests=new Map()
  const unavailable=kind=>error=>console.warn('Skipping optional roadside visitor',kind,error)
  function request(kind){
    if(!requests.has(kind)){
      const slot={}
      slot.job=modules[kind]().then(module=>module.create(world)).then(actor=>slot.actor=actor,unavailable(kind))
      requests.set(kind,slot)
    }
    return requests.get(kind)
  }
  function install(kind,prepare){
    if(actors.has(kind))return
    actors.set(kind,null)
    return request(kind).job.then(async actor=>{
      if(!actor||world.signal?.aborted)return
      await prepare(actor.group)
      if(world.signal?.aborted)return
      actor.group.visible=false
      const parent=kind==='kea'?auto.body:roadside
      parent.add(actor.group)
      actors.set(kind,actor)
    }).catch(unavailable(kind))
  }
  function ready(kind){
    if(!actors.has(kind))install(kind,prepareVisitor)
    return !!actors.get(kind)
  }
  auto.visitors={
    roadside,
    // Fetch during the cut, but never wait on a network response.
    // A late actor goes through the travelling queue in ready().
    approach(kind){
      if(!kind||actors.has(kind))return
      const slot=request(kind)
      return prepare=>slot.actor?install(kind,prepare):undefined
    },
    // A free look can point a forward-facing rig away from the road.
    // Count a missed greeting only while the visitor was in the shot.
    inView(camera){
      const car=actors.get('other')?.group
      if(!car?.visible)return false
      sight.set(0,.84,0).applyMatrix4(car.matrixWorld).project(camera)
      return Math.abs(sight.x)<=1&&Math.abs(sight.y)<=1&&Math.abs(sight.z)<=1
    },
    update(state){
      const events=state.visits
      // A driver might stay parked after the crossing. The bird can
      // then land without making the grazing flock disappear.
      for(const [kind,actor] of actors){
        if(!actor)continue
        const event=events?.[kind]
        if(event)actor.pose(event,state)
        else if(actor.group.visible)actor.rest?.()
        actor.group.visible=!!event
      }
      roadside.visible=!!(events?.other||events?.flock)
      this.shadow=roadside.visible&&Math.abs((events.other?.s??events.flock?.station)-state.s)<64
    }
  }
  return ready
}
