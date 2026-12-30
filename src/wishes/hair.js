// Multi-layer textured curly hair-card groom, Catmull-Rom smooth spline ribbons,
// half-rate (12 Hz) Verlet open-top wind simulation with GPU vertex interpolation,
// zero per-frame normal/tangent uploads (screen-space cotangent strandT),
// and physical Marschner (R / TT / TRT) shading on MeshBasicNodeMaterial (zero wasted PCSS!).
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,Mesh,
  MeshBasicNodeMaterial,NoColorSpace,RGBAFormat,Sphere,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,float,mix,modelWorldMatrix,positionGeometry,positionWorld,
  screenCoordinate,texture,uniform,uv,varying,vec2,vec3,vec4,wgslFn
} from 'three/tsl'
import {compactGraphics} from '../picture.js'
import {smooth} from '../math.js'

const SIM_SEGS=6   // 7 Verlet nodes per lock (fast CPU, smooth curves via Catmull-Rom)
const DRAW_SEGS=12 // 12 Catmull-Rom interpolated segments per ribbon
const COLS=2       // 2 crosswise vertices (camber evaluated analytically in fragment shader)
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

// Measured radial profile of Sofia's scalp & inner sculpted hair shell in head-local metres.
// Roots sit cleanly INSIDE this shell so flat top card borders are never exposed.
function scalpRadius(az,y){
  const ca=cos(az),sa=abs(sin(az))
  const dome=sqrt(max(0.05,1-Math.pow(max(0,(y-0.015)/0.104),2)))
  const baseR=0.064+0.022*dome
  const curlFlare=smooth(0.058,-0.075,y)*(0.006+0.022*sa*sa)*(0.35+0.65*smooth(-0.4,0.25,ca))
  return baseR+curlFlare
}

function insideBow(x,y,z){
  return x>0.038&&x<0.092&&y>0.042&&y<0.106&&z>-0.076&&z<-0.006
}

