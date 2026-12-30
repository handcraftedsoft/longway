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
  let window=min(-min(port+.4,arch),-a.z-3.8);
  let line=max(window,cut.x*32.);
  let aa=clamp(fwidth(line)*.48,.22,1.6);
  let opening=smoothstep(-aa,aa,line);
  let bound=1.-smoothstep(.75,1.85+aa,abs(line+1.65));
  // Thumb coordinates matched directly to delivered coat.glb (ax 42..79, ay 36..48, az 27..47)
  let thumb=smoothstep(22.,31.,a.y)*(1.-smoothstep(83.,92.,a.x));
  let arc=a.y-42.8-.24*(a.x-69.5);
  let bed=vec2f(arc/6.2+(a.z-33.5)*.028,(a.x-68.8+arc*.18)/7.6);
  let nailUV=mix(cut.yz*4.,bed,thumb);
  let nailEdge=length(pow(abs(nailUV),vec2f(1.42)))+thumb*smoothstep(41.,44.5,a.z)*2.;
  let nail=(1.-smoothstep(.78,1.08,nailEdge))*smoothstep(.34,.70,cut.x)*opening;
  return vec4f(line,opening,nail,bound);
}`)

// Authentic vintage honey-cognac peccary leather driving gloves + cohesive dark charcoal wool sweater
const textile=wgslFn(`
fn hideAndCotton(
  p:vec3f,base:vec3f,grainS:vec3f,knit:vec3f,
  arm:vec3f,hand:vec3f,leather:f32,cut:vec3f,mask:vec4f
)->vec4f{
  let line=mask.x;
  let opening=mask.y;
  let nail=mask.z;
  let bound=mask.w;

  // Authentic peccary vent layout: single clean rows of perforations along finger backs & dorsal panel
  // (eliminates burlap all-over polka-dot noise!).
  let dx=dpdx(hand);let dy=dpdy(hand);
  let hP=hand*1000.;
  let pebScale=max(length(dx),length(dy))*1000.;
  let pebFade=1.-smoothstep(.30,1.25,pebScale);
  let g1=sin(hP.x*2.1+sin(hP.y*1.7+hP.z*1.2)*1.05)*cos(hP.y*2.3-sin(hP.x*1.5-hP.z*1.4)*1.05);
  let g2=sin(hP.x*4.4-hP.y*3.5+hP.z*3.9)*cos(hP.y*4.7+hP.x*3.8-hP.z*3.1);
  let pebble=(g1*.62+g2*.38)*pebFade;
  let grain=clamp(.92+.72*(grainS.g-.49)+.68*(grainS.r-.51)+.14*pebble,.52,1.52);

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

  // Dorsal three-point traditional darts & fine tonal waxed-thread hand-sewn outseams
  let back=(1.-smoothstep(-.012,.001,hand.z))*smoothstep(.014,.024,hand.x)*(1.-smoothstep(.069,.082,hand.x));
  let stripes=abs(fract((hand.y+.006)/(max(.012,hand.x*.092+.019)))-.5);
  let dart=back*(1.-smoothstep(.018,.055,stripes))*(1.-smoothstep(.032,.048,abs(hand.y)));
  let stitchDash=fract(380.*hand.x);
  let rope=1.-smoothstep(.12,.32,abs(stitchDash-.5));
  let needleHole=(1.-smoothstep(.02,.08,abs(stitchDash-.14)))+(1.-smoothstep(.02,.08,abs(stitchDash-.86)));

  let fingerPitch=abs(fract((hand.y+.0085)/.0182)-.5);
  let fingerSide=(1.-smoothstep(.018,.056,fingerPitch))*smoothstep(.066,.086,hand.x)*(1.-smoothstep(.008,.024,abs(hand.z)));
  let fingerStitch=fingerSide*(1.-smoothstep(.12,.32,abs(fract(400.*hand.x)-.5)));
  let cuffStitch=welt*smoothstep(.05,.62,sin(2400.*hand.y))*.65+strapEdge*smoothstep(.05,.62,sin(2200.*hand.y))*.50;
  let seamLine=max(max(max(dart,welt),fingerSide*.85),strapEdge*.55);
  let threadInHide=saturate(dart*rope*.72+cuffStitch*.65+fingerStitch*.72);
  let puncture=saturate(dart*needleHole*.48);

  // Clean authentic single-row vent holes on finger backs (matches ex_peccary.jpg)
  let dorsalFace=(1.-smoothstep(-.008,.002,hand.z));
  let ventX=fract((hP.x-54.)/6.8)-.5;
  let ventRow=clamp(round((hP.y+1.)/18.),-2.,1.);
  let ventY=hP.y+1.-18.*ventRow;
  let fingerVent=(1.-smoothstep(.75,1.28,length(vec2f(ventX*6.8,ventY))))*
    dorsalFace*smoothstep(56.,60.,hP.x)*(1.-smoothstep(71.,74.,hP.x))*(1.-seamLine)*(1.-strapBand);
  // Subtle paired vent dots near dorsal keyhole sides
  let sideVent=(1.-smoothstep(.65,1.15,length(vec2f(hP.x-51.,abs(hP.y+4.)-23.))))*dorsalFace;
  let hole=saturate(max(fingerVent,sideVent))*smoothstep(.008,.015,cuffLine)*(1.-opening);

  // Anatomical tension & compression creases across MCP knuckles, wrist & thumb web
  let knuckleZone=smoothstep(.046,.064,hand.x)*(1.-smoothstep(.092,.112,hand.x))*(1.-smoothstep(-.004,.014,hand.z));
  let knuckleFold=(.60*sin(hand.x*265.+sin(hand.y*115.)*1.8)+.40*sin(hand.x*420.-hand.y*80.))*knuckleZone;
  let wristZone=smoothstep(.006,.020,hand.x)*(1.-smoothstep(.038,.055,hand.x))*(1.-smoothstep(-.006,.012,hand.z));
  let wristFold=sin(hand.x*310.+sin(hand.y*75.)*1.4)*wristZone;
  let thumbWeb=smoothstep(.018,.044,hand.y)*smoothstep(.028,.056,hand.x)*(1.-smoothstep(.076,.096,hand.x));
  let webFold=sin((hand.x+hand.y*.7)*360.+cos(hand.z*190.)*1.2)*thumbWeb;
  let gloveCrease=knuckleFold*1.12+wristFold*.84+webFold*.95;

  let palmWrap=smoothstep(.018,-.028,hand.z);
  let rimContact=smoothstep(.006,-.026,hand.z)*smoothstep(.062,.108,hand.x);
  // Rich warm vintage honey-cognac peccary leather (matched to ex_peccary.jpg)
  let cognacPeak=vec3f(.285,.118,.032);
  let espressoDark=vec3f(.085,.030,.008);
  let gloveBase=mix(espressoDark,cognacPeak,clamp(.46+.44*palmWrap+.18*knuckleZone-.14*strapBand,0.,1.));
  let creaseDark=1.+.18*gloveCrease-.34*max(0.,-gloveCrease);
  let cuffDarken=1.-.45*(1.-smoothstep(.001,.009,cuffLine));
  var stitchedHide=gloveBase*grain*(.90+.44*(knit.r-.54))*creaseDark*cuffDarken
    *(1.-.86*hole)*(1.-.62*seamLine)*(1.-.48*puncture)*(1.-.26*rimContact);
  stitchedHide=mix(stitchedHide,vec3f(.068,.052,.034)*(.85+.35*smoothstep(.0042,.0,snapD)),snapStud);
  stitchedHide=stitchedHide*(1.-.45*snapRim);
  // Subtle tonal waxed chestnut-tan hand-sewn saddle stitches (matched to ex_peccary.jpg, zero cartoon white dashes!)
  let linenThread=vec3f(.31,.18,.088)*(.86+.26*grain);
  let glove=mix(stitchedHide,linenThread,saturate(threadInHide*.68));
  let peel=.00046*(grainS.g+grainS.r-1.)+.00022*pebble+.00040*gloveCrease
    -.00050*hole-.00052*seamLine+.00044*threadInHide+.00038*snapStud-.00030*snapRim;

  // Exposed fingertips, 3D-recessed dorsal keyhole skin & anatomical thumb/nail bed
  let a=hand*1000.;
  let aa=clamp(fwidth(line)*.48,.22,1.6);
  let edgeInset=1.-smoothstep(.18,1.45+aa,abs(line+.20));
  let pressure=smoothstep(-.3,4.2,line);
  let thumb=smoothstep(22.,31.,a.y)*(1.-smoothstep(83.,92.,a.x));
  let arc=a.y-42.8-.24*(a.x-69.5);
  let bed=vec2f(arc/6.2+(a.z-33.5)*.028,(a.x-68.8+arc*.18)/7.6);
  let nailUV=mix(cut.yz*4.,bed,thumb);
  let nailEdge=length(pow(abs(nailUV),vec2f(1.42)))+thumb*smoothstep(41.,44.5,a.z)*2.;
  let lunula=(1.-smoothstep(.22,.56,length(vec2f(nailUV.x*.85,nailUV.y+.70))))*nail;
  let border=1.-smoothstep(.04,.30,abs(nailEdge-1.));
  let freeEdge=smoothstep(.60,.94,nailUV.y)*nail;

  // Crisp IP-joint horizontal skin creases across thumbs & exposed knuckles
  let joint=mix(32.*(cut.x-.5),a.x-54.8+.20*arc,thumb)+.75*sin(a.y*.62)+.35*knit.r;
  let fold=(1.-smoothstep(.08,.68,abs(fract(.50*joint)-.5)*2.))*(1.-smoothstep(.4,6.5,abs(joint)))*smoothstep(.10,.26,cut.x);
  // Anatomical metacarpal tendons, subtle dorsal veins & micro skin texture inside recessed keyhole
  let tendon=.5+.5*cos((a.y+4.)*.44+sin(a.x*.09)*.6);
  let vein=1.-smoothstep(.55,2.2,abs(a.y+2.+5.5*sin(a.x*.12)-.18*(a.x-40.)));
  let keyholeMask=(1.-smoothstep(18.,24.,length((a.xy-vec2f(41.,-5.))*vec2f(1.3,0.85))));
  let skinPore=(.55*sin(a.x*11.+a.y*6.)*cos(a.y*11.-a.x*5.)+.45*sin(a.x*19.-a.z*14.))*pebFade;
  let skinTone=.84+.14*pressure+.28*(knit.g-.36)+.28*(grainS.r-.49)+.09*skinPore-(.16*(1.-tendon)*keyholeMask);
  let baseSkin=vec3f(.255,.134,.082)*skinTone*(1.-.42*fold)*(1.-.22*rimContact);
  let pink=mix(baseSkin,baseSkin*vec3f(.86,.93,.98),vein*keyholeMask*.24);
  // Crisp readable thumbnail with subtle lunula, free edge, and lateral nail-fold border
  let nailCol=vec3f(.44,.28,.23)+freeEdge*vec3f(.19,.16,.13)+lunula*vec3f(.12,.10,.085);
  let warm=mix(pink,nailCol,nail)*(1.-.46*border);

  // Soft cast shadow from the real 3D rolled leather cuff lip into recessed dorsal keyhole & knuckle ports
  let cuffShadow=1.-.54*(1.-smoothstep(0.,4.2,line))*opening;
  // Tonal rolled leather piping edge (zero cartoon white dashed line around keyhole!)
  let pipingTone=glove*mix(vec3f(1.),vec3f(.72,.64,.56),bound);
  let leatherTip=pipingTone;
  let tint=mix(leatherTip,warm*cuffShadow,opening)*(1.-.48*edgeInset);
  let fingertip=(.00018*(grainS.r+grainS.g-1.)+.00009*skinPore-.00044*fold+.00028*tendon*keyholeMask)*(1.-nail)
    +.00055*nail-.00032*border-.00042*(1.-pressure);
  let stepHeight=mix(peel,fingertip,opening)+.00085*bound-.00058*edgeInset;

  // Cohesive dark charcoal wool knit sweater across BOTH sleeves AND torso (zero wetsuit / chalk blowout!)
  let angle=atan2(arm.y,arm.x+.00001);
  let armWeight=(1.-smoothstep(.07,.105,length(arm.xy)))*smoothstep(-.235,-.145,arm.z);
  let d=arm.z+.002*sin(angle*3.)+.001*sin(angle*5.);
  let cuff=armWeight*smoothstep(-.052,-.05,d);
  let rib=.5+.36*cos(64.*angle)+.14*cos(128.*angle+sin(d*420.)*1.2);
  let hem=1.-smoothstep(.0009,.0022,abs(d+.051));
  let thread=(1.-smoothstep(.00025,.00061,abs(d+.0543)))*smoothstep(-.94,-.4,cos(65.*angle));
  let crease=.58*sin(173.*d+3.1*sin(angle*2.)+.92*knit.g)+.42*sin(259.*d+1.41*sin(angle*3.));
  // Fine torso wool knit weave active everywhere (not multiplied away by armWeight!)
  let torsoKnit=.5+.30*sin(p.x*1180.+sin(p.y*420.)*.6)+.20*cos(p.y*1290.+p.z*710.);
  let warp=sin(p.y*3105.-1312.*p.x)*sin(1183.*p.y+3098.*p.z);
  let relief=.00056*crease*armWeight+.00014*rib*cuff-.00040*hem+.00015*thread+.000065*(torsoKnit-.5)*(1.-armWeight);
  let cloth=.86+.12*crease*armWeight+.10*(torsoKnit-.5)+.10*warp+.46*(knit.g-.53)+.36*(grainS.r-.5);
  // Keep sweater knit uniformly dark charcoal across forearm and torso (eliminates pale sleeve band!)
  let clampedBaseG=clamp(base.g,.02,.085);
  let collarFix=smoothstep(.88,.945,p.y)*(1.-leather);
  let safeBaseG=mix(clampedBaseG,.062,collarFix);
  let neckCavity=1.-.38*smoothstep(.915,.985,p.y)*(1.-leather);
  let coat=vec3f(.024,.023,.022)*cloth*(.72+1.25*safeBaseG)*neckCavity
    *(1.-cuff*(.22-.14*rib))*(1.+armWeight*(thread*.76-.36*hem));
  return vec4f(mix(coat,tint,leather),mix(relief+.000020*warp,stepHeight,leather));
}`)

// Pre-integrated fingertip/knuckle skin SSS + crisp nail spec + worn peccary sheen
const gloveSSS=wgslFn(`
fn gloveSSS(
  nW:vec3f,wPos:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f,
  flesh:f32,nail:f32,gloves:f32,cavity:f32
)->vec3f{
  if(gloves<.01){return vec3f(0.,0.,0.);}
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let nl=dot(N,L);
  let nv=max(0.,dot(N,V));
  let wrap=max(vec3f(0.),vec3f(smoothstep(-.44,.82,nl),smoothstep(-.16,.90,nl),smoothstep(-.05,.95,nl))-vec3f(max(0.,nl)));
  let skinGlow=vec3f(.20,.076,.034)*wrap*sunCol*flesh*(1.-nail*.7)*cavity*.24;
  let H=normalize(L+V);
  let nailSpec=sunCol*pow(max(0.,dot(N,H)),110.)*.48*nail*cavity;
  let hideRim=pow(1.-nv,3.2)*smoothstep(-.15,.65,nl)*gloves*(1.-flesh)*cavity;
  let leatherSheen=vec3f(.20,.095,.036)*hideRim*sunCol*.46;
  return skinGlow+nailSpec+leatherSheen;
}`)

const folds=wgslFn(`
fn sleeveNormal(n:vec3f,p:vec3f,height:f32)->vec3f{
  let u=dpdx(p); let v=dpdy(p);
  let a=cross(v,n); let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(height)+b*dpdy(height))*sign(det)/max(abs(det),1.e-8);
  return normalize(n-slope*min(.85,.44/max(length(slope),.001)));
}`)

// Driver head SSS strictly gated away from dark crown & back hair (zero orange speckles!)
const driverHeadShade=wgslFn(`
fn driverHead(
  p:vec3f,dye:vec3f,nW:vec3f,wPos:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f
)->vec4f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let nl=dot(N,L);
  let nv=max(0.,dot(N,V));
  // Strict geometric + chroma hair mask: crown (y>0.185) and back-of-head (z<-0.01 && y>0.085) are ALWAYS hair!
  let geoHair=max(smoothstep(.185,.208,p.y),smoothstep(.008,-.022,p.z)*smoothstep(.085,.115,p.y));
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
  let hairSpec=vec3f(.038,.036,.035)*pow(sqrt(max(0.,1.-th*th)),22.)*smoothstep(-.15,.6,nl)*hair*sunCol*.45;
  let rough=mix(.52,.66,hair);
  return vec4f(sss+earGlow+hairSpec,rough);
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
  // Clean matte dark-charcoal knit crewneck collar bridging the eased coat shoulder rim around the neck
  const geo=new T.TorusGeometry(0.070,0.0155,12,40)
  const p=geo.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)*1.12
    const y=p.getY(i)*1.15
    const z=p.getZ(i)*0.78
    p.setXYZ(i,x,y,z)
  }
  geo.rotateX(Math.PI/2-0.14)
  geo.computeVertexNormals()
  const mat=new T.MeshStandardMaterial({color:0x0e0e0d,roughness:0.95,metalness:0})
  const band=new T.Mesh(geo,mat)
  band.name='DriverCollar'
  band.position.set(-0.333,0.965,0.228)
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
  const hair=driverHair(top,sceneLight)
  const collar=collarBand()
  passenger.add(jacket,look,collar)
  const turn=gripPose(jacket),hold=propGrip(jacket),reach=gestures(jacket)
  const local=uniform(new T.Vector4(...jacket.position,jacket.scale.x))
  const old=jacket.material
  const coat=new T.MeshStandardNodeMaterial({side:T.DoubleSide})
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
  coat.maskNode=inside.lessThan(.5).or(varying(weight.xyz.dot(vec3(1))).greaterThan(.19)).or(varying(rest.y).lessThan(.866))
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
  const cuts=varying(vec3(...positionDeltas.map(n=>n.w)))
  // Single palm-aligned grain fetch (replaces dual grainA+grainB fetches!)
  const grainS=texture(a.hide,hand.xy.add(hand.z.mul(0.65)).mul(11.0)).rgb
  const mask=gloveMask(hand,cuts,gloves).toVar() // (line, opening, nail, bound)
  const fabric=textile(point,dyed,grainS,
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
  const skinNailRough=nail.mix(float(.48),float(.16))
  const gloveRough=flesh.mix(leatherRough,skinNailRough)
  coat.roughnessNode=gloves.mix(
    dyed.r.smoothstep(.07,.48).mul(-.06).add(.93),
    gloveRough
  ).clamp(.16,.95)

  const skylight=cabinLight(body,cube)
  const sunDir=sceneLight?.dir??uniform(new T.Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=sceneLight?.sunColor??uniform(new T.Vector3(1.5,1.25,0.9))
  const leatherPolish=skylight.polish(4.2,.0050,.034).mul(gloves).mul(flesh.oneMinus()).mul(inside).mul(light)
  const fingerBounce=skylight.bounce.mul(flesh).mul(light).mul(vec3(.028,.0075,.0038))
  coat.emissiveNode=leatherPolish.add(fingerBounce).add(
    gloveSSS(normalWorld,positionWorld,cameraPosition,sunDir,sunCol,flesh,nail,gloves,light)
  )
  coat.normalNode=folds(normalMap(texture(old.normalMap),vec2(.52)),positionView,fabric.a)
  jacket.material=coat
  jacket.castShadow=jacket.receiveShadow=true

  top.traverse(m=>{
    if(!m.isMesh||m===hair.mesh)return
    const src=m.material
    if(src?.map){
      const headMat=new T.MeshStandardNodeMaterial({
        map:src.map,normalMap:src.normalMap??null,roughness:.54,metalness:0,side:T.FrontSide
      })
      const headDye=texture(src.map,uv()).rgb.mul(vec3(.735,.668,.618))
      const hs=driverHeadShade(varying(positionGeometry),headDye,normalWorld,positionWorld,cameraPosition,sunDir,sunCol).toVar()
      headMat.colorNode=headDye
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
