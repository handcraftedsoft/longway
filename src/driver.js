import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three/webgpu'
import {wgslFn,Fn,attribute,cameraPosition,uniform,varying,cubeTexture,reflectVector,vec3,vec4,
  texture,uv,positionGeometry,positionWorld,normalGeometry,normalLocal,normalMap,normalWorld,
  positionView,vec2,float} from 'three/tsl'
import {gripPose,armShader,armSlots,hub,fingerWeights} from './grip.js'
import {gestures} from './reaches.js'
import {propGrip} from './intro/grasp.js'
import {cabinLight} from './cabin-light.js'
import {driverHair} from './driver-hair.js'

const arm=wgslFn(armShader)

// Shared cutout SDF evaluated ONCE per fragment (replaces duplicate gloveParts()!)
// Returns vec4f(line, opening, nail, bound)
const gloveMask=wgslFn(`
fn gloveMask(hand:vec3f,cut:vec3f,leather:f32)->vec4f{
  if(leather<.01){return vec4f(-99.,0.,0.,0.);}
  let a=hand*1000.;
  let count=clamp(round((a.y+1.)/18.),-2.,1.);
  let port=length(vec2f((a.x-80.+max(0.,-count*count*count)*1.14)*.93,a.y+1.-18.*count))-4.85;
  let arch=length((a.xy-vec2f(41.,-5.))*vec2f(1.43,.84))-18.5;
  // Strictly gate dorsal keyhole/knuckle-port cutouts away from thumb base (a.y>=10)
  let noThumb=1.-smoothstep(6.,14.,a.y);
  let window=min(-min(port+.4,arch),-a.z-3.8)-(1.-noThumb)*24.;
  let line=max(window,cut.x*32.);
  let aa=clamp(fwidth(line)*.48,.22,1.6);
  let opening=smoothstep(-aa,aa,line);
  let bound=1.-smoothstep(.75,1.85+aa,abs(line+1.65));
  // Exact millimeter-calibrated camera-facing dorsal thumbnail on delivered coat.glb
  // (measured visible distal thumb top: ax 60..76, ay 39..47.5, az 32..47.5 — zero a.z cutoff!)
  let thumb=smoothstep(24.,32.,a.y)*(1.-smoothstep(82.,90.,a.x));
  let nailU=(a.z-40.2)/6.2;
  let nailV=(a.x-67.8)/6.8;
  let nailUV=mix(cut.yz*4.,vec2f(nailU,nailV),thumb);
  let dorsalThumb=smoothstep(38.5,42.5,a.y);
  let nailEdge=length(pow(abs(nailUV),vec2f(1.45)))+thumb*(1.-dorsalThumb)*2.5;
  let nail=(1.-smoothstep(.80,1.06,nailEdge))*smoothstep(.34,.68,cut.x)*opening;
  return vec4f(line,opening,nail,bound);
}`)

