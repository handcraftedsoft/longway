import * as T from 'three/webgpu'
import {createFx} from './index.js'
import {createMockDescent,MOCK_DURATION,sampleMockState} from './mock-contract.js'

const canvas=document.querySelector('#view')
const stats=document.querySelector('#stats')
const FIXED=1/24

async function makeRenderer(){
  try{
    const renderer=new T.WebGPURenderer({canvas,antialias:true})
    await renderer.init()
    return renderer
  }catch{
    const renderer=new T.WebGPURenderer({canvas,antialias:true,forceWebGL:true})
    await renderer.init()
    return renderer
  }
}

const renderer=await makeRenderer()
renderer.setPixelRatio(1)
renderer.setSize(innerWidth,innerHeight,false)
renderer.setClearColor(0x05070c,1)

const scene=new T.Scene()
scene.fog=new T.Fog(0x87a0c0,800,28000)
const camera=new T.PerspectiveCamera(62,innerWidth/innerHeight,0.1,80000)
const hemi=new T.HemisphereLight(0xb9d4ff,0x2a3340,1.1)
const sun=new T.DirectionalLight(0xfff1d6,2.4)
sun.position.set(40,80,20)
scene.add(hemi,sun)
const earth=new T.Mesh(
  new T.SphereGeometry(1,48,32),
  new T.MeshStandardMaterial({color:0x2f5a38,roughness:0.9})
)
scene.add(earth)
const ground=new T.Mesh(
  new T.CircleGeometry(1,48),
  new T.MeshStandardMaterial({color:0x3d5a34,roughness:0.95})
)
ground.rotation.x=-Math.PI/2
scene.add(ground)

const descent=createMockDescent({seed:7})
const audio={
  context:null,
  effects:null,
  voice:null,
  muted:false
}

function ensureAudio(){
  if(audio.context)return
  audio.context=new AudioContext()
  audio.effects=audio.context.createGain()
  audio.voice=audio.context.createGain()
  audio.effects.connect(audio.context.destination)
  audio.voice.connect(audio.context.destination)
  descent.bus.emit('audio-ready',{audio})
}

const fx=await createFx({
  bus:descent.bus,
  renderer,
  scene,
  camera,
  container:canvas.parentElement,
  input(){},
  toRender(position){
    const origin=descent.bus.getState().playerPosition
    return new T.Vector3(position[0]-origin[0],position[1]-origin[1],position[2]-origin[2])
  },
  getScene:()=>scene,
  getCamera:()=>camera,
  seek:async time=>{descent.seek(time);fx.seek(time,descent.bus.getState())},
  step:async dt=>{descent.step(dt);fx.update(dt,descent.bus.getState())},
  audio,
  suit:null,
  sampleState:time=>sampleMockState(time,7)
})

const startAt=Number(new URLSearchParams(location.search).get('t')||0)
if(startAt>0){
  descent.seek(startAt)
  fx.seek(startAt,descent.bus.getState())
}

let playing=true
let lookUp=false
let last=performance.now()
let accum=0
document.querySelector('#play').onclick=()=>{
  playing=!playing
  document.querySelector('#play').textContent=playing?'Pause':'Play'
  ensureAudio()
}
document.querySelector('#restart').onclick=()=>{
  descent.seek(0)
  fx.seek(0,descent.bus.getState())
}
document.querySelector('#look').onclick=()=>{lookUp=!lookUp}
document.querySelectorAll('[data-seek]').forEach(button=>{
  button.onclick=()=>{
    const time=Number(button.dataset.seek)
    descent.seek(time)
    fx.seek(time,descent.bus.getState())
  }
})
addEventListener('pointerdown',ensureAudio)
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth,innerHeight,false)
})

function skyColor(altitude){
  const t=Math.min(1,Math.max(0,altitude/28000))
  return new T.Color().setRGB(0.45*(1-t)+0.02*t,0.62*(1-t)+0.03*t,0.86*(1-t)+0.06*t)
}

function frame(now){
  const dt=Math.min(0.1,(now-last)/1000)
  last=now
  if(playing){
    accum+=dt
    while(accum>=FIXED){
      const next=descent.time+FIXED
      if(next>=MOCK_DURATION){
        descent.seek(0)
        fx.seek(0,descent.bus.getState())
      }else{
        descent.step(FIXED)
        fx.update(FIXED,descent.bus.getState())
      }
      accum-=FIXED
    }
  }else fx.update(0,descent.bus.getState())
  const state=descent.bus.getState()
  fx.render({time:state.time})
  renderer.setClearColor(skyColor(state.altitude),1)
  const agl=Math.max(8,state.altitudeAGL)
  const radius=Math.max(400,agl*8)
  earth.scale.setScalar(radius)
  earth.position.set(0,-agl-radius,0)
  earth.visible=agl>80
  ground.scale.setScalar(Math.max(80,agl*0.6))
  ground.position.set(0,-agl,0)
  ground.visible=agl<=2500
  camera.position.set(0,1.4,0)
  if(lookUp||state.chute.state==='open'||state.chute.state==='deploying'){
    const canopy=fx.chute.worldPosition()
    const origin=state.playerPosition
    camera.position.set(0.2,0.35,3.4)
    camera.lookAt(canopy[0]-origin[0],canopy[1]-origin[1]-1.6,canopy[2]-origin[2])
  }
  else if(state.chute.state==='cutaway'||state.chute.state==='landed'){
    const chute=state.chute.position||state.playerPosition
    const origin=state.playerPosition
    camera.lookAt(chute[0]-origin[0],chute[1]-origin[1],chute[2]-origin[2])
  }else{
    const actors=fx.director.actors()
    const actor=actors.find(item=>item.type!=='eagle')||actors[0]
    if(actor){
      const origin=state.playerPosition
      camera.lookAt(actor.position[0]-origin[0],actor.position[1]-origin[1],actor.position[2]-origin[2])
    }else camera.lookAt(0,-8,-36)
  }
  renderer.render(scene,camera)
  const snap=fx.snapshot()
  stats.textContent=`t=${state.time.toFixed(1)}s  alt=${state.altitude.toFixed(0)} m  mach=${state.mach.toFixed(2)}  q=${state.dynamicPressure.toFixed(0)} Pa  chute=${state.chute.state}  traffic=${snap.trafficIds.join(',')||'—'}  particles=${snap.particles}  backend=${snap.backend}`
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.dropZoneFx={fx,descent,renderer,scene,camera,seek(time){
  descent.seek(time)
  fx.seek(time,descent.bus.getState())
}}
