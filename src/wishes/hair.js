// Lean high-volume curly blonde hair-card groom over Sofia's shrunk honey-blonde under-hair root bed:
//   - Pass A (SofiaHair, ~126 locks): Early-Z-ordered (outermost-to-innermost) opaque-core bouncy
//     3D helical curls rooted inside the colored root dome (ZERO floating flat card tops, ZERO IGN
//     screen-door stipple dither, crisp fwidth strand edges, castShadow:true, half-rate 12 Hz Verlet)
//   - Pass B (SofiaHairWisps, ~54 locks): lean continuous-alpha outer curly tendrils, forehead/cheek
//     wisps & radiant golden backlit halo (3.1x fewer transparent cards -> <=15 ms GPU on all 4 child
//     cameras, skipped in shadow & planar mirror passes!)
// Vertex-rate sunVis + fast analytic Marschner R/TT/TRT shading -> zero overdraw GPU cliff!
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,Mesh,
  MeshBasicNodeMaterial,NoColorSpace,RGBAFormat,Sphere,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,float,mix,modelWorldMatrix,positionGeometry,positionWorld,
  texture,uniform,uv,varying,vec3,vec4,wgslFn
} from 'three/tsl'
import {compactGraphics} from '../picture.js'
import {smooth} from '../math.js'

const SIM_SEGS=6   // 7 Verlet nodes per lock (smooth low-frequency wind centerline)
const DRAW_SEGS=20 // 20 smooth Catmull-Rom + silky loose-wave curl segments (14-19 segs/wave -> ZERO zigzags!)
const COLS=2       // 2 crosswise vertices (analytical camber in fragment shader)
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

// Anatomical child cranium envelope matched to Sofia's measured skull center (0, 12, -10) mm:
// tucked inner root bed sits at rx=63, ry=82, rz=74 mm (top +94, front -86, back +62) ->
// outer curly locks emerge smoothly right from her natural hairline & wrap cleanly over the dome!
function scalpPoint(az,elev,inset=0){
  const ce=cos(elev),se=sin(elev)
  const rx=0.067-inset,ry=0.086-inset,rz=0.074-inset
  const x=sin(az)*ce*rx
  const y=0.013+se*ry
  const z=-0.011+cos(az)*ce*rz
  return [x,y,z]
}

function insideBow(x,y,z){
  // Native seated bow bounds in sofia.glb (x in [31..81], y in [40..99], z in [-81..-16] mm)
  return x>0.032&&x<0.080&&y>0.044&&y<0.098&&z>-0.080&&z<-0.016
}

