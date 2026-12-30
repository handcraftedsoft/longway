import {Matrix4,MeshStandardNodeMaterial,Sphere,Vector3} from 'three/webgpu'
import {Fn,attribute,cameraPosition,diffuseColor,float,mix,modelWorldMatrix,normalGeometry,normalLocal,
  normalMap,normalViewGeometry,normalWorld,positionGeometry,positionView,positionWorld,screenCoordinate,texture,
  uniform,uniformArray,varying,vec2,vec3,vec4,wgslFn} from 'three/tsl'
import {compactGraphics} from '../picture.js'

// Shared facial region classification computed ONCE per fragment in bind-space mm
// (eliminates 3x redundant mask math across portraitSurface, portraitLight, dermalRelief).
// Returns vec4f(skinMask, blonde, eyeOpen, socket).
const portraitMasks=wgslFn(`
fn portraitMasks(p:vec3f,dye:vec3f,blink:f32)->vec4f{
  let curl=max(smoothstep(52.,64.,abs(p.x)),max(smoothstep(49.,68.,p.y),smoothstep(-16.,2.,p.z)));
  let bow=smoothstep(40.,48.,p.x)*(1.-smoothstep(82.,90.,p.x))*smoothstep(42.,50.,p.y)*
    (1.-smoothstep(-14.,-4.,p.z))*smoothstep(.08,.20,dye.r-dye.g);
  let blonde=curl*smoothstep(-126.,-98.,p.y)*smoothstep(.0,.024,dye.g-dye.b)*(1.-bow);
  let blouse=(1.-smoothstep(-132.,-112.,p.y))*smoothstep(-.02,.06,dye.b-dye.r+.14);
  let q=p.xy-vec2f(select(-26.6,27.1,p.x>0.),-2.9);
  let arch=clamp(1.-q.x*q.x/162.,0.,1.);
  let edge=mix(7.*arch-1.9,-2.8*arch-1.6,blink);
  let lid=smoothstep(-1.34,.32,q.y-edge);
  let socket=(1.-smoothstep(-73.,-66.,p.z))*(1.-smoothstep(11.4,15.1,abs(q.x)))*
    (1.-smoothstep(6.7,11.6,q.y))*smoothstep(-8.2,-4.9,q.y);
  let eyeOpen=socket*(1.-lid);
  let skinMask=clamp((1.-blonde)*(1.-bow)*(1.-blouse)*(1.-eyeOpen),0.,1.);
  return vec4f(skinMask,blonde,eyeOpen,socket);
}`)

// Discard 100% of protruding sculpted clay/pasta side curls (|x|>60), outer clay back shell (z>42),
// back hair skirt (z>28) & oversized helmet cap (y>74) outside a smooth curved anatomical cranium ellipsoid!
// Keeps 100% of face, nose, cheeks, chin, curved forehead hairline, ears, neck, cardigan & seated red bow,
// with ZERO 50%-stipple screen-door veil above crown!
const hairBaseCut=wgslFn(`
fn keepSofiaBody(p:vec3f,dye:vec3f,masks:vec4f,coord:vec2f)->f32{
  let bow=smoothstep(38.,46.,p.x)*(1.-smoothstep(84.,92.,p.x))*smoothstep(40.,50.,p.y)*
    (1.-smoothstep(-14.,-4.,p.z))*smoothstep(.07,.17,dye.r-dye.g);
  if(bow>.18){return 1.;}
  // Keep cardigan, collar & front/top shoulders strictly inside p.z<28 (discards rear hair skirt at z>28!)
  if((p.y<-128.&&p.z<28.)||(p.y<-96.&&abs(p.x)<62.&&p.z<26.&&dye.b>.15)){return 1.;}
  // Smooth curved upper-rear cranium ellipsoid keeping natural forehead & baby-hairs intact to the top!
  let frontZ=max(0.,p.z+18.);
  let upperY=max(0.,p.y-8.);
  let headEllip=length(vec3f(p.x/58.,upperY/64.,frontZ/56.));
  let keep=1.-smoothstep(.94,1.06,headEllip);
  if(keep>.95){return 1.;}
  if(keep<.04){return 0.;}
  let ign=fract(52.9829189*fract(dot(coord,vec2f(.06711056,.00583715))));
  return step(ign*.86+.07,keep);
}`)

