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
    if(/nasa|flag|insignia|logo|meatball|patch|vitruvian/.test(name))node.visible=false
    if(!node.isMesh)return
    const mats=Array.isArray(node.material)?node.material:[node.material]
    for(const mat of mats){
      if(!mat)continue
      const label=((mat.name||'')+' '+(mat.map?.name||'')).toLowerCase()
      if(/flag|patch|nasa|logo|meatball/.test(label)){
        mat.map=null
        mat.color=new T.Color(0xe8e6e1)
        mat.needsUpdate=true
      }
    }
  })
}

function fit(root,size){
  const box=new T.Box3().setFromObject(root)
  const extent=box.getSize(new T.Vector3())
  const scale=size/Math.max(extent.x,extent.y,extent.z,1e-3)
  root.scale.setScalar(scale)
  const centre=box.getCenter(new T.Vector3()).multiplyScalar(scale)
  root.position.sub(centre)
  root.traverse(node=>{
    if(!node.isMesh)return
    node.frustumCulled=false
    node.castShadow=false
    const mats=Array.isArray(node.material)?node.material:[node.material]
    for(const mat of mats){
      if(!mat)continue
      mat.side=T.DoubleSide
      mat.roughness=Math.min(1,(mat.roughness??.55)+.08)
      mat.metalness=Math.min(mat.metalness??0,.08)
      if(mat.color)mat.color.multiplyScalar(1.08)
    }
  })
  return root
}

function cloth(color,roughness=.7){
  return new T.MeshStandardMaterial({color,roughness,metalness:.02})
}

function suitCloth(color,roughness=.78){
  return new T.MeshStandardMaterial({color,roughness,metalness:.04})
}

function bone(radius,length,material){
  const mesh=new T.Mesh(new T.CapsuleGeometry(radius,length,5,10),material)
  mesh.rotation.x=Math.PI/2
  mesh.frustumCulled=false
  return mesh
}

// First-person pressure glove with a readable palm, four fingers and a
// thumb. The NASA scan is only 842 triangles and collapsed to white
// blobs in the hatch lens, so the shaped glove carries the silhouette.
function pressureGlove(side){
  const group=new T.Group()
  const shell=cloth(0x8d867a,.78)
  const palmMat=cloth(0x6d665c,.84)
  const seam=cloth(0x4a453e,.72)
  const palm=new T.Mesh(new T.SphereGeometry(.05,18,14),shell)
  palm.scale.set(1.08,.58,1.28)
  palm.position.set(0,0,-.01)
  const heel=new T.Mesh(new T.SphereGeometry(.034,14,10),palmMat)
  heel.scale.set(1.15,.55,.9)
  heel.position.set(0,-.012,.028)
  group.add(palm,heel)

  const lengths=[.052,.062,.058,.046]
  for(let i=0;i<4;i++){
    const finger=new T.Group()
    finger.position.set((i-1.5)*.023,.006,-.058)
    const segs=[lengths[i]*.4,lengths[i]*.34,lengths[i]*.26]
    let z=0
    for(let s=0;s<3;s++){
      const joint=bone(.0102-s*.0009,segs[s],shell)
      joint.position.z=z-segs[s]*.5
      finger.add(joint)
      z-=segs[s]
      if(s<2){
        const knuckle=new T.Mesh(new T.SphereGeometry(.0104-s*.0008,10,8),seam)
        knuckle.position.z=z
        finger.add(knuckle)
      }
    }
    finger.rotation.x=.22+i*.015
    finger.rotation.y=(i-1.5)*-.07
    finger.rotation.z=side*(i-1.5)*-.03
    group.add(finger)
  }

  const thumb=new T.Group()
  thumb.position.set(side*.046,-.006,-.012)
  const thumbA=bone(.012,.034,shell)
  thumbA.position.z=-.02
  const thumbB=bone(.011,.028,shell)
  thumbB.position.set(side*.006,-.004,-.048)
  thumbB.rotation.y=side*.35
  thumb.add(thumbA,thumbB)
  thumb.rotation.z=side*.85
  thumb.rotation.x=.35
  group.add(thumb)

  const cuff=new T.Mesh(new T.CylinderGeometry(.046,.05,.07,16),shell)
  cuff.rotation.x=Math.PI/2
  cuff.position.set(0,-.004,.078)
  const ring=new T.Mesh(new T.TorusGeometry(.048,.006,8,18),seam)
  ring.position.set(0,-.002,.05)
  group.add(cuff,ring)
  group.traverse(node=>{if(node.isMesh)node.frustumCulled=false})
  return group
}

