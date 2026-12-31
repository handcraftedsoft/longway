import * as T from 'three/webgpu'
import {attribute,cameraWorldMatrix,positionLocal,texture,varying,vec2,vec3,vec4,wgslFn} from 'three/tsl'
import {sealMap} from './paving-uv.js'
import {compactGraphics} from './picture.js'
import {flurry} from './weather.js'
import {Tracks} from './tyre-trails.js'
import {flurryField} from './flurry.js'

// One transparent batch, using the existing noise and seal maps. No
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
fn roadParticles(card:vec4f,cloud:vec3f,seal:vec3f,altitude:f32,shade:f32,gold:f32)->vec4f{
  let uv=card.xy;
  let seed=fract(card.z);
  let noise=cloud.g-.5;
  let day=vec3f(1.,.987-.243*gold,1.057-.513*gold)*(1.-.881*shade);
  let blur=fwidth(uv.x);
  if(card.z<1.){
    // The tops of the actual chips in the road take the most rubber.
    // Four pressure bands separated by three rain grooves. Their
    // subpixel coverage converges to a solid, lighter print at distance.
    let facets=clamp((seal.r-.494)*7.+(seal.g-seal.b)*.61,-.72,.74);
    let x=uv.x+noise*.034+facets*.035;
    let load=clamp(.83+facets*.37+.28*noise+.076*(cloud.b-.5),.19,.995);
    let start=smoothstep(.0,.26,uv.y+facets*.094);
    let edge=abs(x)+.052*noise-.089*facets;
    let rut=1.-smoothstep(.829,.999,edge);
    let rib=abs(fract(2.141*x+.5)-.5);
    let gap=1.-smoothstep(.058,.139,rib);
    let rubber=mix(1.-gap*.872,.838,smoothstep(.061,.337,blur));
    return vec4f(.003,.0026,.0022,rut*load*rubber*start*card.w);
  }
  let r2=dot(uv,uv);
  if(card.z<2.||card.z>=6.){
    let turbulence=.866*noise+.583*(cloud.b-.49)+.28*(cloud.r-.56);
    let shell=dot(uv,uv)+turbulence*.52+.217*uv.x*uv.y;
    let drift=1.-smoothstep(.077,.997,shell);
    let lobe=clamp(.51+.532*uv.y+.247*uv.x+.73*turbulence,0.,1.);
    let grit=mix(vec3f(.153,.129,.081),vec3f(.716,.607,.438),lobe);
    let vapour=mix(vec3f(.342,.378,.426),vec3f(.872,.908,.951),lobe);
    let tint=select(grit,vapour,card.z>=6.);
    let soft=drift*(1.-smoothstep(.61,1.,r2))*(.887+.616*turbulence);
    return vec4f(tint*day,soft*card.w*smoothstep(.029,.163,altitude));
  }
  if(card.z<3.){
    let a=seed*5.87;
    let t=vec2f(cos(a),sin(a));
    let p=vec2f(dot(t,uv),dot(t,vec2f(-uv.y,uv.x)));
    let edge=abs(p.x*(1.2-seed*.26)-p.y*.27)+abs(p.y*.873+p.x*seed*.54);
    let lit=smoothstep(.113,.261,uv.y+p.x*.476);
    let gravel=day*(.032+.142*seed)*(.57+1.58*lit);
    return vec4f(gravel,card.w*(1.-smoothstep(.72,1.03,edge)));
  }
  if(card.z>=5.){
    return vec4f(.024,.023,.033,(1.-smoothstep(.03,1.,r2+.29*noise))*card.w);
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

function material({assets,light,glFinish}){
  const m=new T.MeshBasicNodeMaterial({side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false})
  const card=attribute('traces','vec4')
  const plane=attribute('span','vec2')
  const dust=card.z.greaterThanEqual(1).and(card.z.lessThan(2)).or(card.z.greaterThanEqual(6))
  const height=dust.select(plane.x.mul(card.z.fract().mul(.224).add(.682)),plane.y)
  const upright=cameraWorldMatrix.mul(vec4(card.xy.mul(vec2(plane.x,height)),0,0)).xyz
  m.positionNode=positionLocal.add(card.z.lessThan(1).select(vec3(0),upright))
  const st=varying(card)
  const grain=texture(assets.clouds,st.xy.mul(.128).add(st.z.fract())).rgb
  const altitude=varying(upright.y.add(plane.y))
  if(glFinish){
    m.fragmentNode=glFinish(st,grain,altitude,light.sun.w)
    return m
  }
  const seal=texture(assets.seal??assets.clouds,sealMap(varying(plane))).bias(-1.2).rgb
  const rgba=finish(st,grain,seal,altitude,light.shade,light.gold)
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
  shadow(x,y,z,s,grade,alpha){
    const dy=s*grade
    this.point(x-s,y+dy,z-s,-1,-1,5,alpha)
    this.point(x+s,y+dy,z-s,1,-1,5,alpha)
    this.point(x+s,y-dy,z+s,1,1,5,alpha)
    this.point(x-s,y-dy,z+s,-1,1,5,alpha)
  }
  shoulder(p,shift,x,m,a){
    // Reuse the two billboard span channels for the matching road UV.
    this.point(p.x+p.nx*shift,p.y+p.bank*shift,p.z+p.nz*shift,
      x,p.d,m,a,p.a+p.da*shift,p.u+p.du*shift)
  }
  ribbon(from,to,w,a,b,m){
    this.shoulder(from,-w,-1,m,a)
    this.shoulder(from,w,1,m,a)
    this.shoulder(to,w,1,m,b)
    this.shoulder(to,-w,-1,m,b)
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
      tracks.update(v,r,world.auto,time,dt>0&&dt<.55?dt:0,g,world.light.dir?.value)
      flurryField(v,r,world.auto,time,fall,g)
    }
    obj.visible=g.submit()>0
    this.count=g.used/(4*stride)
    this.skids=tracks.n
  }}
}
