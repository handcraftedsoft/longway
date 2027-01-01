import * as T from 'three/webgpu'

const paint=(color,roughness=0.48,metal=0.12)=>new T.MeshStandardMaterial({
  color,roughness,metalness:metal,emissive:color,emissiveIntensity:0.28
})

function add(group,mesh,x=0,y=0,z=0){
  mesh.position.set(x,y,z)
  mesh.castShadow=true
  mesh.receiveShadow=true
  group.add(mesh)
  return mesh
}

export function makeRocket(variant=0){
  const g=new T.Group()
  g.name=variant?'dz-fx-rocket-b':'dz-fx-rocket-a'
  const body=paint(0xf2f0ea,0.38,0.22)
  const dark=paint(0x2a2d31,0.55,0.3)
  const height=variant?28:36
  const radius=variant?1.35:1.15
  add(g,new T.Mesh(new T.CylinderGeometry(radius,radius*1.05,height,18),body),0,height/2,0)
  add(g,new T.Mesh(new T.ConeGeometry(radius,variant?5:7,18),body),0,height+ (variant?2.5:3.5),0)
  add(g,new T.Mesh(new T.CylinderGeometry(radius*1.08,radius*1.2,1.4,16),dark),0,0.4,0)
  if(variant){
    for(const side of [-1,1]){
      add(g,new T.Mesh(new T.CylinderGeometry(0.55,0.62,18,12),body),side*2.15,10,0)
      add(g,new T.Mesh(new T.ConeGeometry(0.55,2.2,12),body),side*2.15,20.1,0)
    }
  }else{
    for(let i=0;i<4;i++){
      const fin=new T.Mesh(new T.BoxGeometry(0.12,3.2,1.6),dark)
      const a=i*Math.PI/2
      fin.position.set(Math.cos(a)*1.3,2.1,Math.sin(a)*1.3)
      fin.rotation.y=-a
      g.add(fin)
    }
  }
  const nozzle=add(g,new T.Mesh(new T.CylinderGeometry(0.45,0.7,1.1,12),dark),0,-0.4,0)
  nozzle.name='dz-fx-nozzle'
  const plume=new T.Mesh(
    new T.ConeGeometry(1.6,11,14,1,true),
    new T.MeshBasicMaterial({color:0xffc27a,transparent:true,opacity:0.42,depthWrite:false,side:T.DoubleSide})
  )
  plume.name='dz-fx-plume'
  plume.position.y=-6.2
  plume.rotation.x=Math.PI
  g.add(plume)
  for(let i=0;i<4;i++){
    const diamond=new T.Mesh(
      new T.OctahedronGeometry(0.55+i*0.08,0),
      new T.MeshBasicMaterial({color:0xfff1c2,transparent:true,opacity:0.7,depthWrite:false})
    )
    diamond.name='dz-fx-diamond-'+i
    diamond.position.y=-2.4-i*1.7
    g.add(diamond)
  }
  g.userData.plumeOffset=[0,-1.1,0]
  return g
}

export function makeAirlinerFallback(){
  const g=new T.Group()
  const body=paint(0xe8eaed,0.4,0.2)
  add(g,new T.Mesh(new T.CylinderGeometry(1.6,1.7,28,16),body)).rotation.z=Math.PI/2
  add(g,new T.Mesh(new T.BoxGeometry(26,0.28,4.2),body),0,-0.2,0)
  add(g,new T.Mesh(new T.BoxGeometry(5.5,0.22,1.8),body),-12,1.6,0)
  for(const z of [-5.2,5.2])add(g,new T.Mesh(new T.CylinderGeometry(0.7,0.75,3.4,12),paint(0x9aa0a6)),1,-1.1,z).rotation.z=Math.PI/2
  g.userData.contrail=[[-1.2,-0.4,-12],[ -1.2,-0.4,12]]
  return g
}