function glovePair(source){
  const group=new T.Group()
  const scan=fit(source,0.26)
  scan.visible=false
  const shapedRight=pressureGlove(1)
  const shapedLeft=pressureGlove(-1)
  shapedRight.position.set(.22,-.22,-.46)
  shapedLeft.position.set(-.22,-.22,-.46)
  // Pitch the gloves so the fingers stay in the downward freefall lens.
  shapedRight.rotation.set(.72,.18,-.08)
  shapedLeft.rotation.set(.72,-.18,.08)
  group.add(scan,shapedLeft,shapedRight)
  group.userData.left=shapedLeft
  group.userData.right=shapedRight
  return group
}

function poseGloves(hands,mode){
  const pair=hands.children.find(child=>child.userData?.left&&child.userData?.right)
  if(!pair)return
  const left=pair.userData.left,right=pair.userData.right
  if(mode==='hatch'){
    // Hatch gloves have to sit inside the cabin. The freefall reach
    // put them past the hatch collar, so only the cuffs showed.
    left.position.set(-.15,-.15,-.22)
    right.position.set(.15,-.15,-.22)
    left.rotation.set(.92,-.12,.08)
    right.rotation.set(.92,.12,-.08)
  }else if(mode==='landing'){
    left.position.set(-.13,-.12,-.24)
    right.position.set(.13,-.12,-.24)
    left.rotation.set(.62,-.1,.05)
    right.rotation.set(.62,.1,-.05)
  }else{
    left.position.set(-.22,-.22,-.46)
    right.position.set(.22,-.22,-.46)
    left.rotation.set(.72,-.18,.08)
    right.rotation.set(.72,.18,-.08)
  }
}

function cutawayHandle(){
  const group=new T.Group()
  group.name='dz-core-cutaway'
  const grip=new T.Mesh(
    new T.CylinderGeometry(.012,.012,.07,10),
    new T.MeshStandardMaterial({color:0xb42318,roughness:.48,metalness:.12})
  )
  grip.rotation.z=Math.PI/2
  const cable=new T.Mesh(
    new T.CylinderGeometry(.004,.004,.16,8),
    new T.MeshStandardMaterial({color:0x2a2a28,roughness:.6,metalness:.2})
  )
  cable.position.set(0,.08,0)
  group.add(grip,cable)
  group.position.set(0,-.08,-.2)
  group.visible=false
  group.traverse(node=>{if(node.isMesh)node.frustumCulled=false})
  return group
}

function sleeve(side){
  const mesh=new T.Mesh(
    new T.CapsuleGeometry(.058,.34,6,14),
    suitCloth(0xc8c2b6,.74)
  )
  // Keep the sleeves inside the downward freefall lens. The earlier
  // drop put the whole arm under the bottom edge.
  // Sit the sleeves outside and below the gloves so the fingers stay
  // readable against the planet.
  mesh.position.set(side*.3,-.34,-.34)
  mesh.rotation.x=1.15
  mesh.rotation.z=side*.22
  mesh.scale.setScalar(.82)
  mesh.name=side<0?'dz-core-sleeve-left':'dz-core-sleeve-right'
  mesh.frustumCulled=false
  return mesh
}

