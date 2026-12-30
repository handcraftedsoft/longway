// Multi-layer textured hair-card groom, Catmull-Rom smooth spline ribbons,
// real-time Verlet open-top wind simulation, dual-scattering self-shadowing,
// and physical Marschner (R / TT / TRT) TSL shader for Sofia in Endless Road.
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,Matrix4,Mesh,
  MeshStandardNodeMaterial,NoColorSpace,RGBAFormat,Sphere,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,float,modelWorldMatrix,normalWorld,positionWorld,
  screenCoordinate,texture,uniform,uv,varying,vec2,vec3,vec4,wgslFn
} from 'three/tsl'
import {compactGraphics} from '../picture.js'
import {smooth} from '../math.js'

const SIM_SEGS=8   // 9 Verlet physics nodes per lock (ultra-fast CPU)
const DRAW_SEGS=16 // 16 Catmull-Rom interpolated segments per ribbon (silky continuous curves)
const COLS=3       // 3 crosswise vertices (left edge, proud camber spine, right edge)
const {PI,sin,cos,sqrt,abs,max,min}=Math

function prng(seed){
  let a=seed>>>0
  return ()=>{
    a=(a+0x6D2B79F5)>>>0
    let t=Math.imul(a^(a>>>15),1|a)
    t=(t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/4294967296
  }
}

let fallbackTex
function defaultAtlas(){
  if(!fallbackTex){
    fallbackTex=new DataTexture(new Uint8Array([215,190,128,220]),1,1,RGBAFormat,UnsignedByteType)
    fallbackTex.colorSpace=NoColorSpace
    fallbackTex.needsUpdate=true
  }
  return fallbackTex
}

// Measured radial profile of Sofia's scalp & inner hair shell in head-local metres.
// Roots sit slightly INSIDE this shell so flat top card borders are 100% buried inside the scalp!
function scalpRadius(az,y){
  const ca=cos(az),sa=abs(sin(az))
  const dome=sqrt(max(0.06,1-Math.pow(max(0,(y-0.015)/0.102),2)))
  const baseR=0.063+0.021*dome
  const curlFlare=smooth(0.055,-0.075,y)*(0.006+0.024*sa*sa)*(0.35+0.65*smooth(-0.4,0.25,ca))
  return baseR+curlFlare
}

// Keep roots strictly clear of the pink ribbon bow on her right crown
function insideBow(x,y,z){
  return x>0.038&&x<0.092&&y>0.040&&y<0.106&&z>-0.076&&z<-0.006
}

function createStrands(compact){
  const rand=prng(19690912)
  const strands=[]

  function addRibbon(spec){
    const {
      az,y,rOffset=-0.006,len,width,col,shellDepth,curlAmp=0.018,curlFreq=1.55,
      windDrag=1.0,stiffness=0.26,liftOut=0.012,isWisp=false,coarse=false
    }=spec
    // ALWAYS bury root inside the scalp shell (rOffset <= -0.003) so ZERO floating card tops ever appear!
    const r=max(0.035,scalpRadius(az,y)+min(-0.003,rOffset))
    const rx=sin(az)*r
    const rz=cos(az)*r
    if(insideBow(rx,y,rz))return
    const nx=sin(az),nz=cos(az),ny=max(-0.12,(y-0.01)*4.2)
    const nLen=Math.hypot(nx,ny,nz)||1
    const rootNormal=[nx/nLen,ny/nLen,nz/nLen]
    const segLen=len/SIM_SEGS
    const phase=rand()*PI*2
    const curlDir=az>=0?1:-1
    const rest=new Float32Array((SIM_SEGS+1)*3)
    rest[0]=rx;rest[1]=y;rest[2]=rz
    let px=rx,py=y,pz=rz
    for(let k=1;k<=SIM_SEGS;k++){
      const t=k/SIM_SEGS
      // Emerge gently out of scalp over segments 1..2, then cascade down in natural S-curls!
      const emerge=smooth(0,0.35,t)*liftOut*(1-t*0.35)
      const waveA=sin(t*curlFreq*PI*2+phase)*curlAmp*smooth(0.1,0.85,t)
      const waveB=cos(t*curlFreq*PI*2+phase)*curlAmp*0.58*smooth(0.1,0.85,t)
      const tx=cos(az)*curlDir,tz=-sin(az)*curlDir
      let dx=rootNormal[0]*emerge+tx*waveA+rootNormal[0]*waveB*0.45
      let dy=-segLen*(0.92-0.14*t)+0.003*sin(t*PI*3+phase)
      let dz=rootNormal[2]*emerge+tz*waveA+rootNormal[2]*waveB*0.45
      // Side/temple locks stay tucked around her natural curly silhouette and sweep gently AFT (+Z)
      if(abs(az)>1.45){
        dz+=segLen*0.34*(0.25+0.75*t)
        dx+=curlDir*segLen*0.14*(0.25+0.75*t)
      }
      // Crown locks hug the dome tangent (NEVER poke straight up into the sky!)
      if(y>0.065&&k<=3){
        const arc=(4-k)/3
        dx+=rootNormal[0]*segLen*0.64*arc
        dz+=rootNormal[2]*segLen*0.64*arc
        dy+=segLen*0.10*arc
      }
      const dLen=Math.hypot(dx,dy,dz)||1
      px+=dx*(segLen/dLen)
      py+=dy*(segLen/dLen)
      pz+=dz*(segLen/dLen)
      // Strict face/eye/cheek clearance in rest pose
      if(pz<-0.020&&abs(px)<0.082&&py>-0.088&&py<0.072){
        const side=px>=0?1:-1
        px=side*max(abs(px),0.086)
        pz=max(pz,-0.020)
      }
      rest[k*3]=px;rest[k*3+1]=py;rest[k*3+2]=pz
    }
    strands.push({
      rest,segLen,width,col,shellDepth,windDrag,stiffness,isWisp,coarse,
      roll:(rand()-0.5)*0.50,
      twistRate:(rand()-0.5)*1.4, // gentle corkscrew ribbon twist matching curly hair!
      seed:rand(),
      turbPhase:rand()*PI*2,
      turbFreq:0.72+rand()*0.52,
      az
    })
  }

  const scale=compact?0.44:1.0
  const N=n=>max(4,Math.round(n*scale))

  // LAYER 0 (Coarse LOD core volume — Col 0 dense silky locks)
  const backTiers=[
    {y:0.080,n:N(12),len:0.172,w:0.039,rOff:-0.008},
    {y:0.050,n:N(16),len:0.164,w:0.040,rOff:-0.007},
    {y:0.015,n:N(16),len:0.144,w:0.038,rOff:-0.006},
    {y:-0.024,n:N(12),len:0.110,w:0.035,rOff:-0.005}
  ]
  for(const tier of backTiers){
    for(let i=0;i<tier.n;i++){
      const f=(i+0.5)/tier.n
      const az=(-0.46+f*0.92)*PI+(rand()-0.5)*0.07
      addRibbon({
        az,y:tier.y+(rand()-0.5)*0.010,rOffset:tier.rOff,
        len:tier.len*(0.88+0.24*rand()),width:tier.w*(0.88+0.22*rand()),
        col:0,shellDepth:0.22+0.22*rand(),curlAmp:0.014+0.008*rand(),curlFreq:1.35,
        windDrag:0.62+0.22*rand(),stiffness:0.32,liftOut:0.014,coarse:true
      })
    }
  }
  // Core curly side locks framing behind ears & cheeks (Col 0, coarse LOD)
  for(const side of [-1,1]){
    const count=N(10)
    for(let i=0;i<count;i++){
      const f=i/max(1,count-1)
      const az=side*(0.46+f*0.24)*PI+(rand()-0.5)*0.05
      const y=0.066-f*0.046+(rand()-0.5)*0.014
      addRibbon({
        az,y,rOffset:-0.006,len:0.155+0.026*rand(),width:0.035*(0.9+0.2*rand()),
        col:0,shellDepth:0.30+0.22*rand(),curlAmp:0.022+0.010*rand(),curlFreq:1.75,
        windDrag:0.75+0.22*rand(),stiffness:0.30,liftOut:0.015,coarse:true
      })
    }
  }

  // LAYER 1 (Mid flowing wavy-curly locks — Col 1)
  // Crown canopy (embedded cleanly beneath scalp dome, NEVER sticking up like paper fins!)
  const crownCount=N(20)
  for(let i=0;i<crownCount;i++){
    const f=(i+0.5)/crownCount
    const az=(-0.66+f*1.32)*PI+(rand()-0.5)*0.06
    addRibbon({
      az,y:0.084+(rand()-0.5)*0.010,rOffset:-0.007,
      len:0.178*(0.86+0.26*rand()),width:0.034*(0.86+0.24*rand()),
      col:1,shellDepth:0.50+0.22*rand(),curlAmp:0.018+0.010*rand(),curlFreq:1.55,
      windDrag:0.88+0.26*rand(),stiffness:0.24,liftOut:0.016
    })
  }
  const midCount=N(44)
  for(let i=0;i<midCount;i++){
    const f=(i+0.5)/midCount
    const az=(-0.68+f*1.36)*PI+(rand()-0.5)*0.06
    const y=0.062-rand()*0.088
    addRibbon({
      az,y,rOffset:-0.006,
      len:(0.148+0.044*(y+0.04)*4)*(0.84+0.30*rand()),
      width:0.033*(0.86+0.24*rand()),
      col:1,shellDepth:0.50+0.24*rand(),curlAmp:0.022+0.012*rand(),curlFreq:1.70,
      windDrag:0.95+0.28*rand(),stiffness:0.22,liftOut:0.018
    })
  }

  // LAYER 2 (Airy wind-separated sunlit curly ribbons — Col 2)
  const airyCount=N(42)
  for(let i=0;i<airyCount;i++){
    const f=(i+0.5)/airyCount
    const az=(-0.64+f*1.28)*PI+(rand()-0.5)*0.07
    const y=0.070-rand()*0.100
    addRibbon({
      az,y,rOffset:-0.005,
      len:0.166*(0.82+0.32*rand()),width:0.030*(0.84+0.26*rand()),
      col:2,shellDepth:0.76+0.18*rand(),curlAmp:0.030+0.014*rand(),curlFreq:2.0,
      windDrag:1.15+0.35*rand(),stiffness:0.18,liftOut:0.020
    })
  }

  // LAYER 3 (Delicate backlit flyaway halo & side curly wisps — Col 3)
  const haloCount=N(36)
  for(let i=0;i<haloCount;i++){
    const f=(i+0.5)/haloCount
    const az=(-0.66+f*1.32)*PI+(rand()-0.5)*0.08
    const y=0.082-rand()*0.112
    addRibbon({
      az,y,rOffset:-0.004,
      len:0.164*(0.78+0.34*rand()),width:0.025*(0.80+0.26*rand()),
      col:3,shellDepth:0.92+0.08*rand(),curlAmp:0.032+0.015*rand(),curlFreq:2.05,
      windDrag:1.45+0.44*rand(),stiffness:0.13,liftOut:0.024,isWisp:true
    })
  }

  return strands
}

// Physical Marschner 3-lobe (R + TT + TRT) + Dual-Scattering Self-Shadowing WGSL shader.
// Calibrated seamlessly against BOTH Sofia's sunlit golden-blonde curls AND real backlit photos:
//   - Front-lit locks match sunlit warm golden-champagne blonde seamlessly (zero muddy dark cards!)
//   - Backlit core retains rich deep warm honey shadow while outer silhouette fringes blaze in golden TT light!
const marschnerShade=wgslFn(`
fn marschnerHair(
  wPos:vec3f,
  macroN:vec3f,
  strandT:vec3f,
  camPos:vec3f,
  sunDir:vec3f,
  sunCol:vec3f,
  skyBounce:vec3f,
  headCenter:vec3f,
  tex:vec4f,
  hData:vec4f,
  gold:f32,
  compactFlag:f32
)->vec3f{
  let vCoord=hData.x;
  let shellDepth=hData.y;
  let cardSeed=hData.z;
  let camber=hData.w;

  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let N=normalize(macroN);

  // Per-strand cuticle shift breaks smooth bands into fine shimmering blonde fibers
  let shift=(tex.b-.5)*.28+(cardSeed-.5)*.09;
  let T=normalize(strandT+N*shift);

  // Warm sunlit golden-blonde melanin matched directly to Sofia's scan & real blonde photo ground truth
  let rootPigment=vec3f(.42,.29,.125);
  let midPigment=vec3f(.72,.56,.285);
  let tipPigment=vec3f(.86,.72,.415);
  let gradA=mix(rootPigment,midPigment,smoothstep(0.,.48,vCoord));
  var pigment=mix(gradA,tipPigment,smoothstep(.44,1.,vCoord));
  let toneVar=(.78+.38*tex.r)*(.90+.20*cardSeed);
  let strandOcc=.46+.54*tex.g;
  pigment=clamp(pigment*toneVar,vec3f(.06),vec3f(.96));

  // Analytical head-sphere self-shadowing (soft ray-sphere penumbra from skull/neck)
  let toHead=headCenter-wPos;
  let proj=dot(toHead,L);
  let perp2=dot(toHead,toHead)-proj*proj;
  let headShadow=select(1.,smoothstep(.0036,.0090,perp2),proj>0.);

  // Dual-scattering optical depth:
  // Distinguishes FRONT-LIT locks (sunFace > -0.25 -> bright golden blonde!)
  // from TRUE BACKLIT CORE (dot(V, L) < -0.2 && coreDepth high -> deep rich honey shadow!)
  let radialOut=normalize(wPos-headCenter+vec3f(0.,1e-4,0.));
  let sunFace=dot(radialOut,L);
  let backlitView=smoothstep(.15,-.65,dot(V,L)); // 1 when camera looks toward sun, 0 when front-lit!
  let coreDepth=pow(1.-shellDepth,1.45);
  let shadowAngle=smoothstep(.25,-.75,sunFace);
  let tau=coreDepth*(1.15+1.55*backlitView)+shadowAngle*(1.10+1.15*backlitView)+(1.-tex.g)*.55+(1.-vCoord)*.45;
  let directTrans=exp(-tau*.95)*headShadow;
  // Warm golden multiple scattering inside blonde hair (keeps front/side shadows warm honey, never dark grey!)
  let multiScatter=pow(pigment,vec3f(1.42))*exp(-tau*.42)*(.42+.58*headShadow);

  // Longitudinal Marschner angles
  let sinTi=clamp(dot(L,T),-.998,.998);
  let sinTo=clamp(dot(V,T),-.998,.998);
  let ti=asin(sinTi);
  let to_=asin(sinTo);
  let th=.5*(ti+to_);
  let td=.5*(to_-ti);
  let cosTd=max(.25,cos(td));

  // Azimuthal projection perpendicular to strand tangent T
  let Lp=L-T*sinTi;
  let Vp=V-T*sinTo;
  let lenLp=max(1e-4,length(Lp));
  let lenVp=max(1e-4,length(Vp));
  let cosPhi=clamp(dot(Lp,Vp)/(lenLp*lenVp),-1.,1.);

  // Marschner cuticle tilt & widths
  let alphaR=-.085;
  let alphaTT=.042;
  let alphaTRT=.128;
  let betaR=.15;
  let betaTT=.24;
  let betaTRT=.30;

  let dR=(th-alphaR)/betaR;
  let mR=exp(-.5*dR*dR)/(betaR*2.5066);
  let dTT=(th-alphaTT)/betaTT;
  let mTT=exp(-.5*dTT*dTT)/(betaTT*2.5066);
  let dTRT=(th-alphaTRT)/betaTRT;
  let mTRT=exp(-.5*dTRT*dTRT)/(betaTRT*2.5066);

  // Cuticle Fresnel (IOR = 1.55)
  let halfAngle=sqrt(max(0.,.5+.5*dot(L,V)));
  let fresnel=.0465+(1.-.0465)*pow(1.-halfAngle,5.);

  // 1) R Lobe: crisp silky primary cuticle highlight
  let nR=.5*sqrt(max(0.,.5+.5*cosPhi));
  let lobeR=vec3f(mR*nR*fresnel*.72)*directTrans*strandOcc;

  // 2) TT Lobe: TRUE SILHOUETTE BACKLIT GOLDEN TRANSMISSION
  let backAlign=pow(max(0.,(-cosPhi+.22)/1.22),3.0);
  let silhouette=pow(1.-abs(dot(radialOut,V)),1.85);
  let outerFringe=pow(shellDepth,1.85)*(.20+.80*silhouette)+.30*smoothstep(.50,1.,vCoord)*shellDepth;
  let thinEdge=outerFringe*(.70+.30*abs(camber));
  let goldPigment=clamp(pigment*vec3f(1.02,1.08,.92),vec3f(.04),vec3f(.96));
  let ttAbsorb=pow(goldPigment,vec3f(.46/cosTd));
  let ttOcclude=mix(headShadow,1.,smoothstep(.35,.95,silhouette)*shellDepth);
  let lobeTT=ttAbsorb*(mTT*backAlign*thinEdge*(1.28+.92*gold))*ttOcclude;

  // 3) TRT Lobe: warm colored secondary blonde shimmer
  let trtAbsorb=pow(goldPigment,vec3f(1.35/cosTd));
  let nTRT=.40+.60*pow(max(0.,.5+.5*cosPhi),1.6);
  let lobeTRT=trtAbsorb*(mTRT*nTRT*.58)*(.40+.60*directTrans)*(1.-compactFlag*.35);

  // Kajiya-Kay diffuse + warm multi-scattered blonde body
  let sinNL=sqrt(max(0.,1.-sinTi*sinTi));
  let wrapSun=.28+.72*smoothstep(-.45,.55,sunFace);
  let bodyDiffuse=pigment*(.24*sinNL*directTrans+.32*multiScatter*wrapSun)*strandOcc;

  let direct=sunCol*(bodyDiffuse+lobeR+lobeTT+lobeTRT);

  // Physical sky top bounce + warm tan-leather cabin bottom bounce
  let upW=clamp(N.y*.5+.5,0.,1.);
  let cabinBounce=vec3f(.20,.135,.072)*(1.-upW);
  let envIrr=skyBounce*(.48+.52*upW)+cabinBounce;
  let viewRim=pow(1.-abs(dot(radialOut,V)),2.6)*pow(shellDepth,1.5)*(.28+.72*vCoord);
  let rimCol=mix(skyBounce,sunCol*ttAbsorb,.42+.40*gold);
  let ambient=pigment*envIrr*(.34+.42*shellDepth)*strandOcc
    +rimCol*viewRim*(.16+.20*gold);

  // Soft root AO smoothly blending into the scalp hair below
  let rootAO=smoothstep(0.,.22,vCoord)*.36+.64;
  return (direct+ambient)*rootAO;
}`)

// Crisp fiber-solid alpha with smooth root feather, strict horizontal column edge fade,
// and razor-sharp keratin fiber thresholding (eliminating misty dither sparkles AND card edges!)
const ditherAlpha=wgslFn(`
fn hairMask(coord:vec2f,uvCoord:vec2f,rawAlpha:f32,vCoord:f32,shellDepth:f32,nv:f32,framePhase:f32)->f32{
  // Long soft root fade guarantees zero flat top-of-card step ever shows!
  let rootFade=smoothstep(.02,.17,vCoord);
  let tipFade=smoothstep(1.,.90,vCoord);
  // Strict per-column horizontal edge fade so vertical card borders NEVER appear!
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.03,.14,uCol)*smoothstep(.97,.86,uCol);
  // Fade ultra-edge-on wispy ribbons smoothly
  let edgeSoft=mix(smoothstep(.02,.12,nv),smoothstep(.08,.26,nv),smoothstep(.60,.95,shellDepth));
  // Crisp physical keratin strand profile (no sandy misty skirts around strands)
  let fw=max(.035,fwidth(rawAlpha)*1.1);
  let strand=smoothstep(.28-fw,.64+fw,rawAlpha);
  let cov=clamp(strand*rootFade*tipFade*uFade*edgeSoft,0.,1.);
  let p=coord+vec2f(framePhase*5.588238,framePhase*3.712941);
  let ign=fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));
  return step(ign*.86+.07,cov);
}`)

function catmull(p0,p1,p2,p3,t){
  const t2=t*t,t3=t2*t
  return 0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3)
}

