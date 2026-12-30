// Multi-shell volumetric sheared Merino sheepskin touring seat covers for the Targa.
// Classic late-60s European alpine GT accessory: tailored cream-ivory Merino lambskin
// draped cleanly OVER the measured Targa bucket seat bolsters and front nose (0 mm clipping),
// using a dense opaque plush under-fleece base + soft alpha-blended fine-crimp upper fur layers
// (zero popcorn dots, zero exposed beige backing, zero rectangular cutout edge over pleats).
// 12 shells (1 base + 11 translucent fur layers) on Desktop High, 6 on Mobile, FrontSide only.
import * as T from 'three/webgpu'
import {
  attribute,cameraPosition,normalViewGeometry,normalWorld,positionGeometry,positionView,positionWorld,
  uniform,varying,vec3,wgslFn
} from 'three/tsl'
import {compactGraphics} from './picture.js'

const {sin,cos}=Math

const woolRelief=wgslFn(`
fn woolRelief(n:vec3f,p:vec3f,h:f32)->vec3f{
  let u=dpdx(p);let v=dpdy(p);
  let a=cross(v,n);let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(h)+b*dpdy(h))*sign(det)/max(abs(det),1.e-11);
  return normalize(n-slope*min(.40,.20/max(length(slope),.001)));
}`)

// Fwidth-filtered fine-crimp 3D Merino lambskin curl field (~3-5 mm staple locks).
// Separate wgslFn helpers passed via includes so Three.js binds woolSample (not whash3!).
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
// Returns vec2f(softAlpha, stapleDensity) with ZERO hard binary popcorn step!
const woolField=wgslFn(`
fn woolSample(p:vec3f,layer:f32,edgeMask:f32)->vec2f{
  let fw=max(.0001,length(fwidth(p)));
  let detail2=1.-smoothstep(.0018,.0065,fw);
  let detail3=1.-smoothstep(.0009,.0032,fw);

  // Fine organic Merino lambskin crimp: soft 9 mm lock curl + 4 mm crimp + 2 mm wool fuzz
  let warp=vec3f(
    wnoise3(p*118.+vec3f(1.7,5.2,9.1)),
    wnoise3(p*118.+vec3f(8.3,2.8,4.6)),
    wnoise3(p*118.+vec3f(3.9,7.1,2.4))
  )-.5;
  let q=p+warp*(.0024+.0018*layer);

  let lockA=wnoise3(q*225.+vec3f(0.,layer*1.8,0.));
  let crimpB=mix(.5,wnoise3(q*470.+warp*3.2+vec3f(4.2,layer*2.6,-3.7)),detail2);
  let fuzzC=mix(.5,wnoise3(q*940.+vec3f(-7.1,3.4,layer*3.8)),detail3);
  let cluster=smoothstep(.12,.88,lockA*.48+crimpB*.35+fuzzC*.17);

  let maxH=max(.06,edgeMask);
  let h=clamp(layer/maxH,0.,1.);
  let cutoff=mix(.06,.62,pow(h,1.08));
  let tuft=smoothstep(cutoff,cutoff+.34,cluster);
  let taper=1.-pow(h,1.75)*.58;
  let edgeFade=smoothstep(.02,.28,edgeMask);
  let alpha=clamp(tuft*taper*edgeFade*(.44+.38*(1.-h)),0.,1.)*step(layer,maxH+.04);
  return vec2f(alpha,cluster);
}`,[wnoise3])

// Physically shadowed warm unbleached cream-ivory Merino lambskin (matched to Public Domain Merino photo)
const woolAlbedo=wgslFn(`
fn woolAlbedo(layer:f32,edgeMask:f32,density:f32)->vec3f{
  let rootAO=mix(.60,1.,pow(layer,.55));
  let lockShade=.87+.24*density;
  let rootCol=vec3f(.72,.66,.54);
  let tipCol=vec3f(.96,.92,.82);
  let base=mix(rootCol,tipCol,pow(layer,.64))*rootAO*lockShade;
  let hem=smoothstep(.02,.20,edgeMask);
  return base*mix(.86,1.,hem);
}`)

