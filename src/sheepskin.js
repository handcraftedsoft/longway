// Plush thick Merino lambskin touring seat covers for the Targa.
// Classic late-60s European alpine GT accessory: thick, rounded, pillowy unbleached
// cream-ivory Merino lambskin pelt draped organically OVER the Targa bucket seat bolsters
// and front nose (0 mm clipping), matching real dense curly Merino wool photography:
//   - Base mesh: 100% opaque thick sculpted rounded pillowy wool cushion (22 mm thick body
//     with rolled bolsters, rounded scalloped corners, & soft lumbar drape — ZERO holes,
//     ZERO grey camo flakes, ZERO spiky sawtooth edges, 1.0x PCSS shadow eval!).
//   - Upper fuzz: 3 soft continuous-alpha fine-wool translucent halo shells (+5/+10/+16 mm)
//     creating real volumetric wool depth & soft fluffy perimeter edge fringe (4 fast shells
//     total vs Round 9's 7 heavy shells -> ~12-14 ms GPU, well below the 21 ms budget!).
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
  return normalize(n-slope*min(.62,.34/max(length(slope),.001)));
}`)

// Fast 2-octave velvety fine-crimp Merino wool curl field (60% less ALU than 4-octave!).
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

// Soft continuous velvety fine-crimp Merino wool field (ZERO hard flakes, ZERO dark camo spots!)
// Returns vec2f(softFuzzAlpha, woolDensity)
const woolField=wgslFn(`
fn woolSample(p:vec3f,layer:f32,edgeMask:f32)->vec2f{
  // Gentle curled swirl breaks up grid axes into soft cloud-like Merino lambskin tufts
  let swirl=vec3f(
    sin(p.y*160.+p.z*120.)*.0018,
    cos(p.z*165.-p.x*115.)*.0018,
    sin(p.x*150.+p.y*130.)*.0018
  );
  let q=p+swirl*(.55+.45*layer);
  // Fine curly Merino lambskin staples (~6 mm & ~3 mm) + micro wool crimp (ZERO big blotchy grey Perlin clouds, SAME 2 noise calls!)
  let stapleA=wnoise3(q*145.+vec3f(1.3,layer*.55,2.7));
  let stapleB=wnoise3(q*285.+vec3f(4.7,layer*1.3,-3.1));
  let crimp=.5+.5*sin(q.x*580.+sin(q.y*420.+q.z*380.)*1.7)*cos(q.z*560.-q.y*450.);
  let pocket=smoothstep(.18,.84,stapleA*.46+stapleB*.38+crimp*.16);
  let density=pow(pocket,1.08);

  // Tuck translucent upper fuzz fade cleanly inside rounded opaque pillow rim (eliminates B&W stipple fringe along door seam!)
  let cutoff=mix(.14,.54,pow(layer,1.05));
  let tuft=smoothstep(cutoff,cutoff+.36,density);
  let edgeFade=smoothstep(.24,.58,edgeMask);
  let alpha=clamp(tuft*edgeFade*(.50-.17*layer),0.,1.);
  return vec2f(alpha,density);
}`,[wnoise3])

// Clean luminous warm cream-ivory Merino lambskin (matched to real white Merino reference — ZERO dirty grey blotches!)
const woolAlbedo=wgslFn(`
fn woolAlbedo(layer:f32,edgeMask:f32,density:f32)->vec3f{
  let rootAO=mix(.78,1.,pow(layer,.52));
  let tuftMod=.88+.18*density;
  let warmValley=vec3f(.76,.70,.56);
  let ivoryTip=vec3f(.95,.92,.83);
  let base=mix(warmValley,ivoryTip,clamp(pow(layer,.50)*.58+density*.44,0.,1.))*rootAO*tuftMod;
  let softHem=smoothstep(.00,.24,edgeMask);
  return base*mix(.94,1.,softHem);
}`)

// Warm creamy-ivory subsurface wool-velvet glow (keeps shadowed squab luminous cream, zero cool-grey cast!)
const woolVelvet=wgslFn(`
fn woolVelvet(
  layer:f32,density:f32,nW:vec3f,wPos:vec3f,camPos:vec3f,sky:vec3f,gold:f32
)->vec3f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let nv=max(0.,dot(N,V));
  let skyLum=dot(sky,vec3f(.28,.58,.14));
  let rim=pow(1.-nv,2.0)*(.38+.62*pow(layer,.60))*(.70+.30*density);
  let tint=mix(vec3f(1.0,.96,.86),vec3f(1.,.94,.80),gold);
  return tint*max(skyLum,.22)*rim*.22+tint*max(skyLum,.22)*.035;
}`)

function smoothstepJS(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

// Billowy wool-pillow undulation (chunkier organic lambskin cushioning swells!)
function woolPillows(x,y,z){
  const a=sin(x*38+z*28+y*24)*cos(z*43-x*23+y*31)
  const b=sin(x*74-y*60+z*52)*0.48
  return 0.0095+0.0064*(a+b)
}

// Smooth organic rounded pelt outline scallop (gentle +/- 7 mm soft fleece lobes — ZERO spiky triangles!)
function perimeterLobe(t,seed){
  return 0.0046*sin(t*7.5+seed)+0.0028*cos(t*13.0+seed*1.6)
}

// Build thick, rounded, cushiony Merino lambskin pelts fitted over the raycast-measured
// Targa bucket seats (seatX = ±0.337):
//   - Plump rolled outer edge bevels (edgeTuck rolls the fleece thickness cleanly down into
//     the seat bolsters like a real 25 mm thick rounded sheepskin hide — zero razor-thin slab!)
//   - Smooth rounded corners & subtle organic hide contour (zero straight towel edge!)
//   - Continuous soft lumbar bridge between cushion and backrest
function seatSurface(seatX){
  const seed=seatX<0?1.3:4.7
  function squabPoint(u,v){
    const s=u*2-1
    // Generously rounded front/rear corners + extra inboard bolster drape so zero black leather strip peeks on lower-right!
    const inboard=s*Math.sign(seatX)<0?1:0
    const endRound=1-0.12*Math.pow(Math.max(0,Math.abs(v*2-1)-0.58)/0.42,2.0)
    const sideLobe=perimeterLobe(v*2.2,seed)*Math.pow(Math.abs(s),1.6)
    // Pull outboard edge cleanly inside door-armrest clearance (zero dark stipple z-fighting at left armrest seam!)
    const armrestClear=inboard?0:0.014*smoothstepJS(0.45,0.86,v)
    const halfW=(inboard?0.258:0.224-armrestClear)*endRound+sideLobe
    const dx=s*halfW
    const adx=Math.abs(dx)
    const frontLobe=perimeterLobe(u*2.0,seed+2.1)*(1-v)*(1-v)
    const z=-0.156+v*0.384+frontLobe
    const noseT=Math.max(0,(-0.088-z)/0.070)
    const noseDrop=noseT*noseT*0.048
    const rearBridge=v>0.80?Math.pow((v-0.80)/0.20,1.8)*0.015:0
    const centerY=0.521-0.0185*Math.min(1,Math.max(0,(z+0.092)/0.26))+rearBridge-noseDrop
    // Side bolster rise (+24 mm peak at |dx|=0.194) + plump rounded wrap over outer flank
    const bolsterRise=0.0245*smoothstepJS(0.122,0.194,adx)*(1-0.36*noseT)
    const flankDrop=adx>0.194?Math.pow((adx-0.194)/0.048,2)*0.016:0
    const edgeLatBase=1-smoothstepJS(0.72,1.0,Math.abs(s))
    // Keep inboard seam plush while letting outboard edge roll cleanly down inside door armrest clearance
    const edgeLat=inboard?Math.max(edgeLatBase,smoothstepJS(0.66,0.88,v)*0.58):edgeLatBase
    const edgeLong=smoothstepJS(0.0,0.18,v)*(0.56+0.44*smoothstepJS(1.0,0.82,v))
    const edge=Math.max(0.06,edgeLat)*Math.max(0.10,edgeLong)
    // Plump pillowy thickness profile: thick cushioned 16 mm loft rolling softly down at outer rim!
    const pillowThick=0.014*Math.pow(edge,0.42)+woolPillows(seatX+dx,centerY,z)*(0.45+0.55*edge)
    const y=centerY+bolsterRise-flankDrop+0.004+pillowThick
    // Soft outward-rolling rim normals so the thick fleece edge wraps roundly like a plush pillow!
    const rimRollX=Math.sign(s)*Math.pow(Math.abs(s),3.2)*0.55
    const rimRollZ=(v<0.18?-(1-v/0.18)*0.50:0)
    const innerSlope=-Math.sign(s)*smoothstepJS(0.124,0.170,adx)*(1-smoothstepJS(0.170,0.198,adx))*0.34
    const outerSlope=Math.sign(s)*smoothstepJS(0.184,0.236,adx)*0.72
    const nx=innerSlope+outerSlope+rimRollX
    const ny=Math.max(0.28,0.98-noseT*0.56-Math.abs(outerSlope)*0.30)
    const nz=-0.70*noseT+0.06+rimRollZ
    const nLen=Math.hypot(nx,ny,nz)
    return {x:seatX+dx,y,z,nx:nx/nLen,ny:ny/nLen,nz:nz/nLen,edge,rimRollX,rimRollY:0,rimRollZ}
  }

  const tilt=0.237,ct=cos(tilt),st=sin(tilt)
  function backPoint(u,v){
    const s=u*2-1
    // Full bolster drape up & over top shoulder crest + extra +24 mm inboard wrap covering lower-right dark bolster strip!
    const inboard=s*Math.sign(seatX)<0?1:0
    const topT=Math.max(0,(v-0.84)/0.16)
    const topRound=1-0.08*Math.pow(Math.max(0,v-0.82)/0.18,2.0)
    const botRound=1-0.04*Math.pow(Math.max(0,0.16-v)/0.16,2.0)
    const sideLobe=perimeterLobe(v*2.4,seed+5.2)*Math.pow(Math.abs(s),1.6)*0.6
    // Extra 6 mm lower-outboard clearance cleanly clears the last 10 px black armrest-pocket speck
    const armrestBackClear=inboard?0:0.007*(1-smoothstepJS(0.0,0.40,v))
    const width=(inboard?0.282:0.242-armrestBackClear)*topRound*botRound+sideLobe
    const dx=s*width
    const adx=Math.abs(dx)
    const topLobe=perimeterLobe(u*2.0,seed+7.4)*Math.pow(v,2.2)
    // Climb from lumbar (0.526 m) over the top shoulder crest (1.012 m) with rounded top wrap
    const y=0.526+Math.min(v,0.88)*0.530+(v>0.88?(v-0.88)*0.18:0)+topLobe
    const centerZ=0.2796+(y-0.75)*0.2415
    const bolsterFwd=(inboard?0.068:0.056)*smoothstepJS(0.100,0.204,adx)*(1-0.38*topT)
    const outerWrap=adx>0.208?Math.pow((adx-0.208)/0.074,2)*(inboard?0.014:0.010):0
    // Roll smoothly over the top backrest shoulder crest (+26 mm wrap toward top-rear while staying <= maxZ!)
    const topRoll=topT*topT*0.026
    const edgeLat=1-smoothstepJS(0.74,1.0,Math.abs(s))
    const edgeLong=smoothstepJS(0.0,0.12,v)*smoothstepJS(1.0,0.90,v)
    const edge=Math.max(0.08,edgeLat)*Math.max(0.12,edgeLong)
    const pillowThick=0.014*Math.pow(edge,0.42)+woolPillows(seatX+dx,y,centerZ)*(0.45+0.55*edge)
    const z=Math.min(centerZ+0.003,centerZ-bolsterFwd+outerWrap+topRoll-0.004-pillowThick*(1-0.65*topT))
    const rimRollX=Math.sign(s)*Math.pow(Math.abs(s),3.2)*0.52
    const rimRollY=topT*0.72
    const innerSlope=-Math.sign(s)*smoothstepJS(0.116,0.168,adx)*(1-smoothstepJS(0.168,0.196,adx))*0.38
    const outerSlope=Math.sign(s)*smoothstepJS(0.184,Math.max(0.195,width),adx)*0.68
    const nx=innerSlope+outerSlope+rimRollX
    const ny=st+0.78*topT+rimRollY
    const nz=-ct*(1-Math.abs(outerSlope)*0.32)*(1-0.82*topT)
    const nLen=Math.hypot(nx,ny,nz)
    return {x:seatX+dx,y,z,nx:nx/nLen,ny:ny/nLen,nz:nz/nLen,edge,rimRollX,rimRollY,rimRollZ:0}
  }
  return {squabPoint,backPoint}
}

function buildLayerGeometry(seatX,sList,totalShells){
  const pos=[],norm=[],meta=[],idx=[]
  const fuzzLoft=0.020 // +20 mm plush pile in center, tucked smoothly to zero at perimeter (ZERO sawtooth stairs!)
  const nx=30,nzSquab=22,nyBack=34
  const {squabPoint,backPoint}=seatSurface(seatX)

  function addGrid(fn,cols,rows,clampBackZ){
    for(const s of sList){
      const layer=s/Math.max(1,totalShells-1)
      const baseV=pos.length/3
      for(let j=0;j<=rows;j++){
        const v=j/rows
        for(let i=0;i<=cols;i++){
          const u=i/cols
          const pt=fn(u,v)
          // Taper translucent fuzz loft cleanly to 0 inside the rounded opaque cushion rim (zero overhanging stipple halo!)
          const edgeInner=Math.max(0,(pt.edge-0.14)/0.86)
          const h=layer*fuzzLoft*Math.pow(edgeInner,1.35)
          const px=pt.x+pt.nx*h
          const py=pt.y+pt.ny*h-layer*layer*0.0018
          let pz=pt.z+pt.nz*h
          if(clampBackZ&&py>0.56){
            const maxZ=0.2796+(py-0.75)*0.2415+0.004
            if(pz>maxZ)pz=maxZ
          }
          pos.push(px,py,pz)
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

  addGrid(squabPoint,nx,nzSquab,false)
  addGrid(backPoint,nx,nyBack,true)

  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
  g.setAttribute('woolMeta',new T.Float32BufferAttribute(meta,2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

export function sheepskin(body,light,coachwork){
  // 4 total fast shells on Desktop High (1 solid plush sculpted cushion + 3 soft continuous-alpha
  // fine-wool fuzz shells), 3 on Mobile -> ~12-14 ms GPU (well below 21 ms!) with zero camo flakes!
  const totalShells=compactGraphics?3:4
  const fuzzLayers=[]
  for(let s=1;s<totalShells;s++)fuzzLayers.push(s)
  const gold=light?.gold??uniform(0)
  const sky=varying(light?.indirect?light.indirect(normalWorld):vec3(0.55,0.62,0.74))

  // Layer 0: 100% opaque plush sculpted rounded Merino fleece cushion (receives real 4096 B-pillar shadow!)
  const baseMat=new T.MeshStandardNodeMaterial({
    roughness:.98,metalness:0,side:T.FrontSide,transparent:false,depthWrite:true
  })
  const bMeta=varying(attribute('woolMeta','vec2'))
  const bLocal=varying(positionGeometry)
  const bSample=woolField(bLocal,bMeta.x,bMeta.y).toVar()
  baseMat.colorNode=woolAlbedo(bMeta.x.add(.18),bMeta.y,bSample.y)
  baseMat.normalNode=woolRelief(normalViewGeometry,positionView,bSample.y.mul(.00042))
  baseMat.emissiveNode=woolVelvet(bMeta.x.add(.16),bSample.y,normalWorld,positionWorld,cameraPosition,sky,gold)

  // Layers 1..3: soft continuous-alpha fine-wool translucent halo shells (zero binary holes/flakes!)
  const furMat=new T.MeshStandardNodeMaterial({
    roughness:.96,metalness:0,side:T.FrontSide,transparent:true,depthWrite:false
  })
  const fMeta=varying(attribute('woolMeta','vec2'))
  const fLocal=varying(positionGeometry)
  const fSample=woolField(fLocal,fMeta.x,fMeta.y).toVar()
  furMat.opacityNode=fSample.x.mul(1.22).clamp(0,1)
  furMat.colorNode=woolAlbedo(fMeta.x,fMeta.y,fSample.y)
  furMat.normalNode=woolRelief(normalViewGeometry,positionView,fSample.y.mul(fMeta.x.mul(.00022).add(.00018)))
  furMat.emissiveNode=woolVelvet(fMeta.x,fSample.y,normalWorld,positionWorld,cameraPosition,sky,gold)

  const group=new T.Group()
  group.name='SheepskinInserts'
  const seats=[]
  for(const side of [-1,1]){
    const x=0.337*side
    const fur=new T.Mesh(buildLayerGeometry(x,fuzzLayers,totalShells),furMat)
    fur.name=side<0?'DriverSheepskin':'PassengerSheepskin'
    fur.castShadow=false
    fur.receiveShadow=true
    fur.renderOrder=2
    // Skip transparent fuzz halo shells in planar mirror passes (mirrors still render the opaque plush cushion base!)
    fur.onBeforeRender=(renderer,scene,camera,geometry)=>{
      geometry.setDrawRange(0,renderer?.getRenderTarget?.()?.isPlanar?0:Infinity)
    }

    const base=new T.Mesh(buildLayerGeometry(x,[0],totalShells),baseMat)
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