// Anatomically segmented facial & inner-hair albedo + physical roughness in bind-space mm
const portraitSurface=wgslFn(`
fn portraitSurface(
  p:vec3f,dye:vec3f,masks:vec4f,blink:f32,gap:f32,mandible:f32,
  eyeViewLocal:vec3f,sunLocal:vec3f
)->vec4f{
  let skinMask=masks.x;
  let blonde=masks.y;
  let eyeOpen=masks.z;
  let socket=masks.w;
  let bow=smoothstep(38.,46.,p.x)*(1.-smoothstep(82.,92.,p.x))*smoothstep(42.,50.,p.y)*
    smoothstep(.10,.22,dye.r-dye.g);
  let blouse=(1.-smoothstep(-134.,-114.,p.y))*smoothstep(-.02,.06,dye.b-dye.r+.14);

  // Silky warm honey-blonde hair tone with radial crown-part strand flow (zero grid crosshatch on crown!)
  let hairLum=clamp(dot(dye,vec3f(.30,.58,.12)),.06,.78);
  let crownAng=atan2(p.x,p.z+18.);
  let radialStrand=.92+.14*sin(crownAng*44.+sin(p.y*.14)*1.8)*(.65+.35*cos(crownAng*89.-p.y*.08));
  let softBlonde=mix(vec3f(.38,.25,.105),vec3f(.76,.60,.31),smoothstep(.08,.56,hairLum))*radialStrand;
  var color=mix(dye,softBlonde,blonde*.82);

  // --- EYES: Corneal refraction parallax, limbal ring, upper-lid shadow, natural lid blend ---
  let sideSign=select(-1.,1.,p.x>0.);
  let q=p.xy-vec2f(select(-26.6,27.1,p.x>0.),-2.9);
  let arch=clamp(1.-q.x*q.x/162.,0.,1.);
  let edge=mix(7.*arch-1.9,-2.8*arch-1.6,blink);
  let lid=smoothstep(-1.34,.32,q.y-edge);

  let refrShift=clamp(eyeViewLocal.xy*.78,vec2f(-1.2),vec2f(1.2));
  let qIris=q-refrShift;
  let rIris=length(qIris);
  let irisMask=eyeOpen*(1.-smoothstep(4.9,5.9,rIris));
  let limbal=eyeOpen*smoothstep(4.2,5.0,rIris)*(1.-smoothstep(5.2,6.0,rIris));
  let pupil=eyeOpen*(1.-smoothstep(1.65,2.35,rIris));
  let irisAng=atan2(qIris.y,qIris.x+1e-4);
  let irisFibers=(.5+.5*sin(irisAng*26.+rIris*1.4)*cos(irisAng*11.-rIris*.9))*irisMask*(1.-pupil);
  let irisAxis=normalize(qIris+vec2f(1e-4));
  let caustic=max(0.,-dot(irisAxis,normalize(sunLocal.xy+vec2f(1e-4))))*irisMask*(1.-pupil)*smoothstep(2.0,4.6,rIris);
  let lidShadow=mix(.44,1.,smoothstep(edge+.5,edge-4.2,q.y));
  let innerCorner=smoothstep(6.2,11.2,-q.x*sideSign)*(1.-smoothstep(3.0,5.4,abs(q.y+1.2)))*eyeOpen;
  let scleraEdge=smoothstep(6.5,11.5,abs(q.x))*eyeOpen;
  color=mix(color,color*vec3f(1.01,.97,.95)*lidShadow*(1.-.20*scleraEdge),eyeOpen*.90);
  color=mix(color,color*vec3f(.86,.90,.88)*(0.88+.22*irisFibers),irisMask*.65);
  color=mix(color,color*vec3f(.42,.46,.50),limbal*.75);
  color=mix(color,vec3f(.016,.016,.018),pupil*.90);
  color=color+color*vec3f(.52,.50,.30)*caustic*.48;
  color=mix(color,vec3f(.50,.22,.19),innerCorner*.40);

  let crease=1.-smoothstep(.37,1.43,abs(q.y-edge));
  let lidSkin=vec3f(.585,.335,.245)*(.72+.26*arch)*(1.-.62*crease);
  color=mix(color,lidSkin,socket*min(1.,lid+crease)*smoothstep(0.,.46,blink));
  let lash=(1.-smoothstep(.18,.80,abs(q.y-edge-.16)))*smoothstep(.25,.99,blink);
  color=mix(color,vec3f(.070,.035,.020),lash*socket*.80);

  // --- MOUTH, LIPS & TEETH ---
  let width=abs(p.x);
  let mouthZone=(1.-smoothstep(22.,30.,width))*smoothstep(-71.,-64.,p.y)*
    (1.-smoothstep(-41.,-34.,p.y))*(1.-smoothstep(-66.,-56.,p.z));
  let teethZone=(1.-smoothstep(22.,30.,width))*smoothstep(-64.,-58.,p.y)*
    (1.-smoothstep(-43.,-39.,p.y))*(1.-smoothstep(-69.,-56.,p.z))*
    smoothstep(.10,.26,dye.b)*smoothstep(-.08,.16,dye.g-dye.r+.22);
  let upperLipShadow=mix(.58,1.,smoothstep(-45.,-53.,p.y));
  let closedHide=smoothstep(-.6,-2.2,gap);
  let lipSeal=vec3f(.50,.24,.20)*(.88+.12*upperLipShadow);
  let toothCol=mix(color*vec3f(.96,.94,.89)*upperLipShadow,lipSeal,closedHide);
  color=mix(color,toothCol,teethZone*mix(.85,.99,closedHide));

  let pocket=(1.-smoothstep(18.,25.,width))*smoothstep(-60.,-56.,p.y)*
    (1.-smoothstep(-50.,-47.,p.y))*(1.-smoothstep(-69.,-60.,p.z));
  let part=smoothstep(.016,.132,mandible)*(1.-smoothstep(.722,.978,mandible));
  let inside=mix(vec3f(.031,.004,.005),vec3f(.091,.015,.014),mandible);
  color=mix(color,inside,part*pocket*smoothstep(.34,2.56,gap));

  let lipMask=mouthZone*(1.-teethZone)*(1.-part*pocket)*smoothstep(.07,.18,dye.r-dye.g);
  color=mix(color,color*vec3f(1.06,.90,.88),lipMask*.55);

  // Soften residual resting shoulder-hair smudge on her cardigan shoulder into warm sunlit blonde/cardigan tone
  let shCurl=smoothstep(-132.,-120.,p.y)*(1.-smoothstep(-96.,-86.,p.y))*
    smoothstep(34.,46.,abs(p.x))*smoothstep(.024,.054,dye.g-dye.b)*(1.-smoothstep(.24,.34,dye.b));
  color=mix(color,vec3f(.62,.52,.36),shCurl*.72);

  // Natural facial vascularity: warm golden-peach forehead, rosy cheeks, nose bridge/tip & ears
  let forehead=smoothstep(12.,44.,p.y)*(1.-smoothstep(-58.,-32.,p.z))*skinMask;
  let cheekDist=length((vec2f(abs(p.x)-31.,p.y+28.))/vec2f(17.,13.));
  let blush=(1.-smoothstep(.20,1.25,cheekDist))*(1.-smoothstep(-62.,-44.,p.z))*(1.-blonde);
  let noseTip=(1.-smoothstep(3.,15.,length(p.xy-vec2f(0.,-24.))))*(1.-smoothstep(-80.,-68.,p.z));
  let earWarm=smoothstep(46.,58.,abs(p.x))*smoothstep(-32.,-12.,p.y)*(1.-smoothstep(12.,28.,p.y))*
    smoothstep(-42.,-20.,p.z)*(1.-smoothstep(8.,26.,p.z));
  // Natural epidermal vascular micro-variation (prevents flat airbrushed porcelain doll look!)
  let epiMottle=sin(p.x*.31+sin(p.y*.27+p.z*.19)*1.7)*cos(p.y*.37-p.x*.23);
  let fineMottle=sin(p.x*1.15+p.y*.88)*cos(p.y*1.23-p.z*.94);
  let skinMicro=1.+(.022*epiMottle+.016*fineMottle)*skinMask;
  color=color*vec3f(skinMicro,1.+.010*epiMottle*skinMask,1.-.014*epiMottle*skinMask);
  color=mix(color,color*vec3f(1.015,.995,.935),forehead*.42);
  color=mix(color,color*vec3f(1.075,.915,.895),clamp(blush*.52+noseTip*.40+earWarm*.36,0.,1.));

  let tZone=(1.-smoothstep(14.,38.,abs(p.x)))*smoothstep(-34.,36.,p.y)*(1.-smoothstep(-64.,-44.,p.z));
  var rough=mix(.69,.63,tZone)+(.038*fineMottle+.024*epiMottle)*skinMask; // micro-varied velvety child skin!
  rough=mix(rough,.68,lipMask); // soft natural dry child lips (cuts glossy lip-balm highlight!)
  rough=mix(rough,mix(.24,.58,closedHide),teethZone);
  rough=mix(rough,.03,eyeOpen);
  rough=mix(rough,.66,blonde);
  rough=mix(rough,.46,bow);
  rough=mix(rough,.88,blouse);
  return vec4f(color,rough);
}`)

