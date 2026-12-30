// Two-pass textured fine blonde hair-card groom replacing Sofia's sculpted clay hair base:
//   - Compact matte inner scalp dome (prevents hollow back-face gaps without poking out)
//   - Pass A (SofiaHair): inner layered curly locks rooted from a natural off-center crown part
//     across crown, sides & back (depthWrite:true, castShadow:true, half-rate 12 Hz Verlet + GPU interp)
//   - Pass B (SofiaHairWisps): translucent continuous-alpha fine outer strands, cheek/temple wisps
//     & sunlit backlit golden halo (transparent:true, depthWrite:false, zero 1-bit aliased flyaway sheets!)
// Both passes share one vertex buffer & lightweight MeshBasicNodeMaterial (zero wasted 67-tap PCSS!).
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,FrontSide,Mesh,
  MeshBasicNodeMaterial,NoColorSpace,RGBAFormat,Sphere,SphereGeometry,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,float,mix,modelWorldMatrix,positionGeometry,positionWorld,
  screenCoordinate,texture,uniform,uv,varying,vec2,vec3,vec4,wgslFn
} from 'three/tsl'
import {compactGraphics} from '../picture.js'
import {smooth} from '../math.js'

const SIM_SEGS=6   // 7 Verlet nodes per lock (smooth low-frequency wind centerline)
const DRAW_SEGS=14 // 14 Catmull-Rom + smooth 3D helical wave segments (fast & kink-free)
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

// Compact anatomical child cranium envelope (strictly smaller than sofia.glb's discarded sculpted clay!)
// Centered around (0, 0.016, -0.010): rx ~ 0.060, ry ~ 0.074, rz ~ 0.065 m.
function scalpPoint(az,elev){
  const ce=cos(elev),se=sin(elev)
  const x=sin(az)*ce*0.060
  const y=0.016+se*0.074
  const z=-0.010+cos(az)*ce*0.066
  return [x,y,z]
}

function insideBow(x,y,z){
  // Seated bow coordinates (after skin.js tuckHair pulls bow inward by -15,-11,+8 mm!)
  return x>0.036&&x<0.066&&y>0.044&&y<0.080&&z>-0.056&&z<-0.014
}

