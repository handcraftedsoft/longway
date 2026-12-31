import * as T from 'three/webgpu'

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
  for(let i=0;i<7;i++){
    const mesh=new T.Mesh(new T.SphereGeometry(1,24,16),material.clone())
    mesh.scale.set(180+i*18,28+i*3,180+i*18)
    mesh.position.set((i%3-1)*40, -40+i*12, (i%2?1:-1)*30)
    group.add(mesh)
    layers.push(mesh)
  }
  const veil=new T.Mesh(
    new T.SphereGeometry(80,24,16),
    new T.MeshBasicMaterial({color:0xe8eef5,transparent:true,opacity:0,side:T.BackSide,depthWrite:false})
  )
  group.add(veil)
  scene.add(group)

  return {
    group,
    update(state,camera){
      const coverage=state.cloud?.coverage||0
      group.visible=coverage>.01||state.phase==='clouds'
      group.position.copy(camera.position)
      for(const mesh of layers){
        mesh.material.opacity=coverage*.55
        mesh.rotation.y+=.002
      }
      veil.material.opacity=Math.min(1,coverage*1.15)
    },
    dispose(){
      scene.remove(group)
    }
  }
}
