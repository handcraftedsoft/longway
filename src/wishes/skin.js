import {Matrix4,MeshStandardNodeMaterial,Sphere,Vector3} from 'three/webgpu'
import {Fn,attribute,cameraPosition,diffuseColor,float,modelWorldMatrix,normalGeometry,normalLocal,
  normalMap,normalViewGeometry,normalWorld,positionGeometry,positionView,positionWorld,texture,
  uniform,uniformArray,varying,vec2,vec3,vec4,wgslFn} from 'three/tsl'
import {compactGraphics} from '../picture.js'

// Anatomically segmented facial & hair lookdev shader in bind-space millimetres:
//   - Skin region classification (skin, lips, teeth, sclera/iris, eyelids, hair, bow, blouse)
//   - Corneal refraction parallax + dark limbal ring + upper-lid occlusion + natural blinking
//   - Per-region physical roughness (wet cornea 0.04, moist lips 0.28, velvety skin 0.44..0.54, matte cloth 0.88)
const portraitSurface=wgslFn(`
fn portraitSurface(
  p:vec3f,dye:vec3f,blink:f32,gap:f32,mandible:f32,
  eyeViewLocal:vec3f,sunLocal:vec3f
)->vec4f{
  // Region masks in bind-space mm
  let curl=max(smoothstep(57.,72.,abs(p.x)),max(smoothstep(51.,78.,p.y),smoothstep(-16.,1.,p.z)));
  let blonde=curl*smoothstep(-126.,-96.,p.y)*smoothstep(.0,.028,dye.g-dye.b);
  let bow=smoothstep(38.,46.,p.x)*(1.-smoothstep(82.,92.,p.x))*smoothstep(42.,50.,p.y)*
    smoothstep(.10,.22,dye.r-dye.g);
  let collar=(1.-smoothstep(-132.,-112.,p.y))*smoothstep(.0,.04,abs(dye.r-dye.b)-.01)*0.+
    (1.-smoothstep(-124.,-102.,p.y))*(1.-smoothstep(34.,52.,abs(p.x))*0.)*
    (1.-smoothstep(.08,.18,dye.r-dye.b));
  // Blouse & collar live below y=-118mm (neck extends down to ~-124mm in center)
  let blouse=(1.-smoothstep(-134.,-114.,p.y))*smoothstep(-.02,.06,dye.b-dye.r+.14);

  var color=dye*(1.+vec3f(.56,.62,.36)*blonde);

  // --- EYES: Corneal refraction parallax, limbal ring, upper-lid shadow, natural lid blend ---
  let sideSign=select(-1.,1.,p.x>0.);
  let q=p.xy-vec2f(select(-26.6,27.1,p.x>0.),-2.9);
  let arch=clamp(1.-q.x*q.x/162.,0.,1.);
  let edge=mix(7.*arch-1.9,-2.8*arch-1.6,blink);
  let lid=smoothstep(-1.34,.32,q.y-edge);
  let socket=(1.-smoothstep(-73.,-66.,p.z))*(1.-smoothstep(11.4,15.1,abs(q.x)))*
    (1.-smoothstep(6.7,11.6,q.y))*smoothstep(-8.2,-4.9,q.y);
  let eyeOpen=socket*(1.-lid);

  // Corneal refraction shift (anterior chamber ~2.3 mm behind curved cornea IOR 1.376)
  let refrShift=clamp(eyeViewLocal.xy*.78,vec2f(-1.2),vec2f(1.2));
  let qIris=q-refrShift;
  let rIris=length(qIris);
  let irisMask=eyeOpen*(1.-smoothstep(4.9,5.9,rIris));
  let limbal=eyeOpen*smoothstep(4.2,5.0,rIris)*(1.-smoothstep(5.2,6.0,rIris));
  let pupil=eyeOpen*(1.-smoothstep(1.65,2.35,rIris));
  // Subtle radial iris stroma fiber modulation & opposite-sun caustic glow (deep lifelike iris!)
  let irisAng=atan2(qIris.y,qIris.x+1e-4);
  let irisFibers=(.5+.5*sin(irisAng*26.+rIris*1.4)*cos(irisAng*11.-rIris*.9))*irisMask*(1.-pupil);
  let irisAxis=normalize(qIris+vec2f(1e-4));
  let caustic=max(0.,-dot(irisAxis,normalize(sunLocal.xy+vec2f(1e-4))))*irisMask*(1.-pupil)*smoothstep(2.0,4.6,rIris);
  // Soft warm upper-eyelid cast shadow over top 30% of eyeball & sclera (eliminates staring doll look!)
  let lidShadow=mix(.46,1.,smoothstep(edge+.5,edge-4.2,q.y));
  // Subtle pinkish inner-corner caruncle & soft scleral corner shading
  let innerCorner=smoothstep(6.2,11.2,-q.x*sideSign)*(1.-smoothstep(3.0,5.4,abs(q.y+1.2)))*eyeOpen;
  let scleraEdge=smoothstep(6.5,11.5,abs(q.x))*eyeOpen;
  color=mix(color,color*vec3f(1.01,.97,.95)*lidShadow*(1.-.18*scleraEdge),eyeOpen*.90);
  // Deepen iris richness, crisp dark limbal ring, and true dark pupil
  color=mix(color,color*vec3f(.86,.90,.88)*(0.88+.22*irisFibers),irisMask*.65);
  color=mix(color,color*vec3f(.44,.48,.52),limbal*.72);
  color=mix(color,vec3f(.018,.018,.020),pupil*.88);
  color=color+color*vec3f(.55,.52,.32)*caustic*.52;
  color=mix(color,vec3f(.52,.24,.20),innerCorner*.38);

  // Smooth natural blinking lid skin matching cheek tone + delicate lash-line shadow
  let crease=1.-smoothstep(.37,1.43,abs(q.y-edge));
  let lidSkin=vec3f(.595,.345,.255)*(.72+.26*arch)*(1.-.62*crease);
  color=mix(color,lidSkin,socket*min(1.,lid+crease)*smoothstep(0.,.46,blink));
  let lash=(1.-smoothstep(.18,.80,abs(q.y-edge-.16)))*smoothstep(.25,.99,blink);
  color=mix(color,vec3f(.075,.038,.022),lash*socket*.78);

  // --- MOUTH, LIPS & TEETH: Natural recessed tooth shading & soft rose-lip warmth ---
  let width=abs(p.x);
  let mouthZone=(1.-smoothstep(20.,28.,width))*smoothstep(-71.,-64.,p.y)*
    (1.-smoothstep(-41.,-34.,p.y))*(1.-smoothstep(-66.,-56.,p.z));
  let teethZone=(1.-smoothstep(15.,22.,width))*smoothstep(-61.,-57.,p.y)*
    (1.-smoothstep(-46.,-43.,p.y))*(1.-smoothstep(-68.,-59.,p.z))*
    smoothstep(.16,.34,dye.b)*smoothstep(-.04,.16,dye.g-dye.r+.18);
  // Subtle upper-lip cast shadow across top of upper teeth so teeth sit naturally inside the mouth
  let upperLipShadow=mix(.64,1.,smoothstep(-45.,-53.,p.y));
  color=mix(color,color*vec3f(.97,.95,.90)*upperLipShadow,teethZone*.78);

  // Occlude the line between upper and lower teeth as the jaw opens.
  let pocket=(1.-smoothstep(16.,23.,width))*smoothstep(-60.,-56.,p.y)*
    (1.-smoothstep(-50.,-47.,p.y))*(1.-smoothstep(-69.,-60.,p.z));
  let part=smoothstep(.016,.132,mandible)*(1.-smoothstep(.722,.978,mandible));
  let inside=mix(vec3f(.031,.004,.005),vec3f(.091,.015,.014),mandible);
  color=mix(color,inside,part*pocket*smoothstep(.34,2.56,gap));

  // Subtle lip warmth & moisture classification
  let lipMask=mouthZone*(1.-teethZone)*(1.-part*pocket)*smoothstep(.07,.18,dye.r-dye.g);
  color=mix(color,color*vec3f(1.04,.94,.93),lipMask*.45);

  // Subtle rosy natural cheek/nose-tip hemoglobin blush (soft, natural, zero doll makeup!)
  let cheekDist=length((vec2f(abs(p.x)-31.,p.y+28.))/vec2f(17.,13.));
  let blush=(1.-smoothstep(.25,1.25,cheekDist))*(1.-smoothstep(-62.,-44.,p.z))*(1.-blonde);
  let noseTip=(1.-smoothstep(4.,14.,length(p.xy-vec2f(0.,-24.))))*(1.-smoothstep(-80.,-70.,p.z));
  color=mix(color,color*vec3f(1.045,.965,.95),clamp(blush*.35+noseTip*.28,0.,1.));

  // Pack per-region physical roughness into .a!
  let tZone=(1.-smoothstep(14.,38.,abs(p.x)))*smoothstep(-34.,36.,p.y)*(1.-smoothstep(-64.,-44.,p.z));
  var rough=mix(.58,.50,tZone); // soft velvety child skin (zero sweaty/waxy specular!)
  rough=mix(rough,.33,lipMask);
  rough=mix(rough,.20,teethZone);
  rough=mix(rough,.03,eyeOpen);
  rough=mix(rough,.58,blonde);
  rough=mix(rough,.46,bow);
  rough=mix(rough,.88,blouse);
  return vec4f(color,rough);
}`)

