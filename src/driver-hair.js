// Layered short textured hair cards for the driver (portrait.glb).
// Self-contained procedural 256x256 DataTexture (0 KB network cost, instant, Node-testable).
// Parented to the driver's head pivot (`top` inside `look`), so `look.visible = !v.cockpit`
// hides it completely in cockpit views (0.00 ms cockpit cadence cost).
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,LinearFilter,
  Mesh,MeshBasicNodeMaterial,NoColorSpace,RGBAFormat,Sphere,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,normalWorld,positionGeometry,positionWorld,
  texture,uniform,uv,varying,vec3,wgslFn
} from 'three/tsl'

const {PI,sin,cos,sqrt,max,min,abs}=Math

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
  // 96 dense silky tapered short dark strands for smooth continuous-alpha layering (zero stipple dots!)
  for(let i=0;i<96;i++){
    const depth=0.22+0.78*(i/95)
    const u0=0.12+0.76*rand()
    const waveAmp=0.008+0.020*rand()
    const waveFreq=0.45+0.55*rand()
    const phase=rand()*PI*2
    const drift=(rand()-0.5)*0.06
    const rootY=(rand()*0.14)*H
    const tipY=(0.48+0.48*rand())*H
    const len=max(1,tipY-rootY)
    const baseW=0.58+0.42*rand()
    const shade=0.68+0.32*rand()
    const shift=0.18+0.64*rand()
    for(let y=Math.max(0,Math.floor(rootY));y<=Math.min(H-1,Math.ceil(tipY));y++){
      const t=(y-rootY)/len
      const cx=Math.max(8,Math.min(W-9,(u0+drift*t*t+sin(t*waveFreq*PI*2+phase)*waveAmp*t)*W))
      const rf=min(1,t/0.22),tf=Math.pow(max(0,min(1,(1-t)/0.44)),1.10)
      const hw=max(0.40,baseW*(1-0.68*t*t))
      const cov=rf*tf*(0.62+0.36*depth)
      for(let x=Math.max(4,Math.floor(cx-hw-1.4));x<=Math.min(W-5,Math.ceil(cx+hw+1.4));x++){
        const d=abs(x-cx)
        const prof=max(0,1-(d/(hw+0.75))**2)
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
  tex.minFilter=LinearFilter
  tex.magFilter=LinearFilter
  tex.generateMipmaps=false
  tex.needsUpdate=true
  return tex
}

// Exact measured radial envelope of portrait.glb hair region (face=+Z, back=-Z):
// back (az=±π) = 0.112 m @ y=0.16, 0.111 @ y=0.20, 0.085 @ y=0.24; side = 0.088/0.087/0.066 m.
function driverScalpR(az,y){
  const back=max(0,-cos(az)),side=abs(sin(az)),front=max(0,cos(az))
  const dyTop=max(0,(y-0.175)/0.094)
  const dome=sqrt(max(0.06,1-dyTop*dyTop))
  const lowerTaper=y<0.15?1-(0.15-y)*1.4:1
  return (0.113*back*back+0.088*side*side+0.080*front*front)*dome*lowerTaper+0.002
}

const driverHairShade=wgslFn(`
fn dHair(
  wPos:vec3f,nW:vec3f,sT:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f,
  skyBounce:vec3f,tex:vec4f,hData:vec2f,gold:f32
)->vec3f{
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let N=normalize(nW);
  let T=normalize(sT+N*(tex.b-.5)*.22);
  let vCoord=hData.x;
  let seed=hData.y;
  // Desaturated cool dark espresso-charcoal (zero orange-copper glint under low golden sun!)
  let rootCol=vec3f(.0020,.0019,.0018);
  let tipCol=vec3f(.0046,.0041,.0036)*(.82+.32*tex.r)*(.88+.22*seed);
  let pigment=mix(rootCol,tipCol,smoothstep(.24,.96,vCoord));
  let occ=.54+.46*tex.g;

  let nl=dot(N,L);
  let sinTi=clamp(dot(L,T),-.99,.99);
  let sinTo=clamp(dot(V,T),-.99,.99);
  let th=.5*(asin(sinTi)+asin(sinTo));
  // Neutral graphite-silver cuticle R sheen (cool enough to prevent orange shift)
  let dR=(th+.08)/.24;
  let mR=exp(-.5*dR*dR);
  let sunNeutral=mix(sunCol,vec3f(dot(sunCol,vec3f(.30,.55,.15))),.62);
  let lobeR=vec3f(.0092,.0090,.0088)*mR*smoothstep(-.20,.70,nl)*occ;
  // Subtle desaturated backlit tip halo (zero orange feathers)
  let back=pow(max(0.,dot(-V,L)+.18)/1.18,4.0)*pow(1.-abs(dot(N,V)),2.6);
  let lobeTT=vec3f(.0075,.0065,.0055)*back*smoothstep(.58,1.,vCoord)*(.25+.45*gold);

  let diff=pigment*(.26+.74*max(0.,nl))*occ;
  let amb=pigment*skyBounce*(.52+.48*clamp(N.y*.5+.5,0.,1.))*occ;
  return sunNeutral*(diff+lobeR+lobeTT)+amb;
}`)

// Smooth continuous anti-aliased strand alpha (ZERO IGN stipple dots on crown or nape!)
const driverHairAlpha=wgslFn(`
fn dHairAlpha(alpha:f32,vCoord:f32,uCoord:f32)->f32{
  let rootFade=smoothstep(.00,.20,vCoord);
  let tipFade=pow(smoothstep(1.,.36,vCoord),1.12);
  let edgeFade=smoothstep(.04,.20,uCoord)*smoothstep(.96,.80,uCoord);
  let strand=smoothstep(.06,.76,alpha);
  return clamp(strand*rootFade*tipFade*edgeFade*.92,0.,1.);
}`)

export function driverHair(portrait,light){
  const rand=prng(19690511)
  const atlas=buildShortHairAtlas()
  const SEGS=3,COLS=2
  const pos=[],nrm=[],tan=[],uvs=[],meta=[],idx=[]
  let cardCount=0

  function addCard(az,y,len,width,lift){
    // Sit softly along scalp profile so short tufts blend smoothly with sculpted hair
    const r0=driverScalpR(az,y)+0.0012
    const sx=sin(az)*r0,sz=cos(az)*r0
    if(sz>0.032&&y<0.205)return
    if(abs(sx)>0.064&&y<0.165&&sz>-0.025)return
    const seed=rand()
    const base=pos.length/3
    // Flow direction: backward (-Z) and downward (-Y) with slight natural parting
    const partSign=sx>=0?1:-1
    let px=sx,py=y,pz=sz
    let dx=partSign*0.18*(y>0.21?1:0.35)+(rand()-0.5)*0.22
    let dy=-0.72+(y>0.22?0.26:0)+(sz>0?0.35:0)
    let dz=-0.62+(rand()-0.5)*0.22
    const dLen=Math.hypot(dx,dy,dz)||1
    dx/=dLen;dy/=dLen;dz/=dLen

    let nx=sin(az),ny=max(0.05,(y-0.14)*6.0),nz=cos(az)
    const nLen=Math.hypot(nx,ny,nz)||1
    nx/=nLen;ny/=nLen;nz/=nLen
    // Tangent across card width
    let bx=dy*nz-dz*ny,by=dz*nx-dx*nz,bz=dx*ny-dy*nx
    const bLen=Math.hypot(bx,by,bz)||1
    bx/=bLen;by/=bLen;bz/=bLen

    for(let k=0;k<=SEGS;k++){
      const t=k/SEGS
      const curveLift=lift*sin(t*PI*0.85)-0.005*t*t
      let cx=px+dx*(len*t)+nx*curveLift
      // Hard hairline floor above bare nape skin (nape center >= 0.112 m, behind-ear sides >= 0.126 m!)
      const sideLift=max(0,min(1,(abs(cx)-0.028)/0.032))*0.014
      const cy=max(0.112+sideLift,py+dy*(len*t)+ny*curveLift-0.004*t*t)
      let cz=pz+dz*(len*t)+nz*curveLift
      const rStep=Math.hypot(cx,cz)||1e-4
      const rMin=driverScalpR(Math.atan2(cx,cz),cy)+0.001
      if(rStep<rMin){cx*=rMin/rStep;cz*=rMin/rStep}
      const hw=width*0.5*(0.58+0.58*sin(t*PI*0.72))*(1-0.46*t*t)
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

  // Crown layered fine tapered strands (denser silky coverage, smooth soft silhouette)
  for(let i=0;i<112;i++){
    const f=(i+0.5)/112
    const az=(-1+2*f)*PI+(rand()-0.5)*0.16
    const y=0.208+0.048*rand()
    addCard(az,y,0.024+0.013*rand(),0.0072+0.0030*rand(),0.0008+0.0013*rand())
  }
  // Mid/back occipital & temple coverage strictly ABOVE the nape hairline (zero dots on bare neck skin!)
  for(const yTier of [0.198,0.176,0.156,0.136,0.122]){
    const n=yTier>0.15?64:50
    for(let i=0;i<n;i++){
      const f=(i+0.5)/n
      const az=PI*0.26+f*PI*1.48+(rand()-0.5)*0.12
      const len=yTier<0.13?0.013+0.006*rand():0.022+0.012*rand()
      addCard(az,yTier+(rand()-0.5)*0.009,len,0.0068+0.0028*rand(),0.0007+0.0012*rand())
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

  const windU=uniform(0),timeU=uniform(0)
  const sunDir=light?.dir??uniform(new Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=light?.sunColor??uniform(new Vector3(1.5,1.25,0.9))
  const gold=light?.gold??uniform(0)
  const skyBounce=varying(light?.indirect?light.indirect(normalWorld):vec3(0.55,0.62,0.74))

  const mat=new MeshBasicNodeMaterial({side:DoubleSide,transparent:true,depthWrite:false})
  mat.map=atlas
  const uvNode=uv()
  const hMeta=varying(attribute('hairMeta','vec2'))
  const sTan=varying(attribute('strandTangent','vec3'))
  const texSample=texture(atlas,uvNode)
  const flutter=timeU.mul(14).add(positionGeometry.x.mul(37)).add(positionGeometry.z.mul(29)).sin()
    .mul(hMeta.x.mul(hMeta.x)).mul(windU).mul(0.0020)
  mat.positionNode=positionGeometry.add(vec3(flutter,flutter.mul(0.3),flutter.mul(-0.6)))
  mat.opacityNode=driverHairAlpha(texSample.a,hMeta.x,uvNode.x)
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
    geometry:geo,
    count:cardCount,
    update(v){
      const spd=v.speed??0
      windU.value=max(0,min(1,spd/26))*(v.open!==false||!!v.chassis?1:0.25)
      timeU.value=v.time??v.wishTime??0
    }
  }
}