// Physical Pre-Integrated Skin SSS + Backlit Ear/Cheek Transmission + Velvet Peach-Fuzz
// + Clean Convex Corneal Specular (zero star/cross normal glitch!) + Marschner Under-Hair Glow
const portraitLight=wgslFn(`
fn portraitLight(
  p:vec3f,dye:vec3f,masks:vec4f,nW:vec3f,wPos:vec3f,camPos:vec3f,
  sunDir:vec3f,sunCol:vec3f,skyVec:vec3f,
  headR:vec3f,headU:vec3f,headF:vec3f,
  blink:f32,gold:f32,compactFlag:f32
)->vec3f{
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let N=normalize(nW);
  let nv=max(0.,dot(N,V));
  let nl=dot(N,L);

  let skinMask=masks.x;
  let blonde=masks.y;
  let eyeOpen=masks.z;
  let socket=masks.w;
  let q=p.xy-vec2f(select(-26.6,27.1,p.x>0.),-2.9);
  let arch=clamp(1.-q.x*q.x/162.,0.,1.);
  let edge=mix(7.*arch-1.9,-2.8*arch-1.6,blink);
  let skyLum=dot(skyVec,vec3f(.25,.65,.1));

  var out=vec3f(0.);

  // 1) PRE-INTEGRATED SKIN SSS (toned-down additive ambient so golden-hour light models real form!)
  if(skinMask>.01){
    let sssR=smoothstep(-.48,.82,nl);
    let sssG=smoothstep(-.18,.90,nl);
    let sssB=smoothstep(-.06,.95,nl);
    let lambert=max(0.,nl);
    let wrapDiff=max(vec3f(0.),vec3f(sssR,sssG,sssB)-vec3f(lambert));
    let noseZone=(1.-smoothstep(6.,20.,length(p.xy-vec2f(0.,-24.))))*(1.-smoothstep(-76.,-52.,p.z));
    let earZone=smoothstep(46.,58.,abs(p.x))*smoothstep(-32.,-12.,p.y)*(1.-smoothstep(12.,28.,p.y))*
      smoothstep(-42.,-20.,p.z)*(1.-smoothstep(8.,26.,p.z));
    let thinTissue=1.+.48*noseZone+.90*earZone;
    let sssColor=vec3f(.48,.135,.052)*thinTissue;
    let sssTerm=dye*wrapDiff*sssColor*sunCol*(.68+.26*gold);

    let backWrap=pow(max(0.,dot(-N,L)+.32)/1.32,2.2)*pow(1.-nv,2.0);
    let backMask=.22+.88*earZone+.42*noseZone;
    let backTrans=vec3f(.86,.21,.068)*backWrap*backMask*sunCol*(.28+.40*gold);

    let fuzzRim=pow(1.-nv,3.4)*smoothstep(-.25,.55,nl);
    let peachFuzz=vec3f(.20,.15,.105)*fuzzRim*(sunCol*.38+skyVec*.28)*(1.-compactFlag*.4);

    // Cut flat additive ambient by ~55% so cheeks/nose/jaw hold true shadow contrast!
    let softAmbient=dye*skyVec*(.030+.018*pow(1.-nv,2.4))*vec3f(1.08,.95,.86);

    out+=(sssTerm+backTrans+peachFuzz+softAmbient)*skinMask;
  }

  // 2) CLEAN CONVEX CORNEA (IOR 1.376) + WET LOWER TEAR MENISCUS
  if(socket>.01){
    let bulge=mix(14.,7.2,1.-smoothstep(4.5,7.2,length(q)));
    let corneaN=normalize(headF+headR*(q.x/bulge)+headU*(q.y/bulge));
    let R=reflect(-V,corneaN);
    let fresnel=.024+(1.-.024)*pow(1.-max(0.,dot(corneaN,V)),5.);
    // Crisp round pinpoint sun catchlight + soft upper sky dome glint (zero cross/star artifact)
    let sunPin=pow(max(0.,dot(R,L)),420.)*1.45;
    let skyWindow=smoothstep(.42,.82,R.y)*smoothstep(-.35,.55,dot(R,normalize(headF+headU*.7+headR*.35)));
    let skyRefl=skyVec*fresnel*(.16+.80*skyWindow);
    let corneaVis=eyeOpen*smoothstep(edge+.3,edge-2.2,q.y);
    let corneaSpec=(sunCol*sunPin+skyRefl)*corneaVis;

    let lowerEdge=-4.55+.018*q.x*q.x;
    let tearBand=(1.-smoothstep(.05,.19,abs(q.y-lowerEdge)))*(1.-smoothstep(6.5,9.8,abs(q.x)))*
      (1.-smoothstep(.35,.85,blink))*socket;
    let tearN=normalize(headF*.74+headU*.67+headR*(q.x/14.));
    let Rtear=reflect(-V,tearN);
    let tearFres=.018+.14*pow(1.-max(0.,dot(tearN,V)),4.);
    let tearGlint=sunCol*pow(max(0.,dot(Rtear,L)),520.)*.22+skyVec*tearFres*.12;
    out+=corneaSpec+tearGlint*tearBand;
  }

  // 3) SILKY ANISOTROPIC BLONDE HAIR SHEEN + GOLDEN RIM on sculpted curls (matches hairCards!)
  if(blonde>.01){
    let down=vec3f(0.,-1.,0.);
    let T=normalize(down-N*dot(down,N)+vec3f(0.,-1e-4,0.));
    let sinTi=clamp(dot(L,T),-.99,.99);
    let sinTo=clamp(dot(V,T),-.99,.99);
    let th=.5*(asin(sinTi)+asin(sinTo));
    let crownAngL=atan2(p.x,p.z+18.);
    let fineBreak=.86+.26*sin(crownAngL*46.+sin(p.y*.14)*1.6);
    let dR=(th+.085)/.22;
    let mR=exp(-.5*dR*dR)*fineBreak;
    let Lp=normalize(L-T*sinTi+vec3f(1e-4));
    let Vp=normalize(V-T*sinTo+vec3f(1e-4));
    let cosPhi=clamp(dot(Lp,Vp),-1.,1.);
    let back=pow(max(0.,(-cosPhi+.24)/1.24),2.8)*pow(1.-nv,1.75);
    let pigment=clamp(dye*vec3f(1.18,1.10,.74),vec3f(.05),vec3f(.95));
    let silkR=vec3f(.075,.068,.052)*mR*smoothstep(-.2,.55,nl);
    let ttRim=pow(pigment,vec3f(.46))*back*(.55+.68*gold);
    let hairAmb=dye*(.032+.065*pow(1.-nv,2.6))*skyLum;
    out+=(sunCol*(silkR+ttRim)+hairAmb)*blonde;
  }

  out+=dye*skyLum*(.040+.06*pow(1.-nv,3.))*(1.-skinMask)*(1.-blonde)*(1.-eyeOpen);
  return out;
}`)

