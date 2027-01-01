import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {media} from '../../media.js'

async function loadGlb(path){
  const loader=new GLTFLoader()
  return media(path,blob=>new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(blob)
    loader.load(url,gltf=>{
      URL.revokeObjectURL(url)
      resolve(gltf)
    },undefined,error=>{
      URL.revokeObjectURL(url)
      reject(error)
    })
  }))
}

function stripMarks(root){
  root.traverse(node=>{
    const name=(node.name||'').toLowerCase()
    if(/nasa|apollo|flag|insignia|logo|meatball|graffiti/.test(name))node.visible=false
  })
}

function fallbackCabin(){
  const group=new T.Group()
  const hull=new T.Mesh(
    new T.SphereGeometry(1.9,32,24,0,Math.PI*2,0,Math.PI*.72),
    new T.MeshStandardMaterial({color:0xb9b3a6,metalness:.35,roughness:.48,side:T.BackSide})
  )
  hull.rotation.x=Math.PI
  const floor=new T.Mesh(
    new T.CircleGeometry(1.55,32),
    new T.MeshStandardMaterial({color:0x4d4a45,roughness:.8})
  )
  floor.rotation.x=-Math.PI/2
  floor.position.y=-.85
  group.add(hull,floor)
  return group
}

export async function createCapsule({scene,globeScreen}){
  const group=new T.Group()
  group.name='dz-core-capsule'
  let interior=null
  try{
    const gltf=await loadGlb('models/dz-core-capsule-interior.glb')
    interior=gltf.scene
    stripMarks(interior)
    const box=new T.Box3().setFromObject(interior)
    const size=box.getSize(new T.Vector3())
    const scale=3.4/Math.max(size.x,size.y,size.z,1e-3)
    interior.scale.setScalar(scale)
    const centre=box.getCenter(new T.Vector3()).multiplyScalar(scale)
    interior.position.sub(centre)
    // The Smithsonian scan hatch opens toward +Z; face it toward the camera.
    interior.rotation.y=Math.PI
    group.add(interior)
  }catch{
    group.add(fallbackCabin())
  }

  try{
    const exterior=await loadGlb('models/dz-core-capsule-exterior.glb')
    const hull=exterior.scene
    stripMarks(hull)
    const box=new T.Box3().setFromObject(hull)
    const size=box.getSize(new T.Vector3())
    const scale=3.9/Math.max(size.x,size.y,size.z,1e-3)
    hull.scale.setScalar(scale)
    hull.position.sub(box.getCenter(new T.Vector3()).multiplyScalar(scale))
    hull.rotation.y=Math.PI
    hull.name='dz-core-capsule-exterior'
    hull.visible=false
    group.add(hull)
    group.userData.exterior=hull
  }catch{
    // Interior cabin remains the playable fallback.
  }

  const hatch=new T.Group()
  hatch.name='dz-core-hatch'
  const door=new T.Mesh(
    new T.CylinderGeometry(.48,.48,.08,28),
    new T.MeshStandardMaterial({color:0x8d8680,metalness:.55,roughness:.38})
  )
  door.rotation.z=Math.PI/2
  hatch.add(door)
  hatch.position.set(0,.15,-1.35)
  group.add(hatch)

  const step=new T.Mesh(
    new T.BoxGeometry(.7,.06,.28),
    new T.MeshStandardMaterial({color:0x6f6a64,metalness:.4,roughness:.5})
  )
  step.position.set(0,-.72,-1.55)
  group.add(step)

  if(globeScreen){
    globeScreen.position.set(0,.04,-.7)
    group.add(globeScreen)
  }

  const hemi=new T.HemisphereLight(0xe7eef8,0x4a4036,.55)
  const light=new T.PointLight(0xffe6c2,2.8,8)
  light.position.set(0,.72,.18)
  const fill=new T.PointLight(0xc5dcff,1.2,6)
  fill.position.set(-.45,.22,.42)
  group.add(hemi,light,fill)
  scene.add(group)

  return {
    group,hatch,screen:globeScreen,
    setHatch(progress){
      hatch.rotation.y=progress*1.7
      hatch.position.x=progress*.95
      hatch.visible=progress<.18
      step.visible=progress<.18
    },
    setPosition(position){
      group.position.set(position[0]||0,position[1]||0,position[2]||0)
    },
    setVisible(visible){
      group.visible=visible
    },
    setExterior(visible){
      if(group.userData.exterior)group.userData.exterior.visible=!!visible
    },
    dispose(){
      scene.remove(group)
    }
  }
}