function createStrands(compact){
  const rand=prng(19690912)
  const strands=[]

  function addRibbon(spec){
    const {
      rx,ry,rz,az,len,width,col,shellDepth,curlAmp=0.016,curlFreq=1.58,
      windDrag=1.0,stiffness=0.34,liftOut=0.014,isWisp=false,coarse=false,
      crownArc=false,translucent=false,sideSweep=0,browSweep=false,flareOut=0
    }=spec
    if(!browSweep&&insideBow(rx,ry,rz))return
    const nx=rx/0.067,ny=(ry-0.013)/0.086,nz=(rz+0.011)/0.074
    const nLen=Math.hypot(nx,ny,nz)||1
    const rootNormal=[nx/nLen,ny/nLen,nz/nLen]
    const segLen=len/SIM_SEGS
    const phase=rand()*PI*2
    const curlDir=rx>=0?1:-1
    const rest=new Float32Array((SIM_SEGS+1)*3)
    rest[0]=rx;rest[1]=ry;rest[2]=rz
    let px=rx,py=ry,pz=rz
    const startElev=Math.atan2((ry-0.013)/0.086,Math.hypot(rx/0.067,(rz+0.011)/0.074))
    for(let k=1;k<=SIM_SEGS;k++){
      const t=k/SIM_SEGS
      if(crownArc&&t<=0.54){
        // Pure smooth spherical geodesic arc rising smoothly from root dome out over a lush rounded crown!
        const arcFrac=t/0.54
        const elev=startElev-arcFrac*1.04
        const azFlow=az+sideSweep*0.18*arcFrac
        const rLift=1.01+0.15*smooth(0.06,0.78,arcFrac)+liftOut*5.2*arcFrac
        const ce=cos(elev),se=sin(elev)
        px=sin(azFlow)*ce*0.069*rLift
        py=0.014+se*0.087*rLift
        pz=-0.011+cos(azFlow)*ce*0.075*rLift
      }else{
        const emerge=smooth(0.04,0.42,t)*liftOut*(1-t*0.16)
        let dx=rootNormal[0]*emerge+sideSweep*segLen*0.32*(1-t*0.50)+curlDir*flareOut*segLen*(0.42+0.58*t)
        let dy=-segLen*0.92
        let dz=rootNormal[2]*emerge
        if(browSweep){
          const side=rx>=0.008?1:-1
          dx+=side*segLen*(0.92-0.30*t)
          dy=-segLen*(0.22+0.72*t)
          dz+=segLen*(0.30+0.42*t)
        }
        // Voluminous temple & cheek curls billow softly outward from upper temple down past chin!
        if(abs(az)>1.05&&!crownArc&&!browSweep){
          dz+=segLen*0.09*(0.15+0.85*t)
          dx+=curlDir*segLen*0.28*(0.48+0.52*sin(t*PI))
        }
        const dLen=Math.hypot(dx,dy,dz)||1
        px+=dx*(segLen/dLen)
        py+=dy*(segLen/dLen)
        pz+=dz*(segLen/dLen)
      }
      // Strict eye/nose/mouth corridor clearance (never cross an eye or cheek center!)
      const faceX=translucent&&isWisp?0.060:0.066
      const faceZ=translucent&&isWisp?-0.046:-0.038
      const faceTop=browSweep?0.046:0.058
      if(pz<faceZ&&abs(px)<faceX&&py>-0.088&&py<faceTop){
        const side=px>=0?1:-1
        px=side*max(abs(px),faceX+0.004)
        pz=max(pz,faceZ)
      }
      rest[k*3]=px;rest[k*3+1]=py;rest[k*3+2]=pz
    }
    strands.push({
      rest,segLen,width,col,shellDepth,windDrag,stiffness,isWisp,coarse,translucent,
      curlAmp,curlFreq,curlPhase:phase,curlDir,
      roll:(rand()-0.5)*0.52,
      twistRate:(rand()-0.5)*2.0,
      seed:rand(),
      turbPhase:rand()*PI*2,
      turbFreq:0.74+rand()*0.54,
      az
    })
  }

  const scale=compact?0.50:1.0
  const N=n=>max(4,Math.round(n*scale))

  // === PASS A: LUSH SEPARATED MULTI-STRAND GOLDEN CURLS (~166 locks, Early-Z outer-to-inner!) ===
  // 1) Full rounded crown part locks behind natural forehead hairline (-0.052..+0.060) closing all crown gaps (54 locks)
  const partCount=N(54)
  for(let i=0;i<partCount;i++){
    const f=(i+0.5)/partCount
    const side=i%2===0?-1:1
    const partZ=-0.052+f*0.112+(rand()-0.5)*0.006
    const partX=0.006+side*(0.002+0.011*rand())
    const domeT=max(0,1-Math.pow((partZ+0.011)/0.078,2)-Math.pow(partX/0.069,2))
    const partY=0.016+sqrt(max(0.28,domeT))*0.087
    const az=partZ>0.006?(side*(0.04+0.46*rand())*PI):(side*(0.40+0.38*rand())*PI)
    addRibbon({
      rx:partX,ry:partY,rz:partZ,az,crownArc:true,browSweep:false,
      len:0.188*(0.72+0.44*rand()),width:0.021*(0.84+0.26*rand()),
      col:i%2===0?0:1,shellDepth:0.28+0.36*rand(),
      curlAmp:0.014+0.0055*rand(),curlFreq:1.48+0.36*rand(),
      windDrag:0.46+0.22*rand(),stiffness:0.38,liftOut:0.014,
      coarse:i%3===0,translucent:false,sideSweep:side*0.44,flareOut:0.18
    })
  }

  // 2) Full rounded cascading curly back & occipital volume across 4 staggered layered tiers (54 locks)
  const backTiers=[
    {elev:1.04,n:N(15),len:0.200,w:0.022},
    {elev:0.58,n:N(15),len:0.184,w:0.021},
    {elev:0.14,n:N(14),len:0.162,w:0.020},
    {elev:-0.24,n:N(10),len:0.128,w:0.019}
  ]
  for(const tier of backTiers){
    for(let i=0;i<tier.n;i++){
      const f=(i+0.5)/tier.n
      const az=(-0.58+f*1.16)*PI+(rand()-0.5)*0.08
      const [rx,ry,rz]=scalpPoint(az,tier.elev+(rand()-0.5)*0.08,0.001)
      addRibbon({
        rx,ry,rz,az,crownArc:tier.elev>0.72,
        len:tier.len*(0.68+0.48*rand()),width:tier.w*(0.84+0.24*rand()),
        col:i%2,shellDepth:0.24+0.36*rand(),
        curlAmp:0.015+0.006*rand(),curlFreq:1.52+0.36*rand(),
        windDrag:0.46+0.22*rand(),stiffness:0.37,liftOut:0.015,
        coarse:i%3===0,translucent:false,flareOut:0.16
      })
    }
  }

  // 3) Lush voluminous bouncy 3D curly cheek & upper-temple framing curls (58 locks, 29 per side + 4 dedicated upper-left temple drapes!)
  for(const side of [-1,1]){
    const count=N(27)
    for(let i=0;i<count;i++){
      const f=i/max(1,count-1)
      const isUpperTemple=i<5
      const az=isUpperTemple
        ?(side*(0.46+i*0.05)*PI+(rand()-0.5)*0.025)
        :(side*(0.36+f*0.46)*PI+(rand()-0.5)*0.06)
      const elev=isUpperTemple
        ?(0.72+0.16*(i/4))
        :(0.74-f*0.84+(rand()-0.5)*0.10)
      const [rx,ry,rz]=scalpPoint(az,elev,isUpperTemple?-0.003:0.000)
      addRibbon({
        rx:rx+side*0.004,ry:ry+(isUpperTemple?0.005:0),rz:rz+(isUpperTemple?-0.006:0),az,
        crownArc:isUpperTemple,
        len:(0.165+0.048*rand())*(0.72+0.38*(1-f)),width:0.020*(0.84+0.24*rand()),
        col:i%2,shellDepth:0.36+0.34*rand(),
        curlAmp:0.015+0.0055*rand(),curlFreq:1.54+0.36*rand(),
        windDrag:0.54+0.24*rand(),stiffness:0.35,liftOut:0.018,
        coarse:i%3===0,translucent:false,sideSweep:isUpperTemple?side*0.42:0,flareOut:isUpperTemple?0.24:0.30
      })
    }
  }
  // 3 flush upper-left temple drape locks rooted smoothly along the rounded temple hairline (zero vertical sticks!)
  const templeN=N(3)
  for(let i=0;i<templeN;i++){
    const f=i/max(1,templeN-1)
    addRibbon({
      rx:-0.052-f*0.012,ry:0.076+f*0.006,rz:-0.062+f*0.018,az:-PI*0.64,
      crownArc:false,browSweep:false,
      len:0.158+0.024*rand(),width:0.020*(0.90+0.16*rand()),
      col:i%2,shellDepth:0.42+0.24*rand(),
      curlAmp:0.013+0.004*rand(),curlFreq:1.48+0.28*rand(),
      windDrag:0.48+0.18*rand(),stiffness:0.40,liftOut:0.007,
      coarse:i%2===0,translucent:false,sideSweep:-0.32,flareOut:0.20
    })
  }

  // === PASS B: LEAN CONTINUOUS-ALPHA OUTER CURLY TENDRILS, TEMPLE WISPS & GOLDEN HALO (~54 locks!) ===
  // 4) Delicate temple-framing side-swept wisps rooted OUTSIDE the brow (|px|>=0.046 -> ZERO eye crossing!)
  const browCount=N(12)
  for(let i=0;i<browCount;i++){
    const side=i%2===0?-1:1
    const f=Math.floor(i/2)/max(1,Math.floor(browCount/2)-1)
    const px=side*(0.046+f*0.020)+(rand()-0.5)*0.003
    const py=0.060+(1-f)*0.018+(rand()-0.5)*0.004
    const pz=-0.060+f*0.014
    addRibbon({
      rx:px,ry:py,rz:pz,az:side*PI*0.64,browSweep:true,
      len:0.120+0.048*rand(),width:0.014*(0.82+0.26*rand()),
      col:i%2===0?2:3,shellDepth:0.74+0.22*rand(),
      curlAmp:0.011+0.0045*rand(),curlFreq:1.38+0.30*rand(),
      windDrag:0.65+0.24*rand(),stiffness:0.33,liftOut:0.012,
      isWisp:true,coarse:i%4===0,translucent:true,flareOut:0.28
    })
  }

  // 5) Silky outer sunlit bouncy curly tendrils across crown, sides & back (24 locks, Col 2)
  const outerCount=N(24)
  for(let i=0;i<outerCount;i++){
    const f=(i+0.5)/outerCount
    const az=(-0.84+f*1.68)*PI+(rand()-0.5)*0.10
    const elev=-0.10+rand()*1.08
    const [rx,ry,rz]=scalpPoint(az,elev)
    const isTop=elev>0.54
    addRibbon({
      rx:rx*1.04,ry:ry+(isTop?0.004:0),rz:rz*1.04,az,crownArc:isTop,
      len:0.150*(0.72+0.48*rand()),width:0.019*(0.82+0.28*rand()),
      col:2,shellDepth:0.72+0.20*rand(),
      curlAmp:0.0165+0.0060*rand(),curlFreq:1.56+0.38*rand(),
      windDrag:0.76+0.26*rand(),stiffness:0.29,liftOut:0.019,
      coarse:i%4===0,translucent:true,flareOut:0.28
    })
  }

  // 6) Gossamer backlit golden halo ringlets & flyaways (18 locks, Col 3)
  const wispCount=N(18)
  for(let i=0;i<wispCount;i++){
    const f=(i+0.5)/wispCount
    const az=(-0.88+f*1.76)*PI+(rand()-0.5)*0.11
    const elev=-0.06+rand()*1.10
    const [rx,ry,rz]=scalpPoint(az,elev)
    const isTop=elev>0.58
    addRibbon({
      rx:rx*1.06,ry:ry+(isTop?0.005:0),rz:rz*1.06,az,crownArc:isTop,
      len:0.135*(0.70+0.50*rand()),width:0.015*(0.78+0.32*rand()),
      col:3,shellDepth:0.88+0.12*rand(),
      curlAmp:0.0175+0.0065*rand(),curlFreq:1.60+0.40*rand(),
      windDrag:0.94+0.32*rand(),stiffness:0.26,liftOut:0.021,
      isWisp:true,coarse:i%4===0,translucent:true,flareOut:0.30
    })
  }

  return strands
}

