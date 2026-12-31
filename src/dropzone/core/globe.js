import * as T from 'three/webgpu'
import {media} from '../../media.js'
import {DROPZONE_DESTINATIONS,earthRadius} from './destinations.js'

async function texture(path,srgb=true){
  return media(path,async blob=>{
    const bitmap=await createImageBitmap(blob)
    const map=new T.Texture(bitmap)
    map.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
    map.needsUpdate=true
    map.anisotropy=4
    return map
  })
}

export async function createGlobe({scene,destination}){
  const radius=earthRadius()
  const group=new T.Group()
  group.name='dz-core-globe'
  const [day,night,clouds,bump]=await Promise.all([
    texture('textures/dz-core-earth-day.jpg'),
    texture('textures/dz-core-earth-night.jpg'),
    texture('textures/dz-core-earth-clouds.jpg'),
    texture('textures/dz-core-earth-bump.jpg',false)
  ])
  const earth=new T.Mesh(
    new T.SphereGeometry(radius,96,64),
    new T.MeshStandardMaterial({
      map:day,
      bumpMap:bump,
      bumpScale:1800,
      roughness:.86,
      metalness:.02,
      emissiveMap:night,
      emissive:new T.Color(0xffc27a),
      emissiveIntensity:.35
    })
  )
  earth.receiveShadow=true
  const cloudLayer=new T.Mesh(
    new T.SphereGeometry(radius+1800,64,48),
    new T.MeshStandardMaterial({
      map:clouds,
      transparent:true,
      opacity:.42,
      depthWrite:false,
      roughness:1
    })
  )
  group.add(earth,cloudLayer)

  const markers=new T.Group()
  for(const dest of Object.values(DROPZONE_DESTINATIONS)){
    const marker=new T.Mesh(
      new T.SphereGeometry(18000,12,10),
      new T.MeshBasicMaterial({color:dest.id===destination?0x9dffb0:0xf2d48a})
    )
    const lat=dest.lat*Math.PI/180,lon=dest.lon*Math.PI/180
    marker.position.set(
      Math.cos(lat)*Math.sin(lon),
      Math.sin(lat),
      Math.cos(lat)*Math.cos(lon)
    ).multiplyScalar(radius+22000)
    marker.userData.destination=dest.id
    markers.add(marker)
  }
  group.add(markers)

  // Place the sphere so the chosen destination sits under the capsule.
  function align(destId){
    const dest=DROPZONE_DESTINATIONS[destId]||DROPZONE_DESTINATIONS.nz
    const lat=dest.lat*Math.PI/180,lon=dest.lon*Math.PI/180
    const up=new T.Vector3(
      Math.cos(lat)*Math.sin(lon),
      Math.sin(lat),
      Math.cos(lat)*Math.cos(lon)
    )
    group.quaternion.setFromUnitVectors(up,new T.Vector3(0,1,0))
    group.position.set(0,-radius,0)
  }
  align(destination||'nz')
  scene.add(group)

  const screen=new T.Mesh(
    new T.SphereGeometry(.18,32,24),
    new T.MeshStandardMaterial({map:day,emissive:0x113322,emissiveIntensity:.4,roughness:.4})
  )
  screen.name='dz-core-globe-screen'

  function projectDestination(id){
    const dest=DROPZONE_DESTINATIONS[id]
    if(!dest)return new T.Vector3()
    const lat=dest.lat*Math.PI/180,lon=dest.lon*Math.PI/180
    return new T.Vector3(
      Math.cos(lat)*Math.sin(lon),
      Math.sin(lat),
      Math.cos(lat)*Math.cos(lon)
    ).multiplyScalar(.18)
  }

  return {
    group,earth,markers,screen,
    align,
    globeScreen:{mesh:screen,projectDestination},
    setDestination(id){
      align(id)
      for(const marker of markers.children){
        marker.material.color.set(marker.userData.destination===id?0x9dffb0:0xf2d48a)
      }
    },
    dispose(){
      scene.remove(group)
      earth.geometry.dispose()
      cloudLayer.geometry.dispose()
    }
  }
}