export function makeFighterFallback(){
  const g=new T.Group()
  const body=paint(0x8d949b,0.42,0.28)
  add(g,new T.Mesh(new T.ConeGeometry(0.7,9,10),body),0,0,3.2).rotation.x=Math.PI/2
  add(g,new T.Mesh(new T.CylinderGeometry(0.7,0.55,7,10),body)).rotation.x=Math.PI/2
  add(g,new T.Mesh(new T.BoxGeometry(8.5,0.12,2.2),body),0,0,-0.4)
  add(g,new T.Mesh(new T.BoxGeometry(0.1,1.6,1.8),body),-0.7,0.7,-3.2)
  add(g,new T.Mesh(new T.BoxGeometry(0.1,1.6,1.8),body),0.7,0.7,-3.2)
  return g
}

export function makeSupersonicFallback(){
  const g=new T.Group()
  const body=paint(0xd9dde2,0.36,0.25)
  add(g,new T.Mesh(new T.ConeGeometry(0.55,16,12),body),0,0,4).rotation.x=Math.PI/2
  add(g,new T.Mesh(new T.BoxGeometry(7.2,0.1,2.4),body),0,0,-1)
  return g
}

export function makeHelicopterFallback(){
  const g=new T.Group()
  const body=paint(0x4d5a46,0.5,0.18)
  const blade=paint(0x1d1f22,0.6,0.2)
  add(g,new T.Mesh(new T.SphereGeometry(1.3,14,10),body),0,0,0.4)
  add(g,new T.Mesh(new T.CylinderGeometry(0.22,0.28,6.2,10),body),0,0.2,-3.4).rotation.x=Math.PI/2
  g.add(makeRotorBlur())
  const tail=new T.Mesh(new T.BoxGeometry(0.08,1.3,0.22),blade)
  tail.position.set(0.2,0.3,-6.4)
  tail.name='dz-fx-tail-rotor'
  g.add(tail)
  return g
}

export function makeHotAirBalloon(){
  const g=new T.Group()
  const envelope=new T.Mesh(
    new T.SphereGeometry(6.2,20,16),
    new T.MeshStandardMaterial({color:0xc45b3a,roughness:0.62,metalness:0.02,emissive:0xc45b3a,emissiveIntensity:0.42})
  )
  envelope.scale.set(1,1.18,1)
  envelope.position.y=8.4
  g.add(envelope)
  const band=new T.Mesh(new T.TorusGeometry(5.4,0.18,8,24),paint(0xf0d7a2,0.55,0.05))
  band.rotation.x=Math.PI/2
  band.position.y=8.2
  g.add(band)
  add(g,new T.Mesh(new T.BoxGeometry(1.6,1.1,1.6),paint(0x6b4a2b,0.7,0.05)),0,1.1,0)
  return g
}

export function makeStratosphericBalloon(){
  const g=new T.Group()
  const points=[]
  for(let i=0;i<=16;i++){
    const t=i/16
    const y=t*18
    const r=Math.sin(t*Math.PI)*5.4*(0.55+0.45*t)
    points.push(new T.Vector2(Math.max(0.15,r),y))
  }
  const skin=new T.Mesh(
    new T.LatheGeometry(points,20),
    new T.MeshStandardMaterial({
      color:0xe8eef5,roughness:0.35,metalness:0.02,transparent:true,opacity:0.72,side:T.DoubleSide,
      emissive:0xd5deea,emissiveIntensity:0.55
    })
  )
  g.add(skin)
  add(g,new T.Mesh(new T.BoxGeometry(0.8,0.7,0.8),paint(0x889099,0.5,0.2)),0,-0.6,0)
  return g
}

