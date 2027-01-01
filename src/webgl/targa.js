import {slottedSpoke} from '../rim.js'
import {placeCut} from '../cabin-maps.js'
import * as T from 'three/webgpu'
import {glslFn,uniform,positionWorld,cameraPosition,normalWorld,texture,varying,
  attribute,positionGeometry,float,vec4,vec3} from 'three/tsl'
import {chassis,luggage,numberPlate,piece,consolidate} from '../automobile.js'
import {deckCarrier} from '../deck.js'
import {swatches} from '../paint.js'
import {dialFaces,layout,dialSeat,instrumentPod,revAngle} from '../instruments.js'
import {armSlots,gripPose,fingerWeights,hub,cockpitHub,columnTilt} from '../grip.js'
import {shifter} from '../shifter.js'
import {linkage} from '../windscreen.js'
import dimensions from '../coachwork.json' with {type:'json'}
import {surfaceMaterial} from './surfaces.js'

// Bake per-vertex COLOR_0 cavity/colour attributes into a compact RGBA8
// DataTexture indexed by gl_VertexID + per-object uniform offset, and delete
// the vertex colour attribute from every geometry. PowerVR D-series GLES 3.2
// hangs after ~295 frames when a shadow-receiving material reads a per-vertex
// colour attribute; this keeps 100% of baked cavity detail with real shadows on.
const ATLAS_WIDTH=512
export function bakeVertexColorsToTexture(root){
  const seen=new Map()
  const entries=[]
  let total=0
  root.traverse(o=>{
    if(!o.isMesh||!o.geometry)return
    const geo=o.geometry
    if(seen.has(geo)){
      o.userData.aoOffset=seen.get(geo)
      return
    }
    if(!geo.hasAttribute('color')){
      o.userData.aoOffset=-1
      seen.set(geo,-1)
      return
    }
    const attr=geo.getAttribute('color')
    const offset=total
    total+=attr.count
    entries.push({geo,attr,offset})
    seen.set(geo,offset)
    o.userData.aoOffset=offset
  })
  const height=Math.max(1,Math.ceil(Math.max(1,total)/ATLAS_WIDTH))
  const data=new Uint8Array(ATLAS_WIDTH*height*4)
  data.fill(255)
  const byte=v=>Math.round(Math.min(1,Math.max(0,v))*255)
  for(const {geo,attr,offset} of entries){
    const size=attr.itemSize
    for(let i=0;i<attr.count;i++){
      const dst=(offset+i)*4
      data[dst]=byte(attr.getX(i))
      data[dst+1]=size>1?byte(attr.getY(i)):data[dst]
      data[dst+2]=size>2?byte(attr.getZ(i)):data[dst]
      data[dst+3]=size>3?byte(attr.getW(i)):255
    }
    geo.deleteAttribute('color')
  }
  const map=new T.DataTexture(data,ATLAS_WIDTH,height,T.RGBAFormat)
  map.minFilter=map.magFilter=T.NearestFilter
  map.generateMipmaps=false
  map.flipY=false
  map.colorSpace=T.NoColorSpace
  map.needsUpdate=true
  return {map,total,meshes:entries.length}
}

export function stripShadowReceiverVertexColors(root){
  let stripped=0
  root.traverse(o=>{
    if(o.isMesh&&o.geometry?.hasAttribute('color')){
      o.geometry.deleteAttribute('color')
      if(o.userData.aoOffset===undefined)o.userData.aoOffset=-1
      stripped++
    }
  })
  return stripped
}

const sampleCavity=glslFn(`
vec3 alpsCavity(sampler2D atlas,int base){
  if(base<0)return vec3(1.);
  int id=gl_VertexID+base;
  return texelFetch(atlas,ivec2(id&511,id>>9),0).rgb;
}`)

