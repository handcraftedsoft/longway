import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three/webgpu'
import {wgslFn,Fn,attribute,cameraPosition,uniform,varying,cubeTexture,reflectVector,vec3,vec4,
  texture,uv,positionGeometry,positionWorld,normalGeometry,normalLocal,normalMap,normalWorld,
  positionView,vec2,float} from 'three/tsl'
import {gripPose,armShader,armSlots,hub,fingerWeights} from './grip.js'
import {gestures} from './reaches.js'
import {propGrip} from './intro/grasp.js'
import {cabinLight} from './cabin-light.js'

const arm=wgslFn(armShader)

// Keep the perforations, peccary grain, knuckle creases, stitching, cuff snap
// and wool ribs in the rest pose so every micro-detail follows animated fingers
// and normals without sliding or UV stretching.
const textile=wgslFn(`
fn hideAndCotton(
  p:vec3f,base:vec3f,grainA:vec3f,grainB:vec3f,knit:vec3f,
  arm:vec3f,hand:vec3f,leather:f32,cut:vec3f
)->vec4f{
  // Tri-planar palm-axis projection for perforations & peccary leather grain
  // so fingers, thumb and dorsal palm have uniform isotropic leather pores (zero slit stretch!).
  let local=hand*223.;
  let dx=dpdx(hand);let dy=dpdy(hand);
  let normal=abs(normalize(cross(dx,dy)+vec3f(1.e-16)));
  let weight=pow(normal,vec3f(7.));
  let wSum=max(.001,dot(weight,vec3f(1.)));
  let u=fract(local.yzx+.5*floor(local.zxy))-.5;
  let v=fract(local.zxy)-.5;
  let radial=sqrt(u*u+v*v);
  let film=1.-smoothstep(.194,.667,max(length(dx),length(dy))*223.);
  let clip=1.-smoothstep(vec3f(.092),vec3f(.176),radial);
  let inset=dot(clip,weight)/wSum;

  // Multi-scale pebbled peccary hide grain: blends dual-axis hide scan + fine organic leather pores
  let pebScale=max(length(dx),length(dy))*1000.;
  let pebFade=1.-smoothstep(.28,1.15,pebScale);
  let hP=hand*1000.; // millimetres in palm frame
  let g1=sin(hP.x*2.4+sin(hP.y*1.9+hP.z*1.3)*1.1)*cos(hP.y*2.6-sin(hP.x*1.7-hP.z*1.5)*1.1);
  let g2=sin(hP.x*5.1-hP.y*3.7+hP.z*4.2)*cos(hP.y*5.4+hP.x*4.1-hP.z*3.3);
  let pebble=(g1*.62+g2*.38)*pebFade;
  let scanGrain=mix(grainA,grainB,clamp(normal.x+normal.y*.5,0.,1.));
  let grain=clamp(.88+.88*(scanGrain.g-.49)+.82*(scanGrain.r-.51)+.18*pebble,.42,1.68);

  // Turned wrist cuff welt + wrist closure strap & antique dark-brass snap stud
  let cuffLine=hand.x+.085*hand.y+.0022*sin(109.*hand.y);
  let welt=(1.-smoothstep(.0005,.0022,abs(cuffLine)))*smoothstep(-.028,-.018,arm.z);
  let strapBand=(1.-smoothstep(.006,.0095,abs(hand.x-.014)))*(1.-smoothstep(.014,.020,abs(hand.y+.003)))*
    (1.-smoothstep(-.009,.002,hand.z));
  let strapEdge=(1.-smoothstep(.0005,.0016,abs(abs(hand.x-.014)-.0078)))*
    (1.-smoothstep(.013,.019,abs(hand.y+.003)))*(1.-smoothstep(-.009,.002,hand.z));
  let snapD=length(vec2f(hand.x-.014,hand.y+.002));
  let snapStud=(1.-smoothstep(.0042,.0052,snapD))*(1.-smoothstep(-.009,.001,hand.z));
  let snapRim=(1.-smoothstep(.0004,.0012,abs(snapD-.0046)))*(1.-smoothstep(-.009,.001,hand.z));

  // Dorsal three-point traditional driving glove darts + hand-sewn saddle stitches
  let back=(1.-smoothstep(-.012,.001,hand.z))*smoothstep(.014,.024,hand.x)*(1.-smoothstep(.069,.082,hand.x));
  let stripes=abs(fract((hand.y+.006)/(max(.012,hand.x*.092+.019)))-.5);
  let dart=back*(1.-smoothstep(.024,.078,stripes))*(1.-smoothstep(.032,.048,abs(hand.y)));
  let stitchDash=fract(340.*hand.x);
  let rope=1.-smoothstep(.12,.38,abs(stitchDash-.5));
  let needleHole=(1.-smoothstep(.02,.10,abs(stitchDash-.16)))+(1.-smoothstep(.02,.10,abs(stitchDash-.84)));

  // Raised hand-sewn finger-side outseams (whipstitching with needle dimples)
  let fingerPitch=abs(fract((hand.y+.0085)/.0182)-.5);
  let fingerSide=(1.-smoothstep(.020,.068,fingerPitch))*smoothstep(.068,.086,hand.x)*(1.-smoothstep(.008,.024,abs(hand.z)));
  let fingerStitch=fingerSide*(1.-smoothstep(.14,.38,abs(fract(375.*hand.x)-.5)));
  let cuffStitch=welt*smoothstep(-.2,.45,sin(2400.*hand.y))+strapEdge*smoothstep(-.2,.45,sin(2200.*hand.y))*.55;
  let seamLine=max(max(max(dart,welt),fingerSide*.88),strapEdge*.55);
  let threadInHide=saturate(dart*rope+cuffStitch*.72+fingerStitch);
  let puncture=saturate(dart*needleHole*.55);
  let hole=inset*film*(1.-seamLine)*(1.-strapBand)*smoothstep(.008,.015,cuffLine);

  // Anatomical tension & compression leather creases across MCP knuckles, dorsal wrist & thumb web!
  let knuckleZone=smoothstep(.046,.064,hand.x)*(1.-smoothstep(.092,.112,hand.x))*(1.-smoothstep(-.004,.014,hand.z));
  let knuckleFold=(.60*sin(hand.x*265.+sin(hand.y*115.)*1.8)+.40*sin(hand.x*420.-hand.y*80.))*knuckleZone;
  let wristZone=smoothstep(.006,.020,hand.x)*(1.-smoothstep(.038,.055,hand.x))*(1.-smoothstep(-.006,.012,hand.z));
  let wristFold=sin(hand.x*310.+sin(hand.y*75.)*1.4)*wristZone;
  let thumbWeb=smoothstep(.018,.044,hand.y)*smoothstep(.028,.056,hand.x)*(1.-smoothstep(.076,.096,hand.x));
  let webFold=sin((hand.x+hand.y*.7)*360.+cos(hand.z*190.)*1.2)*thumbWeb;
  let gloveCrease=knuckleFold*1.12+wristFold*.84+webFold*.95;

  let palmWrap=smoothstep(.018,-.028,hand.z);
  let rimContact=smoothstep(.006,-.026,hand.z)*smoothstep(.062,.108,hand.x);
  // Warm vintage cognac-chestnut peccary driving leather (distinctly readable grain, seams & creases!)
  let cognacPeak=vec3f(.215,.089,.028);
  let espressoDark=vec3f(.082,.029,.0090);
  let gloveBase=mix(espressoDark,cognacPeak,clamp(.42+.52*palmWrap+.20*knuckleZone-.14*strapBand,0.,1.));
  let creaseDark=1.+.20*gloveCrease-.32*max(0.,-gloveCrease);
  // Clean dark leather hem at wrist cuff boundary (eliminates thin pale sweater transition line!)
  let cuffDarken=1.-.42*(1.-smoothstep(.001,.009,cuffLine));
  var stitchedHide=gloveBase*grain*(.88+.52*(knit.r-.54))*creaseDark*cuffDarken
    *(1.-.82*hole)*(1.-.58*seamLine)*(1.-.44*puncture)*(1.-.26*rimContact);
  // Matte dark gunmetal/antique-brass wrist snap button
  stitchedHide=mix(stitchedHide,vec3f(.055,.046,.038)*(.85+.35*smoothstep(.0042,.0,snapD)),snapStud);
  stitchedHide=stitchedHide*(1.-.45*snapRim);
  let linenThread=vec3f(.35,.23,.115)*(.86+.28*grain);
  let glove=mix(stitchedHide,linenThread,saturate(threadInHide*.82));
  let peel=.00042*(scanGrain.g+scanGrain.r-1.)+.00026*pebble+.00038*gloveCrease
    -.00046*hole-.00048*seamLine+.00048*threadInHide+.00038*snapStud-.00030*snapRim;

  // Spring driving gloves: 4 oval knuckle ports, dorsal keyhole arch, turned & stitched edges,
  // exposed fingertips with natural skin micro-grain, joint folds & translucent nails.
  let a=hand*1000.;
  let count=clamp(round((a.y+1.)/18.),-2.,1.);
  let port=length(vec2f((a.x-80.+max(0.,-count*count*count)*1.14)*.93,a.y+1.-18.*count))-4.85;
  let arch=(length((a.xy-vec2f(41.,-5.))*vec2f(1.43,.84))-19.);
  let air=-min(port+.4,arch);
  let window=min(air,-a.z-3.8);
  let line=max(window,cut.x*32.);
  let aa=clamp(fwidth(line)*.48,.22,1.6);
  let opening=smoothstep(-aa,aa,line);
  // Turned rolled leather piping around every port & finger opening + saddle stitch dashes!
  let bound=1.-smoothstep(.70,1.72+aa,abs(line+1.60));
  let edgeInset=1.-smoothstep(.16,1.35+aa,abs(line+.22));
  let pressure=smoothstep(-.3,3.8,line);
  let thumb=smoothstep(22.,31.,a.y)*(1.-smoothstep(83.,92.,a.x));
  let arc=a.y-41.-.29*(a.x-69.);
  let bed=vec2f(arc/6.27+(a.z-32.)*.037,(a.x-69.6+arc*.24)/7.14);
  let nailUV=mix(cut.yz*4.,bed,thumb);
  let nailEdge=length(pow(abs(nailUV),vec2f(1.44)))+thumb*smoothstep(35.,38.,a.z)*2.;
  let nail=(1.-smoothstep(.79,1.10,nailEdge))*smoothstep(.36,.75,cut.x);
  let lunula=(1.-smoothstep(.25,.58,length(vec2f(nailUV.x*.85,nailUV.y+.72))))*nail;
  let border=1.-smoothstep(.03,.28,abs(nailEdge-1.));
  let joint=mix(32.*(cut.x-.5),a.x-55.2+.24*arc,thumb)+.79*sin(a.y*.61)+.42*knit.r;
  let fold=(1.-smoothstep(.1,.74,abs(fract(.443*joint)-.5)*2.))*(1.-smoothstep(.3,5.3,abs(joint)))*smoothstep(.13,.27,cut.x);
  let bloom=smoothstep(.58,.94,nailUV.y);
  // Fine dermal skin texture on fingertips & exposed knuckle skin (not flat plastic!)
  let skinPore=(.55*sin(a.x*11.+a.y*6.)*cos(a.y*11.-a.x*5.)+.45*sin(a.x*19.-a.z*14.))*pebFade;
  let skinTone=.86+.14*pressure+.34*(knit.g-.34)+.36*(scanGrain.r-.48)+.06*skinPore;
  // Natural sun-tanned hand skin (NOT neon orange/salmon!)
  let pink=vec3f(.265,.138,.088)*skinTone*(1.-.24*fold)*(1.-.22*rimContact);
  let nailCol=vec3f(.385,.215,.162)+bloom*vec3f(.072,.062,.048)+lunula*vec3f(.060,.050,.040);
  let warm=mix(pink,nailCol,nail)*(1.-.20*border);
  // Soft shadow cast by the rolled leather cuff edge onto adjacent skin (kills sticker look!)
  let cuffShadow=1.-.42*(1.-smoothstep(0.,2.6,line))*opening;
  let boundStitch=bound*(1.-smoothstep(.15,.44,abs(fract((a.x+a.y)*.28)-.5)));
  let leatherTip=mix(glove*(1.-.22*bound),linenThread,saturate(boundStitch*.80));
  let tint=mix(leatherTip,warm*cuffShadow,opening)*(1.-.46*edgeInset);
  let fingertip=(.00014*(scanGrain.r+scanGrain.g-1.)+.00005*skinPore-.00028*fold)*(1.-nail)
    +.00046*nail-.00024*border-.00038*(1.-pressure);
  let stepHeight=mix(peel,fingertip,opening)+.00062*bound-.00046*edgeInset;

  // Refined dark wool knit sweater sleeves & seamless collar (fixes jagged grey collar edge!)
  let angle=atan2(arm.y,arm.x+.00001);
  let armWeight=(1.-smoothstep(.07,.105,length(arm.xy)))*smoothstep(-.235,-.145,arm.z);
  let d=arm.z+.002*sin(angle*3.)+.001*sin(angle*5.);
  let cuff=armWeight*smoothstep(-.052,-.05,d);
  // Softer organic multi-harmonic wool rib knit instead of sharp CG stripes
  let rib=.5+.36*cos(64.*angle)+.14*cos(128.*angle+sin(d*420.)*1.2);
  let hem=1.-smoothstep(.0009,.0022,abs(d+.051));
  let thread=(1.-smoothstep(.00025,.00061,abs(d+.0543)))*smoothstep(-.94,-.4,cos(65.*angle));
  let crease=.62*sin(173.*d+3.1*sin(angle*2.)+.92*knit.g)+.38*sin(259.*d+1.41*sin(angle*3.));
  let relief=.00062*crease*(1.-cuff)+.00013*rib*cuff-.00042*hem+.00016*thread;
  let warp=sin(p.y*3105.-1312.*p.x)*sin(1183.*p.y+3098.*p.z);
  let cloth=.89+.135*crease*armWeight+.14*warp+.62*(knit.g-.53)+.48*(scanGrain.r-.5);
  // Smoothly suppress the raw light-grey collar rim polygons on the back/sides of the neck
  let collarFix=smoothstep(.88,.945,p.y)*(1.-leather);
  let safeBaseG=mix(base.g,.095,collarFix);
  let neckCavity=1.-.38*smoothstep(.915,.985,p.y)*(1.-leather);
  let coat=vec3f(.035,.033,.028)*cloth*(.16+9.18*safeBaseG)*neckCavity
    *(1.-cuff*(.30-.22*rib))*(1.+armWeight*(thread*.82-.40*hem));
  return vec4f(mix(coat,tint,leather),mix(relief*armWeight+.000020*warp,stepHeight,leather));
}`)