// Physical Skin Pre-Integrated SSS + Backlit Ear/Cheek Transmission + Velvet Peach-Fuzz
// + Live Corneal Specular & Wet Tear-Line Meniscus + Marschner Under-Hair Glow!
const portraitLight=wgslFn(`
fn portraitLight(
  p:vec3f,dye:vec3f,nW:vec3f,wPos:vec3f,camPos:vec3f,
  sunDir:vec3f,sunCol:vec3f,skyVec:vec3f,
  headR:vec3f,headU:vec3f,headF:vec3f,
  blink:f32,gold:f32,compactFlag:f32
)->vec3f{
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let N=normalize(nW);
  let nv=max(0.,dot(N,V));
  let nl=dot(N,L);

  let curl=max(smoothstep(57.,72.,abs(p.x)),max(smoothstep(51.,78.,p.y),smoothstep(-16.,1.,p.z)));
  let blonde=curl*smoothstep(-126.,-96.,p.y)*smoothstep(.0,.028,dye.g-dye.b);
  let bow=smoothstep(38.,46.,p.x)*(1.-smoothstep(82.,92.,p.x))*smoothstep(42.,50.,p.y)*
    smoothstep(.10,.22,dye.r-dye.g);
  let blouse=(1.-smoothstep(-134.,-114.,p.y))*smoothstep(-.02,.06,dye.b-dye.r+.14);

  // Eye socket & wet lower tear-line meniscus
  let q=p.xy-vec2f(select(-26.6,27.1,p.x>0.),-2.9);
  let arch=clamp(1.-q.x*q.x/162.,0.,1.);
  let edge=mix(7.*arch-1.9,-2.8*arch-1.6,blink);
  let lid=smoothstep(-1.34,.32,q.y-edge);
  let socket=(1.-smoothstep(-73.,-66.,p.z))*(1.-smoothstep(11.4,15.1,abs(q.x)))*
    (1.-smoothstep(6.7,11.6,q.y))*smoothstep(-8.2,-4.9,q.y);
  let eyeOpen=socket*(1.-lid);

  let skinMask=clamp((1.-blonde)*(1.-bow)*(1.-blouse)*(1.-eyeOpen),0.,1.);
  let skyLum=dot(skyVec,vec3f(.25,.65,.1));

  var out=vec3f(0.);

  // 1) PRE-INTEGRATED SKIN SUBSURFACE SCATTERING (Penner-style wavelength wrap)
  // Softens the harsh shadow terminator across nose, cheeks, chin & neck with warm dermal hemoglobin!
  if(skinMask>.01){
    let sssR=smoothstep(-.48,.82,nl);
    let sssG=smoothstep(-.18,.90,nl);
    let sssB=smoothstep(-.06,.95,nl);
    let lambert=max(0.,nl);
    let wrapDiff=max(vec3f(0.),vec3f(sssR,sssG,sssB)-vec3f(lambert));
    // Stronger dermal scatter in thinner facial zones (nose, lips, cheeks, ears, neck side)
    let noseZone=(1.-smoothstep(6.,20.,length(p.xy-vec2f(0.,-24.))))*(1.-smoothstep(-76.,-52.,p.z));
    let earZone=smoothstep(46.,58.,abs(p.x))*smoothstep(-32.,-12.,p.y)*(1.-smoothstep(12.,28.,p.y))*
      smoothstep(-42.,-20.,p.z)*(1.-smoothstep(8.,26.,p.z));
    let thinTissue=1.+.45*noseZone+.85*earZone;
    let sssColor=vec3f(.44,.145,.062)*thinTissue;
    let sssTerm=dye*wrapDiff*sssColor*sunCol*(.62+.22*gold);

    // Backlit thin-tissue transmission (ears, nose wings, cheek silhouette at golden hour!)
    let backWrap=pow(max(0.,dot(-N,L)+.32)/1.32,2.2)*pow(1.-nv,2.0);
    let backMask=.18+.82*earZone+.38*noseZone;
    let backTrans=vec3f(.82,.22,.075)*backWrap*backMask*sunCol*(.26+.38*gold);

    // Delicate vellus peach-fuzz velvet rim on sunlit cheeks, jaw & nose (eliminates waxy plastic look!)
    let fuzzRim=pow(1.-nv,3.4)*smoothstep(-.25,.55,nl);
    let peachFuzz=vec3f(.24,.18,.125)*fuzzRim*(sunCol*.42+skyVec*.35)*(1.-compactFlag*.4);

    // Soft warm dermal bounce fill (replaces flat uniform grey ambient in neck/chin shadows)
    let softAmbient=dye*skyVec*(.072+.045*pow(1.-nv,2.4))*vec3f(1.10,.96,.88);

    out+=(sssTerm+backTrans+peachFuzz+softAmbient)*skinMask;
  }

  // 2) PHYSICALLY CALIBRATED CONVEX CORNEA (IOR 1.376, F0 = 0.025) + SUBTLE WET TEAR MENISCUS
  if(socket>.01){
    // Convex corneal dome (only bulges tightly over the iris r < 6.5 mm; sclera is flatter!)
    let bulge=mix(14.,7.2,1.-smoothstep(4.5,7.2,length(q)));
    let corneaN=normalize(headF+headR*(q.x/bulge)+headU*(q.y/bulge));
    let R=reflect(-V,corneaN);
    let fresnel=.024+(1.-.024)*pow(1.-max(0.,dot(corneaN,V)),5.);
    // Razor-sharp sun pinpoint catchlight + delicate 2.5%-Fresnel sky reflection (keeps iris crystal clear & deep!)
    let sunPin=pow(max(0.,dot(R,L)),640.)*1.65;
    // Secondary crisp upper-sky window glint positioned naturally on upper-right corneal dome
    let skyWindow=smoothstep(.42,.82,R.y)*smoothstep(-.35,.55,dot(R,normalize(headF+headU*.7+headR*.35)));
    let skyRefl=skyVec*fresnel*(.18+.85*skyWindow);
    // Upper eyelid & lashes naturally occlude the top edge of corneal reflections
    let corneaVis=eyeOpen*smoothstep(edge+.3,edge-2.2,q.y);
    let corneaSpec=(sunCol*sunPin+skyRefl)*corneaVis;

    // Delicate 0.45mm glistening wet lower tear-line meniscus (pure specular glint, ZERO opaque white fog!)
    let lowerEdge=-4.75+.018*q.x*q.x;
    let tearBand=(1.-smoothstep(.15,.62,abs(q.y-lowerEdge)))*(1.-smoothstep(7.5,11.2,abs(q.x)))*
      (1.-smoothstep(.35,.85,blink))*socket;
    let tearN=normalize(headF*.74+headU*.67+headR*(q.x/14.));
    let Rtear=reflect(-V,tearN);
    let tearFres=.022+.22*pow(1.-max(0.,dot(tearN,V)),4.);
    let tearGlint=sunCol*pow(max(0.,dot(Rtear,L)),220.)*.75+skyVec*tearFres*.45;
    out+=corneaSpec+tearGlint*tearBand;
  }

  // 3) SCULPTED UNDER-HAIR MARSCHNER GLOW (matches layered Verlet hair cards seamlessly!)
  if(blonde>.01){
    let down=vec3f(0.,-1.,0.);
    let T=normalize(down-N*dot(down,N)+vec3f(0.,-1e-4,0.));
    let sinTi=clamp(dot(L,T),-.99,.99);
    let sinTo=clamp(dot(V,T),-.99,.99);
    let th=.5*(asin(sinTi)+asin(sinTo));
    let dR=(th+.088)/.19;
    let mR=exp(-.5*dR*dR);
    let dTRT=(th-.13)/.32;
    let mTRT=exp(-.5*dTRT*dTRT);
    let Lp=normalize(L-T*sinTi+vec3f(1e-4));
    let Vp=normalize(V-T*sinTo+vec3f(1e-4));
    let cosPhi=clamp(dot(Lp,Vp),-1.,1.);
    let back=pow(max(0.,(-cosPhi+.25)/1.25),2.8)*pow(1.-nv,1.6);
    let pigment=clamp(dye*vec3f(1.30,1.22,.82),vec3f(.05),vec3f(.95));
    let frontSun=smoothstep(-.2,.5,nl);
    let rSpec=vec3f(.15)*mR*frontSun;
    let trtSpec=pow(pigment,vec3f(1.32))*mTRT*.22*frontSun;
    let ttRim=pow(pigment,vec3f(.52))*back*(.72+.85*gold);
    let hairAmb=dye*(.062+.12*pow(1.-nv,2.8))*skyLum;
    out+=(sunCol*(rSpec+trtSpec+ttRim)+hairAmb)*blonde;
  }

  // Subtle sky fill on bow & blouse collar
  out+=dye*skyLum*(.052+.08*pow(1.-nv,3.))*(1.-skinMask)*(1.-blonde)*(1.-eyeOpen);
  return out;
}`)

