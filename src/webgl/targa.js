import * as T from 'three/webgpu'
import {glslFn,uniform,positionWorld,cameraPosition,normalWorld,texture,varying,
  attribute,positionGeometry,vec4,vec3} from 'three/tsl'
import {chassis,luggage,numberPlate,piece} from '../automobile.js'
import {deckCarrier} from '../deck.js'
import {swatches} from '../paint.js'
import {dialFaces,layout,dialSeat,instrumentPod,revAngle} from '../instruments.js'
import {armSlots,gripPose,fingerWeights,hub,cockpitHub,columnTilt} from '../grip.js'
import {shifter} from '../shifter.js'
import {linkage} from '../windscreen.js'
import dimensions from '../coachwork.json' with {type:'json'}
import {surfaceMaterial} from './surfaces.js'

// No environment cube, comparison sampler or shadow atlas. Use the
// body's baked cavity channels and the same sun as the outdoor pass.
const varnish=glslFn(`
vec4 alpsFinish(vec3 p,vec3 eye,vec3 n,vec4 sun,vec3 pigment,vec3 cavity,vec3 trim,vec4 lamps,float layer){
  vec3 v=normalize(p-eye);
  vec3 r=reflect(v,n);
  float f=pow(1.-clamp(abs(dot(v,n)),0.,1.),3.);
  float ao=dot(cavity,vec3(.31,.32,.37));
  vec3 paint=pigment*(.526+.349*max(0.,dot(n,sun.xyz))+.214*n.y);
  vec3 tint=mix(vec3(1.),vec3(1.,.872,.718),sun.w);
  vec3 env=mix(vec3(.156,.128,.108),vec3(.707,.634,.463),smoothstep(-.52,-.041,r.y));
  env=mix(env,mix(vec3(.94,.911,.856),vec3(.32,.534,.746),max(r.y,0.)),smoothstep(.047,.103,r.y));
  float shine=pow(max(dot(sun.xyz,r),0.),81.);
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
vec4 alpsFabric(vec3 pigment,vec3 n,vec4 sun){
  float light=.637+.33*max(0.,dot(n,sun.xyz))+.126*n.y;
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
  amber:[0xeb7722,.194,1,2],badge:[0xcda558,.39],saddle:[0xb67a48,.075],tan:[0xc88238,.082],
  welt:[0xe2ae72,.092],carpet:[0x2e231c,.01],walnut:[0x653a1e,.26],alloy:[0xc9c7c1,.68],
  mesh:[0x2d2e2d,.18],chromeSatin:[0xb9b8b4,.62]
}
const color=hex=>new T.Color(hex).convertLinearToSRGB()
function print(map){
  map.colorSpace=T.NoColorSpace
  return surfaceMaterial(texture(map),T.FrontSide)
}
function cockpit(body,mount,trim){
  const pod=instrumentPod(),faces=print(dialFaces()),pivots=[]
  body.add(pod)
  const orange=surfaceMaterial(vec4(.956,.284,.106,1))
  const dashboard=new T.Group()
  body.add(dashboard)
  piece(dashboard,new T.BoxGeometry(1.296,.111,.184),trim.black,0,.771,-.388)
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

function spyderCockpit(cell,mount,trim){
  // Clean WebGL2 fallback interior for the open-top Valdora Spyder:
  // 3-spoke walnut/alloy steering wheel, tan saddle dash fascia, 8 gauges & chrome shift lever.
  const dash=new T.Group()
  cell.add(dash)
  piece(dash,new T.BoxGeometry(1.42,.18,.14),trim.tan,.039,.79,-.39)
  piece(dash,new T.BoxGeometry(1.44,.06,.24),trim.black,.039,.90,-.42)
  piece(dash,new T.BoxGeometry(.30,.24,.18),trim.tan,.039,.62,-.29)
  const dialMat=surfaceMaterial(vec4(.06,.065,.068,1))
  const cream=surfaceMaterial(vec4(.88,.84,.74,1))
  const dialSpecs=[[-.418,.82,-.315,.058],[-.224,.82,-.315,.058],[-.322,.845,-.315,.026],
    [-.098,.81,-.315,.026],[-.028,.81,-.315,.026],[.042,.81,-.315,.026],[.112,.81,-.315,.026],[.182,.81,-.315,.026]]
  const pivots=[]
  for(const [x,y,z,r] of dialSpecs){
    piece(dash,new T.CircleGeometry(r,28),dialMat,x,y,z+.002)
    piece(dash,new T.TorusGeometry(r+.002,.0022,6,32),trim.chrome,x,y,z+.005)
    const p=new T.Group()
    p.position.set(x,y,z+.004)
    piece(p,new T.BoxGeometry(.002,r*.82,.001),cream,0,r*.30,0)
    dash.add(p)
    pivots.push(p)
  }
  return {mount,update(v){
    pivots[0].rotation.z=-revAngle(v.rpm)*Math.PI/180
    pivots[1].rotation.z=-(-130+260*v.speed*3.6/300)*Math.PI/180
  }}
}

export function targa(scene,a,{sun,layers},coach){
  const spec=coach?.spec??dimensions
  const palette=spec.palette??swatches
  const original=coach?a.valdora:a.targa
  const {body,car,position}=chassis(scene,original,spec)
  const ivory=uniform(color(palette[0].rgb)),lamps=uniform(new T.Vector4())
  const baked=varying(attribute('color','vec4')).rgb
  function coating(name,ao){
    const [hex,gloss=.008,alpha=1,lamp=0]=finishes[name]||finishes.black
    const base=name==='ivory'?ivory:uniform(color(hex))
    const node=varnish(positionWorld,cameraPosition,normalWorld,sun,base,ao,vec3(gloss,alpha,lamp),lamps,layers)
    const grille=name==='grille'||name==='grilleSilver'
    const m=surfaceMaterial(grille?louvres(node,positionWorld,cameraPosition,uniform(body.matrixWorld)):node,T.FrontSide)
    if(alpha<1){m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide;m.forceSinglePass=true}
    return m
  }
  const library=new Map()
  car.traverse(o=>{
    if(!o.isMesh)return
    const key=o.material.name
    if(!library.has(key))library.set(key,coating(key,o.geometry.hasAttribute('color')?baked:vec3(1)))
    o.material=library.get(key)
  })
  const trim={}
  for(const key of ['chrome','rim','rubber','black','brass','walnut','alloy','tan','welt'])trim[key]=coating(key,vec3(1))
  trim.rail=trim.chrome
  trim.oak=new T.MeshBasicMaterial({color:0x873923})
  trim.horn=surfaceMaterial(vec4(.16,.34,.52,1))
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
  }else{
    // 3-spoke laminated walnut & brushed alloy wheel with horn cap (replaces bare floating torus!)
    piece(mount,new T.TorusGeometry(.184,.0136,16,64),trim.walnut,0,0,0)
    for(const ang of [0.086,Math.PI-0.086,-Math.PI/2]){
      const sp=piece(mount,new T.BoxGeometry(.145,.026,.004),trim.alloy,Math.cos(ang)*.098,Math.sin(ang)*.098,-.008)
      sp.rotation.z=ang
    }
    piece(mount,new T.CylinderGeometry(.040,.042,.028,24),trim.alloy,0,0,-.006).rotation.x=Math.PI/2
    piece(mount,new T.CylinderGeometry(.029,.029,.008,24),trim.horn,0,0,.008).rotation.x=Math.PI/2
    piece(mount,new T.TorusGeometry(.032,.003,8,28),trim.chrome,0,0,.010)
  }
  cell.add(mount)
  const dash=coach?spyderCockpit(cell,mount,trim):cockpit(body,mount,trim)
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
    if(!o.isMesh||o.material.fragmentNode)return
    const old=o.material
    if(!fabrics.has(old)){
      const base=uniform(old.color.clone().convertLinearToSRGB())
      if(old.map)old.map.colorSpace=T.NoColorSpace
      const pigment=old.map?texture(old.map).rgb.mul(base):base
      fabrics.set(old,surfaceMaterial(cloth(pigment,normalWorld,sun)))
    }
    o.material=fabrics.get(old)
  })
  const pose=Array.from({length:armSlots},()=>new T.Matrix4())
  fingerWeights(jacket)
  const turn=gripPose(jacket)
  jacket.material.positionNode=sleeves(positionGeometry,attribute('_arm','vec4'),...pose.map(m=>uniform(m)))
  const align=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.atan(.46)-columnTilt)
  return {car,body,cell,dash,bags,deck,update(v,r){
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
    mount.position.copy(v.cockpit?cockpitHub:hub)
    lever?.update(v)
    dash.update(v)
  }}
}
