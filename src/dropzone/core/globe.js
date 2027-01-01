import * as T from 'three/webgpu'
import {media} from '../../media.js'
import {DROPZONE_DESTINATIONS,earthRadius} from './destinations.js'

async function texture(path,srgb=true){
  return media(path,async blob=>{
    const bitmap=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
    const map=new T.Texture(bitmap)
    map.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
    map.generateMipmaps=false
    map.minFilter=T.LinearFilter
    map.magFilter=T.LinearFilter
    map.needsUpdate=true
    map.anisotropy=4
    return map
  })
}

// Blue Marble puts lon -180 on the left and north at the top. Three's
// SphereGeometry uses the opposite longitude handedness from the
// destination helper, so the textured point has to be computed from the
// mesh UVs or the capsule ends up over the wrong ocean.
export function earthTexturePoint(latDeg,lonDeg,radius=1){
  const lat=latDeg*Math.PI/180
  const u=(lonDeg+180)/360
  const phi=u*Math.PI*2
  const theta=(90-latDeg)*Math.PI/180
  const ring=Math.sin(theta)*radius
  return new T.Vector3(
    -ring*Math.cos(phi),
    Math.cos(theta)*radius,
    ring*Math.sin(phi)
  )
}

// The cabin screen sits in front of the camera on -Z, so the chosen
// destination has to face +Z to be readable on the globe.
export function screenFacingQuaternion(latDeg,lonDeg){
  const local=earthTexturePoint(latDeg,lonDeg).normalize()
  return new T.Quaternion().setFromUnitVectors(local,new T.Vector3(0,0,1))
}

// WebGPU texture sampling goes black when vertices sit at planet-scale
// coordinates. Keep a unit sphere and rewrite positions relative to the camera.
export function cameraRelativeSpherePositions(unit,radius,center,camera,quaternion,target){
  const vertex=new T.Vector3()
  const rotation=quaternion||new T.Quaternion()
  for(let i=0,n=unit.length/3;i<n;i++){
    vertex.set(unit[i*3],unit[i*3+1],unit[i*3+2]).applyQuaternion(rotation).multiplyScalar(radius)
    target[i*3]=vertex.x+center.x-camera.x
    target[i*3+1]=vertex.y+center.y-camera.y
    target[i*3+2]=vertex.z+center.z-camera.z
  }
  return target
}

function unitSphere(width,height){
  const geometry=new T.SphereGeometry(1,width,height)
  return {
    geometry,
    unit:Float32Array.from(geometry.attributes.position.array)
  }
}

// A true 6371 km mesh is visible, but WebGPU samples its texture as black.
// A smaller sphere at the matching angular size keeps the same horizon.
export function planetImpostor(altitude,visualRadius=8000,radius=earthRadius()){
  const height=Math.max(2,altitude||0)
  return {
    scale:visualRadius,
    distance:visualRadius*(radius+height)/radius
  }
}

function placeImpostor(mesh,cameraPosition,up,altitude,extraRadius=0){
  const pose=planetImpostor(altitude,8000*(1+extraRadius/earthRadius()))
  mesh.position.copy(cameraPosition).addScaledVector(up,-pose.distance)
  mesh.scale.setScalar(pose.scale)
  mesh.updateMatrixWorld()
}

