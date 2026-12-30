// Multi-shell volumetric sheared Merino sheepskin touring seat inserts for the Targa.
// Classic late-60s European alpine GT accessory: dense, finely curled cream-ivory Merino
// fleece contoured onto the measured Targa bucket seat panels (0 mm pleat clipping),
// lit through Three.js PBR shadows + fwidth-filtered 3D hash-noise curled tufts + velvet rim.
// 10 shells on Desktop High, 5 shells on Mobile (compactGraphics), FrontSide only.
import * as T from 'three/webgpu'
import {
  attribute,cameraPosition,normalViewGeometry,normalWorld,positionGeometry,positionView,positionWorld,
  screenCoordinate,uniform,varying,wgslFn
} from 'three/tsl'
import {compactGraphics} from './picture.js'

const {sin,cos}=Math

const woolRelief=wgslFn(`
fn woolRelief(n:vec3f,p:vec3f,h:f32)->vec3f{
  let u=dpdx(p);let v=dpdy(p);
  let a=cross(v,n);let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(h)+b*dpdy(h))*sign(det)/max(abs(det),1.e-11);
  return normalize(n-slope*min(.48,.24/max(length(slope),.001)));
}`)

// Fwidth-filtered 3D hash value-noise curled Merino fleece tufts + IGN dither.
// Separate wgslFn helpers passed via includes so Three.js binds woolMask (not whash3!).
const whash3=wgslFn(`
fn whash3(p:vec3f)->f32{
  var q=fract(p*.1031);
  q+=dot(q,q.zyx+31.32);
  return fract((q.x+q.y)*q.z);
}`)
const wnoise3=wgslFn(`
fn wnoise3(p:vec3f)->f32{
  let i=floor(p);
  let f=fract(p);
  let u=f*f*(3.-2.*f);
  let c000=whash3(i+vec3f(0.,0.,0.));
  let c100=whash3(i+vec3f(1.,0.,0.));
  let c010=whash3(i+vec3f(0.,1.,0.));
  let c110=whash3(i+vec3f(1.,1.,0.));
  let c001=whash3(i+vec3f(0.,0.,1.));
  let c101=whash3(i+vec3f(1.,0.,1.));
  let c011=whash3(i+vec3f(0.,1.,1.));
  let c111=whash3(i+vec3f(1.,1.,1.));
  let x00=mix(c000,c100,u.x);
  let x10=mix(c010,c110,u.x);
  let x01=mix(c001,c101,u.x);
  let x11=mix(c011,c111,u.x);
  return mix(mix(x00,x10,u.y),mix(x01,x11,u.y),u.z);
}`,[whash3])
const woolField=wgslFn(`
fn woolMask(p:vec3f,layer:f32,edgeMask:f32,coord:vec2f)->vec2f{
  let maxH=max(.04,edgeMask);
  if(layer>maxH){return vec2f(0.,0.);}
  let h=clamp(layer/maxH,0.,1.);
  // Screen-space filter width to kill aliasing on fine tufts at wide camera angles
  let fw=max(.0001,length(fwidth(p)));
  let detail2=1.-smoothstep(.0022,.0075,fw);
  let detail3=1.-smoothstep(.0010,.0036,fw);

  // Domain-warped 3D value-noise curl offset (~13 mm lambskin staple locks)
  let warpA=vec3f(
    wnoise3(p*78.+vec3f(1.7,5.2,9.1)),
    wnoise3(p*78.+vec3f(8.3,2.8,4.6)),
    wnoise3(p*78.+vec3f(3.9,7.1,2.4))
  )-.5;
  let q=p+warpA*(.0042+.0022*h);

  let tuftA=wnoise3(q*115.+vec3f(0.,h*1.3,0.));
  let tuftB=mix(.5,wnoise3(q*245.+warpA*2.8+vec3f(4.2,h*2.1,-3.7)),detail2);
  let micro=mix(.5,wnoise3(q*510.+vec3f(-7.1,3.4,h*3.2)),detail3);

  // Clustered staple profile: soft rounded lock tops separated by dark under-fleece valleys
  let cluster=smoothstep(.16,.84,tuftA*.56+tuftB*.31+micro*.13);
  if(layer<.01){return vec2f(1.,cluster);}
  let cutoff=mix(.06,.68,pow(h,1.12));
  let cov=smoothstep(cutoff,cutoff+.24,cluster);
  let ign=fract(52.9829189*fract(dot(coord+vec2f(layer*23.1,layer*13.7),vec2f(.06711056,.00583715))));
  let keep=step(ign*.84+.08,cov);
  return vec2f(keep,cluster);
}`,[wnoise3])