// Authentic vintage honey-cognac peccary leather driving gloves + cohesive dark charcoal wool sweater
const textile=wgslFn(`
fn hideAndCotton(
  p:vec3f,base:vec3f,grainS:vec3f,grainS2:vec3f,knit:vec3f,
  arm:vec3f,hand:vec3f,leather:f32,cut:vec3f,mask:vec4f
)->vec4f{
  let line=mask.x;
  let opening=mask.y;
  let nail=mask.z;
  let bound=mask.w;

  // Real photographic dual-scale peccary leather grain (ZERO sin*cos burlap checkerboard weave!)
  let dx=dpdx(hand);let dy=dpdy(hand);
  let hP=hand*1000.;
  let pebScale=max(length(dx),length(dy))*1000.;
  let pebFade=1.-smoothstep(.35,1.40,pebScale);
  let fineGrain=((grainS2.r-.5)*.62+(grainS2.g-.5)*.38)*pebFade;
  let grain=clamp(.94+.64*(grainS.g-.49)+.60*(grainS.r-.51)+.32*fineGrain,.56,1.48);

  // Turned wrist cuff welt + closure strap & antique dark-brass snap stud
  let cuffLine=hand.x+.085*hand.y+.0022*sin(109.*hand.y);
  let welt=(1.-smoothstep(.0005,.0022,abs(cuffLine)))*smoothstep(-.028,-.018,arm.z);
  let strapBand=(1.-smoothstep(.006,.0095,abs(hand.x-.014)))*(1.-smoothstep(.014,.020,abs(hand.y+.003)))*
    (1.-smoothstep(-.009,.002,hand.z));
  let strapEdge=(1.-smoothstep(.0005,.0016,abs(abs(hand.x-.014)-.0078)))*
    (1.-smoothstep(.013,.019,abs(hand.y+.003)))*(1.-smoothstep(-.009,.002,hand.z));
  let snapD=length(vec2f(hand.x-.014,hand.y+.002));
  let snapStud=(1.-smoothstep(.0042,.0052,snapD))*(1.-smoothstep(-.009,.001,hand.z));
  let snapRim=(1.-smoothstep(.0004,.0012,abs(snapD-.0046)))*(1.-smoothstep(-.009,.001,hand.z));

  // Dorsal three-point traditional darts & fine tonal waxed-thread hand-sewn saddle stitches
  let back=(1.-smoothstep(-.012,.001,hand.z))*smoothstep(.014,.024,hand.x)*(1.-smoothstep(.069,.082,hand.x));
  let stripes=abs(fract((hand.y+.006)/(max(.012,hand.x*.092+.019)))-.5);
  let dart=back*(1.-smoothstep(.016,.048,stripes))*(1.-smoothstep(.032,.048,abs(hand.y)));
  let stitchDash=fract(520.*hand.x);
  let rope=1.-smoothstep(.16,.38,abs(stitchDash-.5));
  let needleHole=(1.-smoothstep(.02,.09,abs(stitchDash-.10)))+(1.-smoothstep(.02,.09,abs(stitchDash-.90)));

  let fingerPitch=abs(fract((hand.y+.0085)/.0182)-.5);
  let fingerSide=(1.-smoothstep(.016,.050,fingerPitch))*smoothstep(.066,.086,hand.x)*(1.-smoothstep(.008,.024,abs(hand.z)));
  let fingerStitch=fingerSide*(1.-smoothstep(.16,.38,abs(fract(520.*hand.x)-.5)));
  let cuffStitch=welt*smoothstep(.12,.68,sin(2600.*hand.y))*.55+strapEdge*smoothstep(.12,.68,sin(2400.*hand.y))*.45;
  let seamLine=max(max(max(dart,welt),fingerSide*.80),strapEdge*.55);
  let threadInHide=saturate(dart*rope*.62+cuffStitch*.58+fingerStitch*.62);
  let puncture=saturate(dart*needleHole*.52);

  // Subtle authentic pinhole perforations along mid-finger backs ONLY (zero dotted rings around keyhole!)
  let dorsalFace=(1.-smoothstep(-.008,.002,hand.z));
  let ventX=fract((hP.x-93.)/6.4)-.5;
  let ventRow=clamp(round((hP.y+1.)/18.),-2.,1.);
  let ventY=hP.y+1.-18.*ventRow;
  let fingerVent=(1.-smoothstep(.45,.92,length(vec2f(ventX*6.4,ventY))))*
    dorsalFace*smoothstep(93.,97.,hP.x)*(1.-smoothstep(115.,119.,hP.x))*(1.-seamLine);
  let hole=saturate(fingerVent)*smoothstep(.008,.015,cuffLine)*(1.-opening);

  // Anatomical tension & compression creases across MCP knuckles, wrist & thumb web
  let knuckleZone=smoothstep(.046,.064,hand.x)*(1.-smoothstep(.092,.112,hand.x))*(1.-smoothstep(-.004,.014,hand.z));
  let knuckleFold=(.60*sin(hand.x*265.+sin(hand.y*115.)*1.8)+.40*sin(hand.x*420.-hand.y*80.))*knuckleZone;
  let wristZone=smoothstep(.006,.020,hand.x)*(1.-smoothstep(.038,.055,hand.x))*(1.-smoothstep(-.006,.012,hand.z));
  let wristFold=sin(hand.x*310.+sin(hand.y*75.)*1.4)*wristZone;
  let thumbWeb=smoothstep(.018,.044,hand.y)*smoothstep(.028,.056,hand.x)*(1.-smoothstep(.076,.096,hand.x));
  let webFold=sin((hand.x+hand.y*.7)*360.+cos(hand.z*190.)*1.2)*thumbWeb;
  let gloveCrease=knuckleFold*1.12+wristFold*.84+webFold*.95;

  let palmWrap=smoothstep(.018,-.028,hand.z);
  let rimContact=smoothstep(.004,.022,hand.z)*smoothstep(.062,.108,hand.x);
  // Rich warm vintage honey-cognac peccary leather (matched to ex_peccary.jpg)
  let cognacPeak=vec3f(.305,.124,.028);
  let espressoDark=vec3f(.080,.028,.006);
  let gloveBase=mix(espressoDark,cognacPeak,clamp(.46+.44*palmWrap+.18*knuckleZone-.14*strapBand,0.,1.));
  let creaseDark=1.+.18*gloveCrease-.34*max(0.,-gloveCrease);
  let cuffDarken=1.-.45*(1.-smoothstep(.001,.009,cuffLine));
  var stitchedHide=gloveBase*grain*(.90+.44*(knit.r-.54))*creaseDark*cuffDarken
    *(1.-.84*hole)*(1.-.58*seamLine)*(1.-.50*puncture)*(1.-.26*rimContact);
  stitchedHide=mix(stitchedHide,vec3f(.068,.052,.034)*(.85+.35*smoothstep(.0042,.0,snapD)),snapStud);
  stitchedHide=stitchedHide*(1.-.45*snapRim);
  // Tonal dark-chestnut waxed linen saddle thread (blends organically like real peccary gloves, zero pale dots!)
  let linenThread=vec3f(.165,.074,.024)*(.84+.30*grain);
  let glove=mix(stitchedHide,linenThread,saturate(threadInHide*.65));
  let peel=.00072*(grainS.g+grainS.r-1.)+.00040*fineGrain+.00044*gloveCrease
    -.00048*hole-.00050*seamLine+.00044*threadInHide+.00038*snapStud-.00030*snapRim;

  // Exposed fingertips, deeply recessed 3D dorsal keyhole/knuckle-port skin & anatomical weathered thumbs
  let a=hand*1000.;
  let aa=clamp(fwidth(line)*.48,.22,1.6);
  // Crisp narrow skived cut-leather bevel edge strictly along the vertical hole wall (ZERO thick painted marker ring!)
  let cutWall=(1.-smoothstep(.12,.68+aa,abs(line+.05)))*(1.-smoothstep(.22,.52,cut.x));
  let pressure=smoothstep(-.2,4.8,line);
  let thumb=smoothstep(24.,32.,a.y)*(1.-smoothstep(82.,90.,a.x));
  let arc=a.y-42.8-.24*(a.x-69.5);
  let nailU=(a.z-40.2)/6.2;
  let nailV=(a.x-67.8)/6.8;
  let nailUV=mix(cut.yz*4.,vec2f(nailU,nailV),thumb);
  let dorsalThumb=smoothstep(38.5,42.5,a.y);
  let nailEdge=length(pow(abs(nailUV),vec2f(1.45)))+thumb*(1.-dorsalThumb)*2.5;
  let lunula=(1.-smoothstep(.22,.58,length(vec2f(nailUV.x*.85,nailUV.y+.66))))*nail;
  let border=(1.-smoothstep(.04,.28,abs(nailEdge-1.)))*mix(1.,dorsalThumb,thumb)*smoothstep(.34,.68,cut.x)*opening;
  let freeEdge=smoothstep(.58,.94,nailUV.y)*nail;

  // Localized subtle anatomical IP-joint creases strictly over the knuckle (zero full-thumb bandage/waffle stripes!)
  let thumbJoint=a.x-55.5+.22*arc+.75*sin(a.y*.42)+.30*knit.r;
  let joint=mix(32.*(cut.x-.5),thumbJoint,thumb);
  let foldBand=(1.-smoothstep(.12,.66,abs(fract(.28*joint)-.5)*2.))*(1.-smoothstep(.8,4.4,abs(joint)))*smoothstep(.10,.28,cut.x)*.70;
  let thumbMicroFold=(1.-smoothstep(.14,.70,abs(fract(.48*thumbJoint+.35)-.5)*2.))*(1.-smoothstep(1.0,4.2,abs(thumbJoint)))*thumb*.24;
  let fold=saturate(max(foldBand,thumbMicroFold));
  let thumbKnuckleWarm=(1.-smoothstep(1.5,8.0,abs(thumbJoint)))*thumb;

  // Recessed dorsal keyhole & knuckle-port cavity anatomy (balanced natural olive-tan skin — ZERO brick-red/pink!)
  let cntP=clamp(round((a.y+1.)/18.),-2.,1.);
  let portDist=length(vec2f((a.x-80.+max(0.,-cntP*cntP*cntP)*1.14)*.93,a.y+1.-18.*cntP))-4.85;
  let inPort=(1.-smoothstep(-1.0,1.2,portDist))*dorsalFace*(1.-smoothstep(.20,.45,cut.x));
  let inKeyhole=(1.-smoothstep(16.,22.,length((a.xy-vec2f(41.,-5.))*vec2f(1.43,.84))))*dorsalFace*(1.-smoothstep(.20,.45,cut.x));
  let inDorsalVent=saturate(max(inKeyhole,inPort));
  let tendon=.5+.5*cos((a.y+4.)*.44+sin(a.x*.09)*.6);
  let vein=1.-smoothstep(.55,2.2,abs(a.y+2.+5.5*sin(a.x*.12)-.18*(a.x-40.)));
  // Organic non-grid skin micro-grain derived from dual hide scans (zero sin*cos grid on thumbs!)
  let skinGrain=((grainS2.g-.5)*.70+(grainS.r-.5)*.50)*pebFade;
  let skinTone=.86+.12*pressure+.26*(knit.g-.36)+.22*skinGrain-(.16*(1.-tendon)*inKeyhole);
  // Balanced warm sun-tanned beige-tan male hand skin (R:G:B ~ 2.1:1.4:1.0 — zero sunburnt red/terracotta!)
  let thumbSkin=vec3f(.210,.134,.094)*mix(vec3f(1.),vec3f(1.04,.96,.92),thumbKnuckleWarm*.38);
  let ventSkin=vec3f(.112,.076,.054);
  let baseSkin=mix(thumbSkin,ventSkin,inDorsalVent)*skinTone*(1.-.46*fold)*(1.-.22*rimContact);
  let pink=mix(baseSkin,baseSkin*vec3f(.86,.92,.97),vein*inKeyhole*.22);
  // Realistic muted keratin thumbnail with cuticle groove, subtle lunula & pale free edge
  let nailRidge=.96+.06*sin(nailUV.x*34.);
  let nailCol=(vec3f(.305,.198,.154)+freeEdge*vec3f(.15,.13,.11)+lunula*vec3f(.09,.08,.068))*nailRidge;
  let warm=mix(pink,nailCol,nail)*(1.-.50*border);

  // Deep directional cavity shadow strictly inside 4.75 mm recessed dorsal keyhole & knuckle ports;
  // subtle natural rolled leather hem thickness & soft shadow on thumb cuffs (no harsh black ring, no painted flat band!)
  let ventWallShadow=1.-.72*exp(-max(0.,line)/2.6)*opening*inDorsalVent;
  let tipHemShadow=1.-.34*exp(-max(0.,line)/2.0)*opening*(1.-inDorsalVent);
  let portPocket=1.-.52*inPort;
  let cuffShadow=ventWallShadow*tipHemShadow*portPocket;
  // Crisp narrow skived burnished espresso leather edge strictly on dorsal vent hole walls (NOT thumbs!)
  let rawLeatherEdge=vec3f(.046,.019,.007)*(.85+.30*grain);
  let pipingTone=glove*mix(vec3f(1.),vec3f(.86,.80,.74),bound*.48);
  var tint=mix(pipingTone,warm*cuffShadow,opening);
  tint=mix(tint,rawLeatherEdge,cutWall*inDorsalVent*.82);
  let fingertip=(.00028*skinGrain-.00046*fold+.00028*tendon*inKeyhole)*(1.-nail)
    +.00055*nail-.00038*border-.00032*(1.-pressure)*inDorsalVent;
  let stepHeight=mix(peel,fingertip,opening)+.00055*bound*inDorsalVent+.00026*bound*(1.-inDorsalVent)-.00056*cutWall*inDorsalVent;

  // Cohesive neutral dark charcoal wool knit sweater (~0x181819) across BOTH sunlit & shadowed sleeves
  // AND sculpted back-shoulder knit folds in cabin-wide (ZERO green a.grass khaki tint, ZERO flat black torso!)
  let angle=atan2(arm.y,arm.x+.00001);
  let armWeight=(1.-smoothstep(.07,.105,length(arm.xy)))*smoothstep(-.235,-.145,arm.z);
  let d=arm.z+.002*sin(angle*3.)+.001*sin(angle*5.);
  let cuff=armWeight*smoothstep(-.052,-.05,d);
  let rib=.5+.36*cos(64.*angle)+.14*cos(128.*angle+sin(d*420.)*1.2);
  let hem=1.-smoothstep(.0009,.0022,abs(d+.051));
  let thread=(1.-smoothstep(.00025,.00061,abs(d+.0543)))*smoothstep(-.94,-.4,cos(65.*angle));
  let crease=.58*sin(173.*d+3.1*sin(angle*2.)+.92*grainS.r)+.42*sin(259.*d+1.41*sin(angle*3.));
  // Sculpted back/shoulder sweater folds & fine wool knit texture (keeps cabin-wide torso dimensional!)
  let backFold=(.55*sin(p.y*54.+sin(p.x*26.)*1.5)+.45*cos(p.x*38.-p.y*32.))*(1.-armWeight);
  let torsoKnit=.5+.30*sin(p.x*1180.+sin(p.y*420.)*.6)+.20*cos(p.y*1290.+p.z*710.);
  let warp=sin(p.y*3105.-1312.*p.x)*sin(1183.*p.y+3098.*p.z);
  let relief=.00068*crease*armWeight+.00024*rib*cuff-.00042*hem+.00018*thread
    +.00052*backFold+.00011*(torsoKnit-.5)*(1.-armWeight);
  let cloth=clamp(.82+.18*crease*armWeight+.18*backFold+.16*(torsoKnit-.5)+.09*warp+.22*(grainS.r-.5),.48,1.24);
  let neckCavity=1.-.22*smoothstep(.92,.985,p.y)*(1.-leather);
  // Rich dark charcoal wool sweater (~0x1d1d1f linear 0.0115 -> deep charcoal across BOTH sunlit & shadowed sleeves,
  // matching collarBand with visible sculpted back folds and ZERO pale khaki or grey wash!)
  let coat=vec3f(.0115,.0118,.0128)*cloth*neckCavity
    *(1.-cuff*(.20-.16*rib))*(1.+armWeight*(thread*.70-.32*hem));
  return vec4f(mix(coat,tint,leather),mix(relief+.000024*warp,stepHeight,leather));
}`)

