import {groundShade} from '../tyre-shadow.js'
import * as T from 'three/webgpu'
import {glslFn,vec4,uniform,texture,cubeTexture,reflectVector,shadow,float,vec3,uv,attribute,varying,
  positionGeometry,positionWorld,cameraPosition,normalGeometry,normalWorld,modelWorldMatrix} from 'three/tsl'
import {smooth} from '../math.js'
import {bridgeCentre,bridgeLine} from '../bridge-profile.js'
import {sealState} from '../paving-uv.js'

function snapLightTarget(target,origin,sunDir,extent,res,uAxis,vAxis){
  uAxis.set(sunDir.z,0,-sunDir.x)
  if(uAxis.lengthSq()<1e-5)uAxis.set(1,0,0)
  else uAxis.normalize()
  vAxis.crossVectors(sunDir,uAxis).normalize()
  const texel=2*extent/Math.max(1,res)
  const du=uAxis.dot(origin),dv=vAxis.dot(origin),dw=sunDir.dot(origin)
  const su=Math.round(du/texel)*texel,sv=Math.round(dv/texel)*texel
  target.set(0,0,0)
    .addScaledVector(uAxis,su)
    .addScaledVector(vAxis,sv)
    .addScaledVector(sunDir,dw)
}

function makeSunCascade(scene,extent,near,far,mapSize,layer,bias,normalBias){
  const light=new T.DirectionalLight(0xffffff,1)
  light.castShadow=true
  const cam=light.shadow.camera
  cam.left=-extent;cam.right=extent
  cam.top=extent;cam.bottom=-extent
  cam.near=near;cam.far=far
  cam.layers.set(layer)
  cam.updateProjectionMatrix()
  light.shadow.bias=bias
  light.shadow.normalBias=normalBias
  light.shadow.mapSize.set(mapSize,mapSize)
  scene.add(light,light.target)
  return light
}

