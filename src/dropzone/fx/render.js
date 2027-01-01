import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {media} from '../../media.js'
import {trafficModelPath} from './models.js'
import {machDiamondFade,plumeRadius} from './particles.js'
import {
  makeAirlinerFallback,makeDemoSuitMesh,makeEagle,makeFighterFallback,makeHelicopterFallback,
  makeHotAirBalloon,makeParticleMesh,makeParachuteMesh,makeRocket,makeRotorBlur,makeStratosphericBalloon,
  makeSupersonicFallback
} from './procedural.js'

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

function paintUnmarked(root){
  root.traverse(node=>{
    if(!node.isMesh)return
    node.castShadow=true
    node.receiveShadow=true
    if(!node.material)return
    const mats=Array.isArray(node.material)?node.material:[node.material]
    mats.forEach(mat=>{
      mat.color?.setHex?.(0xd5dbe2)
      mat.emissive?.setHex?.(0x6d7680)
      if(mat.emissiveIntensity!=null)mat.emissiveIntensity=0.55
      mat.map=null
      mat.needsUpdate=true
    })
  })
}

function wrapCentered(root){
  const box=new T.Box3().setFromObject(root)
  const center=box.getCenter(new T.Vector3())
  root.position.sub(center)
  const wrap=new T.Group()
  wrap.add(root)
  return wrap
}

async function parseGlb(buffer){
  const gltf=await loader.parseAsync(buffer, '')
  const root=gltf.scene||gltf.scenes[0]
  paintUnmarked(root)
  return wrapCentered(root)
}

async function loadGltf(path){
  await MeshoptDecoder.ready
  try{
    return await media(path,async blob=>parseGlb(await blob.arrayBuffer()))
  }catch{
    // Node tests have no XHR. Read the shipped GLB directly instead of
    // calling FileLoader with a root-relative URL, which can hang on retry.
    if(typeof process!=='undefined'&&process.versions?.node){
      try{
        const {readFile}=await import('node:fs/promises')
        const data=await readFile('public/'+path)
        return await parseGlb(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength))
      }catch{
        return null
      }
    }
    try{
      const gltf=await loader.loadAsync('/'+path)
      const root=gltf.scene||gltf.scenes[0]
      paintUnmarked(root)
      return wrapCentered(root)
    }catch{
      return null
    }
  }
}

function fallbackFor(type){
  if(type==='rocket')return makeRocket(0)
  if(type==='airliner')return makeAirlinerFallback()
  if(type==='fighter')return makeFighterFallback()
  if(type==='helicopter')return makeHelicopterFallback()
  if(type==='supersonic')return makeSupersonicFallback()
  if(type==='hot-air-balloon')return makeHotAirBalloon()
  if(type==='stratospheric-balloon')return makeStratosphericBalloon()
  if(type==='eagle')return makeEagle()
  return makeFighterFallback()
}

