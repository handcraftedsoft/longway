import {originAt} from '../../route.js'
import {parkingPose} from './destinations.js'

export async function prepareWorldForDropZone({loading,destination,car}){
  const pose=parkingPose(destination)
  if(pose)loading.start=pose.station
  loading.dropzone=true
  if(car==='spyder'&&!loading.coach)loading.coach=await import('../../spyder.js')
  loading.car={id:car==='spyder'?'spyder':'targa',label:car==='spyder'?'Valdora Spyder':'912 Targa'}
  return pose
}

export function placeDriveAtLot(drive,destination,chassis){
  const pose=parkingPose(destination)
  if(!pose)return null
  drive.state.chassis=chassis
  drive.seek(pose.station)
  drive.parkHere({offset:pose.lotOffset,steer:0})
  drive.ignite()
  const v=drive.state
  v.gear=v.shiftFrom=v.shiftTo=0
  v.clutch=0
  v.open=true
  v.parked=true
  v.speed=v.longitudinal=0
  v.color=0
  return pose
}

export async function swapDrivingCar({world,car,loading}){
  if(!world)return world
  if(car==='spyder'){
    loading.coach??=await import('../../spyder.js')
    if(typeof world.adoptVehicle==='function')await world.adoptVehicle('spyder',loading.coach)
  }else if(typeof world.adoptVehicle==='function'){
    await world.adoptVehicle('targa')
  }
  return world
}

export function worldRenderPosition(position,station){
  const origin=originAt(station)
  return [position[0],position[1],origin+position[2]]
}

export function placeParkedCars(world,destination,chosenCar,lift=0){
  if(!world?.scene||!world.assets)return
  const pose=parkingPose(destination)
  if(!pose)return
  const origin=originAt(pose.station)
  for(const car of ['targa','spyder']){
    const name='dz-core-parked-'+car
    const previous=world.scene.getObjectByName(name)
    if(previous)previous.removeFromParent()
    if(car===chosenCar)continue
    const source=car==='spyder'?world.assets.valdora:world.assets.targa
    if(!source)continue
    const clone=source.clone(true)
    clone.name=name
    const spot=pose.cars[car]
    clone.position.set(spot.x,spot.y+(lift||0),origin+spot.z)
    clone.rotation.y=spot.yaw
    clone.traverse(node=>{
      if(node.isMesh){
        node.castShadow=true
        node.receiveShadow=true
      }
    })
    world.scene.add(clone)
  }
}

export function hideDrivingCar(world,hidden){
  if(world?.auto?.car)world.auto.car.visible=!hidden
}
