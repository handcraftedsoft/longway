import {createComputeParticleKernelSource} from './particles.js'

const STRIDE=12

function pack(pool,out){
  const snap=pool.snapshot()
  for(let i=0;i<snap.capacity;i++){
    const o=i*STRIDE
    out[o]=snap.positions[i*3]
    out[o+1]=snap.positions[i*3+1]
    out[o+2]=snap.positions[i*3+2]
    out[o+3]=snap.alive[i]
    out[o+4]=snap.velocities[i*3]
    out[o+5]=snap.velocities[i*3+1]
    out[o+6]=snap.velocities[i*3+2]
    out[o+7]=snap.kind[i]
    out[o+8]=snap.life[i]
    out[o+9]=snap.age[i]
    out[o+10]=snap.size[i]
    out[o+11]=0
  }
  return snap.capacity
}

export function createGpuParticleDriver(renderer,capacity){
  const device=renderer?.backend?.device
  if(!device?.createComputePipeline)return null
  const bytes=capacity*STRIDE*4
  const storage=device.createBuffer({
    label:'dz-fx-particles',
    size:bytes,
    usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC
  })
  const staging=device.createBuffer({
    label:'dz-fx-particles-read',
    size:bytes,
    usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ
  })
  const uniform=device.createBuffer({
    label:'dz-fx-particles-sim',
    size:32,
    usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST
  })
  const module=device.createShaderModule({label:'dz-fx-particles',code:createComputeParticleKernelSource()})
  const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}})
  const bind=device.createBindGroup({
    layout:pipeline.getBindGroupLayout(0),
    entries:[
      {binding:0,resource:{buffer:storage}},
      {binding:1,resource:{buffer:uniform}}
    ]
  })
  const packed=new Float32Array(capacity*STRIDE)
  const sim=new Float32Array(8)
  let mapped=null
  let pending=false

  function upload(pool){
    pack(pool,packed)
    device.queue.writeBuffer(storage,0,packed)
  }

  function step(pool,dt,env={}){
    upload(pool)
    sim[0]=dt
    sim[1]=env.airDensity??0.3
    sim[2]=env.wind?.[0]??0
    sim[3]=env.wind?.[1]??0
    sim[4]=env.wind?.[2]??0
    sim[5]=capacity
    device.queue.writeBuffer(uniform,0,sim)
    const encoder=device.createCommandEncoder({label:'dz-fx-particles'})
    const pass=encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,bind)
    pass.dispatchWorkgroups(Math.ceil(capacity/64))
    pass.end()
    const canCopy=!pending
    if(canCopy)encoder.copyBufferToBuffer(storage,0,staging,0,bytes)
    device.queue.submit([encoder.finish()])
    if(canCopy){
      pending=true
      staging.mapAsync(GPUMapMode.READ).then(()=>{
        mapped=new Float32Array(staging.getMappedRange().slice(0))
        staging.unmap()
        pending=false
      }).catch(()=>{pending=false})
    }
  }

  function ready(){
    return !!mapped
  }

  function snapshot(pool){
    if(!mapped)return pool.snapshot()
    const positions=new Float32Array(capacity*3)
    const velocities=new Float32Array(capacity*3)
    const life=new Float32Array(capacity)
    const age=new Float32Array(capacity)
    const size=new Float32Array(capacity)
    const kind=new Uint8Array(capacity)
    const alive=new Uint8Array(capacity)
    let live=0
    for(let i=0;i<capacity;i++){
      const o=i*STRIDE
      positions[i*3]=mapped[o]
      positions[i*3+1]=mapped[o+1]
      positions[i*3+2]=mapped[o+2]
      alive[i]=mapped[o+3]>0.5?1:0
      velocities[i*3]=mapped[o+4]
      velocities[i*3+1]=mapped[o+5]
      velocities[i*3+2]=mapped[o+6]
      kind[i]=mapped[o+7]
      life[i]=mapped[o+8]
      age[i]=mapped[o+9]
      size[i]=mapped[o+10]
      if(alive[i])live++
    }
    return {positions,velocities,life,age,size,kind,alive,capacity,live}
  }

  function dispose(){
    try{storage.destroy()}catch{}
    try{staging.destroy()}catch{}
    try{uniform.destroy()}catch{}
  }

  return {step,snapshot,ready,dispose,backend:'compute'}
}
