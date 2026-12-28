import {CatmullRomCurve3,Vector3} from 'three/webgpu'
import {band,mix,smooth} from '../math.js'
import {group} from '../encounters/shape.js'
import {play} from './play.js'

const {PI,sin,cos,sqrt,abs}=Math
const centre=.324
const up=new Vector3(0,1,0),axis=new Vector3()

// Rigid pieces in joint space. Keep the same transforms for shadows,
// the exterior camera, free look and the previous exposure's motion.
function span(mesh,from,to,length){
  axis.subVectors(to,from)
  mesh.position.copy(from)
  mesh.scale.y=axis.length()/length
  mesh.quaternion.setFromUnitVectors(up,axis.normalize())
}

function arm(parent,fit,side){
  const shoulder=new Vector3(centre+side*.105,.844,.154)
  const upper=fit(parent,'upper','cloth')
  const lower=fit(parent,'lower','cloth')
  const palm=fit(parent,side<0?'leftHand':'rightHand','skin')
  const elbow=new Vector3(),wrist=new Vector3(),axis=new Vector3(),pole=new Vector3()
  return k=>{
    if(side<0){
      palm.position.set(.278+.06*k,.749+.019*k,-.112+.051*k)
      palm.rotation.set(.12+.16*k,-.84-.55*k,1.08,'YXZ')
    }else{
      palm.position.set(.445+.075*k,.751+.104*k,-.072+.149*k)
      palm.rotation.set(.34+.28*k,.73-.38*k,-.88,'YXZ')
    }
    wrist.set(0,0,.022).applyQuaternion(palm.quaternion).add(palm.position)
    axis.subVectors(wrist,shoulder)
    const length=axis.length()
    axis.normalize()
    pole.set(side*.58,-1,.18)
    pole.addScaledVector(axis,-axis.dot(pole)).normalize()
    const along=(length*length+.172**2-.16**2)/(2*length)
    const reach=sqrt(Math.max(0,.172**2-along**2))
    elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,reach)
    span(upper,shoulder,elbow,.172)
    span(lower,elbow,wrist,.16)
  }
}

function child(parent,fit){
  const girl=group(parent)
  girl.name='Passenger'
  fit(girl,'outfit','cloth',centre)
  fit(girl,'neck','skin',centre)
  const arms=[-1,1].map(side=>arm(girl,fit,side))
  const head=group(girl)
  head.name='Sofia'
  const lids=fit(head,'eyes','gloss',0,-.006,0)
  const lashes=fit(head,'lashes','gloss')
  fit(head,'face','skin')
  fit(head,'curls','hair')
  fit(head,'bow','cloth',-.066,.067,-.078).rotation.set(.46,.66,.32,'YXZ')
  function pose({time,t,lean},{nod=0,roll=0}){
    const look=smooth(1.92,3.42,t)*smooth(17.85,15.7,t)
    const angle=mix(1.19,.39,look)-1.13*lean+.069*sin(time*2.16)
    head.position.set(centre+.013*lean,1.013+.0025*sin(time*3.3),.154+.004*lean)
    head.rotation.set(.049-.159*look+.151*lean-.41*nod,angle,.052*cos(time*1.62)-.076*lean-roll*.62,'YXZ')
    const blink=smooth(.104,.029,abs(time%4.58-2.16))
    lids.visible=blink<.91
    lids.scale.y=1-blink
    lashes.visible=!lids.visible
    for(const arm of arms)arm(lean)
  }
  return {girl,head,pose}
}

// Key the turn, rise and reach in body space. In particular, the nose
// must travel aft of the fixed vent before the head can clear the car.
const path=rows=>new CatmullRomCurve3(rows.map(p=>new Vector3(...p)),false,'catmullrom')
const nosePath=path([
  [.334,.878,-.092],[.376,.916,-.087],[.478,.988,-.016],
  [.596,1.048,.148],[.73,1.064,.163],[.797,1.039,.113]
])
const chestPath=path([
  [.365,.777,-.059],[.383,.801,-.048],[.435,.853,.002],
  [.502,.928,.079],[.539,.978,.13],[.552,.99,.137]
])