function createStrands(compact){
  const rand=prng(19690912)
  const strands=[]

  function addRibbon(spec){
    const {
      az,y,rOffset=-0.006,len,width,col,shellDepth,curlAmp=0.024,curlFreq=1.9,
      windDrag=1.0,stiffness=0.26,liftOut=0.012,isWisp=false,coarse=false,crownArc=false
    }=spec
    const r=crownArc?max(0.014,0.056*(1-smooth(0.082,0.114,y)*0.72)):max(0.034,scalpRadius(az,y)+min(-0.003,rOffset))
    const rx=sin(az)*r
    const rz=cos(az)*r
    if(insideBow(rx,y,rz))return
    const nx=sin(az),nz=cos(az),ny=crownArc?0.85:max(-0.12,(y-0.01)*4.2)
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
      const emerge=smooth(0,0.38,t)*liftOut*(1-t*0.32)
      const waveA=sin(t*curlFreq*PI*2+phase)*curlAmp*smooth(0.08,0.85,t)
      const waveB=cos(t*curlFreq*PI*2+phase)*curlAmp*0.62*smooth(0.08,0.85,t)
      const tx=cos(az)*curlDir,tz=-sin(az)*curlDir
      let dx=rootNormal[0]*emerge+tx*waveA+rootNormal[0]*waveB*0.50
      let dy=-segLen*(0.90-0.14*t)+0.004*sin(t*PI*3+phase)
      let dz=rootNormal[2]*emerge+tz*waveA+rootNormal[2]*waveB*0.50
      // Side/temple locks hug Sofia's sculpted curls snugly and curve gently aft (+Z)
      if(abs(az)>1.42){
        dz+=segLen*0.28*(0.22+0.78*t)
        dx+=curlDir*segLen*0.10*(0.22+0.78*t)
      }
      // Crown dome locks arch smoothly across the skull peak for a rounded top silhouette
      if(crownArc||y>0.072){
        const arc=crownArc?max(0,1-t*1.65):max(0,(0.48-t)*1.8)
        dx+=sin(az)*segLen*0.88*arc
        dz+=cos(az)*segLen*0.88*arc
        dy+=segLen*(crownArc?0.42:0.18)*arc
      }
      const dLen=Math.hypot(dx,dy,dz)||1
      px+=dx*(segLen/dLen)
      py+=dy*(segLen/dLen)
      pz+=dz*(segLen/dLen)
      // Strict face/eye/cheek clearance in rest pose
      if(pz<-0.018&&abs(px)<0.082&&py>-0.088&&py<0.074){
        const side=px>=0?1:-1
        px=side*max(abs(px),0.085)
        pz=max(pz,-0.018)
      }
      rest[k*3]=px;rest[k*3+1]=py;rest[k*3+2]=pz
    }
    strands.push({
      rest,segLen,width,col,shellDepth,windDrag,stiffness,isWisp,coarse,
      roll:(rand()-0.5)*0.60,
      twistRate:(rand()-0.5)*2.0, // natural corkscrew curl twist
      seed:rand(),
      turbPhase:rand()*PI*2,
      turbFreq:0.72+rand()*0.52,
      az
    })
  }

  const scale=compact?0.45:1.0
  const N=n=>max(4,Math.round(n*scale))

  // LAYER 0 (Coarse LOD core curly volume — Col 0, same curl groom on back & sides!)
  const backTiers=[
    {y:0.086,n:N(14),len:0.168,w:0.025,rOff:-0.008},
    {y:0.058,n:N(18),len:0.166,w:0.026,rOff:-0.007},
    {y:0.024,n:N(18),len:0.146,w:0.025,rOff:-0.006},
    {y:-0.018,n:N(14),len:0.112,w:0.023,rOff:-0.005}
  ]
  for(const tier of backTiers){
    for(let i=0;i<tier.n;i++){
      const f=(i+0.5)/tier.n
      const az=(-0.50+f*1.00)*PI+(rand()-0.5)*0.08
      const stagger=0.72+0.44*rand() // staggered lengths prevent flat broom bottom!
      addRibbon({
        az,y:tier.y+(rand()-0.5)*0.012,rOffset:tier.rOff,
        len:tier.len*stagger,width:tier.w*(0.85+0.26*rand()),
        col:0,shellDepth:0.20+0.24*rand(),curlAmp:0.022+0.011*rand(),curlFreq:1.80+0.35*rand(),
        windDrag:0.58+0.24*rand(),stiffness:0.32,liftOut:0.013,coarse:true
      })
    }
  }
  // Core curly side locks framing behind ears & cheeks (Col 0)
  for(const side of [-1,1]){
    const count=N(10)
    for(let i=0;i<count;i++){
      const f=i/max(1,count-1)
      const az=side*(0.46+f*0.24)*PI+(rand()-0.5)*0.05
      const y=0.068-f*0.048+(rand()-0.5)*0.014
      addRibbon({
        az,y,rOffset:-0.006,len:0.135+0.042*rand(),width:0.022*(0.88+0.22*rand()),
        col:0,shellDepth:0.28+0.22*rand(),curlAmp:0.025+0.012*rand(),curlFreq:1.95+0.35*rand(),
        windDrag:0.72+0.22*rand(),stiffness:0.30,liftOut:0.014,coarse:true
      })
    }
  }

  // ROUNDED CROWN DOME (28 arching curls spanning the top skull up to y~0.115 -> zero flat-topped broom!)
  const crownCount=N(28)
  for(let i=0;i<crownCount;i++){
    const f=(i+0.5)/crownCount
    const az=(-0.72+f*1.44)*PI+(rand()-0.5)*0.09
    const y=0.088+rand()*0.020
    addRibbon({
      az,y,rOffset:-0.007,crownArc:true,
      len:0.150+0.050*rand(),width:0.020*(0.82+0.26*rand()),
      col:i%2===0?1:0,shellDepth:0.46+0.32*rand(),
      curlAmp:0.023+0.012*rand(),curlFreq:1.85+0.38*rand(),
      windDrag:0.82+0.28*rand(),stiffness:0.24,liftOut:0.012,coarse:i%4===0
    })
  }

  // LAYER 1 (Mid curly ringlets — Col 1, full wrap around back & sides)
  const midCount=N(44)
  for(let i=0;i<midCount;i++){
    const f=(i+0.5)/midCount
    const az=(-0.64+f*1.28)*PI+(rand()-0.5)*0.08
    const y=0.068-rand()*0.092
    addRibbon({
      az,y,rOffset:-0.006,
      len:(0.120+0.058*rand())*(0.82+0.28*(y+0.04)*4),
      width:0.018*(0.84+0.26*rand()),
      col:1,shellDepth:0.48+0.24*rand(),curlAmp:0.026+0.012*rand(),curlFreq:1.95+0.40*rand(),
      windDrag:0.90+0.30*rand(),stiffness:0.22,liftOut:0.015
    })
  }

  // LAYER 2 (Airy wind-separated sunlit curly locks — Col 2, thin ribbons)
  const airyCount=N(38)
  for(let i=0;i<airyCount;i++){
    const f=(i+0.5)/airyCount
    const az=(-0.62+f*1.24)*PI+(rand()-0.5)*0.09
    const y=0.078-rand()*0.104
    addRibbon({
      az,y,rOffset:-0.005,
      len:0.120+0.066*rand(),width:0.014*(0.80+0.28*rand()),
      col:2,shellDepth:0.74+0.20*rand(),curlAmp:0.030+0.013*rand(),curlFreq:2.05+0.35*rand(),
      windDrag:1.12+0.36*rand(),stiffness:0.18,liftOut:0.018
    })
  }

  // LAYER 3 (Delicate golden backlit flyaways & cheek wisps — Col 3, ultra-fine)
  const haloCount=N(30)
  for(let i=0;i<haloCount;i++){
    const f=(i+0.5)/haloCount
    const az=(-0.68+f*1.36)*PI+(rand()-0.5)*0.10
    const y=0.092-rand()*0.118
    addRibbon({
      az,y,rOffset:-0.004,
      len:0.108+0.072*rand(),width:0.010*(0.78+0.30*rand()),
      col:3,shellDepth:0.90+0.10*rand(),curlAmp:0.032+0.014*rand(),curlFreq:2.15+0.40*rand(),
      windDrag:1.38+0.44*rand(),stiffness:0.13,liftOut:0.020,isWisp:true
    })
  }

  return strands
}