function visorRim(){
  const group=new T.Group()
  // A wide, thin brow sits at the top of the lens. A close torus
  // filled the cabin and hid the hatch.
  const brow=new T.Mesh(
    new T.TorusGeometry(.62,.028,8,36,Math.PI*1.15),
    new T.MeshStandardMaterial({color:0x2a2e33,roughness:.7,metalness:.12})
  )
  brow.rotation.z=Math.PI*.92
  brow.position.set(0,.18,-.42)
  const rim=new T.Mesh(
    new T.TorusGeometry(.58,.01,8,36,Math.PI*1.05),
    new T.MeshStandardMaterial({color:0xc5ced6,metalness:.28,roughness:.4})
  )
  rim.rotation.z=Math.PI*.97
  rim.position.set(0,.16,-.4)
  group.add(brow,rim)
  group.name='dz-core-visor-rim'
  return group
}

function cabinHelmetEdge(){
  const group=new T.Group()
  // A 134° cabin lens turns anything near the eye into a wall. Keep
  // the helmet edge as thin dark bars on the frame rim, close to the
  // camera, so the hatch, Earth and globe stay open.
  const dark=new T.MeshStandardMaterial({color:0x14171b,roughness:.7,metalness:.1})
  const brow=new T.Mesh(new T.BoxGeometry(.42,.008,.008),dark)
  brow.position.set(0,.168,-.062)
  const left=new T.Mesh(new T.BoxGeometry(.008,.26,.008),dark)
  left.position.set(-.30,-.005,-.062)
  const right=left.clone()
  right.position.x=.30
  const chin=new T.Mesh(new T.BoxGeometry(.34,.008,.008),dark)
  chin.position.set(0,-.155,-.062)
  group.add(brow,left,right,chin)
  group.name='dz-core-cabin-helmet'
  group.traverse(node=>{if(node.isMesh)node.frustumCulled=false})
  return group
}