function foreleg(parent,fit,s){
  const limb=fit(parent,s<0?'leftFront':'rightFront','hair')
  const paw=fit(parent,'paw','skin')
  const shoulder=new Vector3(),wrist=new Vector3()
  const step=path([
    [.35+s*.045,.703,-.135],[.365+s*.045,.714,-.134],[.432+s*.034,.794,-.102],
    [.527+s*.021,.918,.033+s*.055],[.63,.957,.144+s*.059],[.679,.895,.148+s*.061]
  ])
  return (chest,k)=>{
    const reach=smooth(.16,.75,k)
    shoulder.copy(chest)
    shoulder.x+=s*.046*(1-reach)
    shoulder.z+=s*.048*reach
    // One paw goes up first. They come to rest on the rubber seal,
    // just beyond the rounded inner shoulder of the door pressing.
    step.getPoint(k+.045*s*sin(k*PI),paw.position)
    paw.rotation.y=mix(.53,-1.57,reach)
    wrist.copy(paw.position)
    wrist.y+=.012*reach
    span(limb,shoulder,wrist,.11)
  }
}

function doodle(parent,fit){
  const dog=group(parent)
  dog.name='Labradoodle'
  const head=group(dog)
  head.name='Labradoodle head'
  const jaw=fit(head,'chin','skin',0,-.038,-.048)
  fit(head,'wool','hair')
  fit(head,'gaze','gloss')
  fit(head,'muzzle','skin')
  const ears=[-1,1].map(s=>{
    const flap=fit(head,s<0?'leftEar':'rightEar','hair',s*.064,.036,.003)
    flap.name=s<0?'Left ear':'Right ear'
    return flap
  })
  const feet=[-1,1].map(side=>foreleg(dog,fit,side))
  const haunch=fit(dog,'haunch','hair')
  const torso=fit(dog,'torso','hair')
  const neck=fit(dog,'ruff','hair')
  const tag=fit(dog,'tag','gloss')
  const shoulder=new Vector3()
  function pose({lean:k,wind,time:t,age,call}){
    const reach=smooth(.18,1,k)
    const callOut=call?band(0,.042,.117,.26,age):0
    const bounce=.003*sin(t*4.17)+.007*callOut
    const wag=.11*sin(t*2.6)+.046*sin(t*5.9)
    // Look over, stand on the lap, then cross above the winding pane.
    // Come back along the same arc, clear of the fixed quarterlight.
    haunch.position.set(.402-.009*reach,.741+.004*reach,-.004-.005*reach)
    haunch.rotation.y=.4-.89*reach
    chestPath.getPoint(k,shoulder)
    shoulder.y+=bounce
    nosePath.getPoint(k,head.position)
    head.position.y+=bounce+.006*sin(3*t)
    const turn=smooth(0,.49,k),forward=smooth(.68,1,k)
    const look=mix(1.46-.64*band(1.44,2.31,2.89,3.41,t%11),-1.34,turn)+.876*forward
    head.rotation.set(.147+.054*sin(2.4*t)+.123*callOut,look+wag,.061+.083*sin(t*1.58),'YXZ')
    jaw.rotation.x=-.113-.072*sin(14*t)-.24*callOut
    for(let i=0;i<ears.length;i++){
      const s=i*2-1
      // Air catches the pinna at the root. Independent ripples put the
      // tips out of phase, even during a steady section of Scenic Cruise.
      const gust=sin(19.1*t+1.7*s+.61*sin(4*t))+.37*sin(t*31+s)
      ears[i].rotation.set(-wind*(1.41+.497*gust),s*wind*.19,s*wind*(.56+.24*sin(21*t+s)))
    }
    span(torso,haunch.position,shoulder,.174)
    span(neck,shoulder,head.position,.15)
    tag.position.copy(shoulder)
    tag.quaternion.copy(neck.quaternion)
    tag.rotateY(1.22-2.05*reach)
    for(const foot of feet)foot(shoulder,k)
  }
  return {dog,head,jaw,ears,pose}
}

export function rig(root,fit){
  const girl=child(root,fit),puppy=doodle(root,fit)
  return {girl,puppy,pose(v){
    const pose=play(v)
    girl.pose(pose,v)
    puppy.pose(pose)
  }}
}