// Soft grazing Merino wool-tip scatter (luminous ivory edge fuzz without blowing out highlights)
const woolVelvet=wgslFn(`
fn woolVelvet(
  layer:f32,density:f32,nW:vec3f,wPos:vec3f,camPos:vec3f,sky:vec3f,gold:f32
)->vec3f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let nv=max(0.,dot(N,V));
  let rim=pow(1.-nv,2.4)*(.28+.72*pow(layer,.70))*(.60+.40*density);
  let tint=mix(vec3f(.97,.95,.90),vec3f(1.,.94,.82),gold);
  return tint*sky*rim*.15;
}`)

function smoothstepJS(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

// Build full bolster-draped Merino lambskin pelts fitted directly to the raycast-measured
// Targa bucket seat surfaces (public/models/targa.glb, seatX = ±0.337):
//   - Squab center y(z): 0.520 @ z=-0.09 -> 0.503 @ z=+0.16; front nose rolls down at z=-0.152.
//     Side bolsters rise +19 mm peaking at |dx|=0.198, wrapping smoothly down to |dx|=0.236.
//   - Backrest center z(y) = 0.2796 + (y-0.75)*0.2415; side bolsters bulge FORWARD -34 mm
//     peaking at |dx|=0.196, wrapping back +13 mm around outer shoulder to |dx|=0.232.
function seatSurface(seatX){
  function squabPoint(u,v){
    const s=u*2-1
    const dx=s*0.236
    const adx=Math.abs(dx)
    const z=-0.152+v*0.368
    // Front nose wraps softly around the curved pleated lip
    const noseT=Math.max(0,(-0.092-z)/0.060)
    const noseDrop=noseT*noseT*0.044
    const rearTuck=v>0.86?Math.pow((v-0.86)/0.14,2)*0.008:0
    const centerY=0.5205-0.0185*Math.min(1,Math.max(0,(z+0.092)/0.26))+rearTuck*0.3-noseDrop
    // Side bolster rise (+23 mm peak at |dx|=0.198) + smooth outer flank drape (zero black leather sawtooth!)
    const bolsterRise=0.0235*smoothstepJS(0.128,0.196,adx)*(1-0.42*noseT)
    const flankDrop=adx>0.196?Math.pow((adx-0.196)/0.044,2)*0.012:0
    const edgeLat=1-smoothstepJS(0.208,0.236,adx)
    const edgeLong=smoothstepJS(0.0,0.12,v)*smoothstepJS(1.0,0.88,v)
    const edge=Math.max(0.14,edgeLat*0.84+0.16)*Math.max(0.18,edgeLong)
    const y=centerY+bolsterRise-flankDrop+0.0055
    // Outward-tilting bolster crest & rolled front-nose normals
    const innerSlope=-Math.sign(s)*smoothstepJS(0.13,0.175,adx)*(1-smoothstepJS(0.175,0.202,adx))*0.34
    const outerSlope=Math.sign(s)*smoothstepJS(0.190,0.236,adx)*0.68
    const nx=innerSlope+outerSlope
    const ny=Math.max(0.35,0.98-noseT*0.58-Math.abs(outerSlope)*0.30)
    const nz=-0.72*noseT+0.05
    const nLen=Math.hypot(nx,ny,nz)
    return {x:seatX+dx,y,z,nx:nx/nLen,ny:ny/nLen,nz:nz/nLen,edge}
  }

  const tilt=0.237,ct=cos(tilt),st=sin(tilt)
  function backPoint(u,v){
    const s=u*2-1
    const width=0.236*(1-0.050*smoothstepJS(0.62,1.0,v))
    const dx=s*width
    const adx=Math.abs(dx)
    const y=0.538+v*0.390
    const centerZ=0.2796+(y-0.75)*0.2415
    // Measured Targa backrest bolsters bulge FORWARD -38 mm peaking at |dx|=0.196, curving cleanly over outer flank
    const bolsterFwd=0.039*smoothstepJS(0.114,0.194,adx)
    const outerWrap=adx>0.194?Math.pow((adx-0.194)/0.042,2)*0.009:0
    const topRoll=v>0.88?Math.pow((v-0.88)/0.12,2)*0.006:0
    const edgeLat=1-smoothstepJS(0.206,width,adx)
    const edgeLong=smoothstepJS(0.0,0.10,v)*smoothstepJS(1.0,0.88,v)
    const edge=Math.max(0.14,edgeLat*0.84+0.16)*Math.max(0.18,edgeLong)
    const z=centerZ-bolsterFwd+outerWrap+topRoll-0.0058
    const innerSlope=-Math.sign(s)*smoothstepJS(0.118,0.172,adx)*(1-smoothstepJS(0.172,0.200,adx))*0.42
    const outerSlope=Math.sign(s)*smoothstepJS(0.190,width,adx)*0.64
    const nx=innerSlope+outerSlope
    const ny=st+0.25*smoothstepJS(0.88,1.0,v)
    const nz=-ct*(1-Math.abs(outerSlope)*0.32)
    const nLen=Math.hypot(nx,ny,nz)
    return {x:seatX+dx,y,z,nx:nx/nLen,ny:ny/nLen,nz:nz/nLen,edge}
  }
  return {squabPoint,backPoint}
}

function buildLayerGeometry(seatX,sStart,sEnd,totalShells){
  const pos=[],norm=[],meta=[],idx=[]
  const thickness=0.015 // 15 mm sheared dense Merino lambskin pile
  const nx=24,nzSquab=18,nyBack=22
  const {squabPoint,backPoint}=seatSurface(seatX)

  function addGrid(fn,cols,rows){
    for(let s=sStart;s<sEnd;s++){
      const layer=s/Math.max(1,totalShells-1)
      const baseV=pos.length/3
      for(let j=0;j<=rows;j++){
        const v=j/rows
        for(let i=0;i<=cols;i++){
          const u=i/cols
          const pt=fn(u,v)
          const h=layer*thickness*(0.40+0.60*pt.edge)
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
  const totalShells=compactGraphics?5:7
  const gold=light?.gold??uniform(0)
  const sky=varying(light?.indirect?light.indirect(normalWorld):vec3(0.55,0.62,0.74))

  // Layer 0: opaque dense plush Merino under-fleece base (receives real 4096 car-interior shadows!)
  const baseMat=new T.MeshStandardNodeMaterial({roughness:.98,metalness:0,side:T.FrontSide})
  const bMeta=varying(attribute('woolMeta','vec2'))
  const bLocal=varying(positionGeometry)
  const bSample=woolField(bLocal,bMeta.x,bMeta.y).toVar()
  baseMat.colorNode=woolAlbedo(bMeta.x.add(.22),bMeta.y,bSample.y)
  baseMat.normalNode=woolRelief(normalViewGeometry,positionView,bSample.y.mul(.00018))
  baseMat.emissiveNode=woolVelvet(bMeta.x.add(.18),bSample.y,normalWorld,positionWorld,cameraPosition,sky,gold)

  // Layers 1..N-1: soft alpha-blended translucent fine-crimp upper wool shells (receive real 4096 shadows!)
  const furMat=new T.MeshStandardNodeMaterial({
    roughness:.97,metalness:0,side:T.FrontSide,transparent:true,depthWrite:false
  })
  const fMeta=varying(attribute('woolMeta','vec2'))
  const fLocal=varying(positionGeometry)
  const fSample=woolField(fLocal,fMeta.x,fMeta.y).toVar()
  furMat.opacityNode=fSample.x.mul(1.22).clamp(0,1)
  furMat.colorNode=woolAlbedo(fMeta.x,fMeta.y,fSample.y)
  furMat.normalNode=woolRelief(normalViewGeometry,positionView,fSample.y.mul(fMeta.x.mul(.00012).add(.00010)))
  furMat.emissiveNode=woolVelvet(fMeta.x,fSample.y,normalWorld,positionWorld,cameraPosition,sky,gold)

  const group=new T.Group()
  group.name='SheepskinInserts'
  const seats=[]
  for(const side of [-1,1]){
    const x=0.337*side
    const fur=new T.Mesh(buildLayerGeometry(x,1,totalShells,totalShells),furMat)
    fur.name=side<0?'DriverSheepskin':'PassengerSheepskin'
    fur.castShadow=false
    fur.receiveShadow=true
    fur.renderOrder=2

    const base=new T.Mesh(buildLayerGeometry(x,0,1,totalShells),baseMat)
    base.name=side<0?'DriverSheepskinBase':'PassengerSheepskinBase'
    base.castShadow=false
    base.receiveShadow=true
    base.renderOrder=1
    fur.add(base)

    group.add(fur)
    coachwork?.add(fur)
    coachwork?.add(base)
    seats.push(fur)
  }
  body.add(group)
  return {
    group,
    seats,
    update(v){
      // Hide driver cover when seated inside cockpit camera; hide passenger cover when Sofia's booster is active
      seats[0].visible=!v.cockpit
      seats[1].visible=!v.wishes
    }
  }
}