export function makeEagle(){
  const g=new T.Group()
  const feather=paint(0x8a6244,0.7,0.04)
  feather.emissiveIntensity=0.7
  add(g,new T.Mesh(new T.SphereGeometry(0.42,10,8),feather),0,0,0.1)
  const wingL=new T.Mesh(new T.BoxGeometry(2.6,0.16,0.72),feather)
  wingL.name='dz-fx-wing-l'
  wingL.position.set(-1.35,0,0)
  const wingR=wingL.clone()
  wingR.name='dz-fx-wing-r'
  wingR.position.x=1.35
  g.add(wingL,wingR)
  add(g,new T.Mesh(new T.ConeGeometry(0.08,0.28,6),paint(0xc2a15a,0.5,0.05)),0,0,0.28).rotation.x=Math.PI/2
  return g
}

export function makeParachuteMesh(){
  const geometry=new T.BufferGeometry()
  const material=new T.MeshStandardMaterial({
    color:0xf7f8fa,roughness:0.58,metalness:0.02,side:T.DoubleSide,
    emissive:0xf2f4f7,emissiveIntensity:1
  })
  const canopy=new T.Mesh(geometry,material)
  canopy.name='dz-fx-canopy'
  canopy.frustumCulled=false
  // Hairline LineSegments vanish in the look-up frame. Give each
  // suspension line a real radius so the canopy rig reads on screen.
  const lines=new T.InstancedMesh(
    new T.CylinderGeometry(0.012,0.012,1,6,1,false),
    new T.MeshBasicMaterial({color:0xffffff}),
    16
  )
  lines.name='dz-fx-chute-lines'
  lines.frustumCulled=false
  lines.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const group=new T.Group()
  group.name='dz-fx-parachute'
  group.add(canopy,lines)
  return {group,canopy,lines}
}

function softSprite(){
  if(typeof document==='undefined')return null
  const canvas=document.createElement('canvas')
  canvas.width=64
  canvas.height=64
  const ctx=canvas.getContext('2d')
  const gradient=ctx.createRadialGradient(32,32,2,32,32,30)
  gradient.addColorStop(0,'rgba(255,255,255,0.95)')
  gradient.addColorStop(0.45,'rgba(255,255,255,0.38)')
  gradient.addColorStop(1,'rgba(255,255,255,0)')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,64,64)
  const map=new T.CanvasTexture(canvas)
  map.needsUpdate=true
  return map
}

export function makeRotorBlur(){
  const rotor=new T.Group()
  rotor.name='dz-fx-rotor'
  const blade=paint(0x1d1f22,0.6,0.2)
  add(rotor,new T.Mesh(new T.BoxGeometry(9.5,0.05,0.28),blade))
  add(rotor,new T.Mesh(new T.BoxGeometry(0.28,0.05,9.5),blade))
  const blur=new T.Mesh(
    new T.CircleGeometry(4.9,28),
    new T.MeshBasicMaterial({color:0xcfd6dc,transparent:true,opacity:0.18,side:T.DoubleSide,depthWrite:false})
  )
  blur.rotation.x=-Math.PI/2
  blur.name='dz-fx-rotor-blur'
  rotor.add(blur)
  rotor.position.y=1.45
  return rotor
}

export function makeParticleMesh(capacity){
  const geometry=new T.PlaneGeometry(1,1)
  const material=new T.MeshBasicMaterial({
    color:0xffffff,map:softSprite(),transparent:true,depthWrite:false,opacity:0.72,side:T.DoubleSide
  })
  const mesh=new T.InstancedMesh(geometry,material,capacity)
  mesh.name='dz-fx-particles'
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count=0
  return mesh
}

export function makeDemoSuitMesh(){
  const g=new T.Group()
  g.name='dz-fx-suit'
  const cloth=paint(0xd8d3c8,0.68,0.04)
  add(g,new T.Mesh(new T.CapsuleGeometry(0.28,0.7,4,8),cloth),0,0.2,0)
  const flapL=new T.Mesh(new T.BoxGeometry(0.08,0.55,0.32),cloth)
  flapL.name='dz-fx-flap-l'
  flapL.position.set(-0.32,0.15,0)
  const flapR=flapL.clone()
  flapR.name='dz-fx-flap-r'
  flapR.position.x=0.32
  g.add(flapL,flapR)
  return g
}