const varnish=glslFn(`
vec4 alpsFinish(vec3 p,vec3 eye,vec3 n,vec4 sun,vec3 pigment,vec3 cavity,vec3 trim,vec4 lamps,float layer,float shade,vec3 liveEnv,float envStrength){
  vec3 v=normalize(p-eye);
  vec3 r=reflect(v,n);
  float f=pow(1.-clamp(abs(dot(v,n)),0.,1.),3.);
  float ao=dot(cavity,vec3(.31,.32,.37));
  vec3 paint=pigment*(.526+.349*max(0.,dot(n,sun.xyz))*shade+.214*n.y);
  vec3 tint=mix(vec3(1.),vec3(1.,.872,.718),sun.w);
  vec3 skyEnv=mix(vec3(.156,.128,.108),vec3(.707,.634,.463),smoothstep(-.52,-.041,r.y));
  skyEnv=mix(skyEnv,mix(vec3(.94,.911,.856),vec3(.32,.534,.746),max(r.y,0.)),smoothstep(.047,.103,r.y));
  vec3 env=mix(skyEnv,liveEnv,envStrength*(1.-.75*lamps.z));
  float shine=pow(max(dot(sun.xyz,r),0.),81.)*shade;
  float gloss=(trim.x+f*.36)*step(2.,layer);
  vec3 c=mix(paint,env*mix(pigment,vec3(1.),.731),min(.946,gloss));
  c+=tint*shine*gloss*1.72;
  c*=mix(.51,1.,ao)*tint;
  c*=1.-.63*lamps.z;
  c+=max(trim.z,0.)*lamps.y*vec3(.94,.85,.59)+max(-trim.z,0.)*(.17+lamps.x)*vec3(.719,.063,.013);
  c+=step(1.5,trim.z)*lamps.w*vec3(.96,.48,.05);
  return vec4(c,trim.y);
}`)
// Let adjacent sub-pixel slats and the backing converge to the same
// colour. Otherwise their pitch beats against the moving pixel grid.
const louvres=glslFn(`
vec4 alpsSlats(vec4 finish,vec3 p,vec3 eye,mat4 frame){
  vec3 q=(vec4(p-frame[3].xyz,0.)*frame).xyz;
  float farField=smoothstep(1.83,4.42,length(p-eye));
  float mask=step(1.44,q.z)*(1.-smoothstep(.398,.419,abs(q.x)));
  vec3 steel=vec3(.283,.272,.253)*(.927-.31*abs(q.x));
  return mix(finish,vec4(steel,1.),mask*farField);
}`)
const cloth=glslFn(`
vec4 alpsFabric(vec3 pigment,vec3 n,vec4 sun,float shade){
  float light=.637+.33*max(0.,dot(n,sun.xyz))*shade+.126*n.y;
  return vec4(pigment*light,1.);
}`)
const sleeves=glslFn(`
vec3 alpsSleeves(vec3 point,vec4 w,mat4 upperL,mat4 foreL,mat4 upperR,mat4 foreR,mat4 leftPalm,mat4 rightPalm,mat4 fingers){
  vec4 p=vec4(point,1.);
  vec3 v=point*(1.-dot(w.xyz,vec3(1.)));
  if(w.w<.5){
    v+=w.x*(upperL*p).xyz+w.y*(foreL*p).xyz+w.z*(leftPalm*p).xyz;
  }else{
    float curl=clamp((255.*w.w-128.)/127.,0.,1.);
    v+=w.x*(upperR*p).xyz+w.y*(foreR*p).xyz+w.z*mix((rightPalm*p).xyz,(fingers*p).xyz,curl);
  }
  return v;
}`)