export async function createGlobe({scene,destination,root=scene}){
  const radius=earthRadius()
  const group=new T.Group()
  group.name='dz-core-globe'
  const [dayBitmap,nightBitmap,clouds,bump]=await Promise.all([
    texture('textures/dz-core-earth-day.jpg'),
    texture('textures/dz-core-earth-night.jpg'),
    texture('textures/dz-core-earth-clouds.jpg'),
    texture('textures/dz-core-earth-bump.jpg',false)
  ])
  const day=dayBitmap
  const night=nightBitmap
  // The impostor surface sits only tens of metres under the camera, so a
  // coarse sphere stretches each triangle across the fall view.
  const earthShape=unitSphere(384,192)
  // The cabin globe screen shows this same day map with a lit material.
  // An unlit basic material on the impostor sampled black in WebGPU.
  const earth=new T.Mesh(
    earthShape.geometry,
    new T.MeshStandardMaterial({
      map:day,
      emissive:0xffffff,
      emissiveMap:day,
      emissiveIntensity:1.05,
      roughness:1,
      metalness:0
    })
  )
  earth.name='dz-core-earth'
  earth.frustumCulled=false
  const cloudShape=unitSphere(64,48)
  const cloudLayer=new T.Mesh(
    cloudShape.geometry,
    new T.MeshStandardMaterial({
      map:clouds,
      transparent:true,
      opacity:.28,
      depthWrite:false,
      roughness:1
    })
  )
  cloudLayer.name='dz-core-earth-clouds'
  cloudLayer.frustumCulled=false
  root.add(earth,cloudLayer)

  const markers=new T.Group()
  for(const dest of Object.values(DROPZONE_DESTINATIONS)){
    const marker=new T.Mesh(
      new T.SphereGeometry(18000,12,10),
      new T.MeshBasicMaterial({color:dest.id===destination?0x9dffb0:0xf2d48a})
    )
    marker.position.copy(earthTexturePoint(dest.lat,dest.lon,radius+22000))
    marker.userData.destination=dest.id
    markers.add(marker)
  }
  group.add(markers)

  const up=new T.Vector3()
  const cameraPosition=new T.Vector3()

  // Place the sphere so the chosen destination sits under the capsule.
  function align(destId){
    const dest=DROPZONE_DESTINATIONS[destId]||DROPZONE_DESTINATIONS.nz
    const up=earthTexturePoint(dest.lat,dest.lon)
    group.quaternion.setFromUnitVectors(up,new T.Vector3(0,1,0))
    group.position.set(0,-radius,0)
  }
  align(destination||'nz')
  scene.add(group)

  const screen=new T.Mesh(
    new T.SphereGeometry(.22,32,24),
    new T.MeshStandardMaterial({map:dayBitmap,emissive:0x1a4a32,emissiveIntensity:.9,roughness:.35})
  )
  screen.name='dz-core-globe-screen'
  const screenMarkers=new T.Group()
  screenMarkers.name='dz-core-globe-screen-markers'
  for(const dest of Object.values(DROPZONE_DESTINATIONS)){
    const marker=new T.Mesh(
      new T.SphereGeometry(.014,10,8),
      new T.MeshBasicMaterial({color:dest.id===(destination||'nz')?0x9dffb0:0xf2d48a})
    )
    marker.position.copy(earthTexturePoint(dest.lat,dest.lon,.236))
    marker.userData.destination=dest.id
    screenMarkers.add(marker)
  }
  screen.add(screenMarkers)

  function faceScreen(id){
    const dest=DROPZONE_DESTINATIONS[id]||DROPZONE_DESTINATIONS.nz
    screen.quaternion.copy(screenFacingQuaternion(dest.lat,dest.lon))
  }
  faceScreen(destination||'nz')

  function projectDestination(id){
    const dest=DROPZONE_DESTINATIONS[id]
    if(!dest)return new T.Vector3()
    return earthTexturePoint(dest.lat,dest.lon,.22)
  }

  function update(camera,{altitude=0,nightSide=false}={}){
    group.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    camera.getWorldPosition(cameraPosition)
    // Chapter space keeps the destination under the capsule, so local up is +Y.
    up.set(0,1,0)
    earth.quaternion.copy(group.quaternion)
    cloudLayer.quaternion.copy(group.quaternion)
    const map=nightSide?night:day
    if(earth.material.map!==map){
      earth.material.map=map
      earth.material.emissiveMap=map
      earth.material.needsUpdate=true
    }
    placeImpostor(earth,cameraPosition,up,altitude)
    placeImpostor(cloudLayer,cameraPosition,up,altitude,1800)
    earth.visible=group.visible
    cloudLayer.visible=false
  }

  return {
    group,earth,markers,screen,cloudLayer,
    align,update,
    globeScreen:{mesh:screen,projectDestination},
    setDestination(id){
      align(id)
      faceScreen(id)
      for(const marker of markers.children){
        marker.material.color.set(marker.userData.destination===id?0x9dffb0:0xf2d48a)
      }
      for(const marker of screenMarkers.children){
        marker.material.color.set(marker.userData.destination===id?0x9dffb0:0xf2d48a)
      }
    },
    dispose(){
      scene.remove(group)
      root.remove(earth,cloudLayer)
      earth.geometry.dispose()
      cloudLayer.geometry.dispose()
    }
  }
}
