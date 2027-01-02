import * as T from 'three/webgpu'
import {abs,attribute,cameraWorldMatrix,clamp,cos,dot,float,max,mix,positionGeometry,positionLocal,sin,smoothstep,texture,uv,varying,vec2,vec3,vec4,wgslFn} from 'three/tsl'
import {sealMap} from './paving-uv.js'
import {compactGraphics} from './picture.js'
import {flurry} from './weather.js'
import {Tracks} from './tyre-trails.js'
import {flurryField} from './flurry.js'
import {tread} from './stance.js'
import {RealismParticleSim,valleyWind} from './realism-particles.js'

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

export const realismParticleBudget=(quality,compact=compactGraphics)=>
  compact||quality==='low'?96:quality==='medium'?168:224

// Single-draw-call instanced dust, wet-road spray & bouncing gravel layer.
// Uses pure TSL nodes so the exact same material compiles cleanly on both WebGPU and WebGL 2.
export function createRealismParticleLayer(world,maxCount){
  const quad=new T.PlaneGeometry(2,2)
  const geo=new T.InstancedBufferGeometry()
  geo.index=quad.index
  geo.attributes.position=quad.attributes.position
  geo.attributes.uv=quad.attributes.uv

  const posSizeArr=new Float32Array(maxCount*4)
  const velMetaArr=new Float32Array(maxCount*4)
  const colorArr=new Float32Array(maxCount*4)
  const aPosSize=new T.InstancedBufferAttribute(posSizeArr,4)
  const aVelMeta=new T.InstancedBufferAttribute(velMetaArr,4)
  const aColor=new T.InstancedBufferAttribute(colorArr,4)
  aPosSize.setUsage(T.DynamicDrawUsage)
  aVelMeta.setUsage(T.DynamicDrawUsage)
  aColor.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('aPosSize',aPosSize)
  geo.setAttribute('aVelMeta',aVelMeta)
  geo.setAttribute('aColor',aColor)
  // Start with 1 visible dummy instance so compileVisitor warms the instanced
  // pipeline asynchronously with zero mid-drive sync compiles; update() toggles
  // mesh.visible = count > 0 on the very first frame.
  geo.instanceCount=1

  const m=new T.MeshBasicNodeMaterial({
    side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false
  })
  const posSize=attribute('aPosSize','vec4')
  const velMeta=attribute('aVelMeta','vec4')
  const colAlt=attribute('aColor','vec4')

  const quadXY=positionGeometry.xy
  const angle=velMeta.w
  const ca=cos(angle),sa=sin(angle)
  const isStone=velMeta.y.greaterThanEqual(2).and(velMeta.y.lessThan(3))
  const rotXY=vec2(quadXY.x.mul(ca).sub(quadXY.y.mul(sa)),quadXY.x.mul(sa).add(quadXY.y.mul(ca)))
  const localXY=isStone.select(rotXY,vec2(quadXY.x,quadXY.y.mul(velMeta.x)))
  const billboard=cameraWorldMatrix.mul(vec4(localXY.mul(posSize.w),0,0)).xyz
  m.positionNode=posSize.xyz.add(billboard)

  const vUV=varying(quadXY)
  const vMeta=varying(velMeta)
  const vCol=varying(colAlt)
  const vAlt=varying(billboard.y.add(colAlt.w))

  const seed=vMeta.y.fract()
  const cloudSample=texture(world.assets.clouds,vUV.mul(0.14).add(vec2(seed,seed.mul(1.73)))).rgb
  const n=cloudSample.g.sub(0.5)
  const turb=n.mul(0.82).add(cloudSample.b.sub(0.5).mul(0.55)).add(cloudSample.r.sub(0.5).mul(0.24))

  const shade=world.glFinish?float(0):(world.light.shade??float(0))
  const gold=world.glFinish?(world.light.sun?.w??float(0)):(world.light.gold??float(0))
  const day=vec3(float(1),float(0.985).sub(gold.mul(0.22)),float(1.045).sub(gold.mul(0.46))).mul(float(1).sub(shade.mul(0.84)))

  // Soft turbulent billow silhouette for dust/spray/smoke/snow
  const r2=dot(vUV,vUV)
  const shell=r2.add(turb.mul(0.48)).add(vUV.x.mul(vUV.y).mul(0.18))
  const billow=float(1).sub(smoothstep(0.06,0.98,shell)).mul(float(1).sub(smoothstep(0.58,1.0,r2)))
  const lobe=clamp(float(0.54).add(vUV.y.mul(0.42)).add(turb.mul(0.58)),0,1)
  const groundFade=smoothstep(0.015,0.14,vAlt)
  const aerosolCol=vCol.rgb.mul(mix(float(0.62),float(1.18),lobe)).mul(day)
  const aerosolAlpha=billow.mul(vMeta.z).mul(groundFade)

  // Crisp faceted stone silhouette with sunlit top bevel (kind === 2)
  const stoneMask=vMeta.y.greaterThanEqual(2).and(vMeta.y.lessThan(3))
  const stoneEdge=abs(vUV.x.mul(1.15).sub(vUV.y.mul(0.22))).add(abs(vUV.y.mul(0.92).add(vUV.x.mul(0.32))))
  const stoneLit=smoothstep(-0.35,0.45,vUV.y.add(vUV.x.mul(0.35)))
  const stoneCol=vCol.rgb.mul(mix(float(0.55),float(1.48),stoneLit)).mul(day)
  const stoneAlpha=float(1).sub(smoothstep(0.68,1.02,stoneEdge)).mul(vMeta.z)

  const finalCol=stoneMask.select(stoneCol,aerosolCol)
  const finalAlpha=clamp(stoneMask.select(stoneAlpha,aerosolAlpha),0,1)
  if(world.glFinish){
    m.fragmentNode=vec4(finalCol.mul(1.12),finalAlpha)
  }else{
    m.colorNode=finalCol
    m.opacityNode=finalAlpha
  }

  const mesh=new T.Mesh(geo,m)
  mesh.name='Road / realism dust spray gravel'
  mesh.frustumCulled=false
  mesh.renderOrder=12
  mesh.castShadow=false
  mesh.receiveShadow=false
  mesh.visible=true
  mesh.userData.noSun=true
  mesh.userData.bakedOrigin=true

  function upload(packed){
    const count=Math.min(maxCount,packed.count|0)
    if(count>0){
      posSizeArr.set(packed.posSize.subarray(0,count*4))
      velMetaArr.set(packed.velMeta.subarray(0,count*4))
      colorArr.set(packed.colorAlpha.subarray(0,count*4))
      aPosSize.clearUpdateRanges(); aPosSize.addUpdateRange(0,count*4); aPosSize.needsUpdate=true
      aVelMeta.clearUpdateRanges(); aVelMeta.addUpdateRange(0,count*4); aVelMeta.needsUpdate=true
      aColor.clearUpdateRanges(); aColor.addUpdateRange(0,count*4); aColor.needsUpdate=true
    }
    geo.instanceCount=count
    mesh.visible=count>0
    return count
  }

  return {mesh,geo,maxCount,upload,dispose(){geo.dispose();quad.dispose();m.dispose()}}
}