export async function createFxView({scene,camera,toRender,capacity=2048,demoSuit=true}){
  const root=new T.Group()
  root.name='dz-fx-root'
  let parent=scene
  let map=toRender
  parent.add(root)
  const particles=makeParticleMesh(capacity)
  root.add(particles)
  const chute=makeParachuteMesh()
  root.add(chute.group)
  const suit=demoSuit?makeDemoSuitMesh():null
  if(suit)root.add(suit)
  const cache=new Map()
  const live=new Map()
  const dummy=new T.Object3D()
  const color=new T.Color()

  async function prototype(type,variant=0){
    const key=type+variant
    if(cache.has(key))return cache.get(key)
    let object=null
    const path=trafficModelPath(type)
    if(path)object=await loadGltf(path)
    if(!object)object=type==='rocket'?makeRocket(variant):fallbackFor(type)
    if(type==='helicopter'&&!object.getObjectByName('dz-fx-rotor'))object.add(makeRotorBlur())
    cache.set(key,object)
    return object
  }

  await Promise.all([
    prototype('rocket',0),prototype('rocket',1),
    prototype('airliner'),prototype('fighter'),prototype('helicopter'),
    prototype('supersonic'),prototype('hot-air-balloon'),
    prototype('stratospheric-balloon'),prototype('eagle')
  ])

  function syncTraffic(actors,time,state=null){
    const seen=new Set()
    for(const actor of actors){
      seen.add(actor.id)
      let node=live.get(actor.id)
      if(!node){
        const proto=cache.get(actor.type+(actor.id.endsWith('1')?1:0))||cache.get(actor.type+'0')||fallbackFor(actor.type)
        node=proto.clone(true)
        node.name='dz-fx-'+actor.id
        root.add(node)
        live.set(actor.id,node)
      }
      const p=map(actor.position)
      node.position.set(p.x,p.y,p.z)
      const ahead=map([
        actor.position[0]+actor.velocity[0],
        actor.position[1]+actor.velocity[1],
        actor.position[2]+actor.velocity[2]
      ])
      // lookAt expects world coordinates. Planet flight rebases the
      // chapter group, so a local ahead-point has to be lifted first.
      const aheadWorld=new T.Vector3(ahead.x,ahead.y,ahead.z+0.001)
      root.updateWorldMatrix(true,false)
      root.localToWorld(aheadWorld)
      node.lookAt(aheadWorld)
      const readable=actor.type==='rocket'?2.6:actor.type==='eagle'?4.4:actor.type.includes('balloon')?1.8:actor.type==='supersonic'?3.4:actor.type==='helicopter'?3.2:actor.type==='fighter'?2.4:1.45
      node.scale.setScalar(readable)
      if(actor.type==='rocket'){
        node.rotateX(Math.PI/2)
        const pressure=Math.max(80,101325*Math.exp(-actor.position[1]/8500))
        const radius=plumeRadius(actor.position[1],pressure)
        const plume=node.getObjectByName('dz-fx-plume')
        if(plume){
          plume.scale.set(Math.min(2.4,radius*0.45),1.05+radius*0.08,Math.min(2.4,radius*0.45))
          plume.material.opacity=0.34+0.22*machDiamondFade(actor.position[1],pressure)
        }
        const fade=machDiamondFade(actor.position[1],pressure)
        for(let i=0;i<4;i++){
          const diamond=node.getObjectByName('dz-fx-diamond-'+i)
          if(diamond)diamond.material.opacity=0.15+0.7*fade
        }
      }
      const rotor=node.getObjectByName('dz-fx-rotor')
      if(rotor)rotor.rotation.y=time*28
      const wingL=node.getObjectByName('dz-fx-wing-l')
      const wingR=node.getObjectByName('dz-fx-wing-r')
      if(wingL&&wingR){
        const flap=Math.sin(time*14)*0.45
        wingL.rotation.z=flap
        wingR.rotation.z=-flap
      }
    }
    for(const [id,node] of live){
      if(!seen.has(id)){
        root.remove(node)
        live.delete(id)
      }
    }
  }

  function syncParticles(pool,cam,snap=pool.snapshot()){
    let n=0
    for(let i=0;i<snap.capacity;i++){
      if(!snap.alive[i])continue
      const r=map([snap.positions[i*3],snap.positions[i*3+1],snap.positions[i*3+2]])
      dummy.position.set(r.x,r.y,r.z)
      if(cam)dummy.quaternion.copy(cam.quaternion)
      const s=snap.size[i]
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      particles.setMatrixAt(n,dummy.matrix)
      const k=snap.kind[i]
      if(k===0)color.setRGB(1,0.72,0.38)
      else if(k===1)color.setRGB(0.92,0.95,1)
      else if(k===2)color.setRGB(0.85,0.9,0.95)
      else if(k===3)color.setRGB(0.55,0.55,0.55)
      else color.setRGB(0.62,0.52,0.38)
      particles.setColorAt(n,color)
      n++
    }
    particles.count=n
    particles.instanceMatrix.needsUpdate=true
    if(particles.instanceColor)particles.instanceColor.needsUpdate=true
  }

  function syncChute(sim,state,anchor){
    const visible=state.chute.state!=='stowed'
    chute.group.visible=visible
    if(!visible)return
    const pts=sim.canopyPoints()
    const cols=8,rows=6
    const positions=new Float32Array(pts.length*3)
    pts.forEach((p,i)=>{
      const r=map(p)
      positions[i*3]=r.x;positions[i*3+1]=r.y;positions[i*3+2]=r.z
    })
    const indices=[]
    for(let z=0;z<rows-1;z++)for(let x=0;x<cols-1;x++){
      const i=z*cols+x
      indices.push(i,i+1,i+cols,i+1,i+cols+1,i+cols)
    }
    chute.canopy.geometry.setAttribute('position',new T.BufferAttribute(positions,3))
    chute.canopy.geometry.setIndex(indices)
    chute.canopy.geometry.computeVertexNormals()
    const released=state.chute.state==='cutaway'||state.chute.state==='landed'
    const harness=released?map(sim.worldPosition()):map(anchor)
    // Terrain camera sits 1.6 m above the player. On the default
    // look-down view, lines that reach the harness cross the camera.
    // Looking up, the same lines need to fall toward the harness.
    const lookingUp=(state.look?.[1]||0)>0.55
    const riser={x:harness.x,y:harness.y+(released?-1.1:lookingUp?0.4:2.7),z:harness.z}
    // A look-up camera sees the leading edge. Trailing-edge lines sit
    // above that rim and stay hidden behind the cloth.
    const attachments=[]
    for(let x=0;x<cols;x++)attachments.push(pts[x],pts[(rows-1)*cols+x])
    const up=new T.Vector3(0,1,0)
    const dir=new T.Vector3()
    attachments.forEach((p,i)=>{
      const r=map(p)
      dir.set(riser.x-r.x,riser.y-r.y,riser.z-r.z)
      const len=dir.length()||1e-4
      dummy.position.set((r.x+riser.x)/2,(r.y+riser.y)/2,(r.z+riser.z)/2)
      dummy.quaternion.setFromUnitVectors(up,dir.multiplyScalar(1/len))
      dummy.scale.set(1,len,1)
      dummy.updateMatrix()
      chute.lines.setMatrixAt(i,dummy.matrix)
    })
    chute.lines.count=attachments.length
    chute.lines.instanceMatrix.needsUpdate=true
  }

  function syncSuit(state){
    if(!suit)return
    const p=map(state.playerPosition)
    suit.position.set(p.x,p.y-0.4,p.z)
    suit.visible=state.phase!=='driving'&&state.phase!=='handoff'
  }

  return {
    root,suit,particles,
    syncTraffic,syncParticles,syncChute,syncSuit,
    setToRender(next){if(typeof next==='function')map=next},
    reparent(next){
      if(!next||next===parent)return
      parent.remove(root)
      parent=next
      parent.add(root)
    },
    dispose(){
      parent.remove(root)
      root.traverse(node=>{
        node.geometry?.dispose?.()
        if(node.material){
          const mats=Array.isArray(node.material)?node.material:[node.material]
          mats.forEach(mat=>mat.dispose?.())
        }
      })
    }
  }
}
