// All dimensions are in metres. Body +Z points towards the rear bumper.
import * as T from 'three/webgpu'
import {float,positionGeometry,uv,wgslFn} from 'three/tsl'
import {block,consolidate,piece,sweep} from './automobile.js'

// Measured on the painted shoulders to either side of the engine grille.
// The sloping lid is convex. Each rubber pad has its own tangent plane.
const signs=[-1,1]
export const deckFeet=signs.flatMap(s=>[
  {centre:[s*.480,.93604,1.450],normal:[s*.099,.9383,.3315]},
  {centre:[s*.480,.73042,1.846],normal:[s*.152,.8113,.5645]}
])
const centre=.014,top=.144,corner=.027
const material=(name,color,roughness)=>new T.MeshStandardMaterial({name,color,roughness})

function frame(rack,chrome,rubber){
  const inverse=rack.quaternion.clone().invert()
  for(const {centre:contact,normal} of deckFeet){
    const shoe=new T.Group()
    shoe.position.fromArray(contact).sub(rack.position).applyQuaternion(inverse)
    const axis=new T.Vector3(...normal).normalize().applyQuaternion(inverse)
    shoe.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis)
    rack.add(shoe)
    block(shoe,rubber,0,.0035,0,.029,.008,.048,.003)
    block(shoe,chrome,0,.009,0,.027,.006,.043,.002)
    const {x,y,z}=shoe.position
    const side=Math.sign(x)*.464,join=centre+Math.sign(z)*.169
    sweep(rack,chrome,[[x,y+.01,z],[x,y+.022,z],[side,-.021,join],[side,0,join]],.0085)
  }
  // Rolled perimeter, with the two longitudinal runners supporting
  // the case and the lower strap returns passing beneath the tubes.
  const corners=[]
  for(let i=0;i<4;i++){
    const x=i===0||i===3?.436:-.436,z=centre+(i<2?.190:-.190)
    for(let j=0;j<=4;j++){
      const t=(i+j/4)*Math.PI*.5
      corners.push([x+.028*Math.cos(t),0,z+.028*Math.sin(t)])
    }
  }
  sweep(rack,chrome,corners,.0095,128,true)
  // A handhold behind the case. Its straight section is also the
  // perch, clear of the buckle, the sloping lid and the outer return.
  const handle=[[.423,0,centre+.218],[.423,.003,.29],[.423,.004,.329],
    [.409,.004,.352],[.374,.004,.352]]
  sweep(rack,chrome,[...handle,[0,.004,.352],...handle.reverse().map(([x,y,z])=>[-x,y,z])],.0095,96)
  rack.userData.rail=[.3175,.004,.352]
  for(const side of signs){
    const x=side*.327
    sweep(rack,chrome,[[x,0,centre-.218],[x,0,centre+.218]],.009,2)
    block(rack,rubber,x,.010,centre,.027,.005,.329,.002)
  }
  for(const z of [-.13,.13])for(const side of signs){
    sweep(rack,chrome,[[side*.327,0,z+centre],[side*.464,0,z+centre]],.007,2)
  }
}