// First-person pressure suit. FX can replace this later; CORE keeps
// gloves, a helmet rim and the suit visible until that handoff.
export async function createSuit({scene}){
  const group=new T.Group()
  group.name='dz-core-suit'
  const helmet=new T.Group()
  const hands=new T.Group()
  const body=new T.Group()
  group.add(helmet,hands,body)
  scene.add(group)

  const rim=visorRim()
  const cabinRim=cabinHelmetEdge()
  helmet.add(rim,cabinRim)
  try{
    const gltf=await loadGlb('models/dz-core-helmet.glb')
    stripMarks(gltf.scene)
    gltf.scene.traverse(node=>{
      const name=(node.name||'').toLowerCase()
      if(/tree|cube|sphere/.test(name))node.visible=false
    })
    const shell=fit(gltf.scene,0.46)
    // The full helmet scan fills the cabin lens. Keep it loaded for FX
    // replacement, but show only the visor rim in the CORE cabin view.
    shell.visible=false
    shell.position.set(0,-.08,.06)
    helmet.add(shell)
  }catch{
    // The visor rim still marks the first-person helmet edge.
  }

  hands.add(sleeve(-1),sleeve(1),cutawayHandle())
  try{
    const gltf=await loadGlb('models/dz-core-glove.glb')
    stripMarks(gltf.scene)
    hands.add(glovePair(gltf.scene))
  }catch{
    const shapedRight=pressureGlove(1)
    const shapedLeft=pressureGlove(-1)
    shapedRight.position.set(.23,-.24,-.5)
    shapedLeft.position.set(-.23,-.24,-.5)
    hands.add(shapedLeft,shapedRight)
  }

  const chest=new T.Mesh(new T.SphereGeometry(.16,16,12),suitCloth(0xa8a297,.8))
  chest.position.set(0,-.72,-.7)
  chest.scale.set(.88,.28,.42)
  const belly=new T.Mesh(new T.CapsuleGeometry(.09,.1,6,12),suitCloth(0xb0aaa0,.8))
  belly.rotation.x=1.15
  belly.position.set(0,-.8,-.62)
  body.add(chest,belly)
  for(const side of [-1,1]){
    const arm=new T.Mesh(new T.CapsuleGeometry(.038,.22,6,12),suitCloth(0xb4aea4,.78))
    arm.position.set(side*.26,-.48,-.56)
    arm.rotation.x=.95
    arm.rotation.z=side*.28
    arm.scale.setScalar(.72)
    body.add(arm)
  }

  try{
    const gltf=await loadGlb('models/dz-core-suit.glb')
    stripMarks(gltf.scene)
    const suit=fit(gltf.scene,1.55)
    // The EMU scan fills the freefall lens as a white mass once its
    // small maps are cleared. Keep it loaded for FX, and draw the
    // shaped chest and arms instead.
    suit.visible=false
    suit.position.set(0,-.78,-.42)
    suit.rotation.x=.18
    suit.traverse(node=>{
      if(!node.isMesh)return
      const mats=Array.isArray(node.material)?node.material:[node.material]
      for(const mat of mats){
        if(!mat?.map)continue
        const image=mat.map.image
        if(image&&image.width<=256&&image.height<=256){
          mat.map=null
          mat.color=new T.Color(0xe8e6e1)
          mat.needsUpdate=true
        }
      }
    })
    body.add(suit)
  }catch{
    const chest=new T.Mesh(new T.CapsuleGeometry(.16,.28,6,12),cloth(0xe8e6e1,.78))
    chest.position.set(0,-.42,-.28)
    chest.rotation.x=1.2
    body.add(chest)
  }

  const light=new T.PointLight(0xfff1dc,.42,2.6)
  light.position.set(0,.12,-.15)
  const fill=new T.HemisphereLight(0xf4f7fb,0x6a6258,.48)
  group.add(light,fill)

  return {
    group,
    update(state,camera){
      if(!camera){group.visible=false;return}
      const phase=state.phase
      const planet=phase==='capsule'||phase==='loading'||phase==='hatch'||phase==='freefall'||phase==='clouds'
      const landing=phase==='cutaway'||phase==='handoff'
      group.visible=planet||landing
      if(!group.visible)return
      camera.updateMatrixWorld()
      const world=new T.Vector3().setFromMatrixPosition(camera.matrixWorld)
      group.position.copy(world)
      if(group.parent)group.parent.worldToLocal(group.position)
      group.quaternion.setFromRotationMatrix(camera.matrixWorld)
      const cabin=phase==='capsule'||phase==='loading'
      helmet.visible=cabin||phase==='hatch'||phase==='freefall'
      rim.visible=phase==='hatch'||phase==='freefall'
      cabinRim.visible=cabin
      hands.visible=phase==='hatch'||phase==='freefall'||phase==='clouds'||landing
      body.visible=phase==='hatch'||phase==='freefall'||phase==='clouds'
      const handle=hands.getObjectByName('dz-core-cutaway')
      if(handle)handle.visible=landing
      // Hatch and cutaway lenses sit close to the collar and the lot.
      // The freefall sleeves read as white blobs in those frames.
      for(const name of ['dz-core-sleeve-left','dz-core-sleeve-right']){
        const sleeveMesh=hands.getObjectByName(name)
        if(sleeveMesh)sleeveMesh.visible=phase==='freefall'||phase==='clouds'
      }
      if(landing){
        const pull=state.fade||0
        // Terrain near plane is 0.08 m. Hands closer than that clip
        // out of the cutaway lens. Keep the fingers toward the lens
        // so the cutaway reads as a pull, not two white cuffs.
        hands.scale.setScalar(1)
        hands.position.set(0,-.16-pull*.04,-.18)
        hands.rotation.set(.18-pull*.08,0,0)
        poseGloves(hands,'landing')
        if(handle)handle.position.set(0,-.02-pull*.03,-.16)
      }else if(phase==='hatch'){
        // Keep the gloves inside the hatch collar and pitch the
        // fingers up so the 86° hatch lens reads palms and fingers.
        hands.scale.setScalar(1)
        hands.position.set(0,-.02,0)
        hands.rotation.set(0,0,0)
        poseGloves(hands,'hatch')
      }else{
        hands.scale.setScalar(1)
        hands.position.set(0,0,0)
        hands.rotation.x=phase==='freefall'||phase==='clouds'?-.08:0
        poseGloves(hands,'fall')
      }
    },
    dispose(){
      scene.remove(group)
    }
  }
}