// Hash-based non-periodic 3D value noise for organic skin pores (~0.55 mm & ~1.15 mm) —
// separate wgslFn helpers passed via includes so Three.js binds dermalRelief (not hash3!).
const hash3=wgslFn(`
fn hash3(q:vec3f)->f32{
  var p=fract(q*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}`)
const noise3=wgslFn(`
fn noise3(x:vec3f)->f32{
  let i=floor(x);let f=fract(x);
  let u=f*f*(3.-2.*f);
  let n000=hash3(i+vec3f(0.,0.,0.));
  let n100=hash3(i+vec3f(1.,0.,0.));
  let n010=hash3(i+vec3f(0.,1.,0.));
  let n110=hash3(i+vec3f(1.,1.,0.));
  let n001=hash3(i+vec3f(0.,0.,1.));
  let n101=hash3(i+vec3f(1.,0.,1.));
  let n011=hash3(i+vec3f(0.,1.,1.));
  let n111=hash3(i+vec3f(1.,1.,1.));
  let nx00=mix(n000,n100,u.x);let nx10=mix(n010,n110,u.x);
  let nx01=mix(n001,n101,u.x);let nx11=mix(n011,n111,u.x);
  return mix(mix(nx00,nx10,u.y),mix(nx01,nx11,u.y),u.z);
}`,[hash3])
const dermalRelief=wgslFn(`
fn dermalRelief(p:vec3f,dye:vec3f,masks:vec4f)->f32{
  let skin=masks.x;
  let fw=max(length(dpdx(p)),length(dpdy(p)));
  let fade=1.-smoothstep(.18,.74,fw);
  if(fade<.01||skin<.02){return 0.;}
  // Varied organic multi-scale dermal pores & skin micro-grain (clearly readable at 0.35 m macro, zero grid!)
  let region=.36+.64*noise3(p*.16+vec3f(3.1,7.4,-2.6));
  let forehead=smoothstep(6.,36.,p.y)*(1.-smoothstep(-58.,-30.,p.z));
  let micro=noise3(p*2.35+vec3f(5.7,-11.2,8.4));
  let pA=noise3(p*1.12);
  let pB=noise3(p*2.05+vec3f(17.3,9.1,4.7));
  let undul=noise3(p*.40+vec3f(-4.2,2.8,6.1));
  let dimple=smoothstep(.56,.90,pB)*-.68+(pA-.5)*.48+(micro-.5)*.38+(undul-.5)*.30;
  let amp=mix(.000250,.000145,forehead)*region;
  return dimple*amp*skin*fade;
}`,[noise3])