export function hairCards(parent,light,atlasTex,coachwork){
  const compact=compactGraphics
  const strands=createStrands(compact)
  const count=strands.length
  const vertsPerStrand=(DRAW_SEGS+1)*COLS
  const totalVerts=count*vertsPerStrand

  const positions=new Float32Array(totalVerts*3)
  const prevPositions=new Float32Array(totalVerts*3)
  const normals=new Float32Array(totalVerts*3)
  const tangents=new Float32Array(totalVerts*3)
  const uvs=new Float32Array(totalVerts*2)
  const hairData=new Float32Array(totalVerts*4)

  const coarseIdx=[],fineIdx=[]
  for(let s=0;s<count;s++){
    const st=strands[s]
    const vBase=s*vertsPerStrand
    const u0=st.col*0.25+0.005
    const uSpan=0.25-0.010
    for(let k=0;k<=DRAW_SEGS;k++){
      const v=k/DRAW_SEGS
      for(let c=0;c<COLS;c++){
        const vi=vBase+k*COLS+c
        const uFrac=c/(COLS-1)
        uvs[vi*2]=u0+uFrac*uSpan
        uvs[vi*2+1]=v
        hairData[vi*4]=v
        hairData[vi*4+1]=st.shellDepth
        hairData[vi*4+2]=st.seed
        hairData[vi*4+3]=uFrac*2-1
      }
      if(k<DRAW_SEGS){
        const r0=vBase+k*COLS,r1=vBase+(k+1)*COLS
        for(let c=0;c<COLS-1;c++){
          const a=r0+c,b=r0+c+1,d=r1+c,e=r1+c+1
          fineIdx.push(a,d,b,b,d,e)
          if(st.coarse)coarseIdx.push(a,d,b,b,d,e)
        }
      }
    }
  }
  const IndexType=totalVerts>65535?Uint32Array:Uint16Array
  const indices=new IndexType(coarseIdx.length+fineIdx.length)
  indices.set(coarseIdx,0)
  indices.set(fineIdx,coarseIdx.length)

  const geo=new BufferGeometry()
  const posAttr=new BufferAttribute(positions,3)
  const prevAttr=new BufferAttribute(prevPositions,3)
  const normAttr=new BufferAttribute(normals,3)
  const tanAttr=new BufferAttribute(tangents,3)
  geo.setAttribute('position',posAttr)
  geo.setAttribute('prevPosition',prevAttr)
  geo.setAttribute('normal',normAttr)
  geo.setAttribute('strandTangent',tanAttr)
  geo.setAttribute('uv',new BufferAttribute(uvs,2))
  geo.setAttribute('hairData',new BufferAttribute(hairData,4))
  geo.setIndex(new BufferAttribute(indices,1))
  geo.userData.fullCount=coarseIdx.length
  geo.setDrawRange(coarseIdx.length,fineIdx.length)
  geo.boundingSphere=new Sphere(new Vector3(0.324,0.97,0.18),0.36)

  const nodesPer=SIM_SEGS+1
  const cur=new Float32Array(count*nodesPer*3)
  const old=new Float32Array(count*nodesPer*3)
  const restWorld=new Float32Array(count*nodesPer*3)
  const smoothSpine=new Float32Array((DRAW_SEGS+1)*3)

  const sunDir=light.dir??uniform(new Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=light.sunColor??uniform(new Vector3(1.6,1.25,0.85))
  const gold=light.gold??uniform(0)
  const headCenterU=uniform(new Vector3(0.324,1.013,0.154))
  const framePhase=uniform(0)
  const atlas=atlasTex??defaultAtlas()

  const mat=new MeshStandardNodeMaterial({
    roughness:1,metalness:0,side:DoubleSide,alphaTest:0.25
  })
  mat.map=atlas
  const uvNode=uv()
  const sample=texture(atlas,uvNode)
  const hData=varying(attribute('hairData','vec4'))
  const sTan=varying(modelWorldMatrix.mul(vec4(attribute('strandTangent','vec3'),0)).xyz)
  const skyBounce=light.indirect(normalWorld)
  const viewN=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs()

  mat.maskNode=ditherAlpha(screenCoordinate.xy,uvNode,sample.a,hData.x,hData.y,viewN,framePhase).greaterThan(0.5)
  mat.colorNode=vec3(0.025,0.017,0.007)
  mat.emissiveNode=marschnerShade(
    positionWorld,normalWorld,sTan,cameraPosition,sunDir,sunCol,skyBounce,
    headCenterU,sample,hData,gold,float(compact?1:0)
  )
  mat.lastPoseNode=attribute('prevPosition','vec3')

  const mesh=new Mesh(geo,mat)
  mesh.name='SofiaHair'
  mesh.castShadow=true
  mesh.receiveShadow=true
  parent.add(mesh)
  coachwork?.add(mesh)

  const headPos=new Vector3(),faceCenter=new Vector3(),neckBase=new Vector3()
  let initialized=false
  let lastWishTime=-1e9
  let stepCounter=0

  function transformRest(headMatrix){
    const e=headMatrix.elements
    const e0=e[0],e1=e[1],e2=e[2],e4=e[4],e5=e[5],e6=e[6],e8=e[8],e9=e[9],e10=e[10]
    const tx=e[12],ty=e[13],tz=e[14]
    headPos.set(tx,ty,tz)
    faceCenter.set(
      e4*(-0.010)+e8*(-0.012)+tx,
      e5*(-0.010)+e9*(-0.012)+ty,
      e6*(-0.010)+e10*(-0.012)+tz
    )
    neckBase.set(0.324,0.895,0.160)
    for(let s=0;s<count;s++){
      const r=strands[s].rest
      const base=s*nodesPer*3
      for(let k=0;k<nodesPer;k++){
        const i3=k*3,o3=base+i3
        const x=r[i3],y=r[i3+1],z=r[i3+2]
        restWorld[o3]=e0*x+e4*y+e8*z+tx
        restWorld[o3+1]=e1*x+e5*y+e9*z+ty
        restWorld[o3+2]=e2*x+e6*y+e10*z+tz
      }
    }
  }

  function resetToRest(){
    cur.set(restWorld)
    old.set(restWorld)
  }

  function integrateStep(dt,windStrength,t,openTop){
    const dt2=dt*dt
    const damp=0.83
    const hx=faceCenter.x,hy=faceCenter.y,hz=faceCenter.z

    for(let s=0;s<count;s++){
      const st=strands[s]
      const base=s*nodesPer*3
      cur[base]=restWorld[base];cur[base+1]=restWorld[base+1];cur[base+2]=restWorld[base+2]
      old[base]=cur[base];old[base+1]=cur[base+1];old[base+2]=cur[base+2]

      const drag=st.windDrag*windStrength
      const ph=st.turbPhase,fr=st.turbFreq
      const sideSign=st.az>=0?1:-1
      const sideAmount=abs(sin(st.az))

      for(let k=1;k<nodesPer;k++){
        const i3=base+k*3
        const frac=k/SIM_SEGS
        const x=cur[i3],y=cur[i3+1],z=cur[i3+2]
        const vx=(x-old[i3])*damp
        const vy=(y-old[i3+1])*damp
        const vz=(z-old[i3+2])*damp
        old[i3]=x;old[i3+1]=y;old[i3+2]=z

        const mem=st.stiffness*(1-0.68*frac)*(1-0.28*min(1,windStrength))
        let ax=(restWorld[i3]-x)*mem*215
        let ay=-9.0+(restWorld[i3+1]-y)*mem*215
        let az=(restWorld[i3+2]-z)*mem*215

        if(drag>0.005){
          const tipW=0.12+0.88*frac*frac
          const gust1=sin(t*7.2*fr+ph-frac*3.0)
          const gust2=sin(t*13.4*fr+ph*1.7-frac*5.1)*0.46
          const gust3=cos(t*20.1*fr+ph*2.3-frac*7.2)*0.18
          const swirl=gust1+gust2+gust3
          const eddy=cos(t*8.6*fr+ph*1.3-frac*3.8)+0.35*sin(t*16.2*fr+ph*0.9)
          const aftPush=(openTop?11.0:3.6)*drag*tipW
          const outPush=sideSign*(1.4+2.2*sideAmount+1.5*swirl)*drag*tipW
          const upLift=((openTop?2.8:0.8)+2.0*eddy)*drag*tipW
          ax+=outPush
          ay+=upLift
          az+=aftPush+2.2*swirl*drag*tipW
        }

        cur[i3]=x+vx+ax*dt2
        cur[i3+1]=y+vy+ay*dt2
        cur[i3+2]=z+vz+az*dt2
      }

      const segL=st.segLen
      for(let iter=0;iter<2;iter++){
        cur[base]=restWorld[base];cur[base+1]=restWorld[base+1];cur[base+2]=restWorld[base+2]
        const r1=base+3
        cur[r1]+=(restWorld[r1]-cur[r1])*0.52
        cur[r1+1]+=(restWorld[r1+1]-cur[r1+1])*0.52
        cur[r1+2]+=(restWorld[r1+2]-cur[r1+2])*0.52

        for(let k=1;k<nodesPer;k++){
          const p0=base+(k-1)*3,p1=base+k*3
          let dx=cur[p1]-cur[p0],dy=cur[p1+1]-cur[p0+1],dz=cur[p1+2]-cur[p0+2]
          const d=sqrt(dx*dx+dy*dy+dz*dz)||1e-5
          const corr=(d-segL)/d
          if(k===1){
            cur[p1]-=dx*corr;cur[p1+1]-=dy*corr;cur[p1+2]-=dz*corr
          }else{
            cur[p0]+=dx*corr*0.22;cur[p0+1]+=dy*corr*0.22;cur[p0+2]+=dz*corr*0.22
            cur[p1]-=dx*corr*0.78;cur[p1+1]-=dy*corr*0.78;cur[p1+2]-=dz*corr*0.78
          }

          // Collision 1: Face/eye protection ellipsoid ONLY on mid-to-tip nodes (k >= 2)
          // so deeply embedded roots (k=0,1) stay snugly inside the scalp!
          if(k>=2){
            let ex=(cur[p1]-hx)/0.080,ey=(cur[p1+1]-hy)/0.090,ez=(cur[p1+2]-hz)/0.085
            const e2=ex*ex+ey*ey+ez*ez
            if(e2<1&&e2>1e-6){
              const sc=1/sqrt(e2)
              cur[p1]=hx+ex*sc*0.080
              cur[p1+1]=hy+ey*sc*0.090
              cur[p1+2]=hz+ez*sc*0.085
            }
          }

          // Collision 2: Neck cylinder
          if(cur[p1+1]<hy-0.055&&cur[p1+1]>0.84){
            const nx=cur[p1]-neckBase.x,nz=cur[p1+2]-neckBase.z
            const nr=sqrt(nx*nx+nz*nz)
            if(nr<0.050&&nr>1e-5){
              cur[p1]=neckBase.x+nx*(0.050/nr)
              cur[p1+2]=neckBase.z+nz*(0.050/nr)
            }
          }

          // Collision 3: Shoulders / collar plane
          if(cur[p1+1]<0.875&&abs(cur[p1]-0.324)<0.145&&abs(cur[p1+2]-0.155)<0.085){
            cur[p1+1]=0.875
          }

          // Collision 4: Smooth seat headrest & backrest deflector
          const dxSeat=cur[p1]-0.324
          if(cur[p1+2]>0.278&&abs(dxSeat)<0.155&&cur[p1+1]<1.115){
            const excess=cur[p1+2]-0.278
            cur[p1+2]=0.278
            cur[p1]+=(dxSeat>=0?1:-1)*excess*0.42
            cur[p1+1]+=excess*0.18
          }

          cur[p1]=max(0.12,min(0.55,cur[p1]))
          cur[p1+1]=max(0.80,min(1.195,cur[p1+1]))
          cur[p1+2]=max(-0.015,min(0.355,cur[p1+2]))
        }
      }
    }
  }

  function buildMeshVertices(){
    const hx=headPos.x,hy=headPos.y-0.012,hz=headPos.z
    for(let s=0;s<count;s++){
      const st=strands[s]
      const nBase=s*nodesPer*3
      const vBase=s*vertsPerStrand

      for(let j=0;j<=DRAW_SEGS;j++){
        const u=(j/DRAW_SEGS)*SIM_SEGS
        const seg=min(SIM_SEGS-1,Math.floor(u))
        const lt=u-seg
        const i0=nBase+max(0,seg-1)*3
        const i1=nBase+seg*3
        const i2=nBase+min(SIM_SEGS,seg+1)*3
        const i3=nBase+min(SIM_SEGS,seg+2)*3
        const j3=j*3
        smoothSpine[j3]=catmull(cur[i0],cur[i1],cur[i2],cur[i3],lt)
        smoothSpine[j3+1]=catmull(cur[i0+1],cur[i1+1],cur[i2+1],cur[i3+1],lt)
        smoothSpine[j3+2]=catmull(cur[i0+2],cur[i1+2],cur[i2+2],cur[i3+2],lt)
      }

      for(let j=0;j<=DRAW_SEGS;j++){
        const j3=j*3
        const px=smoothSpine[j3],py=smoothSpine[j3+1],pz=smoothSpine[j3+2]
        let tx,ty,tz
        if(j===0){
          tx=smoothSpine[3]-px;ty=smoothSpine[4]-py;tz=smoothSpine[5]-pz
        }else if(j===DRAW_SEGS){
          tx=px-smoothSpine[j3-3];ty=py-smoothSpine[j3-2];tz=pz-smoothSpine[j3-1]
        }else{
          tx=smoothSpine[j3+3]-smoothSpine[j3-3];ty=smoothSpine[j3+4]-smoothSpine[j3-2];tz=smoothSpine[j3+5]-smoothSpine[j3-1]
        }
        const tLen=sqrt(tx*tx+ty*ty+tz*tz)||1e-5
        tx/=tLen;ty/=tLen;tz/=tLen

        let nx=px-hx,ny=py-hy,nz=pz-hz
        const nDotT=nx*tx+ny*ty+nz*tz
        nx-=tx*nDotT;ny-=ty*nDotT;nz-=tz*nDotT
        let nLen=sqrt(nx*nx+ny*ny+nz*nz)
        if(nLen<1e-4){nx=0;ny=0;nz=1;nLen=1}
        nx/=nLen;ny/=nLen;nz/=nLen

        let bx=ty*nz-tz*ny,by=tz*nx-tx*nz,bz=tx*ny-ty*nx
        const bLen=sqrt(bx*bx+by*by+bz*bz)||1
        bx/=bLen;by/=bLen;bz/=bLen

        const frac=j/DRAW_SEGS
        // Gentle helical twist along ribbon length creates natural curly ribbon volume from EVERY angle!
        const rollAngle=st.roll+st.twistRate*frac*frac
        const cosR=cos(rollAngle),sinR=sin(rollAngle)
        const rbx=bx*cosR+nx*sinR,rby=by*cosR+ny*sinR,rbz=bz*cosR+nz*sinR
        const rnx=nx*cosR-bx*sinR,rny=ny*cosR-by*sinR,rnz=nz*cosR-bz*sinR

        // Pinch root tightly (0.32x width) so roots vanish seamlessly into scalp, swell mid-lock, taper gracefully to tips!
        const wScale=(0.32+0.78*sin(frac*PI*0.76))*(1-0.52*frac*frac)
        const halfW=st.width*0.5*wScale
        const camberDepth=halfW*0.38

        for(let c=0;c<COLS;c++){
          const side=c-1
          const outPush=side===0?camberDepth:-camberDepth*0.35
          const vi=(vBase+j*COLS+c)*3
          positions[vi]=px+rbx*(side*halfW)+rnx*outPush
          positions[vi+1]=py+rby*(side*halfW)+rny*outPush
          positions[vi+2]=pz+rbz*(side*halfW)+rnz*outPush

          let vnx=nx*0.74+rnx*0.26+rbx*(side*0.30)
          let vny=ny*0.74+rny*0.26+rby*(side*0.30)
          let vnz=nz*0.74+rnz*0.26+rbz*(side*0.30)
          const vnLen=sqrt(vnx*vnx+vny*vny+vnz*vnz)||1
          normals[vi]=vnx/vnLen;normals[vi+1]=vny/vnLen;normals[vi+2]=vnz/vnLen

          tangents[vi]=tx;tangents[vi+1]=ty;tangents[vi+2]=tz
        }
      }
    }
    posAttr.needsUpdate=true
    normAttr.needsUpdate=true
    tanAttr.needsUpdate=true
  }

  function update(headMatrix,v){
    const speed=v.speed??18
    const openTop=v.open!==false||!!v.chassis
    const windStrength=smooth(0.4,24,speed)*(openTop?1.0:0.34)
    const t=v.wishTime??0
    const rawDt=initialized?t-lastWishTime:0

    // Skip redundant rest-pose transform & Verlet work when re-invoked at identical wishTime
    // (mirror / shadow / velocity passes inside the same frame!)
    if(initialized&&abs(rawDt)<=1e-5){
      headCenterU.value.copy(headPos)
      if(parent.matrixWorld)headCenterU.value.applyMatrix4(parent.matrixWorld)
      return
    }
    lastWishTime=t
    transformRest(headMatrix)
    headCenterU.value.copy(headPos)
    if(parent.matrixWorld)headCenterU.value.applyMatrix4(parent.matrixWorld)

    if(!initialized||abs(rawDt)>0.35||rawDt<0){
      resetToRest()
      const simDt=1/48
      for(let i=0;i<20;i++){
        integrateStep(simDt,windStrength,t-(20-i)*simDt,openTop)
      }
      buildMeshVertices()
      prevPositions.set(positions)
      prevAttr.needsUpdate=true
      initialized=true
    }else if(rawDt>1e-5){
      const steps=rawDt>0.03?2:1
      const subDt=min(0.025,rawDt/steps)
      for(let i=0;i<steps;i++)integrateStep(subDt,windStrength,t-(steps-1-i)*subDt,openTop)
      buildMeshVertices()
    }
    stepCounter=(stepCounter+1)%64
    framePhase.value=stepCounter*0.61803398875
  }

  function savePose(){
    prevPositions.set(positions)
    prevAttr.needsUpdate=true
  }

  return {
    mesh,
    geometry:geo,
    material:mat,
    count,
    update,
    savePose
  }
}