// A pressed brass cap follows the same fillet as the shell. Project three
// grids onto the rounded corner, including a short flange on each face.
function protector(){
  const pos=[],uv=[],index=[],normals=[]
  const steps=[-.026,-.009,0,.006,.013,.020,corner],n=steps.length
  for(let i=0;i<3;i++){
    const start=pos.length/3
    for(const [u,x] of steps.entries())for(const [v,y] of steps.entries()){
      const p=new T.Vector3()
      p.setComponent(i,corner)
      p.setComponent((i+1)%3,x)
      p.setComponent((i+2)%3,y)
      const normal=p.clone().max(new T.Vector3()).normalize()
      p.min(new T.Vector3()).addScaledVector(normal,corner+.0016)
      pos.push(...p)
      normals.push(...normal)
      uv.push(x,y)
      if(u&&v){
        const j=start+u*n+v
        index.push(j-n-1,j-1,j,j-n-1,j,j-n)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index)
  return g
}

// Stitch pitch stays in the strip's undeformed chart as the bird tugs
// the belt. Fade the thread by footprint before it can sparkle in Chase.
const saddle=wgslFn(`
fn saddle(st:vec2f)->vec4f{
  let d=abs(st.x);
  let footprint=max(fwidth(st),vec2f(.0001));
  let along=st.y/.027;
  let grain=sin(119.*st.x+4.6*sin(49.*st.y))*sin(67.*st.y+2.8*sin(83.*st.x));
  let wear=smoothstep(.06,.092,d+.0031*grain);
  let cover=(1.-smoothstep(.0011,.0036+footprint.x,abs(d-.074)))*
    (1.-smoothstep(.264,.334+footprint.y/.027,abs(fract(along)-.5)));
  let visible=1.-smoothstep(.0027,.0117,max(footprint.x,footprint.y));
  let stitch=cover*visible*step(st.x,.098);
  let chestnut=vec3f(.151,.035,.01)*(.84+.147*grain*visible+.18*wear);
  let colour=mix(chestnut,vec3f(.718,.481,.252),stitch);
  return vec4f(colour,.551-.128*wear+.067*grain*visible+.13*stitch);
}`)

// Catch grit in the rounded corners and along the two leather straps.
// All distances refer to the case itself, including with the lid canted.
const enamel=wgslFn(`
fn enamel(p:vec3f)->vec4f{
  let size=max(length(dpdx(p)),length(dpdy(p)));
  let d=abs(p);
  let edge=smoothstep(.324,.388,d.x)*smoothstep(.145,.192,d.z);
  let seam=min(abs(d.x-.22),d.z);
  let trap=1.-smoothstep(.015,.027,seam);
  let broad=sin(dot(p,vec3f(175.,-413.,242.)))*sin(dot(p,vec3f(366.,129.,-193.)));
  let cell=fract((floor(p*936.)+29.)*vec3f(.1031,.103,.0973));
  let seed=cell+dot(cell,cell.zyx+31.32);
  let spot=fract((seed.x+seed.y)*seed.z);
  let mark=smoothstep(.987,1.,spot+.027*broad+.086*edge+.073*trap)*(1.-smoothstep(.00038,.00167,size));
  let surface=1.-.13*edge-.29*trap-.088*smoothstep(.6,1.,broad)-.391*mark;
  return vec4f(vec3f(.962,.808,.587)*surface,.387+.217*mark+.13*trap);
}`)

function casework(rack,brass,leather,welt){
  const cream=new T.MeshStandardNodeMaterial()
  cream.name='Ivory shell'
  const shell=enamel(positionGeometry).toVar()
  cream.colorNode=shell.rgb
  cream.roughnessNode=shell.a
  cream.aoNode=float(.487)
  const y=top-.066
  block(rack,cream,0,y,centre,.78,.132,.38,corner)
  // The brass valance runs around the parting line of the two shells.
  const seam=[]
  for(let i=0;i<4;i++){
    const x=i===0||i===3?.363:-.363,z=centre+(i<2?.163:-.163)
    for(let j=0;j<=6;j++){
      const t=(i+j/6)*Math.PI*.5
      seam.push([x+corner*Math.cos(t),.092,z+corner*Math.sin(t)])
    }
  }
  sweep(rack,welt,seam,.003,144,true)
  sweep(rack,brass,seam.map(([x,y,z])=>[x,y+.005,z]),.003,144,true)
  const cap=protector()
  for(const a of signs)for(const b of signs)for(const c of signs){
    const g=cap.clone().scale(a,b,c)
    if(a*b*c<0){
      const ix=g.index.array
      for(let i=0;i<ix.length;i+=3)[ix[i+1],ix[i+2]]=[ix[i+2],ix[i+1]]
    }
    piece(rack,g,brass,a*.363,y+b*.039,centre+c*.163)
    piece(rack,new T.SphereGeometry(.003,8,5),brass,a*.35,y+b*.067,centre+c*.151)
    piece(rack,new T.SphereGeometry(.0026,8,5),brass,a*.348,y+b*.025,centre+c*.1915)
  }
  for(const s of signs){
    const x=s*.146,z=centre+.19
    // Draw catches and their pivot, visible from the chase camera.
    block(rack,brass,x,.088,z+.004,.056,.052,.009,.004)
    for(const side of signs){
      const pin=piece(rack,new T.SphereGeometry(.0021,8,5),brass,x+side*.023,.073,z+.009)
      pin.scale.z=.69
    }
    block(rack,welt,x,.086,z+.009,.036,.029,.004,.002)
    block(rack,brass,x,.09,z+.012,.033,.03,.006,.003)
    sweep(rack,brass,[[x-.021,.103,z+.014],[x+.021,.103,z+.014]],.0035,2)
    block(rack,brass,s*.078,.071,z+.006,.023,.026,.017,.005)
    block(rack,brass,x,.092,centre-.193,.067,.036,.008)
  }
  sweep(rack,leather,[[-.078,.071,.214],[-.075,.069,.229],[-.059,.065,.238],
    [0,.063,.239],[.059,.065,.238],[.075,.069,.229],[.078,.071,.214]],.008,32)
}

// Find the common tangent from a round rack tube to the shoulder of
// the case. This keeps the leather taut even on the longer cross strap.
function binding(rack,leather,welt,brass,x,cross=false){
  const belt=new T.Group()
  belt.position.set(x,0,centre)
  if(cross)belt.rotation.y=Math.PI/2
  rack.add(belt)
  const foot=cross?.464:.218,shoulder=cross?.363:.163
  const r=cross?.0165:.0117,R=corner+.002
  const h=top-corner,d=foot-shoulder,pi=Math.PI
  const tangent=Math.atan2(d,h)+Math.asin((r-R)/Math.hypot(d,h))
  const path=[]
  function arc(z,y,r,a,b){
    for(let i=0;i<=10;i++){
      const t=a+(b-a)*i/10,u=Math.cos(t),v=Math.sin(t)
      path.push([z+r*u,y+r*v,u,v])
    }
  }
  arc(foot,0,r,-pi/2,tangent)
  if(x>0){
    // Subdivide just the flexible span on the exposed rear belt. The
    // bill and mesh use this same tangent, in the carrier's local frame.
    const [z0,y0,u,v]=path[path.length-1]
    const y1=h+R*v
    const depth=y=>z0+(y0-y)*v/u
    const bite=.108
    rack.userData.grip={x,y:bite,z:centre+depth(bite),slope:v/u}
    for(const [a,b,n] of [[y0,bite,14],[bite,y1,4]])for(let i=1;i<=n;i++){
      if(b===y1&&i===n)continue
      const y=a+(b-a)*i/n
      path.push([depth(y),y,u,v])
    }
  }
  arc(shoulder,h,R,tangent,pi/2)
  if(cross){
    // Lift the third belt over both longitudinal belts, including
    // their turned edges. Leave the buckle flat in the centre.
    for(const s of [1,-1])for(const z of [.05,.032,.02,-.02,-.032,-.05])
      path.push([s*.22+z,top+.002+(Math.abs(z)<=.02?.0048:Math.abs(z)<=.032?.002:0),0,1])
  }
  arc(-shoulder,h,R,pi/2,pi-tangent)
  arc(-foot,0,r,pi-tangent,1.5*pi)
  path.push(path[0])
  const strip=new T.BufferGeometry(),pos=[],uv=[],indices=[]
  const section=[[-.018,0],[-.017,.0016],[0,.002],[.017,.0016],[.018,0],[.017,-.0016],[-.017,-.0016]]
  let length=0
  for(const [i,[z,y,u,v]] of path.entries()){
    if(i)length+=Math.hypot(z-path[i-1][0],y-path[i-1][1])
    for(const [j,[dx,t]] of section.entries()){
      pos.push(dx,y+t*v,z+t*u)
      uv.push(dx*5,length*5)
      if(!i)continue
      const n=section.length,a=(i-1)*n+j,b=(i-1)*n+(j+1)%n
      indices.push(a,b,a+n,b,b+n,a+n)
    }
  }
  strip.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  strip.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  strip.setIndex(indices)
  strip.computeVertexNormals()
  piece(belt,strip,leather,0,0,0)

  const buckle=new T.Group()
  buckle.position.set(0,top+.005,cross?0:.091)
  belt.add(buckle)
  sweep(buckle,brass,[[-.022,0,-.017],[-.022,0,.018],[-.017,0,.024],[.017,0,.024],
    [.022,0,.018],[.022,0,-.017],[.017,0,-.022],[-.017,0,-.022]],.0033,40,true)
  sweep(buckle,brass,[[-.021,0,.021],[.021,0,.021]],.004,2)
  sweep(buckle,brass,[[0,0,.022],[0,-.001,.003],[0,.004,-.017],[0,.003,-.025]],.002,12)
  block(buckle,welt,0,.0004,.043,.035,.0035,.049,.0017)
  block(buckle,welt,0,.002,.042,.039,.006,.011,.002)
  for(let i=0;i<4;i++){
    const hole=piece(buckle,new T.SphereGeometry(.0026,9,5),welt,0,-.0008,-.04-.019*i)
    hole.scale.y=.23
  }
}

export function deckCarrier({rail,brass},hide){
  const rack=new T.Group()
  rack.name='Decklid carrier'
  rack.position.set(0,.930,1.66)
  rack.rotation.x=.457
  const rubber=material('Pads',0x191611,.84)
  const grip=material('Rolled grip',0x824126,.43)
  const leather=new T.MeshStandardNodeMaterial()
  leather.name='Saddle leather'
  const strip=saddle(uv()).toVar()
  leather.colorNode=strip.rgb
  leather.roughnessNode=strip.a
  leather.aoNode=float(.37)
  if(hide)grip.normalMap=leather.normalMap=hide
  const welt=material('Binding',0x572d17,.61)
  frame(rack,rail,rubber)
  casework(rack,brass,grip,welt)
  for(const s of signs)binding(rack,leather,welt,brass,s*.22)
  binding(rack,leather,welt,brass,0,true)
  consolidate(rack)
  rack.traverse(o=>{if(o.material===leather)o.geometry.userData.strap=true})
  return rack
}
