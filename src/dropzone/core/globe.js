import * as T from 'three/webgpu'
import {media} from '../../media.js'
import {DROPZONE_DESTINATIONS,earthRadius} from './destinations.js'

// 500 m Blue Marble crops shipped for the three landing regions.
// Bounds are the integer crop edges of the August 2004 tiles.
export const EARTH_PATCHES={
  nz:{west:162.09583333333333,east:178.09583333333333,south:-51.73333333333333,north:-35.733333333333334},
  lakes:{west:1.2833333333333334,east:17.28333333333333,south:38.012499999999996,north:54.0125},
  dolomites:{west:4.133333333333333,east:20.133333333333333,south:38.541666666666664,north:54.541666666666664}
}

async function texture(path,srgb=true){
  return media(path,async blob=>{
    const bitmap=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
    const map=new T.Texture(bitmap)
    map.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
    map.generateMipmaps=true
    map.minFilter=T.LinearMipmapLinearFilter
    map.magFilter=T.LinearFilter
    map.anisotropy=8
    map.needsUpdate=true
    return map
  })
}

// Blue Marble puts lon -180 on the left and north at the top. Three's
// SphereGeometry uses the opposite longitude handedness from the
// destination helper, so the textured point has to be computed from the
// mesh UVs or the capsule ends up over the wrong ocean.
export function earthTexturePoint(latDeg,lonDeg,radius=1){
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

export function patchGeometry(bounds,segments=128){
  const positions=[]
  const uvs=[]
  const indices=[]
  const colors=[]
  for(let iy=0;iy<=segments;iy++){
    const v=iy/segments
    const lat=bounds.north+(bounds.south-bounds.north)*v
    const edgeV=Math.min(v,1-v)
    for(let ix=0;ix<=segments;ix++){
      const u=ix/segments
      const lon=bounds.west+(bounds.east-bounds.west)*u
      const point=earthTexturePoint(lat,lon,1.0015)
      positions.push(point.x,point.y,point.z)
      uvs.push(u,1-v)
      const edgeU=Math.min(u,1-u)
      const fade=.55+.45*T.MathUtils.smoothstep(Math.min(edgeU,edgeV),0,.08)
      colors.push(fade,fade,fade)
    }
  }
  const stride=segments+1
  for(let iy=0;iy<segments;iy++){
    for(let ix=0;ix<segments;ix++){
      const a=iy*stride+ix
      const b=a+1
      const c=a+stride
      const d=c+1
      indices.push(a,c,b,b,c,d)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function earthMaterial(map){
  return new T.MeshStandardMaterial({
    map,
    emissive:0xffffff,
    emissiveMap:map,
    emissiveIntensity:.46,
    roughness:.92,
    metalness:0
  })
}

export async function createGlobe({scene,destination,root=scene}){
  const radius=earthRadius()
  const group=new T.Group()
  group.name='dz-core-globe'
  const [day,night,clouds,bump]=await Promise.all([
    texture('textures/dz-core-earth-day.jpg'),
    texture('textures/dz-core-earth-night.jpg'),
    texture('textures/dz-core-earth-clouds.jpg'),
    texture('textures/dz-core-earth-bump.jpg',false)
  ])
  const earthShape=unitSphere(384,192)
  const earth=new T.Mesh(earthShape.geometry,earthMaterial(day))
  earth.name='dz-core-earth'
  earth.frustumCulled=false
  earth.material.bumpMap=bump
  earth.material.bumpScale=.04

  const cloudShape=unitSphere(128,96)
  const cloudLayer=new T.Mesh(
    cloudShape.geometry,
    new T.MeshStandardMaterial({
      color:0xffffff,
      alphaMap:clouds,
      transparent:true,
      opacity:.92,
      depthWrite:false,
      roughness:1,
      metalness:0
    })
  )
  cloudLayer.name='dz-core-earth-clouds'
  cloudLayer.frustumCulled=false

  const limb=new T.Mesh(
    new T.SphereGeometry(1,96,64),
    new T.MeshBasicMaterial({
      color:0x6eb6ff,
      transparent:true,
      opacity:.22,
      side:T.BackSide,
      depthWrite:false,
      blending:T.AdditiveBlending
    })
  )
  limb.name='dz-core-earth-limb'
  limb.frustumCulled=false

  const patch=new T.Mesh(
    patchGeometry(EARTH_PATCHES[destination||'nz']),
    new T.MeshStandardMaterial({
      map:day,
      emissive:0xffffff,
      emissiveMap:day,
      emissiveIntensity:.4,
      roughness:.9,
      metalness:0,
      vertexColors:true,
      transparent:true,
      depthWrite:false
    })
  )
  patch.name='dz-core-earth-patch'
  patch.frustumCulled=false
  root.add(earth,cloudLayer,limb,patch)

  const patchMaps=new Map()
  async function patchMap(id){
    if(patchMaps.has(id))return patchMaps.get(id)
    const map=await texture('textures/dz-core-earth-'+id+'.jpg')
    patchMaps.set(id,map)
    return map
  }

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
  let patchId=destination||'nz'

  function align(destId){
    const dest=DROPZONE_DESTINATIONS[destId]||DROPZONE_DESTINATIONS.nz
    const up=earthTexturePoint(dest.lat,dest.lon)
    group.quaternion.setFromUnitVectors(up,new T.Vector3(0,1,0))
    group.position.set(0,-radius,0)
  }
  align(destination||'nz')
  scene.add(group)

  // Keep the cabin globe small enough to sit beside the hatch without
  // covering Earth or the destination buttons.
  const SCREEN_RADIUS=.095
  // The cabin screen sits close to a 134° lens. Mipmaps on that sphere
  // smeared the day map into a blue blob over the hatch Earth.
  const screenMap=day.clone()
  screenMap.generateMipmaps=false
  screenMap.minFilter=T.LinearFilter
  screenMap.magFilter=T.LinearFilter
  screenMap.anisotropy=8
  screenMap.needsUpdate=true
  const screenCloudMap=clouds.clone()
  screenCloudMap.generateMipmaps=false
  screenCloudMap.minFilter=T.LinearFilter
  screenCloudMap.needsUpdate=true
  // The cabin screen has to read as a lit display. An unlit day map
  // sat in AgX shadow, and a standard material put a hot spot on NZ.
  const screen=new T.Mesh(
    new T.SphereGeometry(SCREEN_RADIUS,96,64),
    new T.MeshBasicMaterial({map:screenMap,color:new T.Color(1.55,1.55,1.55),toneMapped:false})
  )
  screen.name='dz-core-globe-screen'
  const screenClouds=new T.Mesh(
    new T.SphereGeometry(SCREEN_RADIUS*1.012,64,40),
    new T.MeshBasicMaterial({
      color:0xf4f7fb,
      alphaMap:screenCloudMap,
      transparent:true,
      opacity:.42,
      depthWrite:false,
      toneMapped:false
    })
  )
  screenClouds.name='dz-core-globe-screen-clouds'
  screen.add(screenClouds)
  const screenLimb=new T.Mesh(
    new T.SphereGeometry(SCREEN_RADIUS*1.045,48,32),
    new T.MeshBasicMaterial({
      color:0x7ec4ff,
      transparent:true,
      opacity:.18,
      side:T.BackSide,
      depthWrite:false,
      blending:T.AdditiveBlending,
      toneMapped:false
    })
  )
  screenLimb.name='dz-core-globe-screen-limb'
  screen.add(screenLimb)
  const screenMarkers=new T.Group()
  screenMarkers.name='dz-core-globe-screen-markers'
  for(const dest of Object.values(DROPZONE_DESTINATIONS)){
    const marker=new T.Mesh(
      new T.SphereGeometry(.012,10,8),
      new T.MeshBasicMaterial({color:dest.id===(destination||'nz')?0x9dffb0:0xf2d48a,toneMapped:false})
    )
    marker.position.copy(earthTexturePoint(dest.lat,dest.lon,SCREEN_RADIUS+.008))
    marker.scale.setScalar(.7)
    marker.userData.destination=dest.id
    screenMarkers.add(marker)
  }
  screen.add(screenMarkers)

  let screenDest=destination||'nz'
  let screenEye=null
  function faceScreen(id,eye=null){
    const dest=DROPZONE_DESTINATIONS[id]||DROPZONE_DESTINATIONS.nz
    screenDest=dest.id
    if(eye)screenEye=eye.clone()
    if(!screenEye){
      screen.quaternion.copy(screenFacingQuaternion(dest.lat,dest.lon))
      return
    }
    // The cabin screen sits off to the right of the eye, so facing +Z
    // shows Australia. Turn the chosen site toward the camera instead.
    const local=earthTexturePoint(dest.lat,dest.lon).normalize()
    const toEye=screenEye.clone().sub(screen.position).normalize()
    screen.quaternion.setFromUnitVectors(local,toEye)
  }
  faceScreen(destination||'nz')

  function projectDestination(id){
    const dest=DROPZONE_DESTINATIONS[id]
    if(!dest)return new T.Vector3()
    return earthTexturePoint(dest.lat,dest.lon,SCREEN_RADIUS)
  }

  async function setPatch(id){
    const next=EARTH_PATCHES[id]?id:'nz'
    patchId=next
    const map=await patchMap(next)
    if(patchId!==next)return
    patch.geometry.dispose()
    patch.geometry=patchGeometry(EARTH_PATCHES[next])
    patch.material.map=map
    patch.material.emissiveMap=map
    patch.material.needsUpdate=true
  }
  setPatch(destination||'nz').catch(error=>console.warn('Drop Zone Earth patch unavailable',error))

  function update(camera,{altitude=0,nightSide=false}={}){
    group.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    camera.getWorldPosition(cameraPosition)
    up.set(0,1,0)
    earth.quaternion.copy(group.quaternion)
    cloudLayer.quaternion.copy(group.quaternion)
    limb.quaternion.copy(group.quaternion)
    patch.quaternion.copy(group.quaternion)
    const map=nightSide?night:day
    if(earth.material.map!==map){
      earth.material.map=map
      earth.material.emissiveMap=map
      earth.material.needsUpdate=true
    }
    placeImpostor(earth,cameraPosition,up,altitude)
    placeImpostor(patch,cameraPosition,up,altitude,900)
    placeImpostor(cloudLayer,cameraPosition,up,altitude,2200)
    placeImpostor(limb,cameraPosition,up,altitude,18000)
    earth.visible=group.visible
    patch.visible=group.visible&&!nightSide
    cloudLayer.visible=group.visible&&!nightSide
    limb.visible=group.visible
  }

  return {
    group,earth,markers,screen,cloudLayer,patch,
    align,update,
    globeScreen:{mesh:screen,projectDestination,faceScreen},
    faceScreen,
    setDestination(id){
      align(id)
      faceScreen(id)
      setPatch(id).catch(error=>console.warn('Drop Zone Earth patch unavailable',error))
      for(const marker of markers.children){
        marker.material.color.set(marker.userData.destination===id?0x9dffb0:0xf2d48a)
      }
      for(const marker of screenMarkers.children){
        marker.material.color.set(marker.userData.destination===id?0x9dffb0:0xf2d48a)
      }
    },
    dispose(){
      scene.remove(group)
      root.remove(earth,cloudLayer,limb,patch)
      earth.geometry.dispose()
      cloudLayer.geometry.dispose()
      limb.geometry.dispose()
      patch.geometry.dispose()
    }
  }
}