// One direct, display-referred pass. On enhanced WebGL 2 (Pixel 10 PowerVR
// D-series and explicit High/Medium), add dual-cascade real-time PCF sun
// shadows and a time-sliced alpine environment reflection cubemap.
export function daylight(scene,options={}){
  const {enhanced=false,carShadow=1024,valleyShadow=2048,cube=256,shadows=false}=options
  const sun=uniform(new T.Vector4()),clock=uniform(0),axle=uniform(new T.Vector3())
  const head=uniform(new T.Vector2()),layers=uniform(5)
  const shade=groundShade(axle)
  const shadowMix=uniform(enhanced&&shadows?1:0)
  const envMix=uniform(enhanced&&cube>0?1:0)

  let carSun=null,valleySun=null,cubeTarget=null,probe=null,shadeNode=float(1)
  let shadowsOn=!!(enhanced&&shadows),cubeOn=!!(enhanced&&cube>0)
  let cubeSize=cube||256,cubeDirty=true,cubeFace=0

  if(enhanced&&scene){
    carSun=makeSunCascade(scene,4.4,.5,40,carShadow||1024,1,-.0006,.008)
    valleySun=makeSunCascade(scene,52,1,220,valleyShadow||2048,2,-.0009,.065)
    updateCascades(shadowsOn)
    const rawShade=shadow(carSun).r.min(shadow(valleySun).r)
    shadeNode=float(1).mix(rawShade,shadowMix)

    cubeTarget=new T.CubeRenderTarget(cubeSize,{
      generateMipmaps:true,
      minFilter:T.LinearMipmapLinearFilter,
      type:T.UnsignedByteType
    })
    probe=new T.CubeCamera(.6,41000,cubeTarget)
    probe.layers.set(3)
    for(const child of probe.children)child.layers.set(3)
  }

  const sunDir=new T.Vector3(),uAxis=new T.Vector3(),vAxis=new T.Vector3(),ahead=new T.Vector3()
  function envNode(glossNode=float(.5)){
    if(!cubeTarget)return vec3(0)
    const mip=float(1).sub(glossNode).clamp(0,1).mul(4.5)
    return cubeTexture(cubeTarget.texture,reflectVector,mip).rgb
  }

  // ShadowBaseNode reads each light separately, including on the GL
  // backend. A zero blend alone still draws both depth maps.
  function updateCascades(enabled){
    if(!carSun)return
    carSun.shadow.autoUpdate=valleySun.shadow.autoUpdate=enabled
    carSun.shadow.needsUpdate=valleySun.shadow.needsUpdate=false
  }

  function applyPreset(renderer,cfg){
    if(!enhanced)return
    shadowsOn=!!cfg.shadows
    updateCascades(shadowsOn)
    cubeOn=cfg.cube>0
    shadowMix.value=shadowsOn?1:0
    envMix.value=cubeOn?1:0
    if(carSun&&valleySun&&shadowsOn){
      if(carSun.shadow.mapSize.x!==cfg.carShadow)carSun.shadow.mapSize.set(cfg.carShadow,cfg.carShadow)
      if(valleySun.shadow.mapSize.x!==cfg.valleyShadow)valleySun.shadow.mapSize.set(cfg.valleyShadow,cfg.valleyShadow)
    }
    if(renderer){
      renderer.shadowMap.autoUpdate=shadowsOn
      renderer.shadowMap.needsUpdate=shadowsOn
    }
    if(cubeTarget&&cubeOn&&cfg.cube!==cubeSize){
      cubeSize=cfg.cube
      cubeTarget.setSize(cubeSize,cubeSize)
      cubeDirty=true
    }
  }

  function disableShadows(renderer){
    shadowsOn=false
    updateCascades(false)
    cubeOn=false
    shadowMix.value=0
    envMix.value=0
    if(renderer){
      renderer.shadowMap.autoUpdate=false
      renderer.shadowMap.needsUpdate=false
    }
  }

  function reflect(renderer,auto,full=false){
    if(!probe||!cubeOn||!renderer)return
    probe.position.copy(auto.car.position)
    probe.position.y+=1.35
    probe.updateMatrixWorld()
    if(probe.coordinateSystem!==renderer.coordinateSystem){
      probe.coordinateSystem=renderer.coordinateSystem
      probe.updateCoordinateSystem()
    }
    const prevCar=auto.car.visible
    const prevAutoShadow=renderer.shadowMap.autoUpdate
    auto.car.visible=false
    updateCascades(false)
    renderer.shadowMap.autoUpdate=false
    try{
      if(full||cubeDirty){
        cubeDirty=false
        probe.update(renderer,scene)
      }else{
        const face=cubeFace++%6
        renderer.setRenderTarget(cubeTarget,face)
        renderer.render(scene,probe.children[face])
        renderer.setRenderTarget(null)
      }
    }finally{
      auto.car.visible=prevCar
      updateCascades(shadowsOn)
      renderer.shadowMap.autoUpdate=prevAutoShadow&&shadowsOn
    }
  }

  function dispose(){
    cubeTarget?.dispose()
    carSun?.shadow.map?.dispose()
    valleySun?.shadow.map?.dispose()
  }

  return {
    sun,clock,axle,head,layers,shade,shadowMix,envMix,shadeNode,envNode,
    enhanced,
    get shadowsEnabled(){return shadowsOn},
    applyPreset,
    disableShadows,
    reflect,
    dispose,
    update(r,auto,v){
      shade.update(auto.car,v)
      const gold=smooth(15900,26900,r.d)*smooth(32400,28400,r.d)
      const az=-.795-1.325*gold,alt=.5-.437*gold
      sun.value.set(Math.cos(az)*Math.cos(alt),Math.sin(alt),Math.sin(az)*Math.cos(alt),gold)
      clock.value=(v.time||0)%1024
      axle.value.copy(auto.car.position)
      const yaw=auto.car.rotation.y
      head.value.set(Math.cos(yaw),Math.sin(yaw))
      if(shadowsOn&&carSun&&valleySun){
        sunDir.set(sun.value.x,sun.value.y,sun.value.z).normalize()
        snapLightTarget(carSun.target.position,auto.car.position,sunDir,4.4,carSun.shadow.mapSize.x,uAxis,vAxis)
        carSun.position.copy(carSun.target.position).addScaledVector(sunDir,18)
        carSun.updateMatrixWorld()
        carSun.target.updateMatrixWorld()

        ahead.copy(auto.car.position)
        ahead.x-=Math.sin(yaw)*14
        ahead.z-=Math.cos(yaw)*14
        snapLightTarget(valleySun.target.position,ahead,sunDir,52,valleySun.shadow.mapSize.x,uAxis,vAxis)
        valleySun.position.copy(valleySun.target.position).addScaledVector(sunDir,110)
        valleySun.updateMatrixWorld()
        valleySun.target.updateMatrixWorld()
      }
    }
  }
}

