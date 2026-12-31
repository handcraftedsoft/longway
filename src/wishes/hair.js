// Real-time mesh-2-hair WebGPU hair-card groom for Sofia (Round 15):
//   - Loads V-cambered multi-segment hair cards baked offline via @vibegameengine/plugin-mesh2hair (MIT)
//     (public/models/sofia-hair.glb) paired with its 8-column multi-fiber strandStripAtlas
//     (public/textures/sofia-hair-strip.webp: R=depth, G=creviceAO, B=flowX, A=alpha).
//   - Two-pass Apple Silicon TBDR Early-Z architecture sharing one immutable GPU vertex buffer:
//       Pass A (SofiaHair): Early-Z alpha-tested structural ringlet curls sorted outermost-to-innermost
//       Pass B (SofiaHairWisps): bounded continuous-alpha outer flyaways & sunlit golden rim halo
//         (skipped automatically in shadow & planar mirror passes via detail()).
//   - Zero-CPU-upload GPU vertex-shader wind turbulence + head inertia + exact temporal velocity
//     (positionNode + lastPoseNode) + analytic Marschner R / TT / TRT anisotropic TSL shading.
//   - Legacy Round 12 (a8c5a76) procedural hair preserved behind `?hair=legacy` for A/B comparison.
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,Matrix4,Mesh,
  MeshBasicNodeMaterial,MeshStandardMaterial,NoColorSpace,Quaternion,RGBAFormat,
  Sphere,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,float,mix,modelWorldMatrix,normalGeometry,positionGeometry,
  positionWorld,texture,uniform,uv,varying,vec3,vec4,wgslFn
} from 'three/tsl'
import {compactGraphics} from '../picture.js'
import {hairCards as hairCardsLegacy} from './hair-legacy.js'

const {PI,sin,cos,max,min,abs}=Math