// Physical Marschner 3-lobe (R + TT + TRT) + deep backlit honey-chestnut core shadow.
// Computes strandT analytically from screen-space UV derivatives (zero tangent vertex uploads!).
const marschnerShade=wgslFn(`
fn marschnerHair(
  wPos:vec3f,
  uvCoord:vec2f,
  camPos:vec3f,
  sunDir:vec3f,
  sunCol:vec3f,
  sunVis:f32,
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
  let radialOut=normalize(wPos-headCenter+vec3f(0.,1e-4,0.));

  // Reconstruct strand root->tip tangent from screen-space derivatives (dP/dv)
  let dPdx=dpdx(wPos);let dPdy=dpdy(wPos);
  let dUVdx=dpdx(uvCoord);let dUVdy=dpdy(uvCoord);
  let det=dUVdx.x*dUVdy.y-dUVdx.y*dUVdx.x;
  let rawT=select(vec3f(0.,-1.,0.),(dPdy*dUVdx.x-dPdx*dUVdy.x)/select(det,1e-6,abs(det)<1e-6),abs(det)>1e-7);
  let strandT=normalize(rawT+vec3f(0.,-1e-4,0.));

  let macroN=normalize(mix(radialOut,normalize(cross(strandT,cross(radialOut,strandT))+vec3f(0.,1e-4,0.)),.45)+vec3f(0.,.18*camber,0.));
  let shift=(tex.b-.5)*.26+(cardSeed-.5)*.10;
  let T=normalize(strandT+macroN*shift);

  // Golden-blonde melanin gradient: deeper warm honey roots -> champagne sunlit tips
  let rootPigment=vec3f(.32,.20,.085);
  let midPigment=vec3f(.66,.49,.235);
  let tipPigment=vec3f(.84,.69,.385);
  let gradA=mix(rootPigment,midPigment,smoothstep(0.,.50,vCoord));
  var pigment=mix(gradA,tipPigment,smoothstep(.44,1.,vCoord));
  let toneVar=(.74+.40*tex.r)*(.88+.24*cardSeed);
  let strandOcc=.42+.58*tex.g;
  pigment=clamp(pigment*toneVar,vec3f(.05),vec3f(.95));

  // Analytical head-sphere self-shadowing
  let toHead=headCenter-wPos;
  let proj=dot(toHead,L);
  let perp2=dot(toHead,toHead)-proj*proj;
  let headShadow=select(1.,smoothstep(.0036,.0092,perp2),proj>0.)*mix(.38,1.,sunVis);

  // Deep backlit dual-scattering optical depth:
  // Backlit interior core reads as rich dark honey-chestnut while thin outer curls blaze gold!
  let sunFace=dot(radialOut,L);
  let backlitView=smoothstep(.12,-.60,dot(V,L));
  let coreDepth=pow(1.-shellDepth,1.35);
  let shadowAngle=smoothstep(.28,-.72,sunFace);
  let tau=coreDepth*(1.65+2.35*backlitView)+shadowAngle*(1.25+1.45*backlitView)+(1.-tex.g)*.65+(1.-vCoord)*.55;
  let directTrans=exp(-tau*1.05)*headShadow;
  let multiScatter=pow(pigment,vec3f(1.52))*exp(-tau*.58)*(.32+.68*headShadow);

  // Longitudinal Marschner angles
  let sinTi=clamp(dot(L,T),-.998,.998);
  let sinTo=clamp(dot(V,T),-.998,.998);
  let ti=asin(sinTi);
  let to_=asin(sinTo);
  let th=.5*(ti+to_);
  let td=.5*(to_-ti);
  let cosTd=max(.25,cos(td));

  let Lp=L-T*sinTi;
  let Vp=V-T*sinTo;
  let lenLp=max(1e-4,length(Lp));
  let lenVp=max(1e-4,length(Vp));
  let cosPhi=clamp(dot(Lp,Vp)/(lenLp*lenVp),-1.,1.);

  let alphaR=-.085;let alphaTT=.042;let alphaTRT=.128;
  let betaR=.15;let betaTT=.24;let betaTRT=.30;
  let dR=(th-alphaR)/betaR;let mR=exp(-.5*dR*dR)/(betaR*2.5066);
  let dTT=(th-alphaTT)/betaTT;let mTT=exp(-.5*dTT*dTT)/(betaTT*2.5066);
  let dTRT=(th-alphaTRT)/betaTRT;let mTRT=exp(-.5*dTRT*dTRT)/(betaTRT*2.5066);

  let halfAngle=sqrt(max(0.,.5+.5*dot(L,V)));
  let fresnel=.0465+(1.-.0465)*pow(1.-halfAngle,5.);

  let nR=.5*sqrt(max(0.,.5+.5*cosPhi));
  let lobeR=vec3f(mR*nR*fresnel*.76)*directTrans*strandOcc;

  // TT lobe focused strongly onto outer silhouette & tapered tips
  let backAlign=pow(max(0.,(-cosPhi+.22)/1.22),3.1);
  let silhouette=pow(1.-abs(dot(radialOut,V)),1.75);
  let outerFringe=pow(shellDepth,1.95)*(.18+.82*silhouette)+.34*smoothstep(.52,1.,vCoord)*shellDepth;
  let thinEdge=outerFringe*(.68+.32*abs(camber));
  let goldPigment=clamp(pigment*vec3f(1.04,1.08,.90),vec3f(.04),vec3f(.96));
  let ttAbsorb=pow(goldPigment,vec3f(.44/cosTd));
  let ttOcclude=mix(headShadow,1.,smoothstep(.32,.92,silhouette)*shellDepth);
  let lobeTT=ttAbsorb*(mTT*backAlign*thinEdge*(1.45+1.05*gold))*ttOcclude;

  let trtAbsorb=pow(goldPigment,vec3f(1.38/cosTd));
  let nTRT=.38+.62*pow(max(0.,.5+.5*cosPhi),1.6);
  let lobeTRT=trtAbsorb*(mTRT*nTRT*.52)*(.35+.65*directTrans)*(1.-compactFlag*.35);

  let sinNL=sqrt(max(0.,1.-sinTi*sinTi));
  let wrapSun=.22+.78*smoothstep(-.40,.55,sunFace);
  let bodyDiffuse=pigment*(.22*sinNL*directTrans+.28*multiScatter*wrapSun)*strandOcc;
  let direct=sunCol*(bodyDiffuse+lobeR+lobeTT+lobeTRT);

  // Calibrated ambient: darker warm core when backlit so golden TT fringe pops!
  let coreDim=mix(1.,mix(.32,1.,pow(shellDepth,1.3)),backlitView);
  let upW=clamp(macroN.y*.5+.5,0.,1.);
  let cabinBounce=vec3f(.16,.10,.052)*(1.-upW);
  let envIrr=skyBounce*(.44+.56*upW)+cabinBounce;
  let viewRim=pow(1.-abs(dot(radialOut,V)),2.5)*pow(shellDepth,1.6)*(.25+.75*vCoord);
  let rimCol=mix(skyBounce,sunCol*ttAbsorb,.48+.36*gold);
  let ambient=pigment*envIrr*(.30+.38*shellDepth)*strandOcc*coreDim
    +rimCol*viewRim*(.14+.22*gold);

  let rootAO=smoothstep(0.,.22,vCoord)*.42+.58;
  return (direct+ambient)*rootAO;
}`)