// Gently tuck rear sculpted hair (-5 mm) AND seat the red ribbon bow snugly inward onto
// her real crown hair (-15 mm X, -11 mm Y, +8 mm Z) so the bow NEVER floats detached in mid-air!
const tuckSculptedHair=wgslFn(`
fn tuckHair(p:vec3f)->vec3f{
  let mm=p*1000.;
  let bowMask=smoothstep(38.,48.,mm.x)*(1.-smoothstep(86.,94.,mm.x))*
    smoothstep(40.,52.,mm.y)*(1.-smoothstep(-14.,-2.,mm.z));
  let bowPull=vec3f(-.015,-.011,.008)*bowMask;
  let rearOnly=smoothstep(6.,28.,mm.z);
  let rearCrown=smoothstep(68.,92.,mm.y)*smoothstep(-20.,8.,mm.z);
  let aboveCollar=smoothstep(-105.,-84.,mm.y);
  let tuck=max(rearOnly*.0055,rearCrown*.0045)*aboveCollar*(1.-bowMask);
  let center=vec3f(0.,.005,-.008);
  let radial=p-center;
  let rLen=max(1e-4,length(radial));
  return p-radial*(tuck/rLen)+bowPull;
}`)

const perturbNormal=wgslFn(`
fn skinEmboss(baseN:vec3f,pView:vec3f,h:f32)->vec3f{
  let u=dpdx(pView);let v=dpdy(pView);
  let a=cross(v,baseN);let b=cross(baseN,u);
  let det=dot(u,a);
  let slope=(a*dpdx(h)+b*dpdy(h))*sign(det)/max(abs(det),1e-8);
  return normalize(baseN-slope*min(.58,.32/max(length(slope),.001)));
}`)