export function useLegacyHair(){
  try{
    return typeof location!=='undefined'&&new URLSearchParams(location.search).get('hair')==='legacy'
  }catch{return false}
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

// Smooth pinched satin crimson fabric ribbon bow matching Denis's official portrait target
// (36-segment teardrop loops + wrapped knot + delicate ribbon tails seated cleanly on right-temple curls).
function buildRedBow(){
  const pos=[],nrm=[],idx=[]
  function powSin(a,p){return Math.pow(max(0,sin(a)),p)}
  function addRibbonStrip(pts,halfThick=0.00044){
    const n=pts.length
    const base=pos.length/3
    const ringPts=8
    for(let i=0;i<n;i++){
      const p=pts[i]
      const prev=pts[max(0,i-1)],next=pts[min(n-1,i+1)]
      let tx=next[0]-prev[0],ty=next[1]-prev[1],tz=next[2]-prev[2]
      const tl=Math.hypot(tx,ty,tz)||1;tx/=tl;ty/=tl;tz/=tl
      let nx=p[4]??0,ny=p[5]??0,nz=p[6]??1
      const nd=nx*tx+ny*ty+nz*tz
      nx-=tx*nd;ny-=ty*nd;nz-=tz*nd
      let nl=Math.hypot(nx,ny,nz)
      if(nl<1e-4){nx=0;ny=0;nz=1;nl=1}
      nx/=nl;ny/=nl;nz/=nl
      const bx=ny*tz-nz*ty,by=nz*tx-nx*tz,bz=nx*ty-ny*tx
      const hw=p[3]
      for(let j=0;j<ringPts;j++){
        const a=(j/ringPts)*PI*2
        const ca=cos(a),sa=sin(a)
        const u=ca*hw
        const v=sa*halfThick-0.08*hw*Math.pow(sa,2)
        const rnX=bx*ca*halfThick+nx*sa*hw
        const rnY=by*ca*halfThick+ny*sa*hw
        const rnZ=bz*ca*halfThick+nz*sa*hw
        const rLen=Math.hypot(rnX,rnY,rnZ)||1
        pos.push(p[0]+bx*u+nx*v,p[1]+by*u+ny*v,p[2]+bz*u+nz*v)
        nrm.push(rnX/rLen,rnY/rLen,rnZ/rLen)
      }
      if(i<n-1){
        const r0=base+i*ringPts,r1=base+(i+1)*ringPts
        for(let j=0;j<ringPts;j++){
          const jn=(j+1)%ringPts
          idx.push(r0+j,r1+j,r0+jn,r0+jn,r1+j,r1+jn)
        }
      }
    }
  }
  for(const side of [-1,1]){
    const pts=[]
    for(let i=0;i<=36;i++){
      const t=i/36,ang=t*PI*2
      const out=0.5-0.5*cos(ang)
      const lx=side*(0.0010+0.0145*out)
      const ly=0.0024*sin(ang)+0.0010*out
      const lz=0.0044*powSin(t*PI,0.90)*(0.55+0.45*sin(ang))-abs(lx)*0.18
      const halfW=0.0017+0.0042*powSin(t*PI,0.75)
      pts.push([lx,ly,lz,halfW,0,0,1])
    }
    addRibbonStrip(pts,0.00048)
  }
  const knot=[]
  for(let i=0;i<=18;i++){
    const a=(i/18)*PI*2
    knot.push([0.0024*cos(a),0.0044*sin(a),0.0018+0.0022*cos(a),0.0024,cos(a),sin(a),0.65])
  }
  addRibbonStrip(knot,0.00050)
  for(const side of [-1,1]){
    const pts=[]
    const tailLen=side<0?0.0110:0.0155
    const xDrift=side<0?0.0026:0.0105
    for(let i=0;i<=14;i++){
      const f=i/14
      const lx=(side<0?-0.0016:0.0018)+f*xDrift+sin(f*PI)*0.0010*side
      const ly=-0.0012-f*tailLen
      const lz=0.0018+sin(f*PI)*0.0014-f*0.0038
      const halfW=(0.0020+0.0016*f)*(f>0.90?0.40:1)
      pts.push([lx,ly,lz,halfW,side*0.14,0.12,0.98])
    }
    addRibbonStrip(pts,0.00038)
  }
  const coarseIdx=[]
  const fineIdx=idx.slice()
  for(let i=0;i<idx.length;i+=24)coarseIdx.push(idx[i],idx[i+1],idx[i+2])
  const allIdx=new Uint16Array(coarseIdx.length+fineIdx.length)
  allIdx.set(coarseIdx,0)
  allIdx.set(fineIdx,coarseIdx.length)
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(new Float32Array(pos),3))
  g.setAttribute('normal',new BufferAttribute(new Float32Array(nrm),3))
  g.setIndex(new BufferAttribute(allIdx,1))
  g.userData.fullCount=coarseIdx.length
  g.setDrawRange(coarseIdx.length,fineIdx.length)
  g.computeBoundingSphere()
  const mat=new MeshStandardMaterial({color:0xd81c2c,emissive:0x0c0102,roughness:0.66,metalness:0,envMapIntensity:0.18,side:DoubleSide})
  const m=new Mesh(g,mat)
  m.name='SofiaRedBow'
  m.castShadow=true
  m.receiveShadow=true
  m.matrixAutoUpdate=false
  return m
}

