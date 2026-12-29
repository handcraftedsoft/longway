import * as T from 'three/webgpu'
import {attribute,cameraWorldMatrix,positionLocal,texture,varying,vec3,vec4,wgslFn} from 'three/tsl'
import {compactGraphics} from './picture.js'
import {flurry} from './weather.js'
import {Tracks} from './tyre-trails.js'
import {flurryField} from './flurry.js'

// One small transparent batch, using the existing cloud noise. No
// render target, scene copy, new texture or physics per object. Limits
// bound both the number of live particles and bytes uploaded per draw.
const limits=[
  {flakes:13,span:6.55,hood:7,marks:62,particles:36},
  {flakes:21,span:7.2,hood:11,marks:98,particles:60},
  {flakes:34,span:7.8,hood:15,marks:148,particles:88},
  {flakes:51,span:8.7,hood:21,marks:194,particles:118},
  {flakes:74,span:9.6,hood:28,marks:256,particles:156}
]
export const weatherBudget=(quality,compact=compactGraphics)=>limits[
  quality==='film'?4:(compact?0:1)+(quality==='high'?2:quality==='medium'?1:0)]
export const capacity=b=>b.flakes*25+b.hood+2*b.marks+b.particles
const finish=wgslFn(`
fn roadParticles(card:vec4f,cloud:vec3f,shade:f32,gold:f32)->vec4f{
  let uv=card.xy;
  let seed=fract(card.z);
  let noise=cloud.g-.5;
  let day=vec3f(1.,.987-.243*gold,1.057-.513*gold)*(1.-.881*shade);
  if(card.z<1.){
    // Rubber worked into rough chips, with three narrow rain channels.
    let x=uv.x+noise*.061;
    let rut=1.-smoothstep(.77,.989,abs(x)+noise*.28);
    let rib=abs(fract(1.83*x+.5)-.5);
    let fine=1.-.37*(1.-smoothstep(.018,.105,rib));
    return vec4f(.009,.008,.008,card.w*rut*fine*(.903+.26*noise));
  }
  let r2=dot(uv,uv);
  if(card.z<2.){
    let drift=max(0.,1.-r2+.612*noise);
    let soft=drift*drift*(1.-smoothstep(.676,1.,r2));
    let tint=mix(vec3f(.227,.193,.144),vec3f(.533,.481,.373),.5+noise);
    return vec4f(tint*day*(1.+.35*uv.y),soft*card.w);
  }
  if(card.z<3.){
    let edge=abs(uv.x*(1.2-seed*.26)-uv.y*.37)+abs(uv.y*.893+uv.x*seed*.64);
    return vec4f(day*(.087+.355*seed)*(.97+.52*uv.x),card.w*(1.-smoothstep(.72,1.03,edge)));
  }
  let brightness=day*vec3f(1.406,1.52,1.61);
  let crystal=1.-smoothstep(.047,.93,r2+.388*noise);
  if(card.z<4.){
    return vec4f(brightness*(.77+.46*seed),crystal*.907*card.w);
  }
  // Wet snow loses its opaque core, briefly shows the dark wet spot,
  // and shrinks away. Its heat never changes grip on the warm road.
  let wet=smoothstep(.18,.84,seed);
  let glint=1.-smoothstep(.0,.12,dot(uv+.31,uv+.31));
  return vec4f(mix(brightness,vec3f(.047,.061,.074)+glint*.7,wet),
    crystal*card.w*(1.-.77*wet));
}`)

function material({assets,light}){
  const m=new T.MeshBasicNodeMaterial({side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false})
  const card=attribute('traces','vec4')
  const plane=attribute('span','vec2')
  const upright=cameraWorldMatrix.mul(vec4(card.xy.mul(plane),0,0)).xyz
  m.positionNode=positionLocal.add(upright)
  const st=varying(card)
  const grain=texture(assets.clouds,st.xy.mul(.128).add(st.z.fract())).rgb
  const rgba=finish(st,grain,light.shade,light.gold)
  m.colorNode=vec3(rgba.rgb)
  m.opacityNode=rgba.a.clamp()
  return m
}