const finishes={
  ivory:[0xe5dfd3,.166],chrome:[0xdad8d3,.84],steel:[0xa8a6a3,.612],rim:[0xd5d1c7,.462],
  brass:[0xd3984e,.44],top:[0x262629],black:[0x212123],leather:[0x322821,.048],
  windows:[0x7a9396,.72,.157],mirror:[0x74919c,.965],prism:[0xc1b984,.752],
  grille:[0x292b2a],grilleSilver:[0x494845,.132],hide:[0x6c4128],tyre:[0x292727],
  tread:[0x2c2a29],rubber:[0x1e1e1d],sidewall:[0x353433],shut:[0x111111],wood:[0x60381f],
  enamel:[0xdfd9c8,.271],disc:[0x848585,.356],reflector:[0xf7efdd,.829],bowl:[0xbbbcb6,.813],
  bulb:[0xddd8bd,.676,1,1],headlamp:[0xfaf3de,.56,.671,1],ruby:[0xa31507,.132,1,-1],
  amber:[0xeb7722,.194,1,2],badge:[0xcda558,.39],saddle:[0x8c522c,.055],carpet:[0x2e231c,.01],
  walnut:[0x653a1e,.18],alloy:[0xc9c7c1,.68],mesh:[0x2d2e2d,.18],chromeSatin:[0xb9b8b4,.62]
}
const color=hex=>new T.Color(hex).convertLinearToSRGB()
function print(map){
  map.colorSpace=T.NoColorSpace
  return surfaceMaterial(texture(map),T.FrontSide)
}
function cockpit(body,mount,trim,dials,panel){
  const pod=instrumentPod(),faces=print(dials??dialFaces()),pivots=[]
  body.add(pod)
  const orange=surfaceMaterial(vec4(.956,.284,.106,1))
  const dashboard=new T.Group()
  body.add(dashboard)
  panel(piece(dashboard,new T.BoxGeometry(1.296,.111,.184),trim.black,0,.771,-.388),'front')
  piece(dashboard,new T.BoxGeometry(.29,.084,.084),trim.black,.063,.67,-.329)
  piece(dashboard,new T.BoxGeometry(.147,.026,.005),trim.rim,.049,.666,-.284)
  for(const x of [-.631,-.028,.12])piece(dashboard,new T.CylinderGeometry(.018,.021,.042,16),
    trim.rubber,x,.662,-.277).rotation.x=Math.PI/2
  for(const [i,[x,r]] of layout.entries()){
    const {y,z}=dialSeat(x)
    const circle=new T.CircleGeometry(r,44),uv=circle.attributes.uv
    for(let j=0;j<uv.count;j++)uv.setX(j,(i+uv.getX(j))/6)
    piece(pod,new T.CylinderGeometry(r+.004,r+.005,.044,36),trim.black,x,y,z-.022).rotation.x=Math.PI*.5
    piece(pod,circle,faces,x,y,z+.001)
    piece(pod,new T.TorusGeometry(r+.001,.00182,6,44),trim.chrome,x,y,z+.005)
    const pivot=new T.Group()
    pivot.position.set(x,y,z+.003)
    piece(pivot,new T.BoxGeometry(.0021,r*.949,.001),orange,0,r*.342,0)
    piece(pivot,new T.CircleGeometry(.0056,14),trim.black,0,0,.001)
    pod.add(pivot)
    pivots.push(pivot)
  }
  return {mount,update(v){
    const degrees=[-49,35,revAngle(v.rpm),-134+263*v.speed*3.6/200,65+v.time/120]
    pivots.forEach((pivot,i)=>{pivot.rotation.z=-degrees[i]*Math.PI/180})
  }}
}

// Keep the small shell's steering pivot. Flat drilled blades and a single
// batch of printed dials use the same cuts as the full dished wheel.
function smallWheel(mount,trim,coach,panel){
  const wheel=new T.Group()
  mount.add(wheel)
  wheel.rotation.x=-Math.atan(.46)
  panel(piece(wheel,new T.TorusGeometry(.184,coach?.01255:.01124,12,56),trim.walnut,0,0,0),'rim')
  const cap=coach?[[32,20],[35,23],[35,37],[33,42],[30,44],[25,45.4],[18,46.6],[10,47.3],[0,47.6]]:
    [[36,22],[38,25],[38,33],[36,38],[31,40],[16,41.6],[0,42]]
  const lathe=new T.LatheGeometry(cap.map(([r,h])=>new T.Vector2(r/1000,h/1000)),24)
  panel(piece(wheel,lathe.rotateX(Math.PI/2),trim.black,0,0,0),'horn')
  const lean=coach?.086:.137
  for(const [i,angle] of [lean,Math.PI-lean,-Math.PI/2].entries()){
    const blade=new T.ShapeGeometry(coach?coach.spokeProfile():slottedSpoke(),5)
    const p=blade.attributes.position
    for(let j=0;j<p.count;j++)p.setZ(j,.023*(.18-p.getX(j))/.157)
    blade.computeVertexNormals()
    const spoke=piece(wheel,blade,trim.alloy,0,0,.002)
    spoke.rotation.z=angle
    panel(spoke,'blade'+i)
  }
  consolidate(wheel)
  return wheel
}

