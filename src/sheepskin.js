// Multi-shell volumetric sheared Merino sheepskin touring seat inserts for the Targa.
// Classic late-60s European alpine GT accessory: dense, finely curled cream-ivory Merino
// fleece tailored precisely onto the measured Targa bucket seat contours (0 mm pleat clipping),
// lit through Three.js PBR shadows + view-space curl emboss normals + soft velvet wool rim.
// 14 shells on Desktop High, 6 shells on Mobile (compactGraphics).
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
  return normalize(n-slope*min(.72,.38/max(length(slope),.001)));
}`)

// Organic 3D curly Merino lambskin staple density + fine crimped wool fibers + IGN dither.
// Uses mutually irrational 3D basis rotations with domain-warped spiral height displacement
// so ~10 mm lambskin curl clusters and ~2.2 mm fine crimped wool filaments read as dense
// organic fleece at macro distance with zero grid repetition or sine-checkerboard blobs.
const woolField=wgslFn(`
fn woolMask(p:vec3f,layer:f32,edgeMask:f32,coord:vec2f)->vec2f{
  let maxH=max(.04,edgeMask);
  if(layer>maxH){return vec2f(0.,0.);}
  let h=clamp(layer/maxH,0.,1.);

  // Spiral curl offset along pile height (real Merino locks spiral ~1.8 mm root-to-tip)
  let s1=dot(p,vec3f(68.3,41.7,-53.9))+h*4.6;
  let s2=dot(p,vec3f(-49.1,74.2,37.6))-h*4.1;
  let s3=dot(p,vec3f(33.8,-57.4,69.5))+h*5.1;
  let q=p+vec3f(sin(s1),cos(s2)*.55,sin(s3))*.0022*h;

  // Domain-warped irrational 3D curl staples (~10 mm lambskin curls)
  let a1=dot(q,vec3f(142.7,68.4,-77.1));
  let a2=dot(q,vec3f(-81.3,146.2,52.8));
  let a3=dot(q,vec3f(61.9,-70.4,151.3));
  let w=vec3f(sin(a1+cos(a2)*1.15),sin(a2+cos(a3)*1.15),sin(a3+cos(a1)*1.15));
  let curlA=.5+.5*sin(a1+w.y*1.75)*cos(a2-w.z*1.65);

  // Secondary entangled curl loops (~5.5 mm)
  let b1=dot(q,vec3f(253.1,-162.4,119.7))+w.x*2.1;
  let b2=dot(q,vec3f(-141.8,238.9,-174.2))+w.y*2.1;
  let b3=dot(q,vec3f(184.6,129.3,221.5))+w.z*2.1;
  let curlB=.5+.5*sin(b1+sin(b2)*.9)*cos(b3-sin(b1)*.9);

  // Fine crimped wool filaments (~2.1 mm)
  let c1=dot(q,vec3f(592.,-418.,311.))+curlB*3.2;
  let c2=dot(q,vec3f(-377.,541.,-463.))+curlA*3.2;
  let fiber=.5+.5*sin(c1)*cos(c2);

  // Micro-fuzz strand tips (~1.1 mm)
  let m1=dot(q,vec3f(1080.,730.,-890.))+h*5.5;
  let m2=dot(q,vec3f(-810.,1020.,670.))-h*4.8;
  let micro=.5+.5*sin(m1)*cos(m2);

  let density=clamp(curlA*.34+curlB*.30+fiber*.24+micro*.12,0.,1.);
  if(layer<.01){return vec2f(1.,density);}
  let cutoff=mix(.05,.72,pow(h,1.16));
  let cov=smoothstep(cutoff,cutoff+.24,density);
  let ign=fract(52.9829189*fract(dot(coord+vec2f(layer*23.1,layer*13.7),vec2f(.06711056,.00583715))));
  let keep=step(ign*.86+.06,cov);
  return vec2f(keep,density);
}`)

// Physically shadowed wool albedo (routed into colorNode -> receives real 4096 sun shadows!)
const woolAlbedo=wgslFn(`
fn woolAlbedo(layer:f32,edgeMask:f32,density:f32)->vec3f{
  // Natural unbleached alpine Merino ecru/cream: warm golden-taupe root AO -> soft ivory tips
  let rootAO=mix(.26,1.,pow(layer,.62));
  let stapleShade=.84+.30*density;
  let rootCol=vec3f(.50,.44,.35);
  let tipCol=vec3f(.86,.82,.74);
  let base=mix(rootCol,tipCol,pow(layer,.72))*rootAO*stapleShade;
  // Subtle tailored dark-cream suede binding shadow right along the very outer 4% perimeter
  let welt=smoothstep(.04,.22,edgeMask);
  return base*mix(.72,1.,welt);
}`)

// Delicate grazing wool-fiber velvet sheen (ONLY indirect/ambient sky scatter so shaded areas
// stay naturally shadowed inside the cabin instead of glowing!)
const woolVelvet=wgslFn(`
fn woolVelvet(
  layer:f32,density:f32,nW:vec3f,wPos:vec3f,camPos:vec3f,sky:vec3f,gold:f32
)->vec3f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let nv=max(0.,dot(N,V));
  let rim=pow(1.-nv,2.8)*pow(layer,.85)*(.55+.45*density);
  let tint=mix(vec3f(.94,.90,.82),vec3f(1.,.90,.74),gold);
  return tint*sky*rim*.18;
}`)

// Build tailored squab + backrest Merino fleece shell geometry fitted directly to the
// raycast-measured Targa bucket seat surfaces (public/models/targa.glb):
//   - Backrest front center: z = 0.2796 + (y - 0.75)*0.2415; bolsters curve FORWARD -5.2 mm at dx=±0.15!
//   - Squab top surface: y(z) = 0.5195 at z=-0.08 -> 0.5026 at z=+0.16 -> 0.5050 at z=+0.22.
// Base shell sits +4.2 mm proud of the leather pleats so ZERO black sawtooth pleat clipping can occur!
function insertGeometry(seatX,shells){
  const pos=[],norm=[],meta=[],idx=[]
  const thickness=0.0145 // 14.5 mm plush sheared Merino wool pile
  const nx=18,nzSquab=18,nyBack=22

  function squabPoint(u,v){
    const s=u*2-1
    const dx=s*0.144
    const z=-0.102+v*0.312
    const noseDrop=v<0.12?Math.pow((0.12-v)/0.12,2)*0.014:0
    const rearRise=v>0.82?Math.pow((v-0.82)/0.18,2)*0.0045:0
    const baseY=0.5205-0.0195*Math.min(1,v/0.86)+rearRise-noseDrop
    const edgeLift=Math.pow(Math.abs(s),3)*0.0025
    const ex=Math.min(1,Math.min(u,1-u)*7.5)
    const ez=Math.min(1,Math.min(v,1-v)*6.5)
    const edge=Math.pow(Math.min(ex,ez),0.55)
    const y=baseY+edgeLift+0.0035-(1-edge)*0.0015
    return {x:seatX+dx,y,z,nx:-s*0.04,ny:0.996,nz:v<0.12?-0.16:0.06,edge}
  }

  const tilt=0.237,ct=cos(tilt),st=sin(tilt)
  function backPoint(u,v){
    const s=u*2-1
    const dx=s*0.144
    const y=0.548+v*0.382
    const a=Math.abs(s)
    const curveZ=0.0040*Math.sin(a*Math.PI*0.72)-0.0092*Math.pow(a,2.4)
    const measuredZ=0.2796+(y-0.75)*0.2415+curveZ
    const ex=Math.min(1,Math.min(u,1-u)*7.5)
    const ey=Math.min(1,Math.min(v,1-v)*6.5)
    const edge=Math.pow(Math.min(ex,ey),0.55)
    const clear=0.0042-(1-edge)*0.0014
    const z=measuredZ-clear
    const nx=-s*0.12,ny=st,nz=-ct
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
  const shells=compactGraphics?6:14
  const gold=light?.gold??uniform(0)
  const sky=light?.indirect?light.indirect(normalWorld):uniform(new T.Vector3(0.55,0.62,0.74))

  const mat=new T.MeshStandardNodeMaterial({roughness:.95,metalness:0,side:T.DoubleSide})
  const meta=varying(attribute('woolMeta','vec2'))
  const pLocal=varying(positionGeometry)
  const sample=woolField(pLocal,meta.x,meta.y,screenCoordinate.xy).toVar()
  mat.maskNode=sample.x.greaterThan(0.5)
  // Shadow-receiving PBR albedo + view-space curly-staple emboss normals + subtle indirect velvet rim
  mat.colorNode=woolAlbedo(meta.x,meta.y,sample.y)
  mat.normalNode=woolRelief(normalViewGeometry,positionView,sample.y.mul(meta.x.mul(.00055).add(.00045)))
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
      // Hide passenger insert when Sofia's child booster occupies the passenger cushion
      seats[1].visible=!v.wishes
    }
  }
}
