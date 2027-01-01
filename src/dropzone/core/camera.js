import * as T from 'three/webgpu'

// Driving uses the locked 36° lens. The canopy look is steep enough that
// this lens leaves the lot under the player just past the bottom edge.
export const DRIVE_FOV=36
export const CANOPY_FOV=86

export function terrainFov(phase){
  return phase==='driving'?DRIVE_FOV:CANOPY_FOV
}

// True when a downward pitch puts the ground point under the camera
// inside the vertical field of view. Pitch is radians; negative looks down.
export function nadirInFrame(pitch,fov){
  const lookDown=-pitch
  const half=fov*Math.PI/360
  return lookDown+half>Math.PI/2&&lookDown-half<Math.PI/2
}

// The shared renderer uses reversed-Z. Every chapter camera, including
// the driving camera before realtime attaches, has to match that buffer
// or the terrain sky and ground fail the depth test and draw black.
export function configureChapterCamera(camera,renderer){
  camera.coordinateSystem=renderer?.coordinateSystem||T.WebGPUCoordinateSystem
  camera._reversedDepth=true
  camera.updateProjectionMatrix()
  return camera
}

// Planet-scale camera: reversed-Z is already on the shared renderer.
// Positions stay in 64-bit chapter space; the floating origin follows
// the player so GPU matrices stay well-conditioned from orbit to gloves.
export function createPlanetCamera(aspect=16/9){
  const camera=configureChapterCamera(new T.PerspectiveCamera(68,aspect,.08,2.4e7))
  const origin=new T.Vector3()
  const position=new T.Vector3()
  const target=new T.Vector3()

  function setOrigin(next){
    origin.set(next[0],next[1],next[2])
  }

  function toRender(absolute){
    return new T.Vector3(absolute[0]-origin.x,absolute[1]-origin.y,absolute[2]-origin.z)
  }

  function follow(state,look=[0,0]){
    const p=state.playerPosition
    setOrigin(p)
    const cabin=state.phase==='loading'||state.phase==='capsule'||state.phase==='hatch'
    const yaw=look[0]||0,pitch=look[1]||0
    const cy=Math.cos(yaw),sy=Math.sin(yaw)
    const cp=Math.cos(pitch),sp=Math.sin(pitch)
    // Capsule eye sits in the cabin. Hatch steps toward the opening.
    // The cabin yaws with the look, so the eye offset has to yaw too.
    const eye=state.phase==='hatch'?[0,.1,-1.00]:cabin?[0,.1,-.96]:[0,0,0]
    position.set(eye[0]*cy+eye[2]*sy,eye[1],-eye[0]*sy+eye[2]*cy)
    camera.position.copy(position)
    camera.up.set(0,1,0)
    target.set(position.x-sy*cp,position.y+sp,position.z-cy*cp)
    camera.lookAt(target)
    const altitude=Math.max(2,state.altitudeAGL||state.altitude||2)
    // Cabin geometry sits inside a metre of the eye, so the orbital
    // near plane would clip the interior and the globe screen.
    // The cabin lens keeps the Sun and Moon, about 80° apart
    // on the jump date, inside the same hatch frame as the Earth.
    // Capsule keeps the wide lens so the Sun and Moon share the hatch
    // with Earth. Hatch steps to a narrower lens so the gloves and the
    // planet stay readable instead of smearing across a 134° edge.
    camera.fov=state.phase==='hatch'?86:cabin?134:68
    camera.near=cabin?.05:.04
    camera.far=altitude>20000?2.4e7:altitude>2000?8e5:41000
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    return camera
  }

  return {camera,origin,toRender,setOrigin,follow}
}

export function rebaseGroup(group,origin){
  group.position.set(-origin.x,-origin.y,-origin.z)
}