// Pre-integrated fingertip/thumb skin SSS + soft dark-charcoal wool velvet sheen (readable back folds in cabin-wide
// without pale khaki blowout on sunlit left sleeve in driver-hands!)
const gloveSSS=wgslFn(`
fn gloveSSS(
  nW:vec3f,wPos:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f,
  flesh:f32,nail:f32,gloves:f32,cavity:f32,cutX:f32
)->vec3f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let nl=dot(N,L);
  let nv=max(0.,dot(N,V));
  // Soft cool-neutral sky-lit wool yarn lift in shadows (back torso readability in cabin-wide) without lightening sleeves!
  let woolMask=1.-gloves;
  let shadowSide=1.-smoothstep(-.15,.55,nl);
  let woolVelvet=(.30+.70*pow(1.-nv,2.1))*(.34+.66*shadowSide)*woolMask;
  let woolSheen=vec3f(.0095,.0100,.0110)*woolVelvet;
  if(gloves<.01){return woolSheen;}
  // Only apply warm skin SSS to exposed fingertips/thumbs (cutX>0.2), NOT deeply shadowed dorsal vents!
  let exposedTip=smoothstep(.15,.48,cutX);
  let wrap=max(vec3f(0.),vec3f(smoothstep(-.44,.82,nl),smoothstep(-.16,.90,nl),smoothstep(-.05,.95,nl))-vec3f(max(0.,nl)));
  let skinGlow=vec3f(.13,.082,.056)*wrap*sunCol*flesh*(1.-nail*.7)*cavity*exposedTip*.16;
  let H=normalize(L+V);
  let nailSpec=sunCol*pow(max(0.,dot(N,H)),110.)*.44*nail*cavity;
  let hideRim=pow(1.-nv,3.2)*smoothstep(-.15,.65,nl)*gloves*(1.-flesh)*cavity;
  let leatherSheen=vec3f(.18,.088,.034)*hideRim*sunCol*.42;
  return woolSheen+skinGlow+nailSpec+leatherSheen;
}`)

