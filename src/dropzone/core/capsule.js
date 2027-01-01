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
    // Rotate before centering. A later yaw swings the already-centered
    // cabin off the eye and leaves the camera outside the hull.
    interior.rotation.y=Math.PI
    interior.scale.setScalar(scale)
    interior.updateMatrixWorld(true)
    const placed=new T.Box3().setFromObject(interior)
    interior.position.sub(placed.getCenter(new T.Vector3()))
    interior.traverse(node=>{
      if(!node.isMesh)return
      node.frustumCulled=false
      const mats=Array.isArray(node.material)?node.material:[node.material]
      for(const mat of mats){
        if(!mat)continue
        mat.side=T.DoubleSide
        mat.roughness=Math.max(mat.roughness??.7,.92)
        mat.metalness=Math.min(mat.metalness??0,.08)
        if(mat.emissive){
          mat.emissive=new T.Color(0x14110e)
          mat.emissiveIntensity=.05
        }
        if(mat.color)mat.color.multiplyScalar(node.name.includes('hull')?.52:.86)
      }
    })
    interior.updateMatrixWorld(true)
    interior.traverse(node=>{
      if(!node.isMesh)return
      const box=new T.Box3().setFromObject(node)
      const centre=box.getCenter(new T.Vector3())
      // The Smithsonian hatch lip clips to a white hoop. Darken only
      // the meshes that sit on that opening.
      if(centre.z<-.85&&Math.hypot(centre.x,centre.y-.16)<.85){
        const mats=Array.isArray(node.material)?node.material:[node.material]
        for(const mat of mats){
          if(mat?.color)mat.color.multiplyScalar(.42)
        }
      }
    })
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

  // A darker collar covers the Smithsonian hatch lip, which otherwise
  // clips to a white hoop against the orbital sky.
  const collar=new T.Mesh(
    new T.TorusGeometry(.505,.028,14,48),
    new T.MeshStandardMaterial({color:0x1f1e1c,roughness:.82,metalness:.08})
  )
  collar.name='dz-core-hatch-collar'
  collar.position.set(0,.17,-1.33)
  const lip=new T.Mesh(
    new T.TorusGeometry(.49,.014,10,40),
    new T.MeshStandardMaterial({color:0x3a3834,roughness:.62,metalness:.18})
  )
  lip.name='dz-core-hatch-lip'
  lip.position.set(0,.18,-1.36)
  group.add(collar,lip)

  const step=new T.Mesh(
    new T.BoxGeometry(.7,.06,.28),
    new T.MeshStandardMaterial({color:0x6f6a64,metalness:.4,roughness:.5})
  )
  step.position.set(0,-.72,-1.55)
  group.add(step)

  if(globeScreen){
    // Sit the destination globe on the left cabin console so it stays
    // clear of the hatch Earth and the destination buttons.
    globeScreen.position.set(-.22,.02,-1.32)
    const bezel=new T.Mesh(
      new T.TorusGeometry(.104,.008,12,48),
      new T.MeshStandardMaterial({color:0x1a1c1e,roughness:.5,metalness:.28})
    )
    bezel.name='dz-core-globe-bezel'
    bezel.position.copy(globeScreen.position)
    const housing=new T.Mesh(
      new T.CylinderGeometry(.07,.09,.05,24),
      new T.MeshStandardMaterial({color:0x1c1e20,roughness:.7,metalness:.12})
    )
    housing.name='dz-core-globe-housing'
    housing.position.set(-.22,-.08,-1.28)
    const globeLamp=new T.PointLight(0xf4f7ff,1.2,1.4)
    globeLamp.position.set(-.14,.08,-1.10)
    group.add(globeLamp,bezel,housing)
    group.add(globeScreen)
  }

  // A lit inner liner keeps the player inside the cabin even where the
  // Smithsonian scan is thin or open toward the hatch.
  const liner=new T.Mesh(
    new T.SphereGeometry(1.62,28,18,0,Math.PI*2,0,Math.PI*.62),
    new T.MeshStandardMaterial({color:0x8d8680,roughness:.72,metalness:.12,side:T.BackSide})
  )
  liner.name='dz-core-cabin-liner'
  // Open the shell toward the hatch on -Z so Earth stays visible.
  liner.rotation.x=Math.PI*.72
  liner.scale.set(1,.92,1.05)
  group.add(liner)

  const hemi=new T.HemisphereLight(0xf2f6fb,0x6a5a48,1.85)
  const light=new T.PointLight(0xffe6c2,2.05,8)
  light.position.set(0,.72,.18)
  const fill=new T.PointLight(0xc5dcff,1.55,6)
  fill.position.set(-.45,.22,.42)
  const hatchLight=new T.PointLight(0xfff4e4,.18,4)
  hatchLight.position.set(0,.05,-.55)
  group.add(hemi,light,fill,hatchLight)
  scene.add(group)

  return {
    group,hatch,screen:globeScreen,
    setHatch(progress){
      hatch.rotation.y=progress*1.7
      hatch.position.x=progress*.95
      hatch.visible=progress<.18
      step.visible=progress<.18
      // The Smithsonian hull already frames the hatch. The fallback
      // liner stays only when that scan is missing.
      liner.visible=!interior
    },
    setFacing(yaw){
      group.rotation.y=yaw||0
    },
    setPosition(position){
      group.position.set(position[0]||0,position[1]||0,position[2]||0)
    },
    setVisible(visible){
      group.visible=visible
    },
    setScreenVisible(visible){
      if(globeScreen)globeScreen.visible=!!visible
      const bezel=group.getObjectByName('dz-core-globe-bezel')
      const housing=group.getObjectByName('dz-core-globe-housing')
      if(bezel)bezel.visible=!!visible
      if(housing)housing.visible=!!visible
    },
    setExterior(visible){
      if(group.userData.exterior)group.userData.exterior.visible=!!visible
    },
    dispose(){
      scene.remove(group)
    }
  }
}