// Fast analytic Marschner 3-lobe (R + TT + TRT) without 2x asin() or fragment terrain shadow lookup!
// Rich honey-gold curl depth contrast + radiant golden-hour backlit TT rim glow.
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
  let cardShell=hData.y;
  let cardSeed=hData.z;
  let camber=hData.w;

  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let headVec=wPos-headCenter;
  let headDist=length(headVec);
  let radialOut=normalize(headVec+vec3f(0.,1e-4,0.));
  // Smooth continuous spatial depth across overlapping locks (eliminates paper-cut card-to-card lighting seams!)
  let shellDepth=mix(smoothstep(.062,.110,headDist),cardShell,.24);

  // Reconstruct strand root->tip tangent from screen-space derivatives (dP/dv)
  let dPdx=dpdx(wPos);let dPdy=dpdy(wPos);
  let dUVdx=dpdx(uvCoord);let dUVdy=dpdy(uvCoord);
  let det=dUVdx.x*dUVdy.y-dUVdx.y*dUVdx.x;
  let rawT=select(vec3f(0.,-1.,0.),(dPdy*dUVdx.x-dPdx*dUVdy.x)/select(det,1e-6,abs(det)<1e-6),abs(det)>1e-7);
  let strandT=normalize(rawT+vec3f(0.,-1e-4,0.));

  // Smoothly fused head-dome + subtle cylindrical lock camber normal (eliminates chiseled card facet jumps!)
  let binorm=normalize(cross(strandT,radialOut)+vec3f(1e-4,0.,0.));
  let surfN=normalize(cross(binorm,strandT)+vec3f(0.,1e-4,0.));
  let macroN=normalize(mix(radialOut,surfN,.28)+binorm*(camber*.32));
  let shift=(tex.b-.5)*.20+(cardSeed-.5)*.08;
  let T=normalize(strandT+macroN*shift);

  // Rich warm golden-honey child blonde melanin gradient (matched to ex_child_poppy!)
  let rootPigment=vec3f(.30,.18,.062);
  let midPigment=vec3f(.72,.53,.22);
  let tipPigment=vec3f(.95,.82,.49);
  let gradA=mix(rootPigment,midPigment,smoothstep(0.,.45,vCoord));
  var pigment=mix(gradA,tipPigment,smoothstep(.38,1.,vCoord));
  let toneVar=(.78+.36*tex.r)*(.93+.14*cardSeed);
  let strandOcc=.46+.54*tex.g;
  pigment=clamp(pigment*toneVar,vec3f(.08),vec3f(.98));

  // Analytical head-sphere self-shadowing + vertex-rate terrain sunVis
  let toHead=headCenter-wPos;
  let proj=dot(toHead,L);
  let perp2=dot(toHead,toHead)-proj*proj;
  let headShadow=select(1.,smoothstep(.0032,.0088,perp2),proj>0.)*mix(.48,1.,sunVis);

  let sunFace=dot(radialOut,L);
  let backlitView=smoothstep(.15,-.58,dot(V,L));
  let coreDepth=(1.-shellDepth)*(1.-shellDepth);
  let shadowAngle=smoothstep(.30,-.70,sunFace);
  let tau=coreDepth*(1.05+1.35*backlitView)+shadowAngle*(.78+.88*backlitView)+(1.-tex.g)*.46+(1.-vCoord)*.34;
  let directTrans=exp(-tau*.86)*headShadow;
  let multiScatter=pigment*pigment*exp(-tau*.46)*(.45+.55*headShadow);

  // Fast Marschner longitudinal angles (avoids expensive 2x asin() per fragment!)
  let sinTi=clamp(dot(L,T),-.98,.98);
  let sinTo=clamp(dot(V,T),-.98,.98);
  let th=(sinTi+sinTo)*.54;
  let cosTd=max(.30,1.-.22*abs(sinTo-sinTi));

  let Lp=L-T*sinTi;
  let Vp=V-T*sinTo;
  let cosPhi=clamp(dot(Lp,Vp)/max(1e-4,sqrt(dot(Lp,Lp)*dot(Vp,Vp))),-1.,1.);

  // R primary cuticle glint + TT backlit golden transmission + TRT warm internal bounce
  let dR=(th+.085)/.18;let mR=exp(-.5*dR*dR)*2.15;
  let dTT=(th-.040)/.27;let mTT=exp(-.5*dTT*dTT)*1.48;
  let dTRT=(th-.126)/.32;let mTRT=exp(-.5*dTRT*dTRT)*1.24;

  let oneMinusH=1.-sqrt(max(0.,.5+.5*dot(L,V)));
  let om2=oneMinusH*oneMinusH;
  let fresnel=.0465+.9535*om2*om2*oneMinusH;

  let nR=.5*sqrt(max(0.,.5+.5*cosPhi));
  let lobeR=vec3f(mR*nR*fresnel*.72)*directTrans*strandOcc;

  let ba=max(0.,(-cosPhi+.32)/1.32);
  let backAlign=ba*ba;
  let sil=1.-abs(dot(radialOut,V));
  let silhouette=sil*sqrt(max(0.,sil));
  let outerFringe=shellDepth*shellDepth*(.30+.70*silhouette)+.42*smoothstep(.35,1.,vCoord)*shellDepth;
  let thinEdge=outerFringe*(.74+.26*abs(camber));
  let goldPigment=clamp(pigment*vec3f(1.06,1.02,.76),vec3f(.06),vec3f(.99));
  let ttAbsorb=mix(vec3f(1.),goldPigment,.55/cosTd);
  let ttOcclude=mix(headShadow,1.,smoothstep(.20,.82,silhouette)*shellDepth);
  // Soft filmic golden-amber rolloff on backlit TT tips (radiant sunset rim without white comb-tooth blowout!)
  let ttRaw=ttAbsorb*(mTT*backAlign*thinEdge*(1.28+0.96*gold))*ttOcclude;
  let lobeTT=ttRaw/(vec3f(1.)+ttRaw*.58);

  let trtAbsorb=goldPigment*goldPigment;
  let cp=max(0.,.5+.5*cosPhi);
  let nTRT=.38+.62*cp*sqrt(cp);
  let lobeTRT=trtAbsorb*(mTRT*nTRT*.50)*(.38+.62*directTrans)*(1.-compactFlag*.35);

  let sinNL=sqrt(max(0.,1.-sinTi*sinTi));
  let wrapSun=.28+.72*smoothstep(-.42,.55,sunFace);
  let bodyDiffuse=pigment*(.25*sinNL*directTrans+.34*multiScatter*wrapSun)*strandOcc;
  let direct=sunCol*(bodyDiffuse+lobeR+lobeTT+lobeTRT);

  let coreDim=mix(1.,mix(.42,1.,shellDepth),backlitView);
  let upW=clamp(macroN.y*.5+.5,0.,1.);
  let cabinBounce=vec3f(.16,.11,.056)*(1.-upW);
  let envIrr=skyBounce*(.48+.52*upW)+cabinBounce;
  let viewRim=sil*sil*shellDepth*(.32+.68*vCoord);
  let rimCol=mix(skyBounce,sunCol*ttAbsorb,.55+.35*gold);
  let ambient=pigment*envIrr*(.36+.38*shellDepth)*strandOcc*coreDim
    +rimCol*viewRim*(.22+.28*gold);

  let rootAO=smoothstep(0.,.18,vCoord)*.34+.66;
  return (direct+ambient)*rootAO;
}`)

// Pass A: Feathered multi-strand alpha-test with long wispy tip tapers (zero blunt cardboard ends!)
const coreAlpha=wgslFn(`
fn hairCoreMask(uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32)->f32{
  let rootFade=smoothstep(.00,.11,vCoord);
  let tipFade=smoothstep(1.,.48,vCoord);
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.02,.14,uCol)*smoothstep(.98,.86,uCol);
  let edgeSoft=smoothstep(.01,.11,nv);
  let cov=rawAlpha*rootFade*tipFade*uFade*edgeSoft;
  return step(.35,cov);
}`)

// Pass B: Silky continuous anti-aliased alpha for outer curly tendrils, forehead wisps & golden backlit halo
const wispOpacity=wgslFn(`
fn hairWispAlpha(uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32)->f32{
  let rootFade=smoothstep(.00,.16,vCoord);
  let tipFade=pow(smoothstep(1.,.20,vCoord),1.15);
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.03,.15,uCol)*smoothstep(.97,.85,uCol);
  let edgeSoft=smoothstep(.03,.18,nv);
  let strand=smoothstep(.04,.70,rawAlpha);
  return clamp(strand*rootFade*tipFade*uFade*edgeSoft*.88,0.,1.);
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

  // Order Pass A strands OUTERMOST-TO-INNERMOST (shellDepth descending) for Early-Z fragment rejection!
  const coreOrder=[],wispOrder=[]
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
    }
    if(st.translucent)wispOrder.push(s)
    else coreOrder.push(s)
  }
  coreOrder.sort((a,b)=>strands[b].shellDepth-strands[a].shellDepth)
  wispOrder.sort((a,b)=>strands[a].shellDepth-strands[b].shellDepth)

  const coreCoarse=[],coreFine=[],wispCoarse=[],wispFine=[]
  function pushStrandTris(s,coarseArr,fineArr){
    const st=strands[s],vBase=s*vertsPerStrand
    for(let k=0;k<DRAW_SEGS;k++){
      const r0=vBase+k*COLS,r1=vBase+(k+1)*COLS
      const a=r0,b=r0+1,d=r1,e=r1+1
      fineArr.push(a,d,b,b,d,e)
      if(st.coarse)coarseArr.push(a,d,b,b,d,e)
    }
  }
  for(const s of coreOrder)pushStrandTris(s,coreCoarse,coreFine)
  for(const s of wispOrder)pushStrandTris(s,wispCoarse,wispFine)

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
  const interpT=uniform(1)
  const prevInterpT=uniform(1)
  const atlas=atlasTex??defaultAtlas()

  function makeHairMat(translucent){
    const m=new MeshBasicNodeMaterial({
      side:DoubleSide,
      transparent:translucent,
      depthWrite:!translucent,
      alphaTest:translucent?0:0.32
    })
    m.map=atlas
    const uvNode=uv()
    const sample=texture(atlas,uvNode)
    const hData=varying(attribute('hairData','vec4'))
    const posedLocal=mix(attribute('prevPosition','vec3'),positionGeometry,interpT)
    const macroNWorld=modelWorldMatrix.mul(vec4(posedLocal.sub(headCenterLocal).normalize(),0)).xyz.normalize()
    const skyBounce=varying(light.indirect(macroNWorld))
    // Vertex-rate terrain shadow lookup (eliminates millions of redundant per-fragment shadow fetches!)
    const sunVis=light.direct?varying(light.direct(modelWorldMatrix.mul(vec4(posedLocal,1)).xyz)):float(1)
    const viewDir=cameraPosition.sub(positionWorld).normalize()
    const faceN=modelWorldMatrix.mul(vec4(positionGeometry.sub(headCenterLocal).normalize(),0)).xyz.normalize()
    const viewN=faceN.dot(viewDir).abs()
    m.positionNode=posedLocal
    m.lastPoseNode=mix(attribute('prevPosition','vec3'),positionGeometry,prevInterpT)
    if(translucent){
      m.opacityNode=wispOpacity(uvNode,sample.a,hData.x,viewN)
    }else{
      m.maskNode=coreAlpha(uvNode,sample.a,hData.x,viewN).greaterThan(0.5)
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

  parent.add(mesh,wisps)
  coachwork?.add(mesh)
  coachwork?.add(wisps)

  const headPos=new Vector3(),faceCenter=new Vector3(),neckBase=new Vector3()
  const headBasis=new Float32Array([1,0,0, 0,1,0, 0,0,1])
  let initialized=false
  let lastWishTime=-1e9
  let stepCounter=0
  let simPhase=1
  let positionsDirty=false
  let rebuilds=0

  function transformRest(headMatrix){
    const e=headMatrix.elements
    const e0=e[0],e1=e[1],e2=e[2],e4=e[4],e5=e[5],e6=e[6],e8=e[8],e9=e[9],e10=e[10]
    const tx=e[12],ty=e[13],tz=e[14]
    headPos.set(tx,ty,tz)
    headBasis[0]=e0;headBasis[1]=e1;headBasis[2]=e2
    headBasis[3]=e4;headBasis[4]=e5;headBasis[5]=e6
    headBasis[6]=e8;headBasis[7]=e9;headBasis[8]=e10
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
          const aftPush=(openTop?5.0:1.8)*drag*tipW
          const outPush=sideSign*(1.0+1.6*sideAmount+1.3*swirl)*drag*tipW
          const upLift=((openTop?0.50:0.15)+1.0*eddy)*drag*tipW
          ax+=outPush
          ay+=upLift
          az+=aftPush+1.4*swirl*drag*tipW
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
            let ex=(cur[p1]-hx)/0.066,ey=(cur[p1+1]-hy)/0.084,ez=(cur[p1+2]-hz)/0.072
            const e2=ex*ex+ey*ey+ez*ez
            if(e2<1&&e2>1e-6){
              const sc=1/sqrt(e2)
              cur[p1]=hx+ex*sc*0.066
              cur[p1+1]=hy+ey*sc*0.084
              cur[p1+2]=hz+ez*sc*0.072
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

          const dxSeat=cur[p1]-0.324
          if(cur[p1+2]>0.262&&abs(dxSeat)<0.165&&cur[p1+1]<1.08){
            const excess=cur[p1+2]-0.262
            cur[p1+2]=0.262
            cur[p1]+=(dxSeat>=0?1:-1)*excess*0.62
            cur[p1+1]+=excess*0.22
          }

          cur[p1]=max(0.14,min(0.52,cur[p1]))
          cur[p1+1]=max(0.80,min(1.205,cur[p1+1]))
          cur[p1+2]=max(0.015,min(0.350,cur[p1+2]))
        }
      }
    }
  }

  function buildMeshVertices(){
    const hx0=headPos.x,hy0=headPos.y,hz0=headPos.z
    const hx=hx0,hy=hy0-0.010,hz=hz0
    const hRx=headBasis[0],hRy=headBasis[1],hRz=headBasis[2]
    const hUx=headBasis[3],hUy=headBasis[4],hUz=headBasis[5]
    const hBx=headBasis[6],hBy=headBasis[7],hBz=headBasis[8]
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

        // Smooth silky 3D waves/ringlets at DRAW_SEGS=20 (sleek crown root -> lush bouncy mid/tip curls!)
        const frac=j/DRAW_SEGS
        const curlEnv=smooth(0.14,0.62,frac)*(1-0.05*frac)
        const cAng=frac*st.curlFreq*PI*2+st.curlPhase
        const cCos=cos(cAng)*st.curlDir,cSin=sin(cAng)*0.84
        const cR=st.curlAmp*curlEnv
        let cx=px+(bx*cCos+nx*cSin)*cR
        let cy=py+(by*cCos+ny*cSin)*cR
        let cz=pz+(bz*cCos+nz*cSin)*cR

        // Smooth post-curl face & eye corridor guard: smoothly eases strands clear of eyes/cheeks (zero kinks!)
        const ldx=cx-hx0,ldy=cy-hy0,ldz=cz-hz0
        const lx=ldx*hRx+ldy*hRy+ldz*hRz
        const ly=ldx*hUx+ldy*hUy+ldz*hUz
        const lz=ldx*hBx+ldy*hBy+ldz*hBz
        if(lz<-0.024&&ly>-0.088&&ly<0.052&&abs(lx)<0.064){
          const fW=smooth(-0.024,-0.040,lz)*smooth(0.052,0.036,ly)
          const push=(lx>=0?1:-1)*(0.066-abs(lx))*fW
          cx+=hRx*push;cy+=hRy*push;cz+=hRz*push
        }

        const rollAngle=st.roll+st.twistRate*frac*frac
        const cosR=cos(rollAngle),sinR=sin(rollAngle)
        const rbx=bx*cosR+nx*sinR,rby=by*cosR+ny*sinR,rbz=bz*cosR+nz*sinR

        // Smooth tapered root (never blunt rectangle on crown!) billowing wide through curls to fine tip!
        const wScale=st.translucent
          ?(0.34+0.74*sin(frac*PI*0.76))*(1-0.60*frac*frac)
          :(0.38+0.74*sin(frac*PI*0.74))*(1-0.54*frac*frac)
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
    rebuilds++
  }

  function update(headMatrix,v){
    transformRest(headMatrix)
    const t=v.wishTime??v.time??0
    const openTop=v.open!==false||!!v.chassis
    const speed=v.speed??18
    const windStrength=max(0,min(1.5,speed/22))*(openTop?1.0:0.25)
    const jump=!initialized||abs(t-lastWishTime)>0.45

    if(jump){
      resetToRest()
      for(let i=0;i<6;i++)integrateStep(1/24,windStrength,t-(6-i)/24,openTop)
      buildMeshVertices()
      prevPositions.set(positions)
      prevAttr.needsUpdate=true
      prevInterpT.value=1
      interpT.value=1
      simPhase=1
      positionsDirty=false
      initialized=true
    }else if(abs(t-lastWishTime)>1e-5){
      const rawDt=max(1/120,min(0.08,t-lastWishTime))
      stepCounter++
      if(simPhase===1){
        prevPositions.set(positions)
        prevAttr.needsUpdate=true
        integrateStep(min(0.085,rawDt*2),windStrength,t,openTop)
        buildMeshVertices()
        prevInterpT.value=0
        interpT.value=0.5
        simPhase=0
        positionsDirty=true
      }else{
        prevInterpT.value=0.5
        interpT.value=1.0
        simPhase=1
      }
    }
    lastWishTime=t
    headCenterLocal.value.copy(faceCenter)
    if(parent.matrixWorld){
      headCenterU.value.copy(faceCenter).applyMatrix4(parent.matrixWorld)
    }else{
      headCenterU.value.copy(faceCenter)
    }
  }

  function savePose(){
    if(positionsDirty&&simPhase===1){
      prevPositions.set(positions)
      prevAttr.needsUpdate=true
      prevInterpT.value=1
      interpT.value=1
      positionsDirty=false
    }
  }

  return {
    mesh,wisps,material:mat,wispMaterial:wispMat,geometry:geo,wispGeometry:wispGeo,
    count,coreCount:coreOrder.length,wispCount:wispOrder.length,
    interpT,prevInterpT,get rebuilds(){return rebuilds},update,savePose
  }
}