// Separate mask output for exposed skin & glossy fingernails so roughness & SSS respond accurately!
const gloveParts=wgslFn(`
fn gloveParts(hand:vec3f,cut:vec3f,leather:f32)->vec2f{
  if(leather<.01){return vec2f(0.,0.);}
  let a=hand*1000.;
  let count=clamp(round((a.y+1.)/18.),-2.,1.);
  let port=length(vec2f((a.x-80.+max(0.,-count*count*count)*1.14)*.93,a.y+1.-18.*count))-4.85;
  let arch=(length((a.xy-vec2f(41.,-5.))*vec2f(1.43,.84))-19.);
  let window=min(-min(port+.4,arch),-a.z-3.8);
  let line=max(window,cut.x*32.);
  let opening=smoothstep(-.4,.4,line)*leather;
  let thumb=smoothstep(22.,31.,a.y)*(1.-smoothstep(83.,92.,a.x));
  let arc=a.y-41.-.29*(a.x-69.);
  let bed=vec2f(arc/6.27+(a.z-32.)*.037,(a.x-69.6+arc*.24)/7.14);
  let nailUV=mix(cut.yz*4.,bed,thumb);
  let nailEdge=length(pow(abs(nailUV),vec2f(1.44)))+thumb*smoothstep(35.,38.,a.z)*2.;
  let nail=(1.-smoothstep(.79,1.10,nailEdge))*smoothstep(.36,.75,cut.x)*opening;
  return vec2f(opening,nail);
}`)

