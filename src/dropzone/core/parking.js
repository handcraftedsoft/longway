import * as T from 'three/webgpu'
import {media} from '../../media.js'
import {parkingPose} from './destinations.js'

async function map(path,srgb=true){
  try{
    return await media(path,async blob=>{
      const bitmap=await createImageBitmap(blob)
      const texture=new T.Texture(bitmap)
      texture.wrapS=texture.wrapT=T.RepeatWrapping
      texture.repeat.set(8,8)
      texture.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
      texture.needsUpdate=true
      return texture
    })
  }catch{
    return null
  }
}

export async function createParkingLot(scene){
  const group=new T.Group()
  group.name='dz-core-parking'
  const albedo=await map('textures/dz-core-asphalt.jpg')
  const normal=await map('textures/dz-core-asphalt-n.jpg',false)
  const lot=new T.Mesh(
    new T.PlaneGeometry(28,18),
    new T.MeshStandardMaterial({
      color:albedo?0xffffff:0x3a3a38,
      map:albedo,normalMap:normal,roughness:.92,metalness:.02
    })
  )
  lot.rotation.x=-Math.PI/2
  lot.receiveShadow=true
  lot.name='dz-core-parking-lot'
  group.add(lot)

  const rings={}
  for(const car of ['targa','spyder']){
    const ring=new T.Mesh(
      new T.TorusGeometry(2.4,.08,10,36),
      new T.MeshBasicMaterial({color:car==='targa'?0xe8d7a2:0xc9d7ea})
    )
    ring.rotation.x=Math.PI/2
    ring.position.y=18
    group.add(ring)
    rings[car]=ring
  }
  const freefall=new T.Mesh(
    new T.TorusGeometry(18,.35,10,48),
    new T.MeshBasicMaterial({color:0x9dffb0,transparent:true,opacity:.55})
  )
  freefall.rotation.x=Math.PI/2
  group.add(freefall)
  group.visible=false
  scene.add(group)

  return {
    group,rings,freefall,
    place(destination,toRender,terrain=false){
      if(!terrain){
        group.position.copy(toRender([0,0,0]))
        group.rotation.y=0
        rings.targa.position.set(-3.4,18,0)
        rings.spyder.position.set(3.4,18,0)
        freefall.position.set(0,8,0)
        return
      }
      const pose=parkingPose(destination)
      if(!pose)return
      const origin=toRender([pose.lot.x,pose.lot.y,pose.lot.z])
      group.position.copy(origin)
      group.rotation.y=0
      const targa=toRender([pose.cars.targa.x,pose.cars.targa.y+18,pose.cars.targa.z])
      const spyder=toRender([pose.cars.spyder.x,pose.cars.spyder.y+18,pose.cars.spyder.z])
      rings.targa.position.copy(targa).sub(origin)
      rings.spyder.position.copy(spyder).sub(origin)
      freefall.position.set(0,8,0)
    },
    update(state,toRender){
      const terrain=state.sceneMode==='terrain'
      group.visible=!!state.destination&&state.phase!=='loading'&&state.phase!=='capsule'&&state.phase!=='driving'
      lot.visible=terrain
      if(state.destination)this.place(state.destination,toRender,terrain)
      const showCars=terrain&&(state.phase==='canopy'||state.phase==='clouds'||state.phase==='cutaway'||state.phase==='handoff')
      rings.targa.visible=rings.spyder.visible=showCars
      freefall.visible=!terrain&&(state.phase==='freefall'||state.phase==='hatch')
      if(state.targetCar){
        rings.targa.material.color.set(state.targetCar==='targa'?0xfff1b0:0xe8d7a2)
        rings.spyder.material.color.set(state.targetCar==='spyder'?0xfff1b0:0xc9d7ea)
      }
    },
    dispose(){scene.remove(group)}
  }
}
