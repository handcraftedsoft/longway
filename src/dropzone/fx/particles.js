import {clamp,hash,mix,rng,saturate} from './math.js'

export const PARTICLE_KIND={plume:0,contrail:1,vapor:2,smoke:3,dust:4}
const KIND_NAME=['plume','contrail','vapor','smoke','dust']

export function plumeRadius(altitude,pressure){
  const thin=1-saturate(pressure/101325)
  const high=saturate(altitude/36000)
  return 1.15+2.8*thin+1.6*high
}

export function machDiamondFade(altitude,pressure){
  const thick=saturate(pressure/70000)
  const low=1-saturate(altitude/18000)
  return saturate(thick*0.55+low*0.5)
}

export function chooseParticleBackend({compute=false,webgpu=false}={}){
  return compute&&webgpu?'compute':'cpu'
}

export function softParticleAlpha(depthDelta,distance=1){
  const t=saturate(depthDelta/Math.max(1e-4,distance))
  return t*t*(3-2*t)<0.05?0:t
}

export function createParticlePool({capacity=4096,seed=1}={}){
  let rand=rng(seed)
  const positions=new Float32Array(capacity*3)
  const velocities=new Float32Array(capacity*3)
  const life=new Float32Array(capacity)
  const age=new Float32Array(capacity)
  const size=new Float32Array(capacity)
  const kind=new Uint8Array(capacity)
  const alive=new Uint8Array(capacity)
  let cursor=0
  let live=0

  function alloc(){
    for(let n=0;n<capacity;n++){
      const i=(cursor+n)%capacity
      if(!alive[i]){cursor=(i+1)%capacity;return i}
    }
    const i=cursor
    cursor=(cursor+1)%capacity
    return i
  }

  function burst(kindName,origin,velocity,opts={}){
    const count=opts.count??8
    const id=PARTICLE_KIND[kindName]??0
    const radius=kindName==='plume'?plumeRadius(opts.altitude??0,opts.pressure??101325):1
    for(let n=0;n<count;n++){
      const i=alloc()
      if(!alive[i])live++
      alive[i]=1
      kind[i]=id
      age[i]=0
      life[i]=(opts.life??1.4)*(0.72+rand()*0.28)
      const spread=kindName==='contrail'?1.4:kindName==='vapor'?0.8:0.45*radius
      positions[i*3]=origin[0]+(rand()-0.5)*spread
      positions[i*3+1]=origin[1]+(rand()-0.5)*spread
      positions[i*3+2]=origin[2]+(rand()-0.5)*spread
      const jet=kindName==='plume'?18+rand()*22:kindName==='contrail'?2:4
      velocities[i*3]=velocity[0]+(rand()-0.5)*jet
      velocities[i*3+1]=velocity[1]+(rand()-0.5)*jet-(kindName==='plume'?28:0)
      velocities[i*3+2]=velocity[2]+(rand()-0.5)*jet
      size[i]=(opts.size??(kindName==='contrail'?6:kindName==='plume'?2.4*radius:1.6))*(0.75+rand()*0.5)
    }
  }

  function step(dt,env={}){
    const wind=env.wind||[0,0,0]
    const drag=mix(0.15,1.4,saturate(env.airDensity??0.3))
    live=0
    for(let i=0;i<capacity;i++){
      if(!alive[i])continue
      age[i]+=dt
      if(age[i]>=life[i]){alive[i]=0;continue}
      const k=kind[i]
      const buoyancy=k===0?6:k===1?0.4:k===4?1.2:-0.3
      velocities[i*3]+=wind[0]*dt*0.35
      velocities[i*3+1]+=(wind[1]+buoyancy)*dt
      velocities[i*3+2]+=wind[2]*dt*0.35
      const damp=Math.exp(-drag*dt*(k===1?0.25:1))
      velocities[i*3]*=damp
      velocities[i*3+1]*=damp
      velocities[i*3+2]*=damp
      positions[i*3]+=velocities[i*3]*dt
      positions[i*3+1]+=velocities[i*3+1]*dt
      positions[i*3+2]+=velocities[i*3+2]*dt
      if(k===0)size[i]+=dt*1.8
      else if(k===1)size[i]+=dt*1.1
      else size[i]+=dt*0.7
      live++
    }
  }

  function shift(dx,dy,dz){
    if(!dx&&!dy&&!dz)return
    for(let i=0;i<capacity;i++){
      if(!alive[i])continue
      positions[i*3]+=dx
      positions[i*3+1]+=dy
      positions[i*3+2]+=dz
    }
  }

  function writeBack(snap){
    if(!snap)return
    positions.set(snap.positions)
    velocities.set(snap.velocities)
    life.set(snap.life)
    age.set(snap.age)
    size.set(snap.size)
    kind.set(snap.kind)
    alive.set(snap.alive)
    live=snap.live
  }

  function reset(){
    alive.fill(0)
    live=0
    cursor=0
    rand=rng(seed)
  }

  function snapshot(){
    return {
      positions:positions.slice(),
      velocities:velocities.slice(),
      life:life.slice(),
      age:age.slice(),
      size:size.slice(),
      kind:kind.slice(),
      alive:alive.slice(),
      capacity,live
    }
  }

  return {
    capacity,
    burst,
    step,
    shift,
    reset,
    snapshot,
    writeBack,
    liveCount:()=>live,
    kindName:i=>KIND_NAME[kind[i]]||'plume',
    hash
  }
}

export function createComputeParticleKernelSource(){
  return `
struct Particle {
  pos:vec4f,
  vel:vec4f,
  extra:vec4f
}
struct Sim {
  dt:f32,
  density:f32,
  windX:f32,
  windY:f32,
  windZ:f32,
  count:f32,
  pad0:f32,
  pad1:f32
}
@group(0) @binding(0) var<storage,read_write> particles:array<Particle>;
@group(0) @binding(1) var<uniform> sim:Sim;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=u32(sim.count) || i>=arrayLength(&particles)){return;}
  var p=particles[i];
  if(p.pos.w<=0.5){return;}
  p.extra.y += sim.dt;
  if(p.extra.y>=p.extra.x){
    p.pos.w=0.0;
    particles[i]=p;
    return;
  }
  let k=p.vel.w;
  var buoyancy= -0.3;
  if(k<0.5){buoyancy=6.0;}
  else if(k<1.5){buoyancy=0.4;}
  else if(k>3.5){buoyancy=1.2;}
  p.vel.x += sim.windX*sim.dt*0.35;
  p.vel.y += (sim.windY+buoyancy)*sim.dt;
  p.vel.z += sim.windZ*sim.dt*0.35;
  let drag=mix(0.15,1.4,clamp(sim.density,0.0,1.0));
  let damp=exp(-drag*sim.dt*select(1.0,0.25,k>0.5 && k<1.5));
  p.vel.x *= damp;
  p.vel.y *= damp;
  p.vel.z *= damp;
  p.pos.x += p.vel.x*sim.dt;
  p.pos.y += p.vel.y*sim.dt;
  p.pos.z += p.vel.z*sim.dt;
  if(k<0.5){p.extra.z += sim.dt*1.8;}
  else if(k<1.5){p.extra.z += sim.dt*1.1;}
  else {p.extra.z += sim.dt*0.7;}
  particles[i]=p;
}`
}