const stride=9
export class Quads {
  constructor(budget){
    this.budget=budget
    this.used=0
    const n=capacity(budget)
    this.data=new Float32Array(n*4*stride)
    const buffer=new T.InterleavedBuffer(this.data,stride)
    buffer.setUsage(T.DynamicDrawUsage)
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.InterleavedBufferAttribute(buffer,3,0))
    geometry.setAttribute('traces',new T.InterleavedBufferAttribute(buffer,4,3))
    geometry.setAttribute('span',new T.InterleavedBufferAttribute(buffer,2,7))
    const idx=new Uint16Array(n*6)
    for(let j=0;j<n;j++){
      const i=j*4,k=j*6
      idx[k]=i;idx[k+1]=i+1;idx[k+2]=i+2
      idx[k+3]=i+2;idx[k+4]=i+3;idx[k+5]=i
    }
    geometry.setIndex(new T.BufferAttribute(idx,1))
    geometry.setDrawRange(0,0)
    this.geometry=geometry
    this.buffer=buffer
  }
  begin(limits,origin){
    this.used=0
    this.limits=limits
    this.origin=origin
  }
  point(x,y,z,u,v,m,a,w=0,h=0){
    const j=this.used,data=this.data
    data[j]=x;data[j+1]=y;data[j+2]=z+this.origin
    data[j+3]=u;data[j+4]=v;data[j+5]=m;data[j+6]=a
    data[j+7]=w;data[j+8]=h
    this.used+=stride
  }
  facing(x,y,z,w,h,m,a){
    this.point(x,y,z,-1,-1,m,a,w,h)
    this.point(x,y,z,1,-1,m,a,w,h)
    this.point(x,y,z,1,1,m,a,w,h)
    this.point(x,y,z,-1,1,m,a,w,h)
  }
  flat(x,y,z,r,b,m,a){
    this.point(x-r.x-b.x,y-r.y-b.y,z-r.z-b.z,-1,-1,m,a)
    this.point(x+r.x-b.x,y+r.y-b.y,z+r.z-b.z,1,-1,m,a)
    this.point(x+r.x+b.x,y+r.y+b.y,z+r.z+b.z,1,1,m,a)
    this.point(x-r.x+b.x,y-r.y+b.y,z-r.z+b.z,-1,1,m,a)
  }
  ribbon(from,to,w,a){
    const x=to.x-from.x,z=to.z-from.z
    const len=Math.max(.05,Math.hypot(x,z))
    const dx=w*z/len,dz=-w*x/len
    // Absolute texture coordinates make the speckle stick to the seal.
    const start=(from.x-from.z)*1.78,end=(to.x-to.z)*1.78
    this.point(from.x-dx,from.y,from.z-dz,-1,start,0,a)
    this.point(from.x+dx,from.y,from.z+dz,1,start,0,a)
    this.point(to.x+dx,to.y,to.z+dz,1,end,0,a)
    this.point(to.x-dx,to.y,to.z-dz,-1,end,0,a)
  }
  submit(){
    if(this.used>this.data.length)throw new RangeError('Overfilled weather batch')
    if(this.used){
      this.buffer.clearUpdateRanges()
      this.buffer.addUpdateRange(0,this.used)
      this.buffer.needsUpdate=true
    }
    this.geometry.setDrawRange(0,this.used/stride*1.5)
    return this.used/(4*stride)
  }
}

export function traces(world,quality){
  let budget=weatherBudget(quality),g=new Quads(budget),tracks=new Tracks(budget)
  const obj=new T.Mesh(g.geometry,material(world))
  obj.name='Road / spray and contact'
  obj.frustumCulled=false
  obj.renderOrder=12
  obj.userData.bakedOrigin=true
  const group=new T.Group()
  group.add(obj)
  let previous,stamp
  return {group,update(v,r,time,tier){
    const dt=time-previous
    previous=time
    const next=weatherBudget(tier)
    if(next!==budget){
      g.geometry.dispose()
      budget=next
      tracks=new Tracks(next)
      g=new Quads(next)
      obj.geometry=g.geometry
    }
    // A navigation cut may even land a few metres along the same road.
    // Each fresh car screen denotes a new continuous take.
    if(dt<0||dt>.55||v.screen!==stamp||v.intro)tracks.reset()
    stamp=v.screen
    g.begin(budget,v.origin)
    const fall=v.screen?.snow??flurry(r)
    if(!v.intro){
      tracks.update(v,r,world.auto,time,dt>0&&dt<.55?dt:0,g)
      flurryField(v,r,world.auto,time,fall,g)
    }
    obj.visible=g.submit()>0
    this.count=g.used/(4*stride)
    this.skids=tracks.n
  }}
}