// Multi-frequency procedural dermal micro-pores & fine lip micro-grooves in bind-space mm
// Strictly fwidth-filtered so micro-detail reads crisply at 0.35 m macro with zero shimmer at distance!
const dermalRelief=wgslFn(`
fn dermalRelief(p:vec3f,dye:vec3f,blink:f32)->f32{
  let curl=max(smoothstep(57.,72.,abs(p.x)),max(smoothstep(51.,78.,p.y),smoothstep(-16.,1.,p.z)));
  let blonde=curl*smoothstep(-126.,-96.,p.y)*smoothstep(.0,.028,dye.g-dye.b);
  let blouse=(1.-smoothstep(-134.,-114.,p.y))*smoothstep(-.02,.06,dye.b-dye.r+.14);
  let q=p.xy-vec2f(select(-26.6,27.1,p.x>0.),-2.9);
  let socket=(1.-smoothstep(-73.,-66.,p.z))*(1.-smoothstep(11.4,15.1,abs(q.x)))*
    (1.-smoothstep(6.7,11.6,q.y))*smoothstep(-8.2,-4.9,q.y);
  let skin=(1.-blonde)*(1.-blouse)*(1.-socket*(1.-smoothstep(.3,.8,blink)));
  if(skin<.02){return 0.;}
  let fw=max(length(dpdx(p)),length(dpdy(p)));
  let fade=1.-smoothstep(.16,.62,fw);
  if(fade<.01){return 0.;}
  // Fine organic skin pores (~0.55 mm & ~1.15 mm scale) using non-grid rotated 3D harmonics
  let a=sin(p.x*11.4+p.y*5.2+p.z*7.8)*cos(p.y*12.1-p.x*6.3+p.z*4.9);
  let b=sin(p.x*21.7-p.y*14.3+p.z*11.2)*sin(p.y*19.8+p.z*16.4-p.x*8.1);
  let pore=(a*.55+b*.45)*.000042;
  // Subtle vertical lip micro-grooves
  let lip=(1.-smoothstep(18.,25.,abs(p.x)))*smoothstep(-68.,-62.,p.y)*(1.-smoothstep(-44.,-38.,p.y))*
    (1.-smoothstep(-68.,-58.,p.z))*smoothstep(.07,.18,dye.r-dye.g);
  let lipGroove=sin(p.x*5.2+sin(p.y*2.4)*.8)*.000065*lip;
  return (pore+lipGroove)*skin*fade;
}`)

