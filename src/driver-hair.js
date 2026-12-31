// Real-time mesh-2-hair short hair cards for the driver (portrait.glb, Round 15):
//   - Loads baked V-cambered short hair cards from public/models/driver-hair.glb paired with
//     its 8-column multi-fiber strandStripAtlas (public/textures/driver-hair-strip.webp),
//     shaded with dark espresso anisotropic Kajiya-Kay / Marschner TSL shading & gentle wind flutter.
//   - Two-pass Apple Silicon Early-Z core (Pass A) + continuous-alpha crown/nape wisps (Pass B),
//     parented to the driver's head pivot (`top` inside `look`), so `look.visible = !v.cockpit`
//     keeps cockpit cadence cost at 0.00 ms!
//   - Preserves the previous procedural mipmapped driver hair behind `?hair=legacy` (or when no
//     baked driver-hair.glb is supplied in unit tests).
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,LinearFilter,LinearMipmapLinearFilter,
  Mesh,MeshBasicNodeMaterial,NoColorSpace,RGBAFormat,Sphere,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,modelWorldMatrix,normalGeometry,normalWorld,positionGeometry,positionWorld,
  texture,uniform,uv,varying,vec3,vec4,wgslFn
} from 'three/tsl'

const {PI,sin,cos,sqrt,max,min,abs}=Math

function useLegacyHair(){
  try{
    return typeof location!=='undefined'&&new URLSearchParams(location.search).get('hair')==='legacy'
  }catch{return false}
}