function createStrands(compact){
  const rand=prng(19690912)
  const strands=[]

  function addRibbon(spec){
    const {
      rx,ry,rz,az,len,width,col,shellDepth,curlAmp=0.010,curlFreq=1.45,
      windDrag=1.0,stiffness=0.34,liftOut=0.008,isWisp=false,coarse=false,
      crownArc=false,translucent=false,sideSweep=0,browSweep=false
    }=spec
    if(!browSweep&&insideBow(rx,ry,rz))return
    const nx=rx/0.060,ny=(ry-0.016)/0.074,nz=(rz+0.010)/0.066
    const nLen=Math.hypot(nx,ny,nz)||1
    const rootNormal=[nx/nLen,ny/nLen,nz/nLen]
    const segLen=len/SIM_SEGS
    const phase=rand()*PI*2
    const curlDir=rx>=0?1:-1
    const rest=new Float32Array((SIM_SEGS+1)*3)
    rest[0]=rx;rest[1]=ry;rest[2]=rz
    let px=rx,py=ry,pz=rz
    // Smooth spherical geodesic elevation & azimuth for crown locks (ZERO sharp elbow bends or flat tops!)
    const startElev=Math.atan2((ry-0.016)/0.074,Math.hypot(rx/0.060,(rz+0.010)/0.066))
    for(let k=1;k<=SIM_SEGS;k++){
      const t=k/SIM_SEGS
      if(crownArc&&t<=0.55){
        // Pure smooth spherical arc hugging the rounded cranium dome from root part downward!
        const arcFrac=t/0.55
        const elev=startElev-arcFrac*1.05
        const azFlow=az+sideSweep*0.18*arcFrac
        const rLift=1.0+0.055+liftOut*8.0*smooth(0.05,0.65,arcFrac)
        const ce=cos(elev),se=sin(elev)
        px=sin(azFlow)*ce*0.060*rLift
        py=0.016+se*0.074*rLift
        pz=-0.010+cos(azFlow)*ce*0.066*rLift
      }else{
        const emerge=smooth(0.04,0.42,t)*liftOut*(1-t*0.25)
        let dx=rootNormal[0]*emerge+sideSweep*segLen*0.35*(1-t*0.6)
        let dy=-segLen*0.95
        let dz=rootNormal[2]*emerge
        // Front hairline wisps curve softly sideways over temples/cheeks
        if(browSweep){
          const side=rx>=0.008?1:-1
          dx+=side*segLen*(0.78-0.45*t)
          dy=-segLen*(0.30+0.68*t)
          dz+=segLen*(0.35+0.48*t)
        }
        // Side locks framing temples/cheeks cascade slightly forward-then-down with natural fullness
        if(abs(az)>1.25&&!crownArc&&!browSweep){
          dz+=segLen*0.12*(0.20+0.80*t)
          dx+=curlDir*segLen*0.16*(1-t*0.5)
        }
        const dLen=Math.hypot(dx,dy,dz)||1
        px+=dx*(segLen/dLen)
        py+=dy*(segLen/dLen)
        pz+=dz*(segLen/dLen)
      }
      // Strict eye/nose/mouth clearance (forehead brow sweeps clear eyes y>0.036, cheek wisps |x|>=0.056)
      const faceX=translucent&&isWisp?0.055:0.062
      const faceZ=translucent&&isWisp?-0.052:-0.036
      const faceTop=browSweep?0.038:0.056
      if(pz<faceZ&&abs(px)<faceX&&py>-0.088&&py<faceTop){
        const side=px>=0?1:-1
        px=side*max(abs(px),faceX+0.003)
        pz=max(pz,faceZ)
      }
      rest[k*3]=px;rest[k*3+1]=py;rest[k*3+2]=pz
    }
    strands.push({
      rest,segLen,width,col,shellDepth,windDrag,stiffness,isWisp,coarse,translucent,
      curlAmp,curlFreq,curlPhase:phase,curlDir,
      roll:(rand()-0.5)*0.55,
      twistRate:(rand()-0.5)*2.4,
      seed:rand(),
      turbPhase:rand()*PI*2,
      turbFreq:0.74+rand()*0.54,
      az
    })
  }

  const scale=compact?0.45:1.0
  const N=n=>max(4,Math.round(n*scale))

  // === PASS A: INNER OPAQUE-CORE LAYERED CURLS (narrow silky locks, smooth geodesic crown curve!) ===
  // 1) Crown part sweeping smoothly along rounded cranium dome from front hairline over temples & back (80 locks)
  const partCount=N(80)
  for(let i=0;i<partCount;i++){
    const f=(i+0.5)/partCount
    const side=i%2===0?-1:1
    const partZ=-0.068+f*0.118+(rand()-0.5)*0.007
    const partX=0.008+side*(0.002+0.009*rand())
    const domeT=max(0,1-Math.pow((partZ+0.012)/0.072,2)-Math.pow(partX/0.062,2))
    const partY=0.016+sqrt(max(0.24,domeT))*0.075
    const az=partZ>0.010?(side*(0.06+0.42*rand())*PI):(side*(0.42+0.34*rand())*PI)
    const isFront=partZ<-0.042
    addRibbon({
      rx:partX,ry:partY,rz:partZ,az,crownArc:!isFront,browSweep:isFront,
      len:(isFront?0.130:0.175)+0.044*rand(),width:0.0145*(0.84+0.28*rand()),
      col:i%3===0?0:1,shellDepth:0.22+0.34*rand(),
      curlAmp:0.011+0.005*rand(),curlFreq:1.35+0.42*rand(),
      windDrag:0.50+0.22*rand(),stiffness:0.38,liftOut:0.007,
      coarse:i%3===0,translucent:false,sideSweep:side*0.42
    })
  }

  // 2) Full upper-crown, back & occipital cascading wavy volume across 5 tiers (80 locks, rounded crown!)
  const backTiers=[
    {elev:0.95,n:N(20),len:0.180,w:0.0155},
    {elev:0.62,n:N(20),len:0.174,w:0.0150},
    {elev:0.28,n:N(16),len:0.160,w:0.0145},
    {elev:-0.05,n:N(14),len:0.134,w:0.0140},
    {elev:-0.36,n:N(10),len:0.102,w:0.0130}
  ]
  for(const tier of backTiers){
    for(let i=0;i<tier.n;i++){
      const f=(i+0.5)/tier.n
      const az=(-0.56+f*1.12)*PI+(rand()-0.5)*0.08
      const [rx,ry,rz]=scalpPoint(az,tier.elev+(rand()-0.5)*0.10)
      addRibbon({
        rx,ry,rz,az,crownArc:tier.elev>0.75,
        len:tier.len*(0.78+0.38*rand()),width:tier.w*(0.84+0.26*rand()),
        col:i%2,shellDepth:0.20+0.32*rand(),
        curlAmp:0.012+0.005*rand(),curlFreq:1.38+0.42*rand(),
        windDrag:0.46+0.22*rand(),stiffness:0.38,liftOut:0.008,coarse:i%3===0,translucent:false
      })
    }
  }

  // 3) Side, temple & behind-bow framing curls (56 locks, 28 per side — lush wavy fullness framing cheeks!)
  for(const side of [-1,1]){
    const count=N(28)
    for(let i=0;i<count;i++){
      const f=i/max(1,count-1)
      const az=side*(0.42+f*0.40)*PI+(rand()-0.5)*0.06
      const elev=0.72-f*0.80+(rand()-0.5)*0.12
      const [rx,ry,rz]=scalpPoint(az,elev)
      addRibbon({
        rx:rx+side*0.002,ry,rz,az,
        len:(0.142+0.044*rand())*(1-0.18*f),width:0.014*(0.84+0.26*rand()),
        col:i%2,shellDepth:0.30+0.36*rand(),
        curlAmp:0.013+0.006*rand(),curlFreq:1.48+0.42*rand(),
        windDrag:0.54+0.24*rand(),stiffness:0.36,liftOut:0.011,coarse:i%3===0,translucent:false
      })
    }
  }

  // === PASS B: TRANSLUCENT CONTINUOUS-ALPHA FINE OUTER STRANDS, FOREHEAD WISPS & GOLDEN HALO ===
  // 4) Soft forehead hairline & temple framing wisps (32 gossamer strands softening hairline into forehead!)
  const browCount=N(32)
  for(let i=0;i<browCount;i++){
    const f=(i+0.5)/browCount
    const px=-0.048+f*0.098+(rand()-0.5)*0.006
    const domeT=max(0,1-Math.pow(px/0.058,2))
    const py=0.054+domeT*0.022+(rand()-0.5)*0.005
    const pz=-0.062-domeT*0.014
    addRibbon({
      rx:px,ry:py,rz:pz,az:px>=0.008?PI*0.65:-PI*0.65,browSweep:true,
      len:0.092+0.052*rand(),width:0.011*(0.78+0.34*rand()),
      col:i%2===0?1:2,shellDepth:0.70+0.24*rand(),
      curlAmp:0.008+0.004*rand(),curlFreq:1.25+0.35*rand(),
      windDrag:0.65+0.28*rand(),stiffness:0.32,liftOut:0.005,
      isWisp:true,coarse:i%4===0,translucent:true
    })
  }

  // 5) Fine outer sunlit curls across crown, sides & back (78 thin continuous-alpha strands, Col 1 & 2)
  const outerCount=N(78)
  for(let i=0;i<outerCount;i++){
    const f=(i+0.5)/outerCount
    const az=(-0.78+f*1.56)*PI+(rand()-0.5)*0.09
    const elev=-0.16+rand()*1.10
    const [rx,ry,rz]=scalpPoint(az,elev)
    const isTop=elev>0.55
    addRibbon({
      rx:rx*1.02,ry:ry+(isTop?0.002:0),rz:rz*1.02,az,crownArc:isTop,
      len:0.125+0.060*rand(),width:0.0105*(0.78+0.32*rand()),
      col:i%2===0?1:2,shellDepth:0.64+0.26*rand(),
      curlAmp:0.013+0.006*rand(),curlFreq:1.45+0.45*rand(),
      windDrag:0.76+0.28*rand(),stiffness:0.28,liftOut:0.010,
      coarse:i%5===0,translucent:true
    })
  }

  // 6) Gossamer sunlit cheek/temple wisps & backlit golden halo flyaways (60 ultra-fine strands, Col 2 & 3!)
  const wispCount=N(60)
  for(let i=0;i<wispCount;i++){
    const f=(i+0.5)/wispCount
    const az=(-0.84+f*1.68)*PI+(rand()-0.5)*0.10
    const elev=-0.12+rand()*1.12
    const [rx,ry,rz]=scalpPoint(az,elev)
    const isTop=elev>0.60
    addRibbon({
      rx:rx*1.04,ry:ry+(isTop?0.003:0),rz:rz*1.04,az,crownArc:isTop,
      len:0.102+0.066*rand(),width:0.0085*(0.72+0.36*rand()),
      col:i%3===0?2:3,shellDepth:0.86+0.14*rand(),
      curlAmp:0.015+0.007*rand(),curlFreq:1.50+0.48*rand(),
      windDrag:0.96+0.34*rand(),stiffness:0.24,liftOut:0.012,
      isWisp:true,coarse:i%6===0,translucent:true
    })
  }

  return strands
}