// GPU vertex-stage turbulent coastal wind streaming + head-inertia bounce (0.00 ms CPU per frame!)
// Strictly pins roots (v=0 -> flex=0) and clamps wind-blown curls clear of Sofia's face & seat headrest.
const hairWindDisplace=wgslFn(`
fn hairWindPos(
  pLocal:vec3f,
  hData:vec4f,
  windStrength:f32,
  t:f32,
  headVel:vec3f
)->vec3f{
  let v=clamp(hData.x,0.,1.);
  let shell=clamp(hData.y,0.,1.);
  let seed=hData.z;
  // Keep upper crown roots anchored flush to skull while lower mid-lengths & shoulder curls stream in coastal wind!
  let lowerWeight=1.-smoothstep(.02,.095,pLocal.y);
  let flex=pow(v,2.1)*(.35+.65*shell)*(.22+.78*lowerWeight);
  if(flex<.002){return pLocal;}

  let ph=seed*6.28318+pLocal.x*18.+pLocal.z*14.;
  let freq=.82+.36*fract(seed*17.3);
  let gust1=sin(t*6.4*freq+ph-v*3.2);
  let gust2=sin(t*11.8*freq+ph*1.7-v*5.2)*.42;
  let eddy=cos(t*7.8*freq+ph*1.3-v*3.8);
  let swirl=gust1+gust2;

  let sideSign=select(-1.,1.,pLocal.x>=0.);
  let outFan=sideSign*(.0020+.0040*swirl)*windStrength*flex;
  let upLift=(.0010+.0028*eddy)*windStrength*flex;
  // Sofia faces -Z in head-local space -> driving breeze streams lower curls gently aft (+Z)
  let aftStream=(.014+.006*swirl)*windStrength*flex;

  var p=pLocal+vec3f(outFan,upLift,aftStream)-headVel*(flex*.018);
  // Keep wind-blown tips strictly ahead of the Spyder headrest (pz <= 0.115) & clear of eye/nose corridor
  p.z=min(p.z,.115);
  let inFace=step(p.z,-.044)*step(-.088,p.y)*step(p.y,.044);
  let fy=(p.y+.020)/.084;
  let halfW=.054*sqrt(max(.28,1.-min(.95,fy*fy)));
  if(inFace>.5&&abs(p.x)<halfW){
    p.x=select(-1.,1.,pLocal.x>=0.)*(halfW+.002);
  }
  return p;
}`)