export function surfaceMaterial(node,side=T.DoubleSide){
  const m=new T.MeshBasicNodeMaterial({side})
  m.fragmentNode=node
  return m
}

const sky=glslFn(`
vec4 alpsSky(vec3 p,vec3 eye,vec4 sun,sampler2D clouds) {
  vec3 ray=normalize(p-eye);
  float glow=max(0.,dot(ray,sun.xyz));
  float h=pow(max(ray.y,0.),.54);
  vec3 horizon=mix(vec3(.86,.852,.804),vec3(1.,.747,.502),sun.w);
  vec3 deep=mix(vec3(.179,.397,.574),vec3(.278,.354,.469),sun.w);
  vec3 c=mix(horizon,deep,smoothstep(0.,.8,h));
  vec2 q=ray.xz*.114/max(.058,ray.y+.047);
  float mass=texture(clouds,q).r+.17*texture(clouds,q*2.79).g;
  float vapor=smoothstep(.52,.88,mass)*smoothstep(.001,.18,ray.y);
  c=mix(c,mix(vec3(.967,.933,.862),vec3(1.,.802,.646),sun.w),vapor*.75);
  c+=vec3(1.,.764,.45)*(.179*pow(glow,8.)+.231*pow(glow,176.));
  float disc=1.-smoothstep(.007,.011,length(ray-sun.xyz));
  return vec4(mix(c,vec3(1.,.981,.83),disc),1.);
}`)
const mist=glslFn(`
vec3 alpsMist(vec3 c,float d,vec4 sun){
  vec3 air=mix(vec3(.743,.791,.803),vec3(.92,.704,.544),sun.w);
  return mix(c,air,1.-exp(-d*.000137));
}`)
const mountain=glslFn(`
vec4 alpsSummit(vec3 p,vec3 eye,vec4 sun,vec2 st,sampler2D slopes,sampler2D ice,sampler2D horizon,sampler2D rock){
  vec3 slope=texture(slopes,st).rgb;
  vec2 xz=slope.rg*2.-1.;
  vec3 n=vec3(xz.x,sqrt(max(.002,1.-dot(xz,xz))),xz.y);
  vec3 mask=texture(ice,st).rgb;
  vec2 q=vec2(p.x+p.z*.59,p.y-p.z*.36);
  float detail=texture(rock,q/144.).g-.542;
  float low=texture(rock,q/600.).r-.59;
  float snow=smoothstep(.076,.79,mask.g+1.27*detail+.84*low);
  float forest=smoothstep(.2,.77,mask.b+detail+.47*low)*(1.-smoothstep(720.,1190.,p.y+low*1350.));
  vec3 c=mix(vec3(.491,.433,.328),vec3(.414,.405,.397),mask.r);
  c=mix(c,vec3(.236,.289,.183),forest);
  c=mix(c,vec3(.946,.953,.963),snow);
  float light=max(dot(n,sun.xyz),0.)*(1.-.7*texture(horizon,st).r);
  vec3 tint=mix(vec3(.939,.95,1.),vec3(1.,.894,.743),sun.w);
  c*=vec3(.51,.574,.65)+light*.72*tint;
  c*=clamp(.815+.37*slope.b+.83*detail+.75*low,.53,1.36);
  return vec4(alpsMist(c,distance(p,eye),sun),1.);
}`,[mist])