// Solid keratin fiber cores with generous smooth root/tip/horizontal fades and
// minimal tightly-bounded anti-aliasing dither (eliminates salty confetti dots!).
const ditherAlpha=wgslFn(`
fn hairMask(coord:vec2f,uvCoord:vec2f,rawAlpha:f32,vCoord:f32,shellDepth:f32,nv:f32,framePhase:f32)->f32{
  let rootFade=smoothstep(.00,.28,vCoord);
  let tipFade=smoothstep(1.,.64,vCoord);
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.06,.22,uCol)*smoothstep(.94,.78,uCol);
  let edgeSoft=mix(smoothstep(.03,.16,nv),smoothstep(.10,.30,nv),smoothstep(.55,.95,shellDepth));
  let fw=max(.025,fwidth(rawAlpha)*.85);
  // Crisp solid strand core -> eliminates semi-transparent dusty dither skirts!
  let strand=smoothstep(.26-fw,.50+fw,rawAlpha);
  let cov=clamp(strand*rootFade*tipFade*uFade*edgeSoft,0.,1.);
  let p=coord+vec2f(framePhase*5.588238,framePhase*3.712941);
  let ign=fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));
  // Only dither strictly in the narrow edge band (0.18..0.82); keep interior solid & exterior clear!
  return select(step(ign*.50+.25,cov),step(.5,cov),cov<.18||cov>.82);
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
  const uvs=new Float32Array(totalVerts*2)
  const hairData=new Float32Array(totalVerts*4)

  const coarseIdx=[],fineIdx=[]
  for(let s=0;s<count;s++){
    const st=strands[s]
    const vBase=s*vertsPerStrand
    const u0=st.col*0.25+0.004
    const uSpan=0.25-0.008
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
        const a=r0,b=r0+1,d=r1,e=r1+1
        fineIdx.push(a,d,b,b,d,e)
        if(st.coarse)coarseIdx.push(a,d,b,b,d,e)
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
  geo.setAttribute('position',posAttr)
  geo.setAttribute('prevPosition',prevAttr)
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
  const headCenterLocal=uniform(new Vector3(0.324,1.013,0.154))
  const framePhase=uniform(0)
  const interpT=uniform(1)
  const prevInterpT=uniform(1)
  const atlas=atlasTex??defaultAtlas()

  // MeshBasicNodeMaterial completely eliminates wasted 67-tap chaseLight PCSS & GGX PBR
  // on 10x-20x overdrawn hair cards (major GPU win on hair-macro & cabin-wide!).
  const mat=new MeshBasicNodeMaterial({side:DoubleSide,alphaTest:0.25})
  mat.map=atlas
  const uvNode=uv()
  const sample=texture(atlas,uvNode)
  const hData=varying(attribute('hairData','vec4'))
  const posedLocal=mix(attribute('prevPosition','vec3'),positionGeometry,interpT)
  const macroNWorld=modelWorldMatrix.mul(vec4(posedLocal.sub(headCenterLocal).normalize(),0)).xyz.normalize()
  // Evaluate SH sky irradiance once per vertex (zero per-fragment cubemap/SH reads!)
  const skyBounce=varying(light.indirect(macroNWorld))
  const viewDir=cameraPosition.sub(positionWorld).normalize()
  const faceN=modelWorldMatrix.mul(vec4(positionGeometry.sub(headCenterLocal).normalize(),0)).xyz.normalize()
  const viewN=faceN.dot(viewDir).abs()
  const sunVis=light.direct?light.direct(positionWorld):float(1)

  mat.positionNode=posedLocal
  mat.lastPoseNode=mix(attribute('prevPosition','vec3'),positionGeometry,prevInterpT)
  mat.maskNode=ditherAlpha(screenCoordinate.xy,uvNode,sample.a,hData.x,hData.y,viewN,framePhase).greaterThan(0.5)
  mat.colorNode=marschnerShade(
    positionWorld,uvNode,cameraPosition,sunDir,sunCol,sunVis,skyBounce,
    headCenterU,sample,hData,gold,float(compact?1:0)
  )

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
  let simPhase=1 // toggles 0/1 so first real-time frame runs sim
  let positionsDirty=false
  let rebuilds=0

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
    const damp=0.80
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

        const mem=st.stiffness*(1-0.66*frac)*(1-0.28*min(1,windStrength))
        let ax=(restWorld[i3]-x)*mem*215
        let ay=-9.0+(restWorld[i3+1]-y)*mem*215
        let az=(restWorld[i3+2]-z)*mem*215

        if(drag>0.005){
          const tipW=0.14+0.86*frac*frac
          const gust1=sin(t*7.2*fr+ph-frac*3.0)
          const gust2=sin(t*13.4*fr+ph*1.7-frac*5.1)*0.48
          const swirl=gust1+gust2
          const eddy=cos(t*8.6*fr+ph*1.3-frac*3.8)
          const aftPush=(openTop?10.5:3.4)*drag*tipW
          const outPush=sideSign*(1.6+2.4*sideAmount+1.6*swirl)*drag*tipW
          const upLift=((openTop?2.6:0.7)+2.1*eddy)*drag*tipW
          ax+=outPush
          ay+=upLift
          az+=aftPush+2.0*swirl*drag*tipW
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

          if(cur[p1+1]<hy-0.055&&cur[p1+1]>0.84){
            const nx=cur[p1]-neckBase.x,nz=cur[p1+2]-neckBase.z
            const nr=sqrt(nx*nx+nz*nz)
            if(nr<0.050&&nr>1e-5){
              cur[p1]=neckBase.x+nx*(0.050/nr)
              cur[p1+2]=neckBase.z+nz*(0.050/nr)
            }
          }

          if(cur[p1+1]<0.875&&abs(cur[p1]-0.324)<0.145&&abs(cur[p1+2]-0.155)<0.085){
            cur[p1+1]=0.875
          }

          // Smooth curved booster/seat backrest deflector keeps locks clear of blue backrest plastic
          const dxSeat=cur[p1]-0.324
          if(cur[p1+2]>0.258&&abs(dxSeat)<0.165&&cur[p1+1]<1.08){
            const excess=cur[p1+2]-0.258
            cur[p1+2]=0.258
            cur[p1]+=(dxSeat>=0?1:-1)*excess*0.62
            cur[p1+1]+=excess*0.22
          }

          cur[p1]=max(0.12,min(0.55,cur[p1]))
          cur[p1+1]=max(0.80,min(1.205,cur[p1+1]))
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
        const rollAngle=st.roll+st.twistRate*frac*frac
        const cosR=cos(rollAngle),sinR=sin(rollAngle)
        const rbx=bx*cosR+nx*sinR,rby=by*cosR+ny*sinR,rbz=bz*cosR+nz*sinR

        // Pinch roots neatly inside scalp, swell gracefully mid-curl, taper tips fine
        const wScale=(0.30+0.78*sin(frac*PI*0.74))*(1-0.58*frac*frac)
        const halfW=st.width*0.5*wScale

        const v0=(vBase+j*COLS)*3
        const v1=(vBase+j*COLS+1)*3
        positions[v0]=px-rbx*halfW
        positions[v0+1]=py-rby*halfW
        positions[v0+2]=pz-rbz*halfW
        positions[v1]=px+rbx*halfW
        positions[v1+1]=py+rby*halfW
        positions[v1+2]=pz+rbz*halfW
      }
    }
    posAttr.needsUpdate=true
    positionsDirty=true
    rebuilds++
  }

  function update(headMatrix,v){
    const speed=v.speed??18
    const openTop=v.open!==false||!!v.chassis
    const windStrength=smooth(0.4,24,speed)*(openTop?1.0:0.34)
    const t=v.wishTime??0
    const rawDt=initialized?t-lastWishTime:0

    // Skip redundant work across mirror/shadow/velocity passes at identical wishTime
    if(initialized&&abs(rawDt)<=1e-5){
      headCenterU.value.copy(headPos)
      if(parent.matrixWorld)headCenterU.value.applyMatrix4(parent.matrixWorld)
      return
    }
    lastWishTime=t
    transformRest(headMatrix)
    headCenterLocal.value.copy(headPos)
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
      positionsDirty=false
      interpT.value=1
      prevInterpT.value=1
      simPhase=1
      initialized=true
    }else if(rawDt>0.065){
      const steps=rawDt>0.12?2:1
      const subDt=min(0.032,rawDt/steps)
      for(let i=0;i<steps;i++)integrateStep(subDt,windStrength,t-(steps-1-i)*subDt,openTop)
      buildMeshVertices()
      interpT.value=1
      prevInterpT.value=1
      simPhase=1
    }else if(rawDt>1e-5){
      // Half-rate 12 Hz Verlet + GPU interpolation:
      // Even frames run 1 Verlet substep + upload prev/cur once; odd frames do ZERO CPU work & ZERO uploads!
      simPhase^=1
      if(simPhase===0){
        prevPositions.set(positions)
        prevAttr.needsUpdate=true
        integrateStep(min(0.032,rawDt*2),windStrength,t,openTop)
        buildMeshVertices()
        interpT.value=0.5
        prevInterpT.value=0.0
      }else{
        prevInterpT.value=0.5
        interpT.value=1.0
      }
    }
    stepCounter=(stepCounter+1)%64
    framePhase.value=stepCounter*0.61803398875
  }

  function savePose(){
    // Only sync prevPosition when interpolation reached 1.0 (odd frames, seeks, still freeze)
    if(interpT.value>=0.99&&positionsDirty){
      prevPositions.set(positions)
      prevAttr.needsUpdate=true
      positionsDirty=false
    }
  }

  return {
    mesh,
    geometry:geo,
    material:mat,
    count,
    interpT,
    prevInterpT,
    get rebuilds(){return rebuilds},
    update,
    savePose
  }
}