const folds=wgslFn(`
fn sleeveNormal(n:vec3f,p:vec3f,height:f32)->vec3f{
  let u=dpdx(p); let v=dpdy(p);
  let a=cross(v,n); let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(height)+b*dpdy(height))*sign(det)/max(abs(det),1.e-8);
  return normalize(n-slope*min(.85,.44/max(length(slope),.001)));
}`)

// Driver head SSS strictly gated away from dark crown & back hair + dark espresso root-scalp mask
// (matches driver-hair.js dark locks -> eliminates light-brown leopard-spot scalp contrast in cabin-wide!)
const driverHeadShade=wgslFn(`
fn driverHead(
  p:vec3f,dye:vec3f,nW:vec3f,wPos:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f
)->vec4f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let nl=dot(N,L);
  let nv=max(0.,dot(N,V));
  // Strict geometric + chroma hair mask (ascending Metal MSL smoothsteps!): crown & back-of-head are ALWAYS dark espresso hair!
  let geoHair=max(smoothstep(.178,.202,p.y),(1.-smoothstep(-.020,.008,p.z))*smoothstep(.095,.122,p.y));
  let chromaHair=1.-smoothstep(.09,.25,dye.r-dye.b);
  let hair=clamp(max(geoHair,chromaHair),0.,1.);
  let skin=1.-hair;
  let wrap=max(vec3f(0.),vec3f(smoothstep(-.42,.84,nl),smoothstep(-.16,.90,nl),smoothstep(-.05,.95,nl))-vec3f(max(0.,nl)));
  let sss=dye*wrap*vec3f(.38,.125,.052)*sunCol*skin*.50;
  let earRim=pow(max(0.,dot(-N,L)+.28)/1.28,2.2)*pow(1.-nv,2.2)*skin;
  let earGlow=vec3f(.56,.15,.048)*earRim*sunCol*.24;
  let T=normalize(vec3f(0.,-1.,0.)-N*dot(vec3f(0.,-1.,0.),N)+vec3f(0.,-1e-4,0.));
  let H=normalize(L+V);
  let th=dot(T,H);
  let hairSpec=vec3f(.016,.014,.013)*pow(sqrt(max(0.,1.-th*th)),22.)*smoothstep(-.15,.6,nl)*hair*sunCol*.35;
  let rough=mix(.54,.88,hair);
  return vec4f(sss+earGlow+hairSpec,rough);
}`)
const driverHeadAlbedo=wgslFn(`
fn driverHeadCol(p:vec3f,dye:vec3f)->vec3f{
  let geoHair=max(smoothstep(.178,.202,p.y),smoothstep(.008,-.020,p.z)*smoothstep(.095,.122,p.y));
  let chromaHair=1.-smoothstep(.09,.25,dye.r-dye.b);
  let hair=clamp(max(geoHair,chromaHair),0.,1.);
  // Deep matte dark-espresso root bed under driver-hair.js cards (zero light-brown scalp blotches!)
  let espressoRoot=vec3f(.0052,.0042,.0034)*(.75+.50*clamp(dot(dye,vec3f(.3,.5,.2))*2.5,0.,1.));
  return mix(dye,espressoRoot,hair*.94);
}`)