// Physical Marschner 3-lobe (R + TT + TRT) with strong golden-hour rim transmission glowing
// through fine separate blonde strands (matched to ex_child_poppy.jpg & ex_hair_macro.jpg!).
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
  let shift=(tex.b-.5)*.28+(cardSeed-.5)*.12;
  let T=normalize(strandT+macroN*shift);

  // Dimensional sunlit child champagne-blonde melanin gradient: warm honey roots -> luminous pale gold tips
  let rootPigment=vec3f(.28,.17,.065);
  let midPigment=vec3f(.70,.54,.25);
  let tipPigment=vec3f(.96,.85,.54);
  let gradA=mix(rootPigment,midPigment,smoothstep(0.,.45,vCoord));
  var pigment=mix(gradA,tipPigment,smoothstep(.38,1.,vCoord));
  let toneVar=(.72+.44*tex.r)*(.86+.26*cardSeed);
  let strandOcc=.36+.64*tex.g;
  pigment=clamp(pigment*toneVar,vec3f(.06),vec3f(.98));

  // Analytical head-sphere self-shadowing
  let toHead=headCenter-wPos;
  let proj=dot(toHead,L);
  let perp2=dot(toHead,toHead)-proj*proj;
  let headShadow=select(1.,smoothstep(.0030,.0084,perp2),proj>0.)*mix(.48,1.,sunVis);

  let sunFace=dot(radialOut,L);
  let backlitView=smoothstep(.15,-.58,dot(V,L));
  let coreDepth=pow(1.-shellDepth,1.45);
  let shadowAngle=smoothstep(.30,-.70,sunFace);
  let tau=coreDepth*(1.10+1.40*backlitView)+shadowAngle*(.82+.92*backlitView)+(1.-tex.g)*.48+(1.-vCoord)*.38;
  let directTrans=exp(-tau*.88)*headShadow;
  let multiScatter=pow(pigment,vec3f(1.34))*exp(-tau*.48)*(.45+.55*headShadow);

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

  let alphaR=-.085;let alphaTT=.040;let alphaTRT=.126;
  let betaR=.16;let betaTT=.25;let betaTRT=.30;
  let dR=(th-alphaR)/betaR;let mR=exp(-.5*dR*dR)/(betaR*2.5066);
  let dTT=(th-alphaTT)/betaTT;let mTT=exp(-.5*dTT*dTT)/(betaTT*2.5066);
  let dTRT=(th-alphaTRT)/betaTRT;let mTRT=exp(-.5*dTRT*dTRT)/(betaTRT*2.5066);

  let halfAngle=sqrt(max(0.,.5+.5*dot(L,V)));
  let fresnel=.0465+(1.-.0465)*pow(1.-halfAngle,5.);

  let nR=.5*sqrt(max(0.,.5+.5*cosPhi));
  let lobeR=vec3f(mR*nR*fresnel*.74)*directTrans*strandOcc;

  // Strong luminous golden TT rim transmission glowing through outer fine strands & tips!
  let backAlign=pow(max(0.,(-cosPhi+.32)/1.32),2.3);
  let silhouette=pow(1.-abs(dot(radialOut,V)),1.45);
  let outerFringe=pow(shellDepth,1.35)*(.28+.72*silhouette)+.42*smoothstep(.35,1.,vCoord)*shellDepth;
  let thinEdge=outerFringe*(.74+.26*abs(camber));
  let goldPigment=clamp(pigment*vec3f(1.06,1.02,.76),vec3f(.06),vec3f(.99));
  let ttAbsorb=pow(goldPigment,vec3f(.36/cosTd));
  let ttOcclude=mix(headShadow,1.,smoothstep(.20,.82,silhouette)*shellDepth);
  let lobeTT=ttAbsorb*(mTT*backAlign*thinEdge*(1.65+1.30*gold))*ttOcclude;

  let trtAbsorb=pow(goldPigment,vec3f(1.34/cosTd));
  let nTRT=.38+.62*pow(max(0.,.5+.5*cosPhi),1.6);
  let lobeTRT=trtAbsorb*(mTRT*nTRT*.52)*(.38+.62*directTrans)*(1.-compactFlag*.35);

  let sinNL=sqrt(max(0.,1.-sinTi*sinTi));
  let wrapSun=.26+.74*smoothstep(-.42,.55,sunFace);
  let bodyDiffuse=pigment*(.24*sinNL*directTrans+.32*multiScatter*wrapSun)*strandOcc;
  let direct=sunCol*(bodyDiffuse+lobeR+lobeTT+lobeTRT);

  let coreDim=mix(1.,mix(.38,1.,pow(shellDepth,1.2)),backlitView);
  let upW=clamp(macroN.y*.5+.5,0.,1.);
  let cabinBounce=vec3f(.16,.11,.056)*(1.-upW);
  let envIrr=skyBounce*(.46+.54*upW)+cabinBounce;
  let viewRim=pow(1.-abs(dot(radialOut,V)),2.1)*pow(shellDepth,1.35)*(.30+.70*vCoord);
  let rimCol=mix(skyBounce,sunCol*ttAbsorb,.55+.35*gold);
  let ambient=pigment*envIrr*(.34+.38*shellDepth)*strandOcc*coreDim
    +rimCol*viewRim*(.22+.30*gold);

  let rootAO=smoothstep(0.,.18,vCoord)*.36+.64;
  return (direct+ambient)*rootAO;
}`)

// Pass A: Inner core alpha-test mask (feathered fine strands — zero blocky blunt card corners!)
const coreAlpha=wgslFn(`
fn hairCoreMask(coord:vec2f,uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32,framePhase:f32)->f32{
  let rootFade=smoothstep(.00,.14,vCoord);
  let tipFade=smoothstep(1.,.62,vCoord);
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.05,.20,uCol)*smoothstep(.95,.80,uCol);
  let edgeSoft=smoothstep(.02,.14,nv);
  let fw=max(.020,fwidth(rawAlpha)*.80);
  let strand=smoothstep(.15-fw,.50+fw,rawAlpha);
  let cov=clamp(strand*rootFade*tipFade*uFade*edgeSoft,0.,1.);
  let p=coord+vec2f(framePhase*5.588238,framePhase*3.712941);
  let ign=fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));
  return select(step(ign*.56+.18,cov),step(.5,cov),cov<.14||cov>.74);
}`)

// Pass B: Continuous anti-aliased translucent alpha for gossamer outer strands, cheek wisps & golden halo
// (ZERO 1-bit aliasing, ZERO flat flyaway sheets, smooth fading tips!)
const wispOpacity=wgslFn(`
fn hairWispAlpha(uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32)->f32{
  let rootFade=smoothstep(.00,.18,vCoord);
  let tipFade=pow(smoothstep(1.,.26,vCoord),1.15);
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.04,.18,uCol)*smoothstep(.96,.82,uCol);
  let edgeSoft=smoothstep(.04,.22,nv);
  let strand=smoothstep(.04,.76,rawAlpha);
  return clamp(strand*rootFade*tipFade*uFade*edgeSoft*.86,0.,1.);
}`)

// Compact softly textured inner hair-root scalp dome recessed strictly behind crown hair cards
const scalpShade=wgslFn(`
fn scalpShade(
  pLocal:vec3f,wPos:vec3f,nW:vec3f,sunDir:vec3f,sunCol:vec3f,sunVis:f32,skyBounce:vec3f
)->vec3f{
  let N=normalize(nW);
  let L=normalize(sunDir);
  let nl=max(0.,dot(N,L));
  let ang=atan2(pLocal.x-.008,pLocal.z+.016);
  let s1=.5+.5*sin(ang*42.+sin(pLocal.y*65.)*1.8);
  let strandVar=.86+.18*s1;
  let rootCol=mix(vec3f(.32,.21,.085),vec3f(.52,.38,.18),s1)*strandVar;
  let direct=sunCol*(.24*nl+.08*smoothstep(-.3,.6,dot(N,L)))*sunVis;
  let amb=skyBounce*(.32+.24*clamp(N.y*.5+.5,0.,1.));
  return rootCol*(direct+amb);
}`)

function catmull(p0,p1,p2,p3,t){
  const t2=t*t,t3=t2*t
  return 0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3)
}

function buildScalpGeometry(){
  const raw=new SphereGeometry(1,18,14)
  const pos=raw.attributes.position
  const nrm=raw.attributes.normal
  const v=new Vector3()
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    // Compact inner root core strictly recessed inside hair cards (never pokes through forehead or crown!)
    const fy=y<-0.15?-0.15+(y+0.15)*0.45:y
    const fz=z<-0.20?-0.20+(z+0.20)*0.40:z
    pos.setXYZ(i,x*0.051,0.011+fy*0.061,-0.012+fz*0.054)
    v.set(x/0.051,fy/0.061,fz/0.054).normalize()
    nrm.setXYZ(i,v.x,v.y,v.z)
  }
  const src=raw.index.array
  const coarse=[],fine=[]
  for(let i=0;i<src.length;i+=3){
    fine.push(src[i],src[i+1],src[i+2])
    if((i/3)%3===0)coarse.push(src[i],src[i+1],src[i+2])
  }
  const idx=new Uint16Array(coarse.length+fine.length)
  idx.set(coarse,0)
  idx.set(fine,coarse.length)
  raw.setIndex(new BufferAttribute(idx,1))
  raw.userData.fullCount=coarse.length
  raw.setDrawRange(coarse.length,fine.length)
  raw.boundingSphere=new Sphere(new Vector3(0,0.016,-0.010),0.09)
  return raw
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

  const coreCoarse=[],coreFine=[],wispCoarse=[],wispFine=[]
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
        if(st.translucent){
          wispFine.push(a,d,b,b,d,e)
          if(st.coarse)wispCoarse.push(a,d,b,b,d,e)
        }else{
          coreFine.push(a,d,b,b,d,e)
          if(st.coarse)coreCoarse.push(a,d,b,b,d,e)
        }
      }
    }
  }
  const IndexType=totalVerts>65535?Uint32Array:Uint16Array
  const coreIdx=new IndexType(coreCoarse.length+coreFine.length)
  coreIdx.set(coreCoarse,0)
  coreIdx.set(coreFine,coreCoarse.length)
  const wispIdx=new IndexType(wispCoarse.length+wispFine.length)
  wispIdx.set(wispCoarse,0)
  wispIdx.set(wispFine,wispCoarse.length)

  const posAttr=new BufferAttribute(positions,3)
  const prevAttr=new BufferAttribute(prevPositions,3)
  const uvAttr=new BufferAttribute(uvs,2)
  const dataAttr=new BufferAttribute(hairData,4)

  const geo=new BufferGeometry()
  geo.setAttribute('position',posAttr)
  geo.setAttribute('prevPosition',prevAttr)
  geo.setAttribute('uv',uvAttr)
  geo.setAttribute('hairData',dataAttr)
  geo.setIndex(new BufferAttribute(coreIdx,1))
  geo.userData.fullCount=coreCoarse.length
  geo.setDrawRange(coreCoarse.length,coreFine.length)
  geo.boundingSphere=new Sphere(new Vector3(0.324,0.97,0.18),0.36)

  // Pass B shares the EXACT same position/prevPosition/uv/hairData buffers (zero extra CPU/GPU uploads!)
  const wispGeo=new BufferGeometry()
  wispGeo.setAttribute('position',posAttr)
  wispGeo.setAttribute('prevPosition',prevAttr)
  wispGeo.setAttribute('uv',uvAttr)
  wispGeo.setAttribute('hairData',dataAttr)
  wispGeo.setIndex(new BufferAttribute(wispIdx,1))
  wispGeo.userData.fullCount=wispCoarse.length
  wispGeo.setDrawRange(wispCoarse.length,wispFine.length)
  wispGeo.boundingSphere=geo.boundingSphere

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

  function makeHairMat(translucent){
    const m=new MeshBasicNodeMaterial({
      side:DoubleSide,
      transparent:translucent,
      depthWrite:!translucent,
      alphaTest:translucent?0:0.25
    })
    m.map=atlas
    const uvNode=uv()
    const sample=texture(atlas,uvNode)
    const hData=varying(attribute('hairData','vec4'))
    const posedLocal=mix(attribute('prevPosition','vec3'),positionGeometry,interpT)
    const macroNWorld=modelWorldMatrix.mul(vec4(posedLocal.sub(headCenterLocal).normalize(),0)).xyz.normalize()
    const skyBounce=varying(light.indirect(macroNWorld))
    const viewDir=cameraPosition.sub(positionWorld).normalize()
    const faceN=modelWorldMatrix.mul(vec4(positionGeometry.sub(headCenterLocal).normalize(),0)).xyz.normalize()
    const viewN=faceN.dot(viewDir).abs()
    const sunVis=light.direct?light.direct(positionWorld):float(1)
    m.positionNode=posedLocal
    m.lastPoseNode=mix(attribute('prevPosition','vec3'),positionGeometry,prevInterpT)
    if(translucent){
      m.opacityNode=wispOpacity(uvNode,sample.a,hData.x,viewN)
    }else{
      m.maskNode=coreAlpha(screenCoordinate.xy,uvNode,sample.a,hData.x,viewN,framePhase).greaterThan(0.5)
    }
    m.colorNode=marschnerShade(
      positionWorld,uvNode,cameraPosition,sunDir,sunCol,sunVis,skyBounce,
      headCenterU,sample,hData,gold,float(compact?1:0)
    )
    return m
  }

  const mat=makeHairMat(false)
  const wispMat=makeHairMat(true)

  const mesh=new Mesh(geo,mat)
  mesh.name='SofiaHair'
  mesh.castShadow=true
  mesh.receiveShadow=true
  mesh.renderOrder=2

  const wisps=new Mesh(wispGeo,wispMat)
  wisps.name='SofiaHairWisps'
  wisps.castShadow=true
  wisps.receiveShadow=true
  wisps.renderOrder=3

  // Compact directional-strand-textured inner hair-root scalp dome
  const scalpGeo=buildScalpGeometry()
  const scalpMat=new MeshBasicNodeMaterial({side:FrontSide})
  const scalpNWorld=modelWorldMatrix.mul(vec4(attribute('normal','vec3'),0)).xyz.normalize()
  const scalpSky=varying(light.indirect(scalpNWorld))
  const scalpVis=light.direct?light.direct(positionWorld):float(1)
  scalpMat.colorNode=scalpShade(varying(positionGeometry),positionWorld,scalpNWorld,sunDir,sunCol,scalpVis,scalpSky)
  const scalp=new Mesh(scalpGeo,scalpMat)
  scalp.name='SofiaScalp'
  scalp.matrixAutoUpdate=false
  scalp.castShadow=true
  scalp.receiveShadow=true
  scalp.renderOrder=1

  parent.add(scalp,mesh,wisps)
  coachwork?.add(scalp)
  coachwork?.add(mesh)
  coachwork?.add(wisps)

  const headPos=new Vector3(),faceCenter=new Vector3(),neckBase=new Vector3()
  let initialized=false
  let lastWishTime=-1e9
  let stepCounter=0
  let simPhase=1
  let positionsDirty=false
  let rebuilds=0

  function transformRest(headMatrix){
    scalp.matrix.copy(headMatrix)
    const e=headMatrix.elements
    const e0=e[0],e1=e[1],e2=e[2],e4=e[4],e5=e[5],e6=e[6],e8=e[8],e9=e[9],e10=e[10]
    const tx=e[12],ty=e[13],tz=e[14]
    headPos.set(tx,ty,tz)
    faceCenter.set(
      e4*(0.006)+e8*(-0.012)+tx,
      e5*(0.006)+e9*(-0.012)+ty,
      e6*(0.006)+e10*(-0.012)+tz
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

        const mem=st.stiffness*(1-0.64*frac)*(1-0.25*min(1,windStrength))
        let ax=(restWorld[i3]-x)*mem*220
        let ay=-9.0+(restWorld[i3+1]-y)*mem*220
        let az=(restWorld[i3+2]-z)*mem*220

        if(drag>0.005){
          const tipW=0.14+0.86*frac*frac
          const gust1=sin(t*7.2*fr+ph-frac*3.0)
          const gust2=sin(t*13.4*fr+ph*1.7-frac*5.1)*0.48
          const swirl=gust1+gust2
          const eddy=cos(t*8.6*fr+ph*1.3-frac*3.8)
          const aftPush=(openTop?5.2:1.8)*drag*tipW
          const outPush=sideSign*(0.9+1.5*sideAmount+1.3*swirl)*drag*tipW
          const upLift=((openTop?0.55:0.15)+1.0*eddy)*drag*tipW
          ax+=outPush
          ay+=upLift
          az+=aftPush+1.5*swirl*drag*tipW
        }

        cur[i3]=x+vx+ax*dt2
        cur[i3+1]=y+vy+ay*dt2
        cur[i3+2]=z+vz+az*dt2
      }

      const segL=st.segLen
      for(let iter=0;iter<2;iter++){
        cur[base]=restWorld[base];cur[base+1]=restWorld[base+1];cur[base+2]=restWorld[base+2]
        const r1=base+3
        cur[r1]+=(restWorld[r1]-cur[r1])*0.54
        cur[r1+1]+=(restWorld[r1+1]-cur[r1+1])*0.54
        cur[r1+2]+=(restWorld[r1+2]-cur[r1+2])*0.54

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
            let ex=(cur[p1]-hx)/0.062,ey=(cur[p1+1]-hy)/0.074,ez=(cur[p1+2]-hz)/0.067
            const e2=ex*ex+ey*ey+ez*ez
            if(e2<1&&e2>1e-6){
              const sc=1/sqrt(e2)
              cur[p1]=hx+ex*sc*0.062
              cur[p1+1]=hy+ey*sc*0.074
              cur[p1+2]=hz+ez*sc*0.067
            }
          }

          if(cur[p1+1]<hy-0.055&&cur[p1+1]>0.84){
            const nx=cur[p1]-neckBase.x,nz=cur[p1+2]-neckBase.z
            const nr=sqrt(nx*nx+nz*nz)
            if(nr<0.048&&nr>1e-5){
              cur[p1]=neckBase.x+nx*(0.048/nr)
              cur[p1+2]=neckBase.z+nz*(0.048/nr)
            }
          }

          if(cur[p1+1]<0.875&&abs(cur[p1]-0.324)<0.145&&abs(cur[p1+2]-0.155)<0.085){
            cur[p1+1]=0.875
          }

          const dxSeat=cur[p1]-0.324
          if(cur[p1+2]>0.258&&abs(dxSeat)<0.165&&cur[p1+1]<1.08){
            const excess=cur[p1+2]-0.258
            cur[p1+2]=0.258
            cur[p1]+=(dxSeat>=0?1:-1)*excess*0.62
            cur[p1+1]+=excess*0.22
          }

          cur[p1]=max(0.14,min(0.52,cur[p1]))
          cur[p1+1]=max(0.80,min(1.195,cur[p1+1]))
          cur[p1+2]=max(0.015,min(0.345,cur[p1+2]))
        }
      }
    }
  }

  function buildMeshVertices(){
    const hx=headPos.x,hy=headPos.y-0.010,hz=headPos.z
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
        const curlEnv=smooth(0.12,0.72,frac)*(1-0.12*frac)
        const cAng=frac*st.curlFreq*PI*2+st.curlPhase
        const cCos=cos(cAng)*st.curlDir,cSin=sin(cAng)*0.65
        const cR=st.curlAmp*curlEnv
        const cx=px+(bx*cCos+nx*cSin)*cR
        const cy=py+(by*cCos+ny*cSin)*cR
        const cz=pz+(bz*cCos+nz*cSin)*cR

        const rollAngle=st.roll+st.twistRate*frac*frac
        const cosR=cos(rollAngle),sinR=sin(rollAngle)
        const rbx=bx*cosR+nx*sinR,rby=by*cosR+ny*sinR,rbz=bz*cosR+nz*sinR

        const wScale=st.translucent
          ?(0.34+0.72*sin(frac*PI*0.76))*(1-0.60*frac*frac)
          :(0.44+0.64*sin(frac*PI*0.76))*(1-0.54*frac*frac)
        const halfW=st.width*0.5*wScale

        const v0=(vBase+j*COLS)*3
        const v1=(vBase+j*COLS+1)*3
        positions[v0]=cx-rbx*halfW
        positions[v0+1]=cy-rby*halfW
        positions[v0+2]=cz-rbz*halfW
        positions[v1]=cx+rbx*halfW
        positions[v1+1]=cy+rby*halfW
        positions[v1+2]=cz+rbz*halfW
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
    if(interpT.value>=0.99&&positionsDirty){
      prevPositions.set(positions)
      prevAttr.needsUpdate=true
      positionsDirty=false
    }
  }

  return {
    mesh,
    wisps,
    scalp,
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