const hillside=glslFn(`
vec4 alpsLand(vec3 p,vec3 eye,vec4 sun,vec3 n,vec2 st,vec4 site,sampler2D rock,sampler2D grass,sampler2D meadow,sampler2D soil,float layer,float shade){
  vec2 q=vec2(p.x+.41*p.y,st.y-.71*p.y);
  vec3 cliff=texture(rock,q/8.).rgb;
  vec3 dirt=texture(grass,p.xz/5.).rgb;
  vec3 field=texture(meadow,q/60.).rgb;
  float speck=texture(grass,q/45.).r-.59;
  float variation=texture(meadow,p.xz/90.).r-.41;
  float stone=smoothstep(.22,.76,site.x+1.21*speck+.87*variation+max(0.,.74-n.y));
  float snow=smoothstep(.14,.73,site.z+.58*speck+.32*variation-.65*stone);
  float direct=smoothstep(-.14,.71,dot(n,sun.xyz))*mix(1.,shade,.88);
  float slope=mix(.6,1.,direct);
  vec3 pasture=mix(dirt*vec3(.883,.915,.918),field*vec3(1.14,1.121,1.07),.57);
  pasture*=mix(vec3(1.),vec3(.518,.689,.557),site.y);
  vec3 c=mix(pasture,cliff*.892,stone);
  c=mix(c,dirt*.81+cliff*.106,1.-smoothstep(3.59,4.5+speck,abs(st.x)));
  c=mix(c,vec3(.948,.944,.923)+.3*speck,snow);
  c*=.988+.65*variation+.446*speck;
  c*=mix(vec3(.764,.81,.853),vec3(1.17,1.072,.923),slope-.25*sun.w);
  c*=1.-.37*clamp(site.w,0.,1.);
  vec3 gravel=vec3(.55,.553,.556)+.42*speck+.31*variation+.25*(cliff.g-.5);
  c=mix(c,gravel*(.49+.51*slope),smoothstep(1.05,1.72,site.w)*.93);
  // Darken the bases of real crowns and rocks. Clamp within one tile
  // rather than bleeding through to an unrelated part of the pass.
  float slot=floor(mod(st.y,2880.)/180.);
  vec2 page=vec2(mod(slot,4.),floor(slot*.25));
  vec2 coord=vec2(.5+st.x/80.,fract(st.y/180.));
  vec2 contactShade=texture(soil,.25*(page+clamp(coord,.004,.996))).rg;
  float reach=1.-smoothstep(28.,39.,abs(st.x));
  c*=(1.-dot(contactShade,vec2(.37,.218))*reach*step(3.,layer));
  float fall=smoothstep(.27,.97,-site.w+.56*speck+.3*variation);
  c=mix(c,vec3(.769,.811,.842)*(.94+.26*speck),fall*.82);
  return vec4(alpsMist(c,distance(p,eye),sun),1.);
}`,[mist])
const asphalt=glslFn(`
vec4 alpsRoad(vec3 p,vec3 eye,vec4 sun,vec2 st,vec4 site,vec3 axle,vec2 axis,sampler2D seal,sampler2D contact,float heightMask,float shade,float realShadow){
  vec3 grit=texture(seal,st/5.).rgb;
  float x=abs(st.x);
  float aa=max(.009,fwidth(st.x)*.67);
  float single=clamp(site.w,0.,1.);
  float lateral=abs(st.x-${bridgeCentre}*single)+min(site.y+8.*step(site.y,-6.),0.);
  float span=mix(3.281,${bridgeLine},single);
  float edges=1.-smoothstep(.061-aa,.062+aa,abs(lateral-span));
  float broken=1.-smoothstep(1.45,1.66,abs(mod(st.y,10.)-5.));
  float marks=max(edges,(1.-smoothstep(.063-aa,.064+aa,x))*broken*(1.-smoothstep(.005,.107,single)))*(1.-clamp(-site.w,0.,1.));
  float trail=smoothstep(.23,.46,abs(abs(mix(x-1.63,lateral,single))-.63));
  vec3 c=grit*(.811+.089*trail)+vec3(.034,.027,.022);
  c=mix(c,vec3(.483,.467,.425),smoothstep(.059,.469,lateral-span)*.4*(1.-single));
  c=mix(c,vec3(.89,.853,.735)*(.826+.414*grit.r),marks*clamp(.12/aa,0.,1.));
  vec3 sunTint=mix(vec3(1.),vec3(1.044,.931,.804),sun.w);
  vec3 shadeTint=mix(vec3(.58,.64,.71),sunTint,shade);
  c*=mix(sunTint,shadeTint,realShadow)*(1.-.26*site.x);
  vec3 rel=p-axle;
  vec2 local=mat2(axis.x,axis.y,-axis.y,axis.x)*rel.xz;
  vec2 uv=local/vec2(4.4,6.8)+.5;
  float chassisAO=texture(contact,uv).r*heightMask;
  float lights=exp(-abs(local.x)*.27-abs(local.y+5.)*.058);
  c*=mix(1.,.26+.552*lights,site.z);
  float aoWeight=mix(.81,.36,realShadow);
  c*=1.-aoWeight*chassisAO*(1.-smoothstep(2.1,3.1,length(rel)));
  return vec4(alpsMist(c,distance(p,eye),sun),1.);
}`,[mist])
const lake=glslFn(`
vec4 alpsLake(vec3 p,vec3 eye,vec4 sun,float t,sampler2D wave,float layer,vec4 current,vec3 envColor,float envStrength){
  vec3 v=normalize(p-eye);
  vec2 q=p.xz/vec2(45.,9.);
  float ripple=texture(wave,q+vec2(t/128.,t/64.)).r-.54;
  float run=texture(wave,q*.38-vec2(t/256.,t/128.)).r-.56;
  float silver=pow(max(0.,1.-abs(v.y)+.21*ripple),5.);
  vec3 skyRef=mix(vec3(.567,.723,.723),envColor,envStrength*.78);
  vec3 c=mix(vec3(.148,.429,.47),skyRef,silver);
  c+=(.243*ripple+.168*run)*step(4.,layer);
  if(current.w>-.999){
    vec3 pool=c;
    vec2 st=vec2(current.x*.125-t*.2890625,current.y*.25);
    float eddy=texture(wave,st*.29).g-.5;
    float waves=texture(wave,st+vec2(eddy*.28,t/128.)).r;
    float broken=texture(wave,st*2.+vec2(t/8.,-eddy)).g;
    float rapid=smoothstep(.136,.692,current.w)*smoothstep(.02,.21,current.z);
    float head=smoothstep(.39,.76,waves*.7+broken*.46);
    vec3 river=mix(vec3(.241,.373,.323),vec3(.032,.166,.211),smoothstep(.047,1.562,current.z));
    c=mix(river,c,.093+.481*silver)+vec3(.091,.14,.146)*(waves-.5);
    c=mix(c,vec3(.792,.869,.845),min(.815,rapid*head));
    c=mix(pool,c,min(1.,current.w+1.));
  }
  float glint=pow(max(0.,dot(v,vec3(sun.x,-sun.y,sun.z))),68.);
  c+=vec3(.855,.666,.293)*glint*(1.+ripple);
  return vec4(alpsMist(c,distance(eye,p),sun),1.);
}`,[mist])
const tunnel=glslFn(`
vec4 alpsLining(vec3 p,vec3 eye,vec2 st,vec4 details,sampler2D rock){
  float s=texture(rock,st/4.).r;
  float pool=.566+.434*cos(st.y*.49);
  float beam=exp(-distance(eye,p)*.038);
  float entrance=smoothstep(.14,.91,details.x);
  vec3 c=mix(vec3(.25,.215,.172)*(.46+.51*pool+beam),vec3(.81,.773,.694),entrance);
  return vec4(c*s,1.);
}`)