function sleeveFrame([,e,h]){
  const wrist=new T.Vector3(...h),z=wrist.clone().sub(new T.Vector3(...e)).normalize()
  const x=new T.Vector3(1,0,0).cross(z).normalize(),y=z.clone().cross(x)
  return uniform(new T.Matrix4().makeBasis(x,y,z).setPosition(wrist).invert())
}

function shades(look,cube){
  const rims=[],glass=[]
  function tube(points,width,closed=false){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),closed)
    rims.push(new T.TubeGeometry(path,closed?48:19,width,7,closed))
  }
  for(let s of [-1,1]){
    const P=[],ix=[],N=48
    const curve=(t,k)=>{
      const u=Math.cos(t),v=Math.sin(t)
      const x=(.036+.0271*u*k*(1.+.127*v))*s
      const y=.144+(.0209-.0028*v)*k*v*(1.-.117*u)
      return [x,y,.0981-.0143*u*k-.0052*(u*u+v*v)*k*k+.129*(y-.144)]
    }
    const edge=[]
    for(let i=0;i<5;i++){
      for(let j=0;j<N;j++){
        const p=curve(j*2*Math.PI/N,(i+.001)/4)
        P.push(...p)
        if(i===4)edge.push(p)
        if(i>0){
          const a=i*N+j,b=i*N+(j+1)%N
          ix.push(a,b,a-N,a-N,b,b-N)
        }
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(P,3))
    g.setIndex(ix)
    g.computeVertexNormals()
    glass.push(g)
    tube(edge,.00251,true)
    tube([[s*.058,.156,.086],[s*.065,.155,.078],[s*.073,.152,.035],[s*.075,.144,-.012],[s*.077,.127,-.029]],.00247)
  }
  tube([[-.01,.152,.108],[-.004,.155,.106],[.004,.155,.106],[.01,.152,.108]],.00236)
  tube([[-.016,.162,.102],[0,.164,.105],[.016,.162,.102]],.00162)
  const acetate=new T.MeshStandardMaterial({color:0x26160b,roughness:.29})
  const lens=new T.MeshBasicNodeMaterial({side:T.DoubleSide})
  lens.colorNode=cubeTexture(cube,reflectVector,1.24).rgb.mul(.034).add(vec3(.007,.005,.003))
  const frame=new T.Mesh(mergeGeometries(rims),acetate)
  frame.castShadow=frame.receiveShadow=true
  look.add(frame,new T.Mesh(mergeGeometries(glass),lens))
}