// Fast analytic Marschner 3-lobe (R + TT + TRT) driven by real mesh-2-hair V-cambered normals,
// root-to-tip strand tangents, 8-column strandStripAtlas (depth/AO/flowX/alpha), and despilled melanin COLOR_0.
// Strictly uses ascending smoothstep(lo, hi, x) bounds for Apple Silicon Metal MSL safety.
const marschnerMesh2Hair=wgslFn(`
fn marschnerM2H(
  wPos:vec3f,
  nW:vec3f,
  tW:vec3f,
  camPos:vec3f,
  sunDir:vec3f,
  sunCol:vec3f,
  sunVis:f32,
  skyBounce:vec3f,
  headCenter:vec3f,
  tex:vec4f,
  hData:vec4f,
  vCol:vec3f,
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
  let radialOut=normalize(headVec+vec3f(0.,1e-4,0.));
  let shellDepth=mix(smoothstep(.058,.125,length(headVec)),cardShell,.55);

  let Ngeo=normalize(nW+vec3f(0.,1e-4,0.));
  // Flip double-sided card back-face normal toward viewer so curled undersides NEVER collapse into dark mud-brown!
  let Nface=select(Ngeo,-Ngeo,dot(Ngeo,V)<0.);
  let macroN=normalize(mix(radialOut,Nface,.38));
  let baseT=normalize(tW+vec3f(0.,-1e-4,0.));
  // Cuticle scale tilt + baked mesh-2-hair flowRgba fiber twist (tex.b)
  let shift=(tex.b-.5)*.24+(cardSeed-.5)*.09;
  let T=normalize(baseT+macroN*shift);

  // Linear-calibrated golden honey-blonde pigments (higher G/R = 0.68..0.79 stays true honey-blonde even under
  // deep orange golden-hour sunCol without shifting copper/auburn, AND matches Denis's Target in daylight!)
  let rootPigment=vec3f(.165,.112,.048);
  let midPigment=vec3f(.345,.255,.118);
  let tipPigment=vec3f(.525,.415,.210);
  let crownFlow=clamp((1.-smoothstep(-.12,.09,headVec.y))*.30+vCoord*.70,0.,1.);
  let gradA=mix(rootPigment,midPigment,smoothstep(0.,.46,crownFlow));
  var pigment=mix(gradA,tipPigment,smoothstep(.42,1.,crownFlow));
  let vLum=clamp(dot(vCol,vec3f(.30,.58,.12)),.18,.78);
  let meshVar=.90+.20*smoothstep(.18,.68,vLum);
  let fiberTone=(.72+.44*tex.r)*(.93+.14*cardSeed)*meshVar;
  let strandOcc=.58+.42*pow(tex.g,1.04);
  let lockAO=.56+.44*smoothstep(.08,.88,shellDepth);
  pigment=clamp(pigment*fiberTone,vec3f(.065,.042,.016),vec3f(.62,.49,.26));

  // Analytical head-sphere self-shadowing + vertex-rate terrain sunVis
  let toHead=headCenter-wPos;
  let proj=dot(toHead,L);
  let perp2=dot(toHead,toHead)-proj*proj;
  let headShadow=select(1.,smoothstep(.0030,.0086,perp2),proj>0.)*mix(.48,1.,sunVis);

  let sunFace=dot(macroN,L);
  let backlitView=1.-smoothstep(-.58,.15,dot(V,L));
  let coreDepth=(1.-shellDepth)*(1.-shellDepth);
  let shadowAngle=1.-smoothstep(-.68,.35,sunFace);
  let tau=coreDepth*(.74+.72*backlitView)+shadowAngle*(.54+.44*backlitView)+(1.-tex.g)*.48+(1.-vCoord)*.14;
  let directTrans=exp(-tau*.76)*headShadow;
  let multiScatter=pigment*pigment*exp(-tau*.40)*(.50+.50*headShadow);

  // Fast Marschner longitudinal angles (zero asin() cost)
  let sinTi=clamp(dot(L,T),-.98,.98);
  let sinTo=clamp(dot(V,T),-.98,.98);
  let th=(sinTi+sinTo)*.54;
  let cosTd=max(.30,1.-.22*abs(sinTo-sinTi));

  let Lp=L-T*sinTi;
  let Vp=V-T*sinTo;
  let cosPhi=clamp(dot(Lp,Vp)/max(1e-4,sqrt(dot(Lp,Lp)*dot(Vp,Vp))),-1.,1.);

  // R primary cuticle silk glint + warm sunlit TT backlit rim + rich honey TRT bounce
  let dR=(th+.085)/.18;let mR=exp(-.5*dR*dR)*2.45;
  let dTT=(th-.040)/.26;let mTT=exp(-.5*dTT*dTT)*1.38;
  let dTRT=(th-.126)/.30;let mTRT=exp(-.5*dTRT*dTRT)*1.34;

  let oneMinusH=1.-sqrt(max(0.,.5+.5*dot(L,V)));
  let om2=oneMinusH*oneMinusH;
  let fresnel=.0465+.9535*om2*om2*oneMinusH;

  let nR=.5*sqrt(max(0.,.5+.5*cosPhi));
  let lobeR=vec3f(mR*nR*fresnel*.92)*directTrans*strandOcc*lockAO;

  let ba=max(0.,(-cosPhi+.30)/1.30);
  let backAlign=ba*ba;
  let sil=1.-abs(dot(radialOut,V));
  let silhouette=sil*sqrt(max(0.,sil));
  let strandThin=.36+.64*(1.-tex.a*.62);
  let outerFringe=pow(shellDepth,1.9)*(.20+.80*silhouette)+.22*smoothstep(.54,1.,vCoord)*shellDepth*shellDepth*(.32+.68*silhouette);
  let thinEdge=outerFringe*strandThin*(.72+.28*abs(camber));
  let goldPigment=clamp(pigment*vec3f(1.50,1.48,1.18),vec3f(.09,.06,.02),vec3f(.72,.58,.30));
  let ttAbsorb=mix(vec3f(.94,.88,.68),goldPigment,.54/cosTd);
  let ttOcclude=mix(headShadow,1.,smoothstep(.22,.82,silhouette)*shellDepth);
  let tipAtten=1.-.26*smoothstep(.58,1.,vCoord)*(1.-silhouette*.68);
  let ttRaw=ttAbsorb*(mTT*backAlign*thinEdge*(.54+0.38*gold)*tipAtten)*ttOcclude*(.44+.56*tex.g);
  let lobeTT=ttRaw/(vec3f(1.)+ttRaw*1.40);

  let trtAbsorb=goldPigment*goldPigment;
  let cp=max(0.,.5+.5*cosPhi);
  let nTRT=.36+.64*cp*sqrt(cp);
  let lobeTRT=trtAbsorb*(mTRT*nTRT*.46)*(.40+.60*directTrans)*lockAO*(1.-compactFlag*.35);

  let sinNL=sqrt(max(0.,1.-sinTi*sinTi));
  let wrapSun=.24+.76*smoothstep(-.40,.58,sunFace);
  let bodyDiffuse=pigment*(.34*sinNL*directTrans+.32*multiScatter*wrapSun)*strandOcc*lockAO;
  // Slightly soften extreme sunset red saturation on blonde hair so golden hour stays honey-gold, not copper red
  let sunBlonde=mix(sunCol,vec3f(dot(sunCol,vec3f(.38,.48,.14)))*vec3f(1.22,.98,.72),gold*.36);
  let direct=sunBlonde*(bodyDiffuse+lobeR*.62+lobeTT+lobeTRT);

  let coreDim=mix(1.,mix(.54,1.,smoothstep(.16,.88,shellDepth)),backlitView);
  let upW=clamp(macroN.y*.5+.5,0.,1.);
  let cabinBounce=vec3f(.13,.090,.038)*(1.-upW);
  let envIrr=skyBounce*(.46+.54*upW)+cabinBounce;
  let viewRim=sil*sil*shellDepth*shellDepth*(.30+.70*vCoord)*strandThin;
  let rimCol=mix(skyBounce*.6,sunBlonde*ttAbsorb,.64+.30*gold);
  let ambient=pigment*envIrr*(.36+.34*shellDepth)*strandOcc*lockAO*coreDim
    +rimCol*viewRim*(.14+.22*gold);

  let rootAO=mix(smoothstep(0.,.14,vCoord)*.18+.82,1.,shellDepth*.62);
  let total=(direct+ambient)*rootAO;
  return total/(vec3f(1.)+total*.28);
}`)

