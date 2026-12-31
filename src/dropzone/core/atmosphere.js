import * as T from 'three/webgpu'
import {context} from 'three/tsl'
import {media} from '../../media.js'
import {destinationById,earthRadius} from './destinations.js'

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
  return {
    mode:'fallback',
    sky,sun,moon,
    update(state){
      const alt=state.altitude||0
      const t=T.MathUtils.clamp((12000-alt)/12000,0,1)
      sky.material.color.setRGB(.01+.18*t,.015+.32*t,.04+.55*t)
      sun.position.set(...state.sunDirection).multiplyScalar(1000)
      moon.position.set(...state.moonDirection).multiplyScalar(3.8e6)
    },
    dispose(){
      scene.remove(sky,sun,moon)
    }
  }
}

export async function createAtmosphere({renderer,scene,camera}){
  const previousContext=renderer.contextNode
  try{
    const atmosphere=await import('@takram/three-atmosphere/webgpu')
    const astronomy=await import('@takram/three-atmosphere')
    const atmosphereContext=new atmosphere.AtmosphereContext()
    atmosphereContext.camera=camera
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
        const lat=dest.lat*Math.PI/180,lon=dest.lon*Math.PI/180
        const radius=earthRadius()+Math.max(2,state.altitude||0)
        atmosphereContext.cameraPositionECEF.value.set(
          Math.cos(lat)*Math.cos(lon)*radius,
          Math.cos(lat)*Math.sin(lon)*radius,
          Math.sin(lat)*radius
        )
        atmosphereContext.camera=camera
        sun.position.set(...state.sunDirection).multiplyScalar(1000)
      },
      dispose(){
        scene.backgroundNode=null
        renderer.contextNode=previousContext
        atmosphereContext.dispose()
        scene.remove(sun)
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
