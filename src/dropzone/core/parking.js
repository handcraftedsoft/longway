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

// Valley tussock blades reach about 1 m. A 0.3 m slab let grass grow
// through the asphalt; the pad has to clear those blades.
export const LOT_LIFT=1.08

export async function createParkingLot(scene){
  const group=new T.Group()
  group.name='dz-core-parking'
  const albedo=await map('textures/dz-core-asphalt.jpg')
  const normal=await map('textures/dz-core-asphalt-n.jpg',false)
  // A raised slab covers the valley grass. A coplanar plane let tussock
  // grow through the asphalt and hid the parking bays.
  const lot=new T.Mesh(
    new T.BoxGeometry(38,LOT_LIFT+.18,26),
    new T.MeshStandardMaterial({
      color:albedo?0x6f6b64:0x5c5852,
      map:albedo,normalMap:normal,roughness:.9,metalness:.02
    })
  )
  lot.position.y=(LOT_LIFT+.18)/2-.18
  lot.receiveShadow=true
  lot.castShadow=true
  lot.name='dz-core-parking-lot'
  const dress=new T.Group()
  dress.name='dz-core-parking-dress'
  dress.add(lot)
  const paint=new T.MeshStandardMaterial({color:0xe8e2d2,roughness:.7,metalness:.02})
  for(const z of [-6.2,6.2]){
    const line=new T.Mesh(new T.PlaneGeometry(12,.14),paint)
    line.rotation.x=-Math.PI/2
    line.position.set(0,LOT_LIFT+.012,z)
    dress.add(line)
  }
  for(const x of [-8.4,8.4]){
    const line=new T.Mesh(new T.PlaneGeometry(.14,16),paint)
    line.rotation.x=-Math.PI/2
    line.position.set(x,LOT_LIFT+.012,0)
    dress.add(line)
  }
  const curbMat=new T.MeshStandardMaterial({color:0xb7b0a2,roughness:.82,metalness:.02})
  for(const [x,z,w,d] of [[0,13.15,38.6,.3],[0,-13.15,38.6,.3],[19.15,0,.3,26.6],[-19.15,0,.3,26.6]]){
    const curb=new T.Mesh(new T.BoxGeometry(w,.1,d),curbMat)
    curb.position.set(x,LOT_LIFT+.02,z)
    curb.name='dz-core-parking-curb'
    dress.add(curb)
  }
  const lotLight=new T.PointLight(0xfff1dc,3.1,32)
  lotLight.position.set(0,7.2,0)
  lotLight.name='dz-core-parking-light'
  dress.add(lotLight)
  group.add(dress)

  const rings={}
  for(const car of ['targa','spyder']){
    const ring=new T.Mesh(
      new T.TorusGeometry(12,.45,10,40),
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
      dress.visible=terrain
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