export function surfaces(a,light,soil){
  const {sun,axle,head,clock,shadeNode,shadowMix,envMix}=light
  const p=positionWorld,e=cameraPosition,s=varying(attribute('state','vec4'))
  const road=varying(sealState(attribute('state','vec4')))
  const tex=name=>texture(a[name])
  const rock=tex('rock')
  const lakeEnv=light.envNode?light.envNode(float(.72)):vec3(.567,.723,.723)
  const materials={
    sky:surfaceMaterial(sky(p,e,sun,tex('clouds')),T.BackSide),
    mountain:surfaceMaterial(mountain(p,e,sun,uv(),tex('slopes'),tex('ice'),tex('horizon'),rock)),
    ground:surfaceMaterial(hillside(p,e,sun,normalWorld,uv(),s,rock,tex('grass'),tex('meadow'),texture(soil),light.layers,shadeNode).mul(vec4(vec3(light.shade.terrain()),1))),
    road:surfaceMaterial(asphalt(p,e,sun,uv(),road,axle,head,tex('asphalt'),tex('contact'),light.shade.seal(),shadeNode,shadowMix)),
    lake:surfaceMaterial(lake(p,e,sun,clock,rock,light.layers,varying(attribute('flow','vec4')),lakeEnv,envMix)),
    lining:surfaceMaterial(tunnel(p,e,uv(),varying(attribute('details','vec4')),rock))
  }
  materials.sky.depthWrite=false
  return materials
}