const wheelWorld=new T.Vector3()
function buildParticleFrame(v,r,auto,time,dt,compact,forcedWet){
  const car=auto.car
  const yaw=car.rotation.y
  const grade=Math.tan(r.pitch)
  const [windX,windZ]=valleyWind(v.s||0,time)
  const carX=car.position.x,carY=car.position.y,carZ=car.position.z-v.origin
  const speed=v.speed||0
  const ux=v.assistance?speed:(v.longitudinal??speed)
  const uy=v.assistance?0:(v.lateral??0)
  // Forward is (-sin(yaw), -cos(yaw)); left is (-cos(yaw), sin(yaw))
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const carVx=-ux*s-uy*c,carVz=-ux*c+uy*s
  const rTread=v.chassis?.tread??tread
  const wheels=[]
  for(let i=0;i<4;i++){
    const wObj=auto.wheels?.[i]
    const ty=v.tyres?.[i]
    if(wObj?.steering){
      wheelWorld.copy(wObj.steering.position)
      wheelWorld.y-=rTread-.01
      wheelWorld.applyQuaternion(car.quaternion)
      const wx=wheelWorld.x+car.position.x
      const wy=wheelWorld.y+car.position.y
      const wz=wheelWorld.z+car.position.z-v.origin
      const fallbackWet=Math.max(forcedWet?0.88:0,(r.falls||0)*0.95,(v.screen?.wet||0)*0.86,(v.screen?.mist||0)*0.9)
      const fallbackSoil=ty?.soil??(v.loose||0)
      const fallbackSnow=(r.branch==='pass'?1:r.snow||0)*fallbackSoil
      wheels.push({
        x:wx,y:wy,z:wz,
        soil:fallbackSoil,
        wetness:ty?.wetness??fallbackWet,
        snowAmt:ty?.snowAmt??fallbackSnow,
        surfaceId:ty?.surfaceId??0,
        slipLat:ty?.slipLat??(i%2===0?(v.frontSlip||0):(v.rearSlip||0)),
        slipLong:ty?.slipLong??0,
        spin:ty?.spin??(i%2===1?(v.wheelspin||0):0),
        load:ty?.load??2.45,
        gradeZ:grade
      })
    }
  }
  return {
    dt,origin:v.origin||0,compact,
    carX,carY,carZ,carYaw:yaw,carVx,carVz,
    halfW:(v.chassis?.width??1.61)*0.5,
    halfH:v.chassis?.height??1.12,
    halfL:v.chassis?2.35:2.02,
    windX,windZ,wheels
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

  const hasRealism=!!world.realism
  let pBudget=realismParticleBudget(quality,compactGraphics||!!world.glFinish)
  let realismLayer=hasRealism?createRealismParticleLayer(world,pBudget):null
  let realismSim=hasRealism?new RealismParticleSim(pBudget):null
  if(realismLayer){
    group.add(realismLayer.mesh)
    world.realismWorker?.initParticles(pBudget)
  }

  let previous,stamp
  return {
    group,
    get realismMesh(){return realismLayer?.mesh??null},
    realismCount:0,
    realismBudget:pBudget,
    update(v,r,time,tier){
      const dt=time-previous
      previous=time
      const next=weatherBudget(tier)
      if(next!==budget){
        g.geometry.dispose()
        budget=next
        tracks=new Tracks(next)
        g=new Quads(next)
        obj.geometry=g.geometry
        if(realismLayer){
          const nextP=realismParticleBudget(tier,compactGraphics||!!world.glFinish)
          if(nextP!==pBudget){
            group.remove(realismLayer.mesh)
            realismLayer.dispose()
            pBudget=nextP
            this.realismBudget=pBudget
            realismLayer=createRealismParticleLayer(world,pBudget)
            realismSim=new RealismParticleSim(pBudget)
            group.add(realismLayer.mesh)
            world.realismWorker?.initParticles(pBudget)
          }
        }
      }
      const reset=dt<0||dt>.55||v.screen!==stamp||v.intro
      if(reset){
        tracks.reset()
        realismSim?.reset()
        world.realismWorker?.resetParticles()
      }
      stamp=v.screen
      const stepDt=dt>0&&dt<.55?dt:0
      const useRealismParticles=!!(world.realism?.particles&&realismLayer)

      g.begin(budget,v.origin)
      const fall=v.screen?.snow??flurry(r)
      if(!v.intro){
        // Keep rubber skid marks 100% intact; suppress only legacy crude dust/vapour when instanced realism particles are ON.
        tracks.update(v,r,world.auto,time,stepDt,g,world.light.dir?.value,useRealismParticles)
        flurryField(v,r,world.auto,time,fall,g)
      }
      const baseCount=g.submit()
      obj.visible=baseCount>0

      let pCount=0
      if(useRealismParticles&&!v.intro){
        const compact=compactGraphics||!!world.glFinish
        const worker=world.realismWorker
        const ready=worker?.stats.workerActive?worker.consumeParticles():null
        // Skip particle step & worker wakeup completely when idle on dry low-slip asphalt!
        const hasActivity=this.realismCount>0||!!ready?.count||!!world.realism.wet||
          (v.loose||0)>0.08||(v.wheelspin||0)>0.2||(v.screen?.wet||0)>0.12||(v.screen?.mist||0)>0.12||
          (r.falls||0)>0.12||(r.snow||0)>0.15||
          Math.abs(v.rearSlip||0)>0.08||Math.abs(v.frontSlip||0)>0.12
        if(!hasActivity){
          realismLayer.geo.instanceCount=0
          realismLayer.mesh.visible=false
        }else{
          const frame=buildParticleFrame(v,r,world.auto,time,stepDt,compact,!!world.realism.wet)
          if(worker?.stats.workerActive){
            if(ready){
              pCount=realismLayer.upload(ready)
              if(ready.carHits)v.particleCarHits=(v.particleCarHits||0)+ready.carHits
            }else{
              const packed=realismSim.stepAndPack(frame)
              pCount=realismLayer.upload(packed)
              if(packed.carHits)v.particleCarHits=(v.particleCarHits||0)+packed.carHits
              worker.stats.particleFallbackSteps++
            }
            if(stepDt>0)worker.submitParticles(frame,pBudget)
          }else{
            const packed=realismSim.stepAndPack(frame)
            pCount=realismLayer.upload(packed)
            if(packed.carHits)v.particleCarHits=(v.particleCarHits||0)+packed.carHits
            if(worker){
              worker.stats.particleFallbackSteps++
              if(worker.enabled&&stepDt>0)worker.submitParticles(frame,pBudget)
            }
          }
        }
      }else if(realismLayer){
        realismLayer.geo.instanceCount=0
        realismLayer.mesh.visible=false
      }

      this.realismCount=pCount
      this.count=baseCount+pCount
      this.skids=tracks.n
    }
  }
}
