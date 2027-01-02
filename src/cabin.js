import {rear as standard,wing as standardWing,outsideMirror,sightlines} from './rearview.js'
import * as T from 'three/webgpu'
import {texture,uv,vec3,cubeTexture,reflectVector,float} from 'three/tsl'
import {piece,block,sweep,consolidate} from './automobile.js'
import {instrumentPod,instruments} from './instruments.js'
import {cockpitHub,columnTilt} from './grip.js'
import {wheelAssembly} from './rim.js'
import {dashTop,instrumentHood} from './dash-top.js'
import {fascia} from './fascia.js'
import {phone} from './intro/phone.js'
import {ignition} from './ignition.js'
import {switches} from './switches.js'
import {trimPanel} from './cabin-trim.js'
import {bright,vinyl} from './trim.js'
import {upholstery,rearGlass,stitch} from './upholstery.js'
import {cabinLight} from './cabin-light.js'
import {shifter} from './shifter.js'

export function cabin(a,body,original,cube,finishes,bags,sampleBias,views,coach,cell=body,rack=null,wheels=null){
  const spec=coach?.spec
  const side=spec?outsideMirror(spec.wingMirror):standardWing
  const rear=coach?.mirror??standard
  // In a roof-down cockpit the dials, shifter and wooden wheel remain
  // visible in the driving and orbit views too.
  const oldWheel=original.getObjectByName('steering')
  const mirrorGlass=original.getObjectByName('mirrorGlass')
  const group=new T.Group()
  body.add(group)
  const dashboard=new T.Group()
  const light=cabinLight(body,cube,coach?.aperture)
  const handset=phone(light,views)
  const interior=coach?cell:group
  interior.add(handset.group)
  const pad=trimPanel('padding',light,0x1b1c1d,.582)
  const thread=new T.MeshStandardMaterial({color:0x928775,roughness:.942})
  const bakelite=new T.MeshStandardMaterial({color:0x191816,roughness:.39})
  const metal=bright(light)
  const satin=trimPanel('radio',light,0x8c867b,.462,.669)
  const skylight=cubeTexture(cube,vec3(0,1,0),6.6).rgb.dot(vec3(.37,.48,.15))
  satin.emissiveNode=cubeTexture(cube,reflectVector,4.92).rgb.mul(.154)
    .add(skylight.mul(vec3(.095,.091,.08)))
  const diamond=new T.MeshStandardMaterial({color:0x761d0e,roughness:.41,emissive:0x270502})
  const trim={satin,pad,metal,bakelite,diamond,thread}
  const {wheel,dials,tuner,lining,stalks,selector,pod}=(coach?.fascia??targaDash)(dashboard,interior,a,trim,light,cube,sampleBias)
  const mount=new T.Group()
  mount.position.copy(cockpitHub)
  mount.rotation.x=-columnTilt
  mount.add(wheel)
  const starter=ignition(dashboard,a,light,bakelite,cube)
  consolidate(dashboard)
  interior.add(mount,tuner,starter.assembly,dashboard,stalks)
  // Inside a closed Targa roof, interior headliner, under-dash radio/ignition,
  // stalks and folded handset never cast sun shadows beyond the exterior shell
  // and dash/instrument hood; keep dash, pod, wheel, mirror & open roof active.
  if(!coach){
    for(const part of [lining,tuner,starter.assembly,stalks,handset.group]){
      part?.traverse(o=>{if(o.isMesh)o.userData.closedNoSun=true})
    }
  }
  const lever=shifter(cell,original,bakelite,light,spec,selector)
  const shell=sightlines(original,bags,rear,side,spec?.cell,rack,wheels)
  const image=views.target(rear.w,rear.h)
  image.isPlanar=true
  image.isCabinMirror=true
  const face=new T.MeshBasicNodeMaterial({fog:false})
  face.receiverNode=float(-1)
  face.colorNode=texture(image.texture,uv().mul(-1).add(1)).rgb.mul(.86)
  const mirror=rearGlass(group,face,{black:bakelite,chrome:metal,rubber:vinyl(light,0x1b1c1d,.582)})
  if(coach){
    mirror.parent.position.fromArray(coach.mirror.mount)
    mirror.parent.rotation.set(coach.mirror.pitch,coach.mirror.yaw,0,'YXZ')
  }
  const view=new T.PerspectiveCamera(rear.fov,rear.w/rear.h,rear.near,41000)
  const roundImage=views.target(side.w,side.h)
  roundImage.isPlanar=true
  roundImage.isCabinMirror=true
  roundImage.isWingMirror=true
  const glass=new T.MeshBasicNodeMaterial({fog:false})
  glass.receiverNode=float(-2)
  const circle=uv().sub(.5)
  const edge=circle.length()
  const angle=circle.mul(edge.mul(edge).mul(-.342).add(.948)).add(.5)
  glass.colorNode=texture(roundImage.texture,angle.mul(-1).add(1)).rgb
    .mul(vec3(.751,.813,.825)).add(edge.smoothstep(.39,.5).mul(.068))
  const left=piece(group,new T.CircleGeometry(.0491,48),glass,...side.face.toArray())
  left.rotation.set(-Math.asin(side.normal.y),Math.atan2(side.normal.x,side.normal.z),0,'YXZ')
  left.castShadow=false
  const wing=new T.PerspectiveCamera(side.fov,side.w/side.h,side.near,41000)
  const dir=new T.Vector3()
  function aimMirror(renderer,index){
    shell.mirror(index)
    const lens=index?wing:view,settings=index?side:rear
    lens.position.fromArray(settings.eye).applyMatrix4(body.matrixWorld)
    lens.lookAt(dir.fromArray(settings.aim).applyMatrix4(body.matrixWorld))
    lens.updateMatrixWorld(true)
    renderer.setRenderTarget(index?roundImage:image)
    return lens
  }
  // The open car exposes the footwells and fascia to a close exterior
  // lens. Keep the low-detail wheel for distant shots and keep live
  // mirrors strictly on the driver's camera.
  let near=false
  const frame=a.trimUV1&&!coach?shot=>{
    const distance=Math.hypot(shot.side,shot.height-.77,shot.back)
    near=!shot.forward&&distance<3.15
  }:null
  return {group,mount,wheel,lever,stalks,mirror,image,left,roundImage,view,shell,light,frame,update(state){
    const on=!!state.cockpit
    const detail=on||(near&&!!state.open)
    group.visible=detail
    if(frame)mirror.parent.visible=left.visible=on
    if(oldWheel)oldWheel.visible=!detail
    mirrorGlass.visible=!on
    finishes.inside.value=on?1:0
    lever.update(state)
    light.open.value=state.open?1:0
    if(!on)handset.group.visible=false
    if(!detail&&!coach)return
    dials.update(state)
    wheel.rotation.z=state.wheel||0
    stalks.children[0].rotation.z=-.14*(state.hands?.lever||0)
    stalks.children[1].rotation.z=.17*Math.sin(Math.PI*(state.screen?.tug||0))
    // A sixth click carries the pointer past the printed frequency scale.
    tuner.position.x=state.station==null?.057:.009+state.station*.0165
    if(lining)lining.visible=!state.open
    if(on)handset.update(state)
    starter.update(state)
  },reflect(renderer,scene,drawWing=true,drawRear=true,onMirror=null){
    if(!group.visible||!left.visible)return
    group.visible=false
    body.updateWorldMatrix(true,false)
    try{
      views.draw(()=>{
        if(drawRear){
          onMirror?.(true,0)
          try{renderer.render(scene,aimMirror(renderer,0))}finally{onMirror?.(false,0)}
        }
        if(drawWing){
          onMirror?.(true,1)
          try{renderer.render(scene,aimMirror(renderer,1))}finally{onMirror?.(false,1)}
        }
      })
    }finally{
      shell.restore()
      group.visible=true
    }
  },handset,captureLock:starter.capture}
}