// Physically shadowed wool albedo (routed into colorNode -> receives real 4096 sun shadows!)
const woolAlbedo=wgslFn(`
fn woolAlbedo(layer:f32,edgeMask:f32,density:f32)->vec3f{
  // Warm natural unbleached alpine Merino ecru-cream: taupe root AO -> cream tips
  let rootAO=mix(.30,1.,pow(layer,.60));
  let stapleShade=.85+.28*density;
  let rootCol=vec3f(.56,.50,.40);
  let tipCol=vec3f(.90,.86,.78);
  let base=mix(rootCol,tipCol,pow(layer,.70))*rootAO*stapleShade;
  let welt=smoothstep(.04,.24,edgeMask);
  return base*mix(.76,1.,welt);
}`)

// Delicate grazing wool-fiber velvet sheen (ONLY indirect/ambient sky scatter)
const woolVelvet=wgslFn(`
fn woolVelvet(
  layer:f32,density:f32,nW:vec3f,wPos:vec3f,camPos:vec3f,sky:vec3f,gold:f32
)->vec3f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let nv=max(0.,dot(N,V));
  let rim=pow(1.-nv,2.6)*pow(layer,.80)*(.52+.48*density);
  let tint=mix(vec3f(.95,.91,.84),vec3f(1.,.90,.74),gold);
  return tint*sky*rim*.16;
}`)

