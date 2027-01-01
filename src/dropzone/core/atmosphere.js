import * as T from 'three/webgpu'
import {context} from 'three/tsl'
import {Geodetic,Ellipsoid} from '@takram/three-geospatial'
import {media} from '../../media.js'
import {destinationById} from './destinations.js'

const DEG=Math.PI/180

function createSkyBodies(scene){
  const sun=new T.Mesh(
    new T.SphereGeometry(1,20,14),
    new T.MeshBasicMaterial({color:0xfff4d2})
  )
  const moon=new T.Mesh(
    new T.SphereGeometry(1,32,24),
    new T.MeshBasicMaterial({color:0xd5d8de})
  )
  media('textures/dz-core-moon.jpg',async blob=>{
    const bitmap=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
    const map=new T.Texture(bitmap)
    map.colorSpace=T.SRGBColorSpace
    map.needsUpdate=true
    moon.material.map=map
    moon.material.color.set(0xf2f0ea)
    moon.material.needsUpdate=true
  }).catch(()=>{})
  sun.name='dz-core-sun'
  moon.name='dz-core-moon'
  sun.frustumCulled=false
  moon.frustumCulled=false
  scene.add(sun,moon)
  return {sun,moon}
}

function placeSkyBodies(bodies,state){
  if(!bodies)return
  const dist=9e5
  const sunDir=state.sunDirection||[0,1,0]
  const moonDir=state.moonDirection||[0,-1,0]
  bodies.sun.position.set(sunDir[0],sunDir[1],sunDir[2]).multiplyScalar(dist)
  bodies.moon.position.set(moonDir[0],moonDir[1],moonDir[2]).multiplyScalar(dist)
  // Real disks are only half a degree. Keep them a little larger so
  // the wide hatch lens still shows a readable Sun and Moon.
  bodies.sun.scale.setScalar(dist*0.036)
  bodies.moon.scale.setScalar(dist*0.032)
  bodies.sun.visible=sunDir[1]>-0.12
  bodies.moon.visible=moonDir[1]>-0.12
}

function disposeSkyBodies(scene,bodies){
  if(!bodies)return
  scene.remove(bodies.sun,bodies.moon)
  bodies.sun.geometry.dispose()
  bodies.moon.geometry.dispose()
  bodies.sun.material.dispose()
  bodies.moon.material.dispose()
}

function fallbackSky(scene){
  const sky=new T.Mesh(
    new T.SphereGeometry(1.8e7,32,24),
    new T.MeshBasicMaterial({color:0x02040a,side:T.BackSide,depthWrite:false})
  )
  sky.name='dz-core-fallback-sky'
  scene.add(sky)
  const sun=new T.DirectionalLight(0xfff4e0,3.2)
  sun.position.set(0.4,1,0.2)
  scene.add(sun)
  const moon=new T.Mesh(
    new T.SphereGeometry(1.6e5,24,16),
    new T.MeshStandardMaterial({color:0xcfd3d8,roughness:1})
  )
  scene.add(moon)
  const bodies=createSkyBodies(scene)
  return {
    mode:'fallback',
    sky,sun,moon,
    update(state){
      const alt=state.altitude||0
      const t=T.MathUtils.clamp((12000-alt)/12000,0,1)
      sky.material.color.setRGB(.01+.18*t,.015+.32*t,.04+.55*t)
      sun.position.set(...state.sunDirection).multiplyScalar(1000)
      moon.position.set(...state.moonDirection).multiplyScalar(3.8e6)
      placeSkyBodies(bodies,state)
    },
    dispose(){
      scene.remove(sky,sun,moon)
      disposeSkyBodies(scene,bodies)
    }
  }
}

function setWorldToECEF(atmosphereContext,lat,lon,altitude){
  const ecef=new T.Vector3()
  new Geodetic(lon*DEG,lat*DEG,altitude).toECEF(ecef)
  const east=new T.Vector3(),north=new T.Vector3(),up=new T.Vector3()
  Ellipsoid.WGS84.getEastNorthUpVectors(ecef,east,north,up)
  // Chapter space is X east, Y up, Z north, with the camera near the origin.
  atmosphereContext.matrixWorldToECEF.value.makeBasis(east,up,north).setPosition(ecef)
}

export async function createAtmosphere({renderer,scene,camera}){
  const previousContext=renderer.contextNode
  try{
    const atmosphere=await import('@takram/three-atmosphere/webgpu')
    const astronomy=await import('@takram/three-atmosphere')
    const atmosphereContext=new atmosphere.AtmosphereContext()
    atmosphereContext.camera=camera
    atmosphereContext.showGround=false
    renderer.contextNode=context({
      ...renderer.contextNode?.value,
      getAtmosphere:()=>atmosphereContext
    })
    const sky=atmosphere.skyBackground()
    try{
      sky.starsNode.data=await media('textures/dz-core-stars.bin',blob=>blob.arrayBuffer())
    }catch(error){
      console.warn('Local star catalogue unavailable',error)
      sky.showStars=false
    }
    scene.backgroundNode=sky
    const sun=new T.DirectionalLight(0xffffff,2.4)
    scene.add(sun)
    const bodies=createSkyBodies(scene)
    return {
      mode:'takram',
      atmosphereContext,
      previousContext,
      update(state){
        const dest=destinationById(state.destination)||destinationById('nz')
        const date=state.dateTime?new Date(state.dateTime):new Date()
        astronomy.getSunDirectionECEF(date,atmosphereContext.sunDirectionECEF.value)
        astronomy.getMoonDirectionECEF(date,atmosphereContext.moonDirectionECEF.value)
        astronomy.getECIToECEFRotationMatrix(date,atmosphereContext.matrixECIToECEF.value)
        setWorldToECEF(atmosphereContext,dest.lat,dest.lon,Math.max(2,state.altitude||0))
        atmosphereContext.camera=camera
        sun.position.set(...state.sunDirection).multiplyScalar(1000)
        placeSkyBodies(bodies,state)
      },
      dispose(){
        scene.backgroundNode=null
        renderer.contextNode=previousContext
        atmosphereContext.dispose()
        scene.remove(sun)
        disposeSkyBodies(scene,bodies)
      }
    }
  }catch(error){
    console.warn('Takram atmosphere unavailable, using fallback sky',error)
    renderer.contextNode=previousContext
    return fallbackSky(scene)
  }
}

export function restoreAtmosphere(renderer,previous){
  if(previous!==undefined)renderer.contextNode=previous
}