function targaDash(dashboard,group,a,trim,light,cube,sampleBias){
  const {pad,metal,bakelite,thread}=trim
  const lining=upholstery(dashboard,a,light,{pad,metal,bakelite})
  group.add(lining)
  const wheel=wheelAssembly(a,{bakelite},light)
  const pod=instrumentPod()
  instrumentHood(pod,a,light,bakelite)
  const dials=instruments(pod,metal,bakelite,cube,sampleBias,light,a.cabinDials)
  consolidate(pod)
  pod.add(...dials.pivots)
  group.add(pod)
  dashTop(dashboard,a,bakelite,light)
  const tuner=fascia(dashboard,trim,light)
  // The passenger-side seam follows the leather around the dash lip.
  for(let i=0;i<62;i++)stitch(dashboard,thread,.014+i*.0096,.812,-.316,.0058,.00066,.00093)
  const stalks=switches(dashboard,a,light,metal,bakelite)
  // The inner windscreen reveal and both A-pillars are built on the
  // glass in greenhouse.py. Stop the door cap at the actual pillar.
  for(const side of [-1,1]){
    sweep(dashboard,pad,[[.676*side,.84,-.405],[.655*side,.839,-.29],[.651*side,.839,.12],[.653*side,.838,.51],[.665*side,.826,.565]],.025,25)
  }
  return {wheel,dials,tuner,lining,stalks,pod}
}