function prng(seed){
  let a=seed>>>0
  return ()=>{
    a=(a+0x6D2B79F5)>>>0
    let t=Math.imul(a^(a>>>15),1|a)
    t=(t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/4294967296
  }
}

function buildShortHairAtlas(){
  const W=256,H=256
  const r=new Float32Array(W*H),g=new Float32Array(W*H),b=new Float32Array(W*H),a=new Float32Array(W*H)
  const rand=prng(19690427)
  for(let i=0;i<52;i++){
    const depth=0.22+0.78*(i/51)
    const u0=0.16+0.68*rand()
    const waveAmp=0.010+0.024*rand()
    const waveFreq=0.45+0.55*rand()
    const phase=rand()*PI*2
    const drift=(rand()-0.5)*0.08
    const rootY=(rand()*0.12)*H
    const tipY=(0.54+0.44*rand())*H
    const len=max(1,tipY-rootY)
    const baseW=1.35+0.85*rand()
    const shade=0.68+0.32*rand()
    const shift=0.18+0.64*rand()
    for(let y=Math.max(0,Math.floor(rootY));y<=Math.min(H-1,Math.ceil(tipY));y++){
      const t=(y-rootY)/len
      const cx=Math.max(10,Math.min(W-11,(u0+drift*t*t+sin(t*waveFreq*PI*2+phase)*waveAmp*t)*W))
      const rf=min(1,t/0.20),tf=Math.pow(max(0,min(1,(1-t)/0.44)),1.15)
      const hw=max(0.55,baseW*(1-0.72*t*t))
      const cov=rf*tf*(0.66+0.34*depth)
      for(let x=Math.max(4,Math.floor(cx-hw-2.0));x<=Math.min(W-5,Math.ceil(cx+hw+2.0));x++){
        const d=abs(x-cx)
        const prof=max(0,1-(d/(hw+1.0))**2)
        if(prof<0.01)continue
        const sa=min(1,prof*cov)
        const idx=y*W+x
        const pa=a[idx],oa=sa+pa*(1-sa)
        if(oa>1e-5){
          const wn=sa/oa,wo=pa*(1-sa)/oa
          r[idx]=shade*wn+r[idx]*wo
          g[idx]=depth*wn+g[idx]*wo
          b[idx]=shift*wn+b[idx]*wo
          a[idx]=oa
        }
      }
    }
  }
  const out=new Uint8Array(W*H*4)
  for(let i=0;i<W*H;i++){
    out[i*4]=Math.round(min(1,r[i])*255)
    out[i*4+1]=Math.round(min(1,g[i])*255)
    out[i*4+2]=Math.round(min(1,b[i])*255)
    out[i*4+3]=Math.round(min(1,a[i])*255)
  }
  const tex=new DataTexture(out,W,H,RGBAFormat,UnsignedByteType)
  tex.colorSpace=NoColorSpace
  tex.minFilter=LinearMipmapLinearFilter
  tex.magFilter=LinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

function driverScalpR(az,y){
  const back=max(0,-cos(az)),side=abs(sin(az)),front=max(0,cos(az))
  const dyTop=max(0,(y-0.175)/0.094)
  const dome=sqrt(max(0.06,1-dyTop*dyTop))
  const lowerTaper=y<0.15?1-(0.15-y)*1.4:1
  return (0.113*back*back+0.088*side*side+0.080*front*front)*dome*lowerTaper+0.002
}

// PBR-matched dark-espresso anisotropic driver hair shading (strict ascending smoothstep bounds for Metal MSL!)
const driverHairShade=wgslFn(`
fn dHair(
  wPos:vec3f,nW:vec3f,sT:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f,
  skyBounce:vec3f,tex:vec4f,hData:vec2f,gold:f32
)->vec3f{
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let N=normalize(nW);
  let T=normalize(sT+N*(tex.b-.5)*.24);
  let vCoord=hData.x;
  let seed=hData.y;
  let rootCol=vec3f(.013,.0092,.0064);
  let tipCol=vec3f(.026,.0185,.0128)*(.86+.28*tex.r)*(.94+.12*seed);
  let pigment=mix(rootCol,tipCol,smoothstep(.12,.96,vCoord));
  let occ=.72+.28*tex.g;

  let nl=dot(N,L);
  let sinTi=clamp(dot(L,T),-.98,.98);
  let sinTo=clamp(dot(V,T),-.98,.98);
  let th=(sinTi+sinTo)*.54;
  let dR=(th+.08)/.28;
  let mR=exp(-.5*dR*dR);
  let sunNeutral=mix(sunCol,vec3f(dot(sunCol,vec3f(.30,.55,.15))),.52);
  let lobeR=vec3f(.0055,.0044,.0034)*mR*smoothstep(-.20,.70,nl)*occ;
  let back=pow(max(0.,dot(-V,L)+.22)/1.22,3.4)*pow(1.-abs(dot(N,V)),2.2);
  let lobeTT=vec3f(.0038,.0026,.0018)*back*smoothstep(.45,1.,vCoord)*(.30+.46*gold);

  let diff=pigment*(.36+.64*max(0.,nl))*occ;
  let amb=pigment*skyBounce*(.58+.42*clamp(N.y*.5+.5,0.,1.))*occ*1.35;
  return sunNeutral*(diff+lobeR+lobeTT)+amb;
}`)

// Silky mipmapped continuous anti-aliased outer crown & nape lock alpha (zero binary hash-marks or sawtooth nape!)
const driverHairAlpha=wgslFn(`
fn dHairAlpha(alpha:f32,vCoord:f32,uCoord:f32,cols:f32)->f32{
  let rootFade=smoothstep(.00,.14,vCoord);
  let tipFade=pow(1.-smoothstep(.34,1.,vCoord),1.15);
  let uCol=fract(uCoord*cols);
  let uCenter=abs(uCol-.5)*2.;
  let tipW=mix(1.,.26,smoothstep(.48,1.,vCoord));
  let edgeFade=1.-smoothstep(tipW*.54,tipW,uCenter);
  let strand=smoothstep(.04,.52,alpha);
  return clamp(strand*rootFade*tipFade*edgeFade*.95,0.,1.);
}`)

// Dense inner shingle base (low threshold 0.16 + pointed tips eliminates polka-dot scalp holes & aliased hash-marks!)
const driverCoreAlpha=wgslFn(`
fn dHairCore(alpha:f32,vCoord:f32,uCoord:f32)->f32{
  let rootFade=mix(.92,1.,smoothstep(.00,.06,vCoord));
  let tipFade=1.-smoothstep(.68,1.,vCoord);
  let uCol=fract(uCoord*8.);
  let uCenter=abs(uCol-.5)*2.;
  let tipW=mix(1.,.28,smoothstep(.54,1.,vCoord));
  let edgeFade=1.-smoothstep(tipW*.72,tipW,uCenter);
  return step(.16,alpha*rootFade*tipFade*edgeFade);
}`)

function extractDriverPrimitives(scene){
  if(!scene)return null
  const meshes=[]
  scene.traverse(o=>{if(o.isMesh&&o.geometry)meshes.push(o)})
  if(!meshes.length)return null
  const meta=meshes[0].userData||scene.userData||{}
  return {
    coreGeo:meshes[0].geometry,
    wispGeo:meshes[1]?.geometry||null,
    coarseCoreCount:meta.coarseCoreCount||0,
    coarseWispCount:meta.coarseWispCount||0,
    meta
  }
}

export function driverHair(portrait,light,bakedScene=null,stripAtlasTex=null){
  const windU=uniform(0),timeU=uniform(0)
  const sunDir=light?.dir??uniform(new Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=light?.sunColor??uniform(new Vector3(1.5,1.25,0.9))
  const gold=light?.gold??uniform(0)
  const skyBounce=varying(light?.indirect?light.indirect(normalWorld):vec3(0.55,0.62,0.74))

  // Path 1: Baked mesh-2-hair short hair cards (.glb) + 8-column strandStripAtlas (.webp)
  const parsed=!useLegacyHair()?extractDriverPrimitives(bakedScene):null
  if(parsed?.coreGeo){
    const {coreGeo,wispGeo,coarseCoreCount,coarseWispCount,meta}=parsed
    const sphere=new Sphere(new Vector3(0,0.18,-0.02),0.16)
    coreGeo.boundingSphere=sphere
    coreGeo.userData.fullCount=coarseCoreCount
    if(coarseCoreCount>0&&coarseCoreCount<coreGeo.index.count){
      coreGeo.setDrawRange(coarseCoreCount,coreGeo.index.count-coarseCoreCount)
    }
    if(wispGeo){
      wispGeo.boundingSphere=sphere
      wispGeo.userData.fullCount=coarseWispCount
      if(coarseWispCount>0&&coarseWispCount<wispGeo.index.count){
        wispGeo.setDrawRange(coarseWispCount,wispGeo.index.count-coarseWispCount)
      }
    }
    const atlas=stripAtlasTex??buildShortHairAtlas()
    const makeMat=translucent=>{
      const m=new MeshBasicNodeMaterial({
        side:DoubleSide,
        transparent:translucent,
        depthWrite:!translucent,
        alphaTest:translucent?0:0.34
      })
      m.map=atlas
      const uvNode=uv()
      const hData=varying(attribute('_hair_data','vec4'))
      const sTan=varying(modelWorldMatrix.mul(vec4(attribute('tangent','vec4').xyz,0)).xyz).normalize()
      const texSample=texture(atlas,uvNode)
      const flutter=timeU.mul(14).add(positionGeometry.x.mul(37)).add(positionGeometry.z.mul(29)).sin()
        .mul(hData.x.mul(hData.x)).mul(windU).mul(0.0022)
      m.positionNode=positionGeometry.add(vec3(flutter,flutter.mul(0.3),flutter.mul(-0.6)))
      if(translucent){
        m.opacityNode=driverHairAlpha(texSample.a,hData.x,uvNode.x,8)
      }else{
        m.maskNode=driverCoreAlpha(texSample.a,hData.x,uvNode.x).greaterThan(0.5)
      }
      m.colorNode=driverHairShade(
        positionWorld,normalWorld,sTan,cameraPosition,sunDir,sunCol,skyBounce,texSample,hData.xz,gold
      )
      return m
    }

    const mesh=new Mesh(coreGeo,makeMat(false))
    mesh.name='DriverHair'
    mesh.castShadow=true
    mesh.receiveShadow=false
    mesh.renderOrder=2
    portrait.add(mesh)

    const wisps=wispGeo?new Mesh(wispGeo,makeMat(true)):null
    if(wisps){
      wisps.name='DriverHairWisps'
      wisps.castShadow=false
      wisps.receiveShadow=false
      wisps.renderOrder=3
      portrait.add(wisps)
    }

    return {
      mesh,
      wisps,
      geometry:coreGeo,
      wispGeometry:wispGeo,
      mode:'mesh-2-hair',
      count:meta.totalCards||295,
      update(v){
        const spd=v.speed??0
        windU.value=max(0,min(1,spd/26))*(v.open!==false||!!v.chassis?1:0.25)
        timeU.value=v.time??v.wishTime??0
      }
    }
  }

  // Path 2: Legacy procedural short hair cards (`?hair=legacy` or unit tests without GLB)
  const rand=prng(19690511)
  const atlas=buildShortHairAtlas()
  const SEGS=3,COLS=2
  const pos=[],nrm=[],tan=[],uvs=[],meta=[],idx=[]
  let cardCount=0

  function addCard(az,y,len,width,lift){
    const r0=driverScalpR(az,y)+0.0010
    const sx=sin(az)*r0,sz=cos(az)*r0
    if(sz>0.032&&y<0.205)return
    if(abs(sx)>0.064&&y<0.165&&sz>-0.025)return
    const seed=rand()
    const base=pos.length/3
    const partSign=sx>=0?1:-1
    let px=sx,py=y,pz=sz
    let dx=partSign*0.24*(y>0.20?1:0.42)+(rand()-0.5)*0.28
    let dy=-0.62+(y>0.21?0.34:0)+(sz>0?0.38:0)
    let dz=-0.68+(rand()-0.5)*0.24
    const dLen=Math.hypot(dx,dy,dz)||1
    dx/=dLen;dy/=dLen;dz/=dLen

    let nx=sin(az),ny=max(0.05,(y-0.14)*6.0),nz=cos(az)
    const nLen=Math.hypot(nx,ny,nz)||1
    nx/=nLen;ny/=nLen;nz/=nLen
    let bx=dy*nz-dz*ny,by=dz*nx-dx*nz,bz=dx*ny-dy*nx
    const bLen=Math.hypot(bx,by,bz)||1
    bx/=bLen;by/=bLen;bz/=bLen

    for(let k=0;k<=SEGS;k++){
      const t=k/SEGS
      const curveLift=lift*sin(t*PI*0.78)-0.004*t*t
      let cx=px+dx*(len*t)+nx*curveLift
      const sideLift=max(0,min(1,(abs(cx)-0.028)/0.032))*0.014
      const cy=max(0.112+sideLift,py+dy*(len*t)+ny*curveLift-0.004*t*t)
      let cz=pz+dz*(len*t)+nz*curveLift
      const rStep=Math.hypot(cx,cz)||1e-4
      const rMin=driverScalpR(Math.atan2(cx,cz),cy)+0.001
      if(rStep<rMin){cx*=rMin/rStep;cz*=rMin/rStep}
      const hw=width*0.5*(0.52+0.64*sin(t*PI*0.70))*(1-0.52*t*t)
      for(let c=0;c<COLS;c++){
        const side=c===0?-1:1
        pos.push(cx+bx*side*hw,max(0.110+sideLift,cy+by*side*hw),cz+bz*side*hw)
        nrm.push(nx,ny,nz)
        tan.push(dx,dy,dz)
        uvs.push(c,t)
        meta.push(t,seed)
      }
      if(k<SEGS){
        const r0i=base+k*COLS,r1i=base+(k+1)*COLS
        idx.push(r0i,r1i,r0i+1,r0i+1,r1i,r1i+1)
      }
    }
    cardCount++
  }

  for(let i=0;i<116;i++){
    const f=(i+0.5)/116
    const az=(-1+2*f)*PI+(rand()-0.5)*0.12
    const y=0.200+0.054*rand()
    addCard(az,y,0.036+0.016*rand(),0.0135+0.0038*rand(),0.0022+0.0028*rand())
  }
  for(const yTier of [0.198,0.178,0.158,0.138,0.122]){
    const n=yTier>0.15?54:42
    for(let i=0;i<n;i++){
      const f=(i+0.5)/n
      const az=PI*0.24+f*PI*1.52+(rand()-0.5)*0.10
      const len=yTier<0.132?0.020+0.008*rand():0.034+0.015*rand()
      const lift=yTier<0.132?0.0012+0.0014*rand():0.0020+0.0024*rand()
      addCard(az,yTier+(rand()-0.5)*0.008,len,0.0130+0.0036*rand(),lift)
    }
  }

  const geo=new BufferGeometry()
  geo.setAttribute('position',new BufferAttribute(new Float32Array(pos),3))
  geo.setAttribute('normal',new BufferAttribute(new Float32Array(nrm),3))
  geo.setAttribute('strandTangent',new BufferAttribute(new Float32Array(tan),3))
  geo.setAttribute('uv',new BufferAttribute(new Float32Array(uvs),2))
  geo.setAttribute('hairMeta',new BufferAttribute(new Float32Array(meta),2))
  geo.setIndex(idx)
  geo.boundingSphere=new Sphere(new Vector3(0,0.18,-0.02),0.16)

  const mat=new MeshBasicNodeMaterial({side:DoubleSide,transparent:true,depthWrite:false})
  mat.map=atlas
  const uvNode=uv()
  const hMeta=varying(attribute('hairMeta','vec2'))
  const sTan=varying(attribute('strandTangent','vec3'))
  const texSample=texture(atlas,uvNode)
  const flutter=timeU.mul(14).add(positionGeometry.x.mul(37)).add(positionGeometry.z.mul(29)).sin()
    .mul(hMeta.x.mul(hMeta.x)).mul(windU).mul(0.0025)
  mat.positionNode=positionGeometry.add(vec3(flutter,flutter.mul(0.3),flutter.mul(-0.6)))
  mat.opacityNode=driverHairAlpha(texSample.a,hMeta.x,uvNode.x,1)
  mat.colorNode=driverHairShade(
    positionWorld,normalWorld,sTan,cameraPosition,sunDir,sunCol,skyBounce,texSample,hMeta,gold
  )

  const mesh=new Mesh(geo,mat)
  mesh.name='DriverHair'
  mesh.castShadow=true
  mesh.receiveShadow=false
  mesh.renderOrder=2
  portrait.add(mesh)
  return {
    mesh,
    wisps:null,
    geometry:geo,
    mode:'legacy',
    count:cardCount,
    update(v){
      const spd=v.speed??0
      windU.value=max(0,min(1,spd/26))*(v.open!==false||!!v.chassis?1:0.25)
      timeU.value=v.time??v.wishTime??0
    }
  }
}