// Build contoured, superellipse-rounded Merino sheepskin pelts fitted directly to the
// raycast-measured Targa bucket seat surfaces (public/models/targa.glb):
//   - Backrest front center: z = 0.2796 + (y - 0.75)*0.2415; bolsters curve FORWARD -5.2 mm at dx=±0.15!
//   - Squab top surface: y(z) = 0.5195 at z=-0.08 -> 0.5026 at z=+0.16 -> 0.5050 at z=+0.22.
// Superellipse edge shaping eliminates the flat rectangular slab look and drapes plush rounded edges.
function superellipseEdge(u,v,widthScale=1){
  const ax=Math.abs(u*2-1)/widthScale
  const ay=Math.abs(v*2-1)
  const r=Math.pow(ax**4+ay**4,0.25)
  const t=Math.max(0,Math.min(1,(1.06-r)/0.34))
  return t*t*(3-2*t)
}
function insertGeometry(seatX,shells){
  const pos=[],norm=[],meta=[],idx=[]
  const thickness=0.017 // 17 mm plush sheared Merino wool pile
  const nx=20,nzSquab=20,nyBack=24

  function squabPoint(u,v){
    const s=u*2-1
    const dx=s*0.152
    const z=-0.114+v*0.326
    const noseDrop=v<0.15?Math.pow((0.15-v)/0.15,2)*0.022:0
    const rearTuck=v>0.84?Math.pow((v-0.84)/0.16,2)*0.008:0
    const baseY=0.5205-0.0195*Math.min(1,v/0.86)+rearTuck*0.3-noseDrop
    const edgeLift=Math.pow(Math.abs(s),2.8)*0.0038
    const edge=superellipseEdge(u,v,1.02)
    // Round the perimeter downward so pelt overhangs softly instead of cutting a sharp box wall
    const y=baseY+edgeLift+0.0036-(1-edge)*0.0032
    const nx=-s*0.09,ny=0.988,nz=v<0.15?-0.24:0.06
    const nLen=Math.hypot(nx,ny,nz)
    return {x:seatX+dx,y,z,nx:nx/nLen,ny:ny/nLen,nz:nz/nLen,edge}
  }

  const tilt=0.237,ct=cos(tilt),st=sin(tilt)
  function backPoint(u,v){
    const s=u*2-1
    // Gentle waist taper toward the shoulder bolster so silhouette follows classic bucket seat
    const width=0.152*(1-0.08*Math.max(0,v-0.55))
    const dx=s*width
    const y=0.542+v*0.394
    const a=Math.abs(s)
    const curveZ=0.0040*Math.sin(a*Math.PI*0.72)-0.0092*Math.pow(a,2.4)
    const measuredZ=0.2796+(y-0.75)*0.2415+curveZ
    const edge=superellipseEdge(u,v,1.02)
    // Slight lumbar tuck near base (v=0) and upper shoulder tuck (v=1), proud of pleats across center
    const clear=0.0044-(1-edge)*0.0022
    const z=measuredZ-clear
    const nx=-s*0.16,ny=st,nz=-ct
    const nLen=Math.hypot(nx,ny,nz)
    return {x:seatX+dx,y,z,nx:nx/nLen,ny:ny/nLen,nz:nz/nLen,edge}
  }

  function addGrid(fn,cols,rows){
    for(let s=0;s<shells;s++){
      const layer=s/Math.max(1,shells-1)
      const baseV=pos.length/3
      for(let j=0;j<=rows;j++){
        const v=j/rows
        for(let i=0;i<=cols;i++){
          const u=i/cols
          const pt=fn(u,v)
          const h=layer*thickness*pt.edge
          pos.push(pt.x+pt.nx*h,pt.y+pt.ny*h,pt.z+pt.nz*h)
          norm.push(pt.nx,pt.ny,pt.nz)
          meta.push(layer,pt.edge)
        }
      }
      const stride=cols+1
      for(let j=0;j<rows;j++){
        for(let i=0;i<cols;i++){
          const a=baseV+j*stride+i,b=a+1,c=a+stride,d=c+1
          idx.push(a,c,b,b,c,d)
        }
      }
    }
  }

  addGrid(squabPoint,nx,nzSquab)
  addGrid(backPoint,nx,nyBack)

  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
  g.setAttribute('woolMeta',new T.Float32BufferAttribute(meta,2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

export function sheepskin(body,light,coachwork){
  const shells=compactGraphics?5:10
  const gold=light?.gold??uniform(0)
  const sky=light?.indirect?light.indirect(normalWorld):uniform(new T.Vector3(0.55,0.62,0.74))

  const mat=new T.MeshStandardNodeMaterial({roughness:.96,metalness:0,side:T.FrontSide})
  const meta=varying(attribute('woolMeta','vec2'))
  const pLocal=varying(positionGeometry)
  const sample=woolField(pLocal,meta.x,meta.y,screenCoordinate.xy).toVar()
  mat.maskNode=sample.x.greaterThan(0.5)
  // Shadow-receiving PBR albedo + gentle fwidth-filtered tuft relief + soft indirect velvet rim
  mat.colorNode=woolAlbedo(meta.x,meta.y,sample.y)
  mat.normalNode=woolRelief(normalViewGeometry,positionView,sample.y.mul(meta.x.mul(.00014).add(.00014)))
  mat.emissiveNode=woolVelvet(meta.x,sample.y,normalWorld,positionWorld,cameraPosition,sky,gold)

  const group=new T.Group()
  group.name='SheepskinInserts'
  const seats=[]
  for(const side of [-1,1]){
    const m=new T.Mesh(insertGeometry(0.337*side,shells),mat)
    m.name=side<0?'DriverSheepskin':'PassengerSheepskin'
    m.castShadow=false
    m.receiveShadow=true
    group.add(m)
    coachwork?.add(m)
    seats.push(m)
  }
  body.add(group)
  return {
    group,
    seats,
    update(v){
      // Hide driver insert when seated inside cockpit camera; hide passenger insert when Sofia's booster is active
      seats[0].visible=!v.cockpit
      seats[1].visible=!v.wishes
    }
  }
}