function roadster(cell,mount,trim,coach,dials,panel){
  const fixed=new T.Group()
  cell.add(fixed)
  panel(piece(fixed,new T.BoxGeometry(1.438,.202,.167),trim.black,.039,.801,-.411),'front')
  const ink=print(dials),hand=surfaceMaterial(vec4(.91,.84,.7,1))
  const pivots=[],angles=new Float32Array(10)
  for(const [i,[x,y,z,R]] of coach.bank.entries()){
    const r=R*.001
    piece(fixed,new T.CylinderGeometry(r+.004,r+.005,.052,32),trim.black,x,y,z-.026).rotation.x=Math.PI/2
    piece(fixed,coach.dialDisk(i,r,36),ink,x,y,z+.001)
    piece(fixed,new T.TorusGeometry(r+.0009,.0016,5,32),trim.chrome,x,y,z+.003)
    const pivot=new T.Group()
    pivot.position.set(x,y,z+.002)
    piece(pivot,new T.BoxGeometry(.0016,r*.88,.001),hand,0,r*.31,0)
    cell.add(pivot)
    pivots.push(pivot)
  }
  consolidate(fixed)
  return {mount,update(v){
    coach.readings(v,angles)
    for(let i=0;i<pivots.length;i++)pivots[i].rotation.z=angles[i]
  }}
}