// Pre-integrated fingertip/knuckle skin SSS + subtle worn peccary leather grazing sheen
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
  // Subtle pre-integrated hemoglobin wrap on exposed hand skin (soft, natural, zero neon glow!)
  let wrap=max(vec3f(0.),vec3f(smoothstep(-.44,.82,nl),smoothstep(-.16,.90,nl),smoothstep(-.05,.95,nl))-vec3f(max(0.,nl)));
  let skinGlow=vec3f(.22,.082,.038)*wrap*sunCol*flesh*(1.-nail*.7)*cavity*.26;
  // Subtle crisp nail highlight
  let H=normalize(L+V);
  let nailSpec=sunCol*pow(max(0.,dot(N,H)),95.)*.32*nail*cavity;
  // Soft warm grazing sheen on worn leather knuckle ridges (like burnished peccary hide)
  let hideRim=pow(1.-nv,3.2)*smoothstep(-.15,.65,nl)*gloves*(1.-flesh)*cavity;
  let leatherSheen=vec3f(.18,.088,.034)*hideRim*sunCol*.48;
  return skinGlow+nailSpec+leatherSheen;
}`)

const folds=wgslFn(`
fn sleeveNormal(n:vec3f,p:vec3f,height:f32)->vec3f{
  let u=dpdx(p); let v=dpdy(p);
  let a=cross(v,n); let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(height)+b*dpdy(height))*sign(det)/max(abs(det),1.e-8);
  return normalize(n-slope*min(.82,.42/max(length(slope),.001)));
}`)

// Driver head subtle skin SSS & dark-hair sheen (eliminates flat matte clay profile in cabin-wide & hair-backlit!)
const driverHeadShade=wgslFn(`
fn driverHead(
  p:vec3f,dye:vec3f,nW:vec3f,wPos:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f
)->vec4f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let nl=dot(N,L);
  let nv=max(0.,dot(N,V));
  // Classify dark hair vs warm skin from base albedo saturation/luminance
  let hair=1.-smoothstep(.08,.24,dye.r-dye.b);
  let skin=1.-hair;
  let wrap=max(vec3f(0.),vec3f(smoothstep(-.42,.84,nl),smoothstep(-.16,.90,nl),smoothstep(-.05,.95,nl))-vec3f(max(0.,nl)));
  let sss=dye*wrap*vec3f(.42,.135,.058)*sunCol*skin*.55;
  // Subtle backlit ear rim transmission
  let earRim=pow(max(0.,dot(-N,L)+.28)/1.28,2.2)*pow(1.-nv,2.2)*skin;
  let earGlow=vec3f(.62,.16,.05)*earRim*sunCol*.28;
  // Subtle anisotropic dark-hair crown sheen
  let T=normalize(vec3f(0.,-1.,0.)-N*dot(vec3f(0.,-1.,0.),N)+vec3f(0.,-1e-4,0.));
  let H=normalize(L+V);
  let th=dot(T,H);
  let hairSpec=vec3f(.14,.11,.08)*pow(sqrt(max(0.,1.-th*th)),22.)*smoothstep(-.15,.6,nl)*hair*sunCol*.65;
  let rough=mix(.50,.42,hair);
  return vec4f(sss+earGlow+hairSpec,rough);
}`)

function sleeveFrame([,e,h]){
  const wrist=new T.Vector3(...h),z=wrist.clone().sub(new T.Vector3(...e)).normalize()
  const x=new T.Vector3(1,0,0).cross(z).normalize(),y=z.clone().cross(x)
  return uniform(new T.Matrix4().makeBasis(x,y,z).setPosition(wrist).invert())
}

// Laminated amber sun lenses and a narrow tortoiseshell frame, attached to
// the same pivot as the driver's head. Distances are in metres.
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

// Three position and normal deltas share two vertex buffers, including
// the per-pose occlusion changes in the fourth normal component.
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
  passenger.add(jacket,look)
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
  // Dual-axis palm-local hide grain sampling (eliminates thumb & outer-finger UV stretching!)
  const grainA=texture(a.hide,hand.xy.mul(10.5)).rgb
  const grainB=texture(a.hide,hand.xz.mul(10.5)).rgb
  const fabric=textile(point,dyed,grainA,grainB,
    texture(a.grass,projection.mul(1.26)).rgb,sleeve,hand,gloves,cuts).toVar()
  const parts=gloveParts(hand,cuts,gloves).toVar() // x=skin opening, y=nail
  const packed=jacket.geometry.getAttribute('_cavity')
  const sky=Float32Array.from({length:packed.count},(_,i)=>packed.getX(i))
  jacket.geometry.setAttribute('_cavity',new T.BufferAttribute(sky,1))
  const light=varying(attribute('_cavity','float').add(detail.w).clamp())
  coat.aoNode=light
  coat.colorNode=fabric.rgb.mul(light.mul(.44).add(.56))

  // Per-surface physical roughness: burnished leather peaks (~0.30) vs matte grain valleys (~0.62),
  // velvety skin (~0.48), glossy fingernails (~0.18), and matte wool sweater (~0.84)
  const leatherRough=grainA.r.sub(.5).mul(.36).add(.39).add(light.oneMinus().mul(.20))
  const skinNailRough=parts.y.mix(float(.48),float(.18))
  const gloveRough=parts.x.mix(leatherRough,skinNailRough)
  coat.roughnessNode=gloves.mix(
    dyed.r.smoothstep(.07,.48).mul(-.14).add(.85),
    gloveRough
  ).clamp(.16,.92)

  const skylight=cabinLight(body,cube)
  const sunDir=sceneLight?.dir??uniform(new T.Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=sceneLight?.sunColor??uniform(new T.Vector3(1.5,1.25,0.9))
  const leatherPolish=skylight.polish(4.2,.0055,.038).mul(gloves).mul(parts.x.oneMinus()).mul(inside).mul(light)
  const fingerBounce=skylight.bounce.mul(parts.x).mul(light).mul(vec3(.032,.0085,.0042))
  coat.emissiveNode=leatherPolish.add(fingerBounce).add(
    gloveSSS(normalWorld,positionWorld,cameraPosition,sunDir,sunCol,parts.x,parts.y,gloves,light)
  )
  coat.normalNode=folds(normalMap(texture(old.normalMap),vec2(.52)),positionView,fabric.a)
  jacket.material=coat
  jacket.castShadow=jacket.receiveShadow=true

  top.traverse(m=>{
    if(!m.isMesh)return
    const src=m.material
    if(src?.map){
      const headMat=new T.MeshStandardNodeMaterial({
        map:src.map,normalMap:src.normalMap??null,roughness:.52,metalness:0,side:T.FrontSide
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
  return {look,jacket,passenger,savePose,reaching:false,update(v){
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
    inside.value=v.cockpit?1:0
    skylight.open.value=v.open?1:0
    look.rotation.set(-.039-(v.nod||0)*.49,.029+.159*wheel+.018*Math.sin(v.s*.047),.009-.34*(v.roll||0),'YXZ')
  }}
}