function collarBand(){
  // Clean matte dark-charcoal knit crewneck collar color-matched to the wool sweater (zero black collar ring or sawtooth!)
  const geo=new T.TorusGeometry(0.075,0.022,14,44)
  const p=geo.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)*1.16
    const y=p.getY(i)*1.20
    const z=p.getZ(i)*0.86
    p.setXYZ(i,x,y,z)
  }
  geo.rotateX(Math.PI/2-0.14)
  geo.computeVertexNormals()
  const mat=new T.MeshPhysicalMaterial({color:0x1d1d1f,roughness:0.95,metalness:0,specularIntensity:0.04})
  const band=new T.Mesh(geo,mat)
  band.name='DriverCollar'
  band.position.set(-0.333,0.970,0.223)
  band.castShadow=false
  band.receiveShadow=true
  return band
}

function fingerAttributes(geometry,normal){
  const names=['_hold','_reach','_pinch'].map(n=>normal?n+'n':n)
  const total=geometry.attributes.position.count
  const ArrayType=normal?Int8Array:Int16Array
  const interleaved=new T.InterleavedBuffer(new ArrayType(total*12),12)
  return names.map((name,j)=>{
    const old=geometry.getAttribute(name)
    const packed=new T.InterleavedBufferAttribute(interleaved,4,j*4,true)
    for(let i=0;i<total;i++)packed.setXYZW(i,old.getX(i),old.getY(i),old.getZ(i),old.getW(i))
    geometry.setAttribute(name,packed)
    return attribute(name,'vec4')
  })
}