export function targa(scene,a,light,coach){
  const {sun,layers,shadeNode=float(1),envMix=float(0),enhanced=false}=light
  const spec=coach?.spec??dimensions
  const palette=spec.palette??swatches
  const original=coach?a.valdora:a.targa
  const {body,car,position,wheels}=chassis(scene,original,spec)
  if(a.cabinUV)car.traverse(o=>{
    if(o.isMesh)placeCut(o,a.cabinUV,o.name)
  })
  const {map:cavityMap}=bakeVertexColorsToTexture(car)
  const aoBase=uniform(0,'int').onObjectUpdate(({object})=>object.userData.aoOffset??-1)
  const ivory=uniform(color(palette[0].rgb)),lamps=uniform(new T.Vector4())
  const baked=varying(sampleCavity(texture(cavityMap),aoBase))
  function coating(name,ao){
    const [hex,gloss=.008,alpha=1,lamp=0]=finishes[name]||finishes.black
    const base=name==='ivory'?ivory:uniform(color(hex))
    const liveEnv=light.envNode?light.envNode(float(gloss)):vec3(0)
    const node=varnish(positionWorld,cameraPosition,normalWorld,sun,base,ao,vec3(gloss,alpha,lamp),lamps,layers,shadeNode,liveEnv,envMix)
    const grille=name==='grille'||name==='grilleSilver'
    const m=surfaceMaterial(grille?louvres(node,positionWorld,cameraPosition,uniform(body.matrixWorld)):node,T.FrontSide)
    if(alpha<1){m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide;m.forceSinglePass=true}
    return m
  }
  // The light path here is display-referred. Use exactly the same
  // physical cuts as WebGPU without introducing any vertex colours.
  let upholstery
  if(a.cabinDye){
    const grain=texture(a.cabinNap)
    const pigment=texture(a.cabinDye).rgb.mul(grain.a.mul(.32).add(.68))
    const gloss=grain.b.oneMinus().mul(.14)
    const pass=varnish(positionWorld,cameraPosition,normalWorld,sun,pigment,baked,vec3(gloss,1,0),
      lamps,layers,shadeNode,vec3(0),float(0))
    upholstery=surfaceMaterial(pass,T.FrontSide)
    upholstery.userData.cabinUV=true
  }
  const library=new Map()
  car.traverse(o=>{
    if(!o.isMesh)return
    const key=o.material.name
    if(!library.has(key))library.set(key,coating(key,baked))
    o.material=o.geometry.userData.cabinUV?upholstery:library.get(key)
  })
  const trim={}
  for(const key of ['chrome','rim','rubber','black','brass','walnut','alloy'])trim[key]=library.get(key)||coating(key,baked)
  trim.rail=trim.chrome
  trim.oak=surfaceMaterial(cloth(uniform(color(0x873923)),normalWorld,sun,shadeNode))
  const plate=print(numberPlate(true))
  const plates=coach?[[2.425,.566],[-2.211,.301]]:[[2.024,.456],[-1.988,.256]]
  for(const [z,y] of plates){
    piece(body,new T.PlaneGeometry(.356,.122),plate,0,y,z+.007*Math.sign(z)).rotation.y=z<0?Math.PI:0
  }
  const wipers=linkage(original,!!coach)
  const raiseLights=coach?.linkHeadlamps(original)
  const panel=original.getObjectByName('panel')
  let rack,bags,deck,cell=body
  if(coach){
    cell=new T.Group()
    cell.position.fromArray(spec.cell)
    body.add(cell)
  }else{
    const cargo=luggage(body,a,trim,null)
    rack=cargo.rack
    bags=cargo.bags
    deck=deckCarrier(trim,null)
    body.add(deck)
  }
  const lever=coach?null:shifter(body,original,trim.black,{polish:()=>null})
  const mount=new T.Group()
  const wheel=original.getObjectByName('steering')
  mount.position.copy(hub)
  if(wheel){
    wheel.position.sub(hub)
    mount.add(wheel)
  }else if(!coach||!a.cabinUV){
    piece(mount,new T.TorusGeometry(.184,.0136,14,48),trim.walnut,0,0,0)
    piece(mount,new T.CylinderGeometry(.04,.042,.032,20),trim.black,0,0,0).rotation.x=Math.PI/2
  }
  cell.add(mount)
  const panelFinish=(mesh,key)=>{
    if(!a.cabinUV)return
    if(!placeCut(mesh,a.cabinUV,key))throw Error('Missing compact trim cut '+key)
    mesh.material=upholstery
  }
  if(lever&&a.cabinUV){
    panelFinish(lever.boot,'gaiter')
    panelFinish(lever.ball,'knob')
  }
  const trimmed=a.cabinUV&&smallWheel(mount,trim,coach,panelFinish)
  const dash=coach?(a.cabinUV?roadster(cell,mount,trim,coach,a.cabinDials,panelFinish):
    {mount,update(){}}):cockpit(body,mount,trim,a.cabinDials,panelFinish)
  dash.lever=lever
  const jacket=a.coat.getObjectByName('Coat'),look=new T.Group()
  coach?.fitDriver(jacket)
  look.position.set(-.333,.982,.211)
  a.portrait.position.set(0,-.014,0)
  a.portrait.rotation.y=Math.PI
  look.add(a.portrait)
  cell.add(jacket,look)
  const fabrics=new Map()
  car.traverse(o=>{
    if(!o.isMesh)return
    if(!o.material.fragmentNode){
      const old=o.material
      if(!fabrics.has(old)){
        const base=uniform(old.color.clone().convertLinearToSRGB())
        if(old.map)old.map.colorSpace=T.NoColorSpace
        const pigment=old.map?texture(old.map).rgb.mul(base):base
        fabrics.set(old,surfaceMaterial(cloth(pigment,normalWorld,sun,shadeNode)))
      }
      o.material=fabrics.get(old)
    }
    if(o.userData.aoOffset===undefined)o.userData.aoOffset=-1
    if(enhanced){
      o.receiveShadow=true
      o.castShadow=!o.material.transparent
      if(o.castShadow)o.layers.enable(1)
    }else{
      o.receiveShadow=o.castShadow=false
    }
  })
  // Enforce zero per-vertex colour attributes across the entire car hierarchy.
  stripShadowReceiverVertexColors(car)
  const pose=Array.from({length:armSlots},()=>new T.Matrix4())
  fingerWeights(jacket)
  const turn=gripPose(jacket)
  jacket.material.positionNode=sleeves(positionGeometry,attribute('_arm','vec4'),...pose.map(m=>uniform(m)))
  const align=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.atan(.46)-columnTilt)
  return {car,body,wheels,cell,dash,bags,deck,cavityMap,dispose(){cavityMap.dispose()},update(v,r){
    position(v,r)
    const flash=v.visits?.beam||0
    const level=v.lamps??r.lamps??0
    raiseLights?.(level,v.time??0,v.visits?.flashed)
    lamps.value.set(v.brake||0,Math.max(level,flash),r.tunnel,v.hands?.lamp||0)
    ivory.value.setHex(palette[v.color]?.rgb??palette[0].rgb).convertLinearToSRGB()
    wipers(v.screen?.angle||0)
    if(panel){
      panel.visible=rack.visible=bags.visible=!v.open
      deck.visible=!!v.open
    }
    look.visible=!v.cockpit
    look.rotation.y=.029+.159*v.wheel
    turn(pose,mount.quaternion,v.wheel||0,v.cockpit,v)
    if(v.cockpit)mount.quaternion.premultiply(align)
    if(wheel&&trimmed){
      wheel.visible=!v.cockpit
      trimmed.visible=!!v.cockpit
    }
    mount.position.copy(v.cockpit?cockpitHub:hub)
    lever?.update(v)
    dash.update(v)
  }}
}
