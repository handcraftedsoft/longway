import * as T from 'three/webgpu'

// Planet-scale camera: reversed-Z is already on the shared renderer.
// Positions stay in 64-bit chapter space; the floating origin follows
// the player so GPU matrices stay well-conditioned from orbit to gloves.
export function createPlanetCamera(aspect=16/9){
  const camera=new T.PerspectiveCamera(68,aspect,.08,2.4e7)
  camera.coordinateSystem=T.WebGPUCoordinateSystem
  camera._reversedDepth=true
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
    position.set(0,0,0)
    const yaw=look[0]||0,pitch=look[1]||0
    const cy=Math.cos(yaw),sy=Math.sin(yaw)
    const cp=Math.cos(pitch),sp=Math.sin(pitch)
    target.set(-sy*cp,sp,-cy*cp)
    camera.position.copy(position)
    camera.up.set(0,1,0)
    camera.lookAt(target)
    const altitude=Math.max(2,state.altitudeAGL||state.altitude||2)
    camera.near=altitude>2000?.8:altitude>80?.12:.06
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