export function driver(a,body,original,cube,sceneLight){
  const passenger=new T.Group()
  body.add(passenger)
  const jacket=a.coat.getObjectByName('Coat')
  const top=a.portrait
  const inside=uniform(0)
  const pose=Array.from({length:armSlots},()=>new T.Matrix4())
  fingerWeights(jacket)
  jacket.geometry.userData.armPose=pose
  const current=pose.map(m=>uniform(m)),previous=pose.map(m=>uniform(m.clone()))
  const look=new T.Group()
  look.position.set(-.333,.982,.211)
  top.position.set(0,-.014,0)
  top.rotation.y=Math.PI
  look.add(top)
  const hair=driverHair(top,sceneLight,a['driver-hair'],a['driver-hair-strip'])
  const collar=collarBand()
  passenger.add(jacket,look,collar)
  const turn=gripPose(jacket),hold=propGrip(jacket),reach=gestures(jacket)
  const local=uniform(new T.Vector4(...jacket.position,jacket.scale.x))
  const old=jacket.material
  // MeshPhysicalNodeMaterial allows specularIntensityNode: matte wool sweater (0.05 -> zero chalk blowout!)
  // while keeping realistic leather/nail specular (0.72) on the driving gloves!
  const coat=new T.MeshPhysicalNodeMaterial({side:T.DoubleSide})
  const weight=attribute('_arm','vec4')
  const positionDeltas=fingerAttributes(jacket.geometry,false)
  const normalDeltas=fingerAttributes(jacket.geometry,true)
  const extent=jacket.userData.fingerRange/jacket.scale.x
  const flex=uniform(new T.Vector3()),lastFlex=uniform(new T.Vector3())
  const rightFlex=uniform(new T.Vector3()),priorRight=uniform(new T.Vector3())
  jacket.geometry.userData.rightFlex=rightFlex.value
  jacket.geometry.userData.flex=flex.value
  jacket.geometry.userData.extent=extent
  const blend=([a,b,c],w)=>a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z))
  const fingers=amount=>positionGeometry.add(blend(positionDeltas,amount).xyz.mul(extent))
  const choose=(l,r)=>weight.w.lessThan(.5).select(l,r)
  const amount=choose(flex,rightFlex),before=choose(lastFlex,priorRight)
  const detail=blend(normalDeltas,amount)
  coat.positionNode=Fn(()=>{
    normalLocal.assign(arm(vec4(normalGeometry.add(detail.xyz.mul(2)),0),weight,...current).normalize())
    return arm(vec4(fingers(amount),1),weight,...current)
  })()
  coat.lastPoseNode=arm(vec4(fingers(before),1),weight,...previous)
  const rest=positionGeometry.mul(local.w).add(local.xyz)
  const restV=varying(rest)
  const armSumV=varying(weight.xyz.dot(vec3(1)))
  const neckClip=restV.y.greaterThan(.950).and(restV.xz.sub(vec2(-.333,.224)).length().lessThan(.089)).and(armSumV.lessThan(.15))
  const [left,right]=jacket.userData.arms.map(sleeveFrame)
  const sleeve=varying(weight.w.lessThan(.5).select(left.mul(vec4(rest,1)),right.mul(vec4(rest,1))).xyz)
  const point=varying(rest)
  const palms=[jacket.userData.leftPalm,jacket.userData.rightPalm].map((basis,i)=>{
    const wrist=new T.Vector3(...jacket.userData.arms[i][2])
    const frame=new T.Matrix4().compose(wrist,new T.Quaternion(...basis),new T.Vector3(1,1,i?-1:1))
    return uniform(frame.invert()).mul(vec4(rest,1))
  })
  const hand=varying(weight.w.lessThan(.5).select(...palms).xyz)
  const projection=point.xy.add(point.z.mul(.84))
  const dyed=texture(old.map,uv()).rgb
  const gloves=dyed.r.sub(dyed.g.mul(.61)).smoothstep(.07,.291).mul(varying(weight.z).smoothstep(.03,.62))
  // Keep solid closed glove geometry (ZERO backface see-through holes!)
  coat.maskNode=neckClip.not().and(inside.lessThan(.5).or(armSumV.greaterThan(.19)).or(restV.y.lessThan(.866)))
  const cuts=varying(vec3(...positionDeltas.map(n=>n.w)))
  // Dual rotated photographic hide-grain samples (eliminates procedural checkerboard weave!)
  const grainS=texture(a.hide,hand.xy.add(hand.z.mul(0.65)).mul(11.0)).rgb
  const grainS2=texture(a.hide,vec2(hand.y.mul(1.7).sub(hand.x.mul(1.1)),hand.x.mul(1.7).add(hand.y.mul(1.1))).mul(16.0)).rgb
  const mask=gloveMask(hand,cuts,gloves).toVar() // (line, opening, nail, bound)
  const fabric=textile(point,dyed,grainS,grainS2,
    texture(a.grass,projection.mul(1.26)).rgb,sleeve,hand,gloves,cuts,mask).toVar()
  const flesh=mask.y.mul(gloves)
  const nail=mask.z.mul(gloves)
  const packed=jacket.geometry.getAttribute('_cavity')
  const sky=Float32Array.from({length:packed.count},(_,i)=>packed.getX(i))
  jacket.geometry.setAttribute('_cavity',new T.BufferAttribute(sky,1))
  const light=varying(attribute('_cavity','float').add(detail.w).clamp())
  coat.aoNode=light
  coat.colorNode=fabric.rgb.mul(light.mul(.44).add(.56))

  const leatherRough=grainS.r.sub(.5).mul(.34).add(.41).add(light.oneMinus().mul(.18))
  // Matte organic thumb skin (0.68 vs waxy 0.52) with glossy keratin nails (0.20)
  const skinNailRough=nail.mix(float(.68),float(.20))
  const gloveRough=flesh.mix(leatherRough,skinNailRough)
  coat.roughnessNode=gloves.mix(
    float(.96),
    gloveRough
  ).clamp(.18,.97)
  // Ultra-matte wool specular (0.03) kills pale sunlit left-sleeve wash while keeping leather/nail gloss!
  coat.specularIntensityNode=gloves.mix(float(.03),flesh.mix(float(.76),nail.mix(float(.24),float(.82))))

  const skylight=cabinLight(body,cube)
  const sunDir=sceneLight?.dir??uniform(new T.Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=sceneLight?.sunColor??uniform(new T.Vector3(1.5,1.25,0.9))
  const leatherPolish=skylight.polish(4.2,.0050,.034).mul(gloves).mul(flesh.oneMinus()).mul(inside).mul(light)
  const fingerBounce=skylight.bounce.mul(flesh).mul(cuts.x.smoothstep(.15,.48)).mul(light).mul(vec3(.014,.009,.006))
  coat.emissiveNode=leatherPolish.add(fingerBounce).add(
    gloveSSS(normalWorld,positionWorld,cameraPosition,sunDir,sunCol,flesh,nail,gloves,light,cuts.x)
  )
  // Sanitize 7,037 corrupted inverted-Z (B < 0.5) normalMap pixels baked into coat.glb's thumb-crease UV island
  // (flipped underside thumb normals 180 deg straight into overhead sun -> bright peach V-notch in all 3 cockpit views!)
  const rawNMap=texture(old.normalMap)
  const safeNMap=vec4(rawNMap.b.lessThan(.5).select(vec3(.5,.5,1.),rawNMap.rgb),rawNMap.a)
  coat.normalNode=folds(normalMap(safeNMap,vec2(.52)),positionView,fabric.a)
  jacket.material=coat
  jacket.castShadow=jacket.receiveShadow=true

  top.traverse(m=>{
    if(!m.isMesh||m===hair.mesh||m===hair.wisps)return
    const src=m.material
    if(src?.map){
      const headMat=new T.MeshStandardNodeMaterial({
        map:src.map,normalMap:src.normalMap??null,roughness:.54,metalness:0,side:T.FrontSide
      })
      const headDye=texture(src.map,uv()).rgb.mul(vec3(.735,.668,.618))
      const headLocalP=varying(positionGeometry)
      const hs=driverHeadShade(headLocalP,headDye,normalWorld,positionWorld,cameraPosition,sunDir,sunCol).toVar()
      headMat.colorNode=driverHeadAlbedo(headLocalP,headDye)
      headMat.emissiveNode=hs.rgb
      headMat.roughnessNode=hs.a
      m.material=headMat
    }else{
      src.color.setRGB(.719,.653,.605)
      src.side=T.FrontSide
    }
    m.castShadow=m.receiveShadow=true
  })
  shades(top,cube)
  const shaft=new T.Group(),wheel=original.getObjectByName('steering')
  if(wheel){
    shaft.position.copy(hub)
    original.add(shaft)
    wheel.position.sub(hub)
    shaft.add(wheel)
  }
  function savePose(){
    lastFlex.value.copy(flex.value)
    priorRight.value.copy(rightFlex.value)
    for(let i=0;i<pose.length;i++)previous[i].value.copy(pose[i])
  }
  return {look,hair,collar,jacket,passenger,savePose,reaching:false,update(v){
    const wheel=v.wheel||0
    turn(pose,shaft.quaternion,wheel,v.cockpit||!!v.chassis,v)
    const movement=reach(pose,v,flex.value,rightFlex.value)
    this.reaching=v.cockpit&&(v.shift<1||movement)
    const left=v.intro?.leftHand
    if(left){
      hold(pose,left,wheel)
      flex.value.copy(left.flex)
    }
    look.visible=!v.cockpit
    collar.visible=!v.cockpit
    inside.value=v.cockpit?1:0
    skylight.open.value=v.open?1:0
    look.rotation.set(-.039-(v.nod||0)*.49,.029+.159*wheel+.018*Math.sin(v.s*.047),.009-.34*(v.roll||0),'YXZ')
    if(!v.cockpit)hair.update(v)
  }}
}