const fleece=wgslFn(`
fn fleece(p:vec3f,dye:vec3f)->vec4f{
  let q=p.xy-vec2f(select(-26.8,26.15,p.x>0.),9.3);
  let eye=(1.-smoothstep(-45.,-39.,p.z))*(1.-smoothstep(5.5,7.1,length(q)));
  let glint=1.-smoothstep(.64,2.16,distance(q,vec2f(1.86,2.15)));
  return vec4f(dye*(1.-.48*eye),eye*glint);
}`)

export function dress(model,light,count){
  const {geometry:g,material:source}=model
  const matrices=()=>Array.from({length:count},()=>new Matrix4())
  const pose=matrices(),last=matrices()
  const current=uniformArray(pose,'mat4'),previous=uniformArray(last,'mat4')
  const scaled=model.name==='labradoodle'
  const normals=scaled?matrices():pose
  const directions=scaled?uniformArray(normals,'mat4'):current
  const index=attribute('_bone','vec4').mul(255).round()
  const weight=attribute('_weight','vec4')
  function bend(joints,p){
    const part=k=>joints.element(index[k].toUint()).mul(p).xyz.mul(weight[k])
    return part('x').add(part('y')).add(part('z')).add(part('w'))
  }
  const cloth=new MeshStandardNodeMaterial({
    map:source.map,normalMap:source.normalMap??null,roughness:.74,metalness:0
  })
  cloth.normalScale.setScalar(.46)
  const blink=uniform(0),jaw=uniform(0)
  const p=varying(positionGeometry).mul(1000),dye=texture(source.map).rgb
  const mandible=varying(index.equal(vec4(2)).select(weight,vec4(0)).dot(vec4(1)))

  if(model.name==='sofia'){
    const sunDir=light.dir??uniform(new Vector3(0.45,0.55,-0.70).normalize())
    const sunCol=light.sunColor??uniform(new Vector3(1.5,1.25,0.9))
    const gold=light.gold??uniform(0)
    const headMat=modelWorldMatrix.mul(current.element(1))
    const headR=varying(headMat.mul(vec4(1,0,0,0)).xyz).normalize()
    const headU=varying(headMat.mul(vec4(0,1,0,0)).xyz).normalize()
    const headF=varying(headMat.mul(vec4(0,0,-1,0)).xyz).normalize()
    const viewW=cameraPosition.sub(positionWorld).normalize()
    const eyeViewLocal=vec3(viewW.dot(headR),viewW.dot(headU),viewW.dot(headF))
    const sunLocal=vec3(sunDir.dot(headR),sunDir.dot(headU),sunDir.dot(headF))

    // Evaluate facial masks ONCE and reuse across surface, lighting, normal, and hair-cutout nodes!
    const masks=portraitMasks(p,dye,blink).toVar()
    cloth.maskNode=hairBaseCut(p,dye,masks,screenCoordinate.xy).greaterThan(0.5)
    const surf=portraitSurface(p,dye,masks,blink,jaw,mandible,eyeViewLocal,sunLocal).toVar()
    cloth.colorNode=surf.rgb.mul(vec3(.78,.735,.685))
    cloth.roughnessNode=surf.a
    const skyVec=light.indirect(normalWorld)
    cloth.emissiveNode=portraitLight(
      p,surf.rgb.mul(vec3(.78,.735,.685)),masks,normalWorld,positionWorld,cameraPosition,
      sunDir,sunCol,skyVec,headR,headU,headF,blink,gold,float(compactGraphics?1:0)
    )
    const relieved=perturbNormal(
      source.normalMap?normalMap(texture(source.normalMap),vec2(.46)):normalViewGeometry,
      positionView,
      dermalRelief(p,dye,masks)
    )
    // Soften coarse clay normalMap on hair (70%) while preserving sculpted curl curvature; clean open eyes (100%)
    cloth.normalNode=mix(relieved,normalViewGeometry,masks.z.max(masks.y.mul(.70))).normalize()
  }else{
    const finish=fleece(p,dye).toVar()
    cloth.colorNode=finish.rgb.mul(vec3(.8,.756,.704))
    const sky=light.indirect(normalWorld).dot(vec3(.25,.65,.1))
    const rim=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().oneMinus().pow(3)
    cloth.emissiveNode=diffuseColor.rgb.mul(rim.mul(.132).add(.056)).add(finish.a.mul(.76)).mul(sky)
  }

  const basePos=model.name==='sofia'?tuckSculptedHair(positionGeometry):positionGeometry
  cloth.positionNode=Fn(()=>{
    normalLocal.assign(bend(directions,vec4(normalGeometry,0)).normalize())
    return bend(current,vec4(basePos,1))
  })()
  cloth.lastPoseNode=bend(previous,vec4(basePos,1))
  g.userData.fullCount=model.userData.coarse
  g.userData.joints=pose
  g.setDrawRange(g.userData.fullCount,g.index.count-g.userData.fullCount)
  g.boundingSphere=new Sphere(new Vector3(.45,.86,.043),.57)
  return {geometry:g,material:cloth,pose,blink,jaw,updateNormals(){
    if(scaled)for(let i=0;i<count;i++)normals[i].copy(pose[i]).invert().transpose()
  },save(){
    for(let i=0;i<count;i++)last[i].copy(pose[i])
  }}
}