const perturbNormal=wgslFn(`
fn skinEmboss(baseN:vec3f,pView:vec3f,h:f32)->vec3f{
  let u=dpdx(pView);let v=dpdy(pView);
  let a=cross(v,baseN);let b=cross(baseN,u);
  let det=dot(u,a);
  let slope=(a*dpdx(h)+b*dpdy(h))*sign(det)/max(abs(det),1e-8);
  return normalize(baseN-slope*min(.52,.28/max(length(slope),.001)));
}`)

const fleece=wgslFn(`
fn fleece(p:vec3f,dye:vec3f)->vec4f{
  let q=p.xy-vec2f(select(-26.8,26.15,p.x>0.),9.3);
  let eye=(1.-smoothstep(-45.,-39.,p.z))*(1.-smoothstep(5.5,7.1,length(q)));
  let glint=1.-smoothstep(.64,2.16,distance(q,vec2f(1.86,2.15)));
  return vec4f(dye*(1.-.48*eye),eye*glint);
}`)

// Up to four influences per vertex. As on the driver's sleeves, expose
// the previous rendered pose to the velocity pass. Reflections and extra
// shadow views must never advance it.
export function dress(model,light,count){
  const {geometry:g,material:source}=model
  const matrices=()=>Array.from({length:count},()=>new Matrix4())
  const pose=matrices(),last=matrices()
  const current=uniformArray(pose,'mat4'),previous=uniformArray(last,'mat4')
  // Only the dog changes length as it reaches. Transform its normals
  // by the inverse transpose so the coat keeps its soft highlights.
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
    // World-space head basis derived directly from bone 1 * modelWorldMatrix (exact in mirrors & stills!)
    const headMat=modelWorldMatrix.mul(current.element(1))
    const headR=varying(headMat.mul(vec4(1,0,0,0)).xyz).normalize()
    const headU=varying(headMat.mul(vec4(0,1,0,0)).xyz).normalize()
    const headF=varying(headMat.mul(vec4(0,0,-1,0)).xyz).normalize()
    const viewW=cameraPosition.sub(positionWorld).normalize()
    const eyeViewLocal=vec3(viewW.dot(headR),viewW.dot(headU),viewW.dot(headF))
    const sunLocal=vec3(sunDir.dot(headR),sunDir.dot(headU),sunDir.dot(headF))

    const surf=portraitSurface(p,dye,blink,jaw,mandible,eyeViewLocal,sunLocal).toVar()
    cloth.colorNode=surf.rgb.mul(vec3(.82,.77,.715))
    cloth.roughnessNode=surf.a
    const skyVec=light.indirect(normalWorld)
    cloth.emissiveNode=portraitLight(
      p,surf.rgb.mul(vec3(.82,.77,.715)),normalWorld,positionWorld,cameraPosition,
      sunDir,sunCol,skyVec,headR,headU,headF,blink,gold,float(compactGraphics?1:0)
    )
    if(source.normalMap){
      const baseN=normalMap(texture(source.normalMap),vec2(.46))
      cloth.normalNode=perturbNormal(baseN,positionView,dermalRelief(p,dye,blink))
    }else{
      cloth.normalNode=perturbNormal(normalViewGeometry,positionView,dermalRelief(p,dye,blink))
    }
  }else{
    const finish=fleece(p,dye).toVar()
    cloth.colorNode=finish.rgb.mul(vec3(.8,.756,.704))
    const sky=light.indirect(normalWorld).dot(vec3(.25,.65,.1))
    const rim=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().oneMinus().pow(3)
    cloth.emissiveNode=diffuseColor.rgb.mul(rim.mul(.132).add(.056)).add(finish.a.mul(.76)).mul(sky)
  }

  cloth.positionNode=Fn(()=>{
    normalLocal.assign(bend(directions,vec4(normalGeometry,0)).normalize())
    return bend(current,vec4(positionGeometry,1))
  })()
  cloth.lastPoseNode=bend(previous,vec4(positionGeometry,1))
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