// Pass A: Crisp Early-Z multi-fiber structural curls using 8-column strandStripAtlas (ascending smoothsteps!)
// No grazing nv hole-punching (seals Swiss-cheese side holes in profile-neck!) + pointed V-tip taper (zero square tips!).
const m2hCoreAlpha=wgslFn(`
fn m2hCoreMask(uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32)->f32{
  let uCol=fract(uvCoord.x*8.);
  let rootFade=smoothstep(.00,.10,vCoord);
  let tipFade=1.-smoothstep(.64,1.,vCoord);
  let uCenter=abs(uCol-.5)*2.;
  let tipWidth=mix(1.,.18,smoothstep(.52,1.,vCoord));
  let uFade=1.-smoothstep(tipWidth*.66,tipWidth,uCenter);
  let edgeSoft=mix(.72,1.,smoothstep(.0,.14,nv));
  let cov=rawAlpha*rootFade*tipFade*uFade*edgeSoft;
  return step(.24,cov);
}`)

// Pass B: Silky continuous anti-aliased multi-fiber outer curls & sunlit flyaways
const m2hWispAlpha=wgslFn(`
fn m2hWispAlpha(uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32)->f32{
  let rootFade=smoothstep(.02,.15,vCoord);
  let tipFade=pow(1.-smoothstep(.20,1.,vCoord),1.12);
  let uCol=fract(uvCoord.x*8.);
  let uCenter=abs(uCol-.5)*2.;
  let tipWidth=mix(1.,.22,smoothstep(.48,1.,vCoord));
  let uFade=1.-smoothstep(tipWidth*.58,tipWidth,uCenter);
  let edgeSoft=mix(.45,1.,smoothstep(.0,.14,nv));
  let strand=smoothstep(.04,.46,rawAlpha);
  return clamp(strand*rootFade*tipFade*uFade*edgeSoft*.92,0.,1.);
}`)