const fan=glslFn(`
vec3 alpsFan(vec3 pos,vec4 root,vec4 form,mat4 frame,vec3 eye){
  vec3 offset=eye-(frame*vec4(root.xyz,1.)).xyz;
  vec2 across=normalize(vec2(offset.z,-offset.x)+.0001);
  float lean=(fract(15.61*form.z)-.5)*.196*(pos.y-.21);
  vec2 side=across*root.w*(pos.x+lean);
  return root.xyz+vec3(side.x,pos.y*form.x,side.y);
}`)
const leafMask=glslFn(`
float alpsLeafAlpha(vec2 st,vec4 form,sampler2D grasses,sampler2D bushes){
  float seed=fract(form.z*3.47);
  float shrub=1.-step(.2,abs(form.y-6.));
  float kind=mod(form.y,8.);
  vec2 cell=vec2(mod(kind,4.),1.-floor(kind/4.));
  vec4 sprig=texture(grasses,(cell+.018+.964*st)*vec2(.25,.5),.15);
  vec2 crown=vec2(step(.5,seed),step(.5,fract(form.z*31.41)));
  vec4 leaf=texture(bushes,(crown+.01+.98*vec2(st.x,1.-st.y))*.5,.25);
  return mix(sprig.a,leaf.a,shrub);
}`)
const leaves=glslFn(`
vec4 alpsLeaves(vec3 p,vec3 eye,vec4 sun,vec2 st,vec4 form,sampler2D grasses,sampler2D bushes,float shade){
  float seed=fract(form.z*3.47);
  float shrub=1.-step(.2,abs(form.y-6.));
  float tree=step(3.9,form.y)*(1.-step(7.9,form.y))*(1.-shrub);
  float kind=mod(form.y,8.);
  vec2 cell=vec2(mod(kind,4.),1.-floor(kind/4.));
  vec4 sprig=texture(grasses,(cell+.018+.964*st)*vec2(.25,.5),.15);
  vec2 crown=vec2(step(.5,seed),step(.5,fract(form.z*31.41)));
  vec4 leaf=texture(bushes,(crown+.01+.98*vec2(st.x,1.-st.y))*.5,.25);
  vec4 tex=mix(sprig,leaf,shrub);
  float d=distance(eye,p);
  float end=mix(mix(114.,329.,shrub),845.,tree)*(.803+.197*seed);
  float weight=1.-smoothstep(.72*end,end,d);
  if(tex.a*weight<.29)discard;
  float green=smoothstep(.27,.86,form.w+.21*seed);
  vec3 straw=mix(vec3(.695,.525,.286),vec3(.365,.391,.14),green);
  vec3 bush=mix(vec3(.436,.321,.163),vec3(.272,.293,.128),seed);
  vec3 pine=mix(vec3(.164,.196,.13),vec3(.22,.273,.169),seed);
  vec3 c=mix(mix(straw,bush,shrub),pine,tree);
  c*=(.483+.66*tex.g+.334*tex.b)*(.55+.61*st.y)*(.885+.23*seed);
  c*=mix(vec3(.922,.949,.93),vec3(1.07,.98,.763),st.x)*mix(.72,1.,shade);
  return vec4(alpsMist(c,d,sun),1.);
}`,[mist])
const prop=glslFn(`
vec3 alpsProp(vec3 pos,vec4 x,vec4 y,vec4 z,vec4 seat){
  return mat3(x.xyz,y.xyz,z.xyz)*pos+seat.xyz;
}`)
const enamel=glslFn(`
vec3 alpsEnamel(vec3 n,vec4 x,vec4 y,vec4 z,vec4 sun){
  vec3 axis=mat3(normalize(x.xyz),normalize(y.xyz),normalize(z.xyz))*n;
  float light=max(0.,dot(sun.xyz,axis));
  return vec3(x.w,y.w,z.w)*(.719+.4*light+.126*axis.y);
}`)
const hardware=glslFn(`
vec4 alpsHardware(vec3 p,vec3 eye,vec4 sun,vec3 paint,float shade){
  return vec4(alpsMist(paint*mix(.64,1.,shade),distance(p,eye),sun),1.);
}`,[mist])
const masonry=glslFn(`
vec4 alpsMasonry(vec3 p,vec3 eye,vec3 n,vec4 sun,vec3 color){
  float light=.58+.36*max(0.,dot(n,sun.xyz))+.14*n.y;
  return vec4(alpsMist(color*light,distance(p,eye),sun),1.);
}`,[mist])
const bridgeStone=glslFn(`
vec4 alpsBridge(vec3 p,vec3 eye,vec3 n,vec4 sun,vec4 ink,vec2 st,sampler2D rock){
  float kind=floor(ink.a*255.+.5);
  float relief=texture(rock,st*.314).r;
  vec2 cut=st+vec2(.028,.017)*(relief-.53);
  float row=floor(cut.y/.318);
  float seed=fract(13.767*fract(1.3937*row+.192));
  vec2 q=vec2(cut.x/(.477+.351*seed)+2.37*seed,cut.y/.318);
  vec2 bed=.5-abs(fract(q)-.5);
  float mortar=(1.-smoothstep(.002,.021,min(bed.x*.6,bed.y*.318)))*(1.-smoothstep(.02,.09,length(fwidth(st))));
  float light=.66+.42*max(0.,dot(n,sun.xyz))+.121*n.y;
  vec3 c=ink.rgb*(kind>1.5?1.:.68+.64*relief);
  if(kind==6.)c*=.889+.203*relief;
  if(kind<.5)c*=(.87+.23*fract(dot(floor(q),vec2(.319,.171))))*(1.-mortar*.33);
  return vec4(alpsMist(c*light,distance(p,eye),sun),1.);
}`,[mist])
export function roadside(a,{sun,shadeNode,enhanced}){
  const root=attribute('root','vec4'),form=attribute('form','vec4')
  const floraTex=texture(a.flora),scrubTex=texture(a.scrub)
  const vForm=varying(form)
  const plants=surfaceMaterial(leaves(positionWorld,cameraPosition,sun,uv(),vForm,floraTex,scrubTex,shadeNode))
  plants.positionNode=fan(positionGeometry,root,form,modelWorldMatrix,cameraPosition)
  if(enhanced)plants.maskShadowNode=leafMask(uv(),vForm,floraTex,scrubTex).greaterThan(.31)
  const [x,y,z,seat]=['east','up','along','seat'].map(name=>attribute(name,'vec4'))
  const color=varying(enamel(normalGeometry,x,y,z,sun))
  const posts=surfaceMaterial(hardware(positionWorld,cameraPosition,sun,color,shadeNode))
  posts.positionNode=prop(positionGeometry,x,y,z,seat)
  const italian=surfaceMaterial(masonry(positionWorld,cameraPosition,normalWorld,sun,varying(attribute('ink','vec4')).rgb))
  const bridge=surfaceMaterial(bridgeStone(positionWorld,cameraPosition,normalWorld,sun,varying(attribute('ink','vec4')),uv(),texture(a.rock)))
  return {plants,posts,italian,bridge}
}
