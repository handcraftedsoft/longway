import * as T from 'three/webgpu'
import {TIMELINE} from './physics.js'

// CORE owns the cloud deck that hides the globe-to-terrain swap.
export function createCloudDeck(scene){
  const group=new T.Group()
  group.name='dz-core-clouds'
  const material=new T.MeshStandardMaterial({
    color:0xf4f7fb,
    transparent:true,
    opacity:0,
    depthWrite:false,
    roughness:1,
    metalness:0
  })
  const layers=[]
  for(let i=0;i<11;i++){
    const mesh=new T.Mesh(new T.SphereGeometry(1,28,18),material.clone())
    mesh.scale.set(220+i*16,34+i*4,220+i*16)
    mesh.position.set((i%3-1)*36, -48+i*10, (i%2?1:-1)*28)
    group.add(mesh)
    layers.push(mesh)
  }
  const veil=new T.Mesh(
    new T.SphereGeometry(90,28,18),
    new T.MeshBasicMaterial({color:0xe8eef5,transparent:true,opacity:0,side:T.BackSide,depthWrite:false})
  )
  group.add(veil)
  scene.add(group)

  return {
    group,
    update(state,camera){
      let coverage=state.cloud?.coverage||0
      // Hold a thinning deck through the first seconds of canopy so the
      // globe-to-terrain swap does not cut straight to the valley.
      if(state.phase==='canopy'){
        const age=Math.max(0,(state.time||0)-TIMELINE.cloudExit)
        coverage=Math.max(coverage,Math.max(0,1-age/8.2))
      }
      group.visible=coverage>.01||state.phase==='clouds'
      group.position.copy(camera.position)
      const canopy=state.phase==='canopy'
      for(const mesh of layers){
        // Eleven stacked spheres at .48 stayed a white wall after the
        // swap. Keep the deck dense at the cut, then let the valley
        // read through the last cloud.
        mesh.material.opacity=coverage*coverage*(canopy?.2:.34)
        mesh.rotation.y+=.002
      }
      // Thin the veil faster than the deck so the valley reads through
      // the last cloud instead of cutting from white to terrain.
      veil.material.opacity=canopy
        ?Math.min(.38,coverage*coverage*.5)
        :Math.min(.9,coverage*coverage*coverage*1.05)
    },
    dispose(){
      scene.remove(group)
    }
  }
}
