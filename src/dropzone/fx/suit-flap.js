import {clamp,saturate} from './math.js'

export function flapState(state,time=0){
  const q=state.dynamicPressure||0
  const canopy=state.chute?.state==='open'||state.chute?.state==='cutaway'||state.chute?.state==='landed'
  let amount=saturate((q-40)/1800)
  if(canopy)amount*=0.22
  if(state.reducedMotion)amount*=0.25
  const freq=6.5+amount*9
  return {
    amount,
    pitch:Math.sin(time*freq)*0.28*amount,
    roll:Math.sin(time*freq*1.37+0.6)*0.18*amount,
    yaw:Math.cos(time*freq*0.81)*0.12*amount
  }
}

export function createSuitFlap(suit){
  const nodes=[]
  suit?.traverse?.(node=>{
    if(node?.name?.startsWith('dz-fx-flap'))nodes.push(node)
  })
  let clock=0
  function apply(state){
    const flap=flapState(state,clock)
    nodes.forEach((node,i)=>{
      const side=i%2===0?-1:1
      if(node.rotation){
        node.rotation.x=flap.pitch
        node.rotation.y=flap.yaw*side
        node.rotation.z=flap.roll*side
      }
    })
    return flap
  }
  return {
    update(dt,state){
      if(!state.paused)clock+=dt
      return apply(state)
    },
    seek(time,state){
      clock=time
      return apply(state)
    },
    dispose(){
      nodes.forEach(node=>{
        if(node.rotation){node.rotation.x=0;node.rotation.y=0;node.rotation.z=0}
      })
    },
    nodes
  }
}

export function makeDemoSuit(){
  return {
    flaps:[
      {name:'dz-fx-flap-l',rotation:{x:0,y:0,z:0},userData:{}},
      {name:'dz-fx-flap-r',rotation:{x:0,y:0,z:0},userData:{}}
    ],
    traverse(fn){this.flaps.forEach(fn)}
  }
}