// Extract core & wisp geometries from a parsed sofia-hair.glb scene (2 primitives sharing vertex buffers)
export function extractHairPrimitives(scene){
  const meshes=[]
  scene.traverse(o=>{if(o.isMesh&&o.geometry)meshes.push(o)})
  if(!meshes.length)return null
  const coreMesh=meshes[0]
  const wispMesh=meshes[1]||null
  const meta=coreMesh.userData||scene.userData||{}
  return {
    coreGeo:coreMesh.geometry,
    wispGeo:wispMesh?.geometry||null,
    coarseCoreCount:meta.coarseCoreCount||Math.floor((coreMesh.geometry.index?.count||0)*0.33),
    coarseWispCount:meta.coarseWispCount||Math.floor((wispMesh?.geometry?.index?.count||0)*0.25),
    meta
  }
}

export function hairCards(parent,light,atlasTex,coachwork,bakedHair=null){
  // Preserve Round 12 (a8c5a76) procedural hair behind `?hair=legacy` (or when no baked mesh-2-hair GLB is supplied)
  if(useLegacyHair()||!bakedHair?.coreGeo){
    return hairCardsLegacy(parent,light,atlasTex,coachwork)
  }

  const compact=compactGraphics
  const {coreGeo,wispGeo,coarseCoreCount,coarseWispCount,meta}=bakedHair

  // Ensure standard attribute names & LOD draw ranges (shadow/mirror coarse prefix + full fine suffix)
  // Bounding sphere is in head-local space because mesh.matrix copies Sofia's live headMatrix directly
  // (keeping sun-streams.js shadows, temporal.js motion vectors, and detail() LOD 100% aligned!).
  const sphere=new Sphere(new Vector3(0,-0.03,0),0.22)
  coreGeo.boundingSphere=sphere
  coreGeo.userData.fullCount=coarseCoreCount
  const coreFineCount=Math.max(0,coreGeo.index.count-coarseCoreCount)
  coreGeo.setDrawRange(compact?0:coarseCoreCount,compact?coarseCoreCount:coreFineCount)

  if(wispGeo){
    wispGeo.boundingSphere=sphere
    wispGeo.userData.fullCount=coarseWispCount
    const wispFineCount=Math.max(0,wispGeo.index.count-coarseWispCount)
    wispGeo.setDrawRange(compact?0:coarseWispCount,compact?0:wispFineCount)
  }

  const sunDir=light?.dir??uniform(new Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=light?.sunColor??uniform(new Vector3(1.6,1.25,0.85))
  const gold=light?.gold??uniform(0)
  const windU=uniform(0)
  const timeU=uniform(0)
  const prevTimeU=uniform(0)
  const headVelU=uniform(new Vector3())
  const atlas=atlasTex??defaultAtlas()

  function makeMesh2HairMat(translucent){
    const m=new MeshBasicNodeMaterial({
      side:DoubleSide,
      transparent:translucent,
      depthWrite:!translucent,
      alphaTest:translucent?0:0.34
    })
    m.map=atlas
    const uvNode=uv()
    const sample=texture(atlas,uvNode)
    const hDataAttr=attribute('_hair_data','vec4')
    const tanAttr=attribute('tangent','vec4')
    const colAttr=attribute('color','vec3')
    const hDataV=varying(hDataAttr)
    const colV=varying(colAttr)

    const curLocal=hairWindDisplace(positionGeometry,hDataAttr,windU,timeU,headVelU)
    const prevLocal=hairWindDisplace(positionGeometry,hDataAttr,windU,prevTimeU,headVelU)

    // Keep mesh vertices in head-local space: mesh.matrix carries headMatrix directly, so
    // sun-streams.js shadows cast at Sofia's exact head pose and temporal.js multiplies prevLocal by last matrixWorld!
    m.positionNode=curLocal
    m.lastPoseNode=prevLocal

    const worldPos=modelWorldMatrix.mul(vec4(curLocal,1)).xyz
    const worldNRaw=modelWorldMatrix.mul(vec4(normalGeometry,0)).xyz.normalize()
    const worldN=varying(worldNRaw)
    const worldT=varying(modelWorldMatrix.mul(vec4(tanAttr.xyz,0)).xyz).normalize()
    const headCenterW=varying(modelWorldMatrix.mul(vec4(0,0,0,1)).xyz)
    const sunVisV=varying(light?.direct?light.direct(worldPos):float(1))
    const skyBounceV=varying(light?.indirect?light.indirect(worldNRaw):vec3(0.55,0.62,0.74))
    const viewDir=cameraPosition.sub(positionWorld).normalize()
    const nv=worldN.dot(viewDir).abs()

    if(translucent){
      m.opacityNode=m2hWispAlpha(uvNode,sample.a,hDataV.x,nv)
    }else{
      m.maskNode=m2hCoreAlpha(uvNode,sample.a,hDataV.x,nv).greaterThan(0.5)
    }
    m.colorNode=marschnerMesh2Hair(
      positionWorld,worldN,worldT,cameraPosition,sunDir,sunCol,sunVisV,
      skyBounceV,headCenterW,sample,hDataV,colV,gold,float(compact?1:0)
    )
    return m
  }

  const coreMat=makeMesh2HairMat(false)
  const wispMat=makeMesh2HairMat(true)

  const mesh=new Mesh(coreGeo,coreMat)
  mesh.name='SofiaHair'
  mesh.castShadow=true
  mesh.receiveShadow=false
  mesh.frustumCulled=false
  mesh.matrixAutoUpdate=false
  mesh.renderOrder=2

  const wisps=wispGeo?new Mesh(wispGeo,wispMat):null
  if(wisps){
    wisps.name='SofiaHairWisps'
    wisps.castShadow=false
    wisps.receiveShadow=false
    wisps.frustumCulled=false
    wisps.matrixAutoUpdate=false
    wisps.renderOrder=3
  }

  const bow=buildRedBow()
  // Seated cleanly along right-temple curls, clearing top edge of hair-macro frame with zero tail clipping
  const bowLocal=new Matrix4().compose(
    new Vector3(0.060,0.059,-0.055),
    new Quaternion().setFromAxisAngle(new Vector3(0.20,0.52,0.46).normalize(),0.54),
    new Vector3(1.02,1.02,1.02)
  )

  parent.add(mesh,bow)
  if(wisps)parent.add(wisps)
  coachwork?.add(mesh)
  if(wisps)coachwork?.add(wisps)
  coachwork?.add(bow)

  const headPos=new Vector3(),lastHeadPos=new Vector3(),headVelTmp=new Vector3()
  let initialized=false
  let lastWishTime=-1e9

  function update(headMatrix,v){
    mesh.matrix.copy(headMatrix)
    mesh.matrixWorldNeedsUpdate=true
    if(wisps){
      wisps.matrix.copy(headMatrix)
      wisps.matrixWorldNeedsUpdate=true
    }
    bow.matrix.copy(headMatrix).multiply(bowLocal)
    bow.matrixWorldNeedsUpdate=true
    headPos.setFromMatrixPosition(headMatrix)

    const speed=v.speed??0
    const openTop=v.open!==false||!!v.chassis
    const windStrength=max(0,min(1.5,speed/22))*(openTop?1.0:0.22)
    const wishT=v.wishTime??v.time??0
    const dt=initialized?min(0.1,max(0,wishT-lastWishTime)):0

    if(!initialized||abs(wishT-lastWishTime)>0.4){
      lastHeadPos.copy(headPos)
      headVelU.value.set(0,0,0)
      prevTimeU.value=wishT
      initialized=true
    }else if(dt>1e-4){
      headVelTmp.subVectors(headPos,lastHeadPos).divideScalar(dt).clampLength(0,1.2)
      headVelU.value.lerp(headVelTmp,0.28)
      lastHeadPos.copy(headPos)
    }

    windU.value=windStrength
    timeU.value=wishT
    lastWishTime=wishT
  }

  function savePose(){
    prevTimeU.value=timeU.value
  }

  return {
    mesh,
    wisps,
    bow,
    geometry:coreGeo,
    wispGeometry:wispGeo,
    windU,
    timeU,
    mode:'mesh-2-hair',
    count:meta.totalCards||0,
    coreCount:meta.coreCards||0,
    wispCount:meta.wispCards||0,
    get rebuilds(){return 0},
    update,
    savePose
  }
}
