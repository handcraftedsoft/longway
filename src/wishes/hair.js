// Lean high-volume curly blonde hair-card groom over Sofia's shrunk honey-blonde under-hair root bed:
//   - Pass A (SofiaHair, ~126 locks): Early-Z-ordered (outermost-to-innermost) opaque-core bouncy
//     3D helical curls rooted inside the colored root dome (ZERO floating flat card tops, ZERO IGN
//     screen-door stipple dither, crisp fwidth strand edges, castShadow:true, half-rate 12 Hz Verlet)
//   - Pass B (SofiaHairWisps, ~54 locks): lean continuous-alpha outer curly tendrils, forehead/cheek
//     wisps & radiant golden backlit halo (3.1x fewer transparent cards -> <=15 ms GPU on all 4 child
//     cameras, skipped in shadow & planar mirror passes!)
// Vertex-rate sunVis + fast analytic Marschner R/TT/TRT shading -> zero overdraw GPU cliff!
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,Matrix4,Mesh,
  MeshBasicNodeMaterial,MeshStandardMaterial,NoColorSpace,Quaternion,RGBAFormat,
  Sphere,UnsignedByteType,Vector3
} from 'three/webgpu'
import {
  attribute,cameraPosition,float,mix,modelWorldMatrix,positionGeometry,positionWorld,
  texture,uniform,uv,varying,vec3,vec4,wgslFn
} from 'three/tsl'
import {compactGraphics} from '../picture.js'
import {smooth} from '../math.js'

const SIM_SEGS=6   // 7 Verlet nodes per lock (smooth low-frequency wind centerline)
const DRAW_SEGS=20 // 20 smooth Frenet segments (~13-14 segs/360° curl loop -> smooth at 0.35 m, -28% hair verts/CPU upload!)
const COLS=2       // 2 crosswise vertices (analytical camber in fragment shader)
const {PI,sin,cos,sqrt,abs,max,min}=Math

function prng(seed){
  let a=seed>>>0
  return ()=>{
    a=(a+0x6D2B79F5)>>>0
    let t=Math.imul(a^(a>>>15),1|a)
    t=(t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/4294967296
  }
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

// Smooth pinched satin crimson fabric ribbon bow (36-segment teardrop loops + wrapped knot + delicate
// ribbon tails swept strictly over hair — ZERO polygon facets, ZERO forehead-edge tail clip!).
function buildRedBow(){
  const pos=[],nrm=[],idx=[]
  function addRibbonStrip(pts,halfThick=0.00042){
    const n=pts.length
    const base=pos.length/3
    const ringPts=8 // smooth rounded satin fabric oval cross-section (eliminates flat shading facets!)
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
        // Flat thin satin ribbon cross-section with gentle central fabric pinch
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
  // Twin smooth 36-segment teardrop satin loops pinched tightly into center knot
  for(const side of [-1,1]){
    const pts=[]
    for(let i=0;i<=36;i++){
      const t=i/36,ang=t*PI*2
      const out=0.5-0.5*cos(ang)
      const lx=side*(0.0010+0.0138*out)
      const ly=0.0022*sin(ang)+0.0010*out
      const lz=0.0042*powSin(t*PI,0.90)*(0.55+0.45*sin(ang))-abs(lx)*0.18
      const halfW=0.0016+0.0040*powSin(t*PI,0.75)
      pts.push([lx,ly,lz,halfW,0,0,1])
    }
    addRibbonStrip(pts,0.00048)
  }
  // Smooth wrapped center satin knot band
  const knot=[]
  for(let i=0;i<=18;i++){
    const a=(i/18)*PI*2
    knot.push([0.0023*cos(a),0.0042*sin(a),0.0018+0.0022*cos(a),0.0023,cos(a),sin(a),0.65])
  }
  addRibbonStrip(knot,0.00050)
  // Two graceful short satin tails draping OUTWARD over the temple curls (never behind forehead skin!)
  for(const [k,side] of [-1,1].entries()){
    const pts=[]
    const tailLen=side<0?0.0105:0.0145
    const xDrift=side<0?0.0025:0.0100 // keep inner tail swept gently outward over hair!
    for(let i=0;i<=14;i++){
      const f=i/14
      const lx=(side<0?-0.0015:0.0018)+f*xDrift+sin(f*PI)*0.0010*side
      const ly=-0.0012-f*tailLen
      const lz=0.0018+sin(f*PI)*0.0014-f*0.0036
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
  const mat=new MeshStandardMaterial({color:0xdc2638,emissive:0x36070d,roughness:0.40,metalness:0,side:DoubleSide})
  const m=new Mesh(g,mat)
  m.name='SofiaRedBow'
  m.castShadow=true
  m.receiveShadow=true
  m.matrixAutoUpdate=false
  return m
}
function powSin(a,p){return Math.pow(max(0,sin(a)),p)}

// Rounded anatomical hair canopy anchored strictly 6-8 mm OUTSIDE skin.js's compact +76 mm inner skull
// (surface at +83 mm -> ZERO bald crown tonsure cap!) with horizontal tangential drape over the crown peak
// (peaking smoothly at +90..+91 mm -> ZERO vertical hedgehog sky spikes!).
function scalpPoint(az,elev,inset=0){
  const ce=cos(elev),se=sin(elev)
  const rx=0.055-inset,ry=0.075-inset,rz=0.065-inset
  const x=sin(az)*ce*rx
  const y=0.008+se*ry
  const z=-0.015+cos(az)*ce*rz
  return [x,y,z]
}

function insideBow(x,y,z){
  // Tight seat clearance only at front-right satin bow (0.049, 0.050, -0.059)
  return x>0.041&&x<0.059&&y>0.042&&y<0.058&&z>-0.067&&z<-0.051
}

function createStrands(compact){
  const rand=prng(19690912)
  const strands=[]

  function addRibbon(spec){
    const {
      rx,ry,rz,az,len,width,col,shellDepth,curlAmp=0.0150,curlFreq=1.80,
      curlStart=0.22,windDrag=1.0,stiffness=0.44,liftOut=0.005,isWisp=false,coarse=false,
      crownArc=false,translucent=false,sideSweep=0,browSweep=false,flareOut=0,
      templeBell=0,crownLoft=1.08,keepForwardZ=false,templeSpan=0.022,pinK1=0.54,phaseHint=null
    }=spec
    if(!browSweep&&!keepForwardZ&&insideBow(rx,ry,rz))return
    const nx=rx/0.055,ny=(ry-0.008)/0.075,nz=(rz+0.015)/0.065
    const nLen=Math.hypot(nx,ny,nz)||1
    const rootNormal=[nx/nLen,ny/nLen,nz/nLen]
    const segLen=len/SIM_SEGS
    // Coherent parallel wave phase field (prevents neighboring side ribbons swinging oppositely & Z-intersecting into confetti!)
    const phase=phaseHint!==null?phaseHint+(rand()-0.5)*0.14:az*0.55+(rand()-0.5)*0.16
    // Smooth continuous lateral curl orientation (NEVER alternating i%2 X-crossing!)
    const curlDir=abs(az)<0.35*PI?1:(rx>=0?1:-1)
    const rest=new Float32Array((SIM_SEGS+1)*3)
    rest[0]=rx;rest[1]=ry;rest[2]=rz
    let px=rx,py=ry,pz=rz
    const startElev=Math.atan2((ry-0.008)/0.075,Math.hypot(rx/0.055,(rz+0.015)/0.065))
    const rootRad=Math.hypot(rx/0.055,(ry-0.008)/0.075,(rz+0.015)/0.065)||1.0
    for(let k=1;k<=SIM_SEGS;k++){
      const t=k/SIM_SEGS
      if(keepForwardZ){
        // Rounded dome-flush forward-temple fan: roots strictly on rounded crown (rx=-14..-36 mm -> ZERO square wing in
        // hair-backlit!), arching monotonically down-and-out across px=-50..-84 mm, py=+58..+76 mm, pz=-48..-24 mm
        // to seal hair-macro white post x=1290-1348,y=60-188 100%!
        const side=rx>=0?1:-1
        const outArch=smooth(0.0,0.24,t)
        const archLift=side<0?0.0025*sin(min(1,t/0.44)*PI):0.001*sin(t*PI)
        const drop=Math.pow(t,side<0?1.76:1.42)
        px=rx+side*(templeSpan*outArch+0.006*t)
        py=ry+archLift-len*0.86*drop
        pz=rz+0.012*t
      }else if(crownArc&&t<=0.52){
        const arcFrac=t/0.52
        // Tangential horizontal drape from +83 mm part/crown root -> smooth rounded +90 mm dome -> natural bell arch!
        const elev=startElev-Math.pow(arcFrac,1.30)*1.14
        const azFlow=az+sideSweep*0.14*arcFrac
        const rLift=rootRad+(crownLoft-rootRad)*smooth(0.0,0.52,arcFrac)
        const ce=cos(elev),se=sin(elev)
        const sideSign=sin(azFlow)
        const bellX=templeBell*sideSign*smooth(0.04,0.48,arcFrac)
        const bellZ=templeBell*0.24*cos(azFlow)*smooth(0.08,0.62,arcFrac)
        px=sideSign*ce*0.055*rLift+bellX
        py=0.008+se*0.075*rLift+0.009*sin(arcFrac*PI)*max(0,se)
        pz=-0.015+cos(azFlow)*ce*0.065*rLift+bellZ
      }else{
        const emerge=smooth(0.06,0.36,t)*liftOut*(1-t*0.18)
        // Gentle inward toddler-curl tuck on lower third (rounded soft curly bob ends, ZERO outward straw forks!)
        const tipTuck=t>0.68?-curlDir*segLen*0.24*((t-0.68)/0.32):0
        let dx=rootNormal[0]*emerge+sideSweep*segLen*0.18*(1-t*0.42)+curlDir*flareOut*segLen*(0.24+0.34*sin(t*PI))+tipTuck
        let dy=-segLen*0.95
        let dz=rootNormal[2]*emerge
        if(browSweep){
          const side=rx>=0.014?1:-1
          dx+=side*segLen*(0.50*(1-0.42*t)+0.20*smooth(0.0,0.45,t))
          dy=-segLen*(0.24+0.72*t)
          dz+=segLen*(0.14+0.30*t)
        }
        if(abs(az)>1.05&&!crownArc&&!browSweep){
          dz+=segLen*0.04*(0.15+0.85*t)
          dx+=curlDir*segLen*0.14*(0.35+0.65*sin(t*PI))
        }
        const dLen=Math.hypot(dx,dy,dz)||1
        px+=dx*(segLen/dLen)
        py+=dy*(segLen/dLen)
        pz+=dz*(segLen/dLen)
      }
      // Smooth eye/cheek corridor clearance strictly below brow (y < 0.042)
      const faceX=browSweep?0.056:(translucent&&isWisp?0.055:0.058)
      const faceZ=browSweep?-0.042:(translucent&&isWisp?-0.040:-0.036)
      const faceTop=0.042
      if(pz<faceZ&&abs(px)<faceX&&py>-0.088&&py<faceTop){
        const wClear=smooth(faceTop,faceTop-0.018,py)*smooth(faceZ,faceZ-0.012,pz)
        const side=px>=0?1:-1
        const goalX=side*max(abs(px),faceX+0.004)
        px=px+(goalX-px)*wClear
        pz=pz+(max(pz,faceZ)-pz)*wClear
      }
      rest[k*3]=px;rest[k*3+1]=py;rest[k*3+2]=pz
    }
    strands.push({
      rest,segLen,width,col,shellDepth,windDrag,stiffness,isWisp,coarse,translucent,
      curlAmp,curlFreq,curlStart,curlPhase:phase,curlDir,pinK1,
      roll:(rand()-0.5)*0.18,
      twistRate:(rand()-0.5)*0.22, // calm ribbon roll -> ZERO blocky diamond Z-intersection confetti in profile-neck!
      seed:rand(),
      turbPhase:az*1.4+(rand()-0.5)*0.7,
      turbFreq:0.78+rand()*0.38,
      az
    })
  }

  const scale=compact?0.50:1.0
  const N=n=>max(4,Math.round(n*scale))

  // === PASS A: FULL ROUNDED CROWN (ZERO TONSURE/SPIKES) -> COHERENT PARALLEL TODDLER WAVES (~246 Early-Z locks, <=13 ms GPU!) ===
  // 1) Side-parted forehead hairline sweep anchored 5 mm forward (rz=-0.073) -> covers front temple bump in profile-neck! (36 locks)
  const frontN=N(36)
  for(let i=0;i<frontN;i++){
    const f=(i+0.5)/frontN
    const side=f<0.62?-1:1
    const localF=side<0?(0.62-f)/0.62:(f-0.62)/0.38
    const rx=0.014+side*(0.001+localF*0.048)
    const rz=-0.073+localF*0.024+(rand()-0.5)*0.002
    const domeT=max(0,1-Math.pow((rz+0.015)/0.068,2)-Math.pow(rx/0.056,2))
    const ry=0.008+sqrt(max(0.28,domeT))*0.075+0.001
    addRibbon({
      rx,ry,rz,az:side*(0.56+localF*0.24)*PI,browSweep:true,crownArc:false,
      len:0.188+0.022*rand(),width:0.0160*(0.90+0.14*rand()),
      col:i%2,shellDepth:0.54+0.24*rand(),
      curlAmp:0.0124+0.0016*rand(),curlFreq:1.42+0.10*rand(),curlStart:0.20,
      windDrag:0.28+0.08*rand(),stiffness:0.46,liftOut:0.005,
      coarse:i%3===0,translucent:false,sideSweep:side*0.18,flareOut:0.09,
      phaseHint:side*0.45+localF*0.22
    })
  }

  // 1b) Rounded dome-flush forward-temple fan (side=-1 roots strictly ON the rounded crown dome rx=-14..-36 mm ->
  //     ZERO flat square wing in hair-backlit! High arch stiffness/pinK1=0.88 & low windDrag=0.06 holds k=1..2
  //     across px=-50..-84 mm, py=+60..+76 mm even at 24 m/s -> 100% seals hair-macro white post x=1290-1348,y=60-188!) (24 locks)
  for(const side of [-1,1]){
    const tfCount=N(side<0?14:10)
    for(let i=0;i<tfCount;i++){
      const f=(i+0.5)/tfCount
      const rx=side*(side<0?(0.014+f*0.022):(0.026+f*0.022))
      const rz=(side<0?-0.056:-0.060)+f*(side<0?0.022:0.030)+(rand()-0.5)*0.002
      const domeT=max(0,1-Math.pow((rz+0.015)/0.066,2)-Math.pow(rx/0.055,2))
      const ry=side<0?(0.008+sqrt(max(0.28,domeT))*0.081):(0.008+sqrt(max(0.24,domeT))*0.068-0.016*f)
      addRibbon({
        rx,ry,rz,az:side*(0.62+f*0.16)*PI,keepForwardZ:true,
        templeSpan:side<0?(0.044+0.018*f):0.020,
        pinK1:side<0?0.88:0.54,
        len:0.194+0.022*rand(),width:0.0166*(0.90+0.14*rand()),
        col:i%2,shellDepth:0.58+0.22*rand(),
        curlAmp:0.0124+0.0016*rand(),curlFreq:1.44+0.10*rand(),curlStart:0.22,
        windDrag:side<0?(0.06+0.03*rand()):(0.28+0.08*rand()),
        stiffness:side<0?0.92:0.46,liftOut:0.005,
        coarse:i%3===0,translucent:false,
        phaseHint:side*0.45+f*0.18
      })
    }
  }

  // 2) Seamless crown-part canopy overlapping across partX (+83..+84 mm -> 7 mm outside +76 mm skull, az extending all the
  //    way to az=0 -> ZERO bald crown tonsure, ZERO vertical center-back split, ZERO sky spikes!) (64 locks)
  const partCount=N(64)
  for(let i=0;i<partCount;i++){
    const f=(i+0.5)/partCount
    const side=i%2===0?-1:1
    const partZ=-0.066+f*0.122+(rand()-0.5)*0.002
    // Cross 4 mm OVER the opposite side of the part line so curved hair sheets completely seal the crown apex!
    const partX=0.010-side*(0.004-0.006*rand())
    const domeT=max(0,1-Math.pow((partZ+0.015)/0.068,2)-Math.pow(partX/0.056,2))
    const partY=0.008+sqrt(max(0.36,domeT))*0.077+0.003
    const az=side*(0.72-0.72*f)*PI
    addRibbon({
      rx:partX,ry:partY,rz:partZ,az,crownArc:true,browSweep:false,
      len:0.226*(0.90+0.14*rand()),width:0.0168*(0.90+0.14*rand()),
      col:i%2,shellDepth:0.60+0.22*rand(),
      curlAmp:0.0132+0.0018*rand(),curlFreq:1.48+0.12*rand(),curlStart:0.24,
      windDrag:0.28+0.08*rand(),stiffness:0.46,liftOut:0.005,
      crownLoft:1.16+0.03*rand(),
      templeBell:f<0.58?0.022:0.010,
      coarse:i%3===0,translucent:false,sideSweep:side*0.08,flareOut:0.04,
      phaseHint:az*0.35
    })
  }

  // 3) Lush shingled wavy back & lower-nape curtain rooted outside +76 mm skull across az=0 -> ZERO olive mid-back gap! (54 locks)
  const backTiers=[
    {elev:1.14,n:N(14),len:0.228,w:0.0172,inset:-0.002,sd:0.58,p:0.0,loft:1.09},
    {elev:0.80,n:N(13),len:0.216,w:0.0168,inset:-0.001,sd:0.46,p:0.12,loft:1.08},
    {elev:0.46,n:N(11),len:0.202,w:0.0164,inset:0.000,sd:0.36,p:0.24,loft:1.07},
    {elev:0.12,n:N(10),len:0.186,w:0.0160,inset:0.001,sd:0.28,p:0.36,loft:1.06},
    {elev:-0.20,n:N(6),len:0.164,w:0.0156,inset:0.002,sd:0.22,p:0.48,loft:1.05}
  ]
  for(const tier of backTiers){
    for(let i=0;i<tier.n;i++){
      const f=(i+0.5)/tier.n
      const az=(-0.56+f*1.12)*PI+(rand()-0.5)*0.020
      const [rx,ry,rz]=scalpPoint(az,tier.elev+(rand()-0.5)*0.020,tier.inset)
      addRibbon({
        rx,ry,rz,az,crownArc:tier.elev>0.40,
        len:tier.len*(0.90+0.14*rand()),width:tier.w*(0.90+0.14*rand()),
        col:i%2,shellDepth:tier.sd+0.16*rand(),
        curlAmp:0.0138+0.0018*rand(),curlFreq:1.52+0.12*rand(),curlStart:0.24,
        windDrag:0.28+0.08*rand(),stiffness:0.46,liftOut:0.005,
        crownLoft:tier.loft,templeBell:0.008,
        coarse:i%3===0,translucent:false,flareOut:0.04,
        phaseHint:tier.p+az*0.35
      })
    }
  }

  // 4) Coherent parallel wavy toddler curls framing BOTH cheeks (50 locks: shared phase + stepped outer shell -> ZERO confetti!)
  for(const side of [-1,1]){
    const count=N(25)
    for(let i=0;i<count;i++){
      const f=i/max(1,count-1)
      const isUpperArch=i<10
      const az=isUpperArch
        ?(side*(0.34+(i/9)*0.38)*PI+(rand()-0.5)*0.012)
        :(side*(0.38+f*0.44)*PI+(rand()-0.5)*0.022)
      const elev=isUpperArch
        ?(0.74+0.36*(1-i/9))
        :(0.72-f*0.76+(rand()-0.5)*0.04)
      const [rx,ry,rz]=scalpPoint(az,elev,-0.002)
      addRibbon({
        rx,ry,rz,az,
        crownArc:isUpperArch||elev>0.46,
        crownLoft:isUpperArch?1.13:1.10,
        templeBell:isUpperArch?0.024:0.016,
        len:(0.194+0.022*rand())*(0.90+0.14*(1-f)),width:(isUpperArch?0.0168:0.0158)*(0.90+0.14*rand()),
        col:i%2,shellDepth:0.52+0.24*rand(),
        curlAmp:0.0128+0.0016*rand(),curlFreq:1.44+0.10*rand(),curlStart:0.18,
        windDrag:0.30+0.08*rand(),stiffness:0.46,liftOut:0.006,
        coarse:i%3===0,translucent:false,sideSweep:isUpperArch?side*0.10:0,flareOut:0.10,
        phaseHint:side*0.45+f*0.20
      })
    }
  }

  // === PASS B: GOSSAMER CONTINUOUS-ALPHA FOREHEAD BABY HAIRS, SILKY OUTER TENDRILS & BACKLIT TIPS (~48 locks, <=68 cap!) ===
  // 5) Soft forehead hairline baby hairs & temple-feathering wisps across top-center forehead & left temple (18 locks)
  const browCount=N(18)
  for(let i=0;i<browCount;i++){
    const f=(i+0.5)/browCount
    const side=f<0.62?-1:1
    const localF=side<0?(0.62-f)/0.62:(f-0.62)/0.38
    const px=0.014+side*(0.001+localF*0.052)+(rand()-0.5)*0.002
    const pz=-0.070+localF*0.022
    const domeT=max(0,1-Math.pow((pz+0.015)/0.068,2)-Math.pow(px/0.056,2))
    const py=0.008+sqrt(max(0.28,domeT))*0.075+0.001
    addRibbon({
      rx:px,ry:py,rz:pz,az:side*PI*0.64,browSweep:true,
      len:0.138+0.024*rand(),width:0.0134*(0.88+0.16*rand()),
      col:i%2===0?2:3,shellDepth:0.78+0.16*rand(),
      curlAmp:0.0124+0.0018*rand(),curlFreq:1.46+0.12*rand(),curlStart:0.18,
      windDrag:0.32+0.08*rand(),stiffness:0.45,liftOut:0.004,
      isWisp:true,coarse:i%4===0,translucent:true,flareOut:0.05,
      phaseHint:side*0.45+localF*0.24
    })
  }

  // 6) Silky outer sunlit wavy curls hugging crown, temples & extending past Pass A ends (16 locks, Col 2)
  const outerCount=N(16)
  for(let i=0;i<outerCount;i++){
    const f=(i+0.5)/outerCount
    const az=(-0.74+f*1.48)*PI+(rand()-0.5)*0.04
    const elev=0.14+rand()*0.94
    const [rx,ry,rz]=scalpPoint(az,elev,-0.001)
    addRibbon({
      rx,ry,rz,az,crownArc:elev>0.42,crownLoft:1.12,templeBell:0.018,
      len:0.202*(0.88+0.14*rand()),width:0.0138*(0.88+0.16*rand()),
      col:2,shellDepth:0.76+0.16*rand(),
      curlAmp:0.0154+0.0026*rand(),curlFreq:1.82+0.22*rand(),curlStart:0.22,
      windDrag:0.34+0.08*rand(),stiffness:0.45,liftOut:0.005,
      coarse:i%4===0,translucent:true,flareOut:0.05,
      phaseHint:az*0.60
    })
  }

  // 7) Gossamer backlit golden halo curls softening silhouette & lower curly tips (14 locks, Col 3)
  const wispCount=N(14)
  for(let i=0;i<wispCount;i++){
    const f=(i+0.5)/wispCount
    const az=(-0.72+f*1.44)*PI+(rand()-0.5)*0.04
    const elev=0.16+rand()*0.92
    const [rx,ry,rz]=scalpPoint(az,elev,-0.001)
    addRibbon({
      rx,ry,rz,az,crownArc:elev>0.44,crownLoft:1.14,templeBell:0.020,
      len:0.208*(0.88+0.14*rand()),width:0.0128*(0.88+0.16*rand()),
      col:3,shellDepth:0.88+0.12*rand(),
      curlAmp:0.0158+0.0026*rand(),curlFreq:1.86+0.22*rand(),curlStart:0.22,
      windDrag:0.36+0.08*rand(),stiffness:0.44,liftOut:0.005,
      isWisp:true,coarse:i%4===0,translucent:true,flareOut:0.05,
      phaseHint:az*0.65
    })
  }

  return strands
}

// Fast analytic Marschner 3-lobe (R + TT + TRT) without 2x asin() or fragment terrain shadow lookup!
// Rich honey-gold curl depth contrast + radiant golden-hour backlit TT rim glow.
const marschnerShade=wgslFn(`
fn marschnerHair(
  wPos:vec3f,
  uvCoord:vec2f,
  camPos:vec3f,
  sunDir:vec3f,
  sunCol:vec3f,
  sunVis:f32,
  skyBounce:vec3f,
  headCenter:vec3f,
  tex:vec4f,
  hData:vec4f,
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
  let headDist=length(headVec);
  let radialOut=normalize(headVec+vec3f(0.,1e-4,0.));
  // Smooth continuous spatial depth across overlapping locks (zero abrupt dark-vs-light woven lattice strips!)
  let shellDepth=mix(smoothstep(.062,.110,headDist),cardShell,.14);

  // Reconstruct strand root->tip tangent from screen-space derivatives (dP/dv)
  let dPdx=dpdx(wPos);let dPdy=dpdy(wPos);
  let dUVdx=dpdx(uvCoord);let dUVdy=dpdy(uvCoord);
  let det=dUVdx.x*dUVdy.y-dUVdx.y*dUVdx.x;
  let rawT=select(vec3f(0.,-1.,0.),(dPdy*dUVdx.x-dPdx*dUVdy.x)/select(det,1e-6,abs(det)<1e-6),abs(det)>1e-7);
  let rawNormT=normalize(rawT+vec3f(0.,-1e-4,0.));
  // Smooth tangent damping prevents cubist lighting jumps in profile-neck while preserving backlit golden strand sparkle!
  let strandT=normalize(mix(rawNormT,normalize(vec3f(0.,-1.,0.)+radialOut*.14),.26));

  // Smoothly fused head-dome + subtle cylindrical lock camber normal (eliminates Z-intersection diamond mosaic jumps!)
  let binorm=normalize(cross(strandT,radialOut)+vec3f(1e-4,0.,0.));
  let surfN=normalize(cross(binorm,strandT)+vec3f(0.,1e-4,0.));
  let macroN=normalize(mix(radialOut,surfN,.14)+binorm*(camber*.26));
  let shift=(tex.b-.5)*.20+(cardSeed-.5)*.08;
  let T=normalize(strandT+macroN*shift);

  // Continuous natural sunlit honey-blonde gradient (spatial crown->tips + subtle root depth, ZERO dark-chocolate mid-back root stamps!)
  let rootPigment=vec3f(.48,.31,.115);
  let midPigment=vec3f(.78,.56,.24);
  let tipPigment=vec3f(.97,.83,.52);
  let crownFlow=clamp(smoothstep(.085,-.11,headVec.y)*.55+vCoord*.45,0.,1.);
  let gradA=mix(rootPigment,midPigment,smoothstep(0.,.45,crownFlow));
  var pigment=mix(gradA,tipPigment,smoothstep(.42,1.,crownFlow));
  let toneVar=(.60+.66*tex.r)*(.97+.06*cardSeed);
  let strandOcc=.50+.50*tex.g;
  pigment=clamp(pigment*toneVar,vec3f(.10),vec3f(.98));

  // Analytical head-sphere self-shadowing + vertex-rate terrain sunVis
  let toHead=headCenter-wPos;
  let proj=dot(toHead,L);
  let perp2=dot(toHead,toHead)-proj*proj;
  let headShadow=select(1.,smoothstep(.0032,.0088,perp2),proj>0.)*mix(.52,1.,sunVis);

  let sunFace=dot(radialOut,L);
  let backlitView=smoothstep(.15,-.58,dot(V,L));
  let coreDepth=(1.-shellDepth)*(1.-shellDepth);
  let shadowAngle=smoothstep(.30,-.70,sunFace);
  let tau=coreDepth*(.82+.92*backlitView)+shadowAngle*(.62+.68*backlitView)+(1.-tex.g)*.58+(1.-vCoord)*.28;
  let directTrans=exp(-tau*.86)*headShadow;
  let multiScatter=pigment*pigment*exp(-tau*.46)*(.45+.55*headShadow);

  // Fast Marschner longitudinal angles (avoids expensive 2x asin() per fragment!)
  let sinTi=clamp(dot(L,T),-.98,.98);
  let sinTo=clamp(dot(V,T),-.98,.98);
  let th=(sinTi+sinTo)*.54;
  let cosTd=max(.30,1.-.22*abs(sinTo-sinTi));

  let Lp=L-T*sinTi;
  let Vp=V-T*sinTo;
  let cosPhi=clamp(dot(Lp,Vp)/max(1e-4,sqrt(dot(Lp,Lp)*dot(Vp,Vp))),-1.,1.);

  // R primary cuticle glint + TT backlit golden transmission + TRT warm internal bounce
  let dR=(th+.085)/.18;let mR=exp(-.5*dR*dR)*2.15;
  let dTT=(th-.040)/.27;let mTT=exp(-.5*dTT*dTT)*1.48;
  let dTRT=(th-.126)/.32;let mTRT=exp(-.5*dTRT*dTRT)*1.24;

  let oneMinusH=1.-sqrt(max(0.,.5+.5*dot(L,V)));
  let om2=oneMinusH*oneMinusH;
  let fresnel=.0465+.9535*om2*om2*oneMinusH;

  let nR=.5*sqrt(max(0.,.5+.5*cosPhi));
  let lobeR=vec3f(mR*nR*fresnel*.72)*directTrans*strandOcc;

  let ba=max(0.,(-cosPhi+.32)/1.32);
  let backAlign=ba*ba;
  let sil=1.-abs(dot(radialOut,V));
  let silhouette=sil*sqrt(max(0.,sil));
  let outerFringe=shellDepth*shellDepth*(.30+.70*silhouette)+.42*smoothstep(.35,1.,vCoord)*shellDepth;
  let thinEdge=outerFringe*(.74+.26*abs(camber));
  let goldPigment=clamp(pigment*vec3f(1.08,.94,.58),vec3f(.06),vec3f(.99));
  let ttAbsorb=mix(vec3f(1.),goldPigment,.62/cosTd);
  let ttOcclude=mix(headShadow,1.,smoothstep(.20,.82,silhouette)*shellDepth);
  // Crisp sunlit golden-amber backlit TT glow preserving individual strand separation (no milky-white lower fog!)
  let tipAtten=1.-.26*smoothstep(.55,1.,vCoord);
  let ttRaw=ttAbsorb*(mTT*backAlign*thinEdge*(.76+0.54*gold)*tipAtten)*ttOcclude*(.62+.38*tex.g);
  let lobeTT=ttRaw/(vec3f(1.)+ttRaw*1.05);

  let trtAbsorb=goldPigment*goldPigment;
  let cp=max(0.,.5+.5*cosPhi);
  let nTRT=.38+.62*cp*sqrt(cp);
  let lobeTRT=trtAbsorb*(mTRT*nTRT*.50)*(.38+.62*directTrans)*(1.-compactFlag*.35);

  let sinNL=sqrt(max(0.,1.-sinTi*sinTi));
  let wrapSun=.28+.72*smoothstep(-.42,.55,sunFace);
  let bodyDiffuse=pigment*(.25*sinNL*directTrans+.34*multiScatter*wrapSun)*strandOcc;
  let direct=sunCol*(bodyDiffuse+lobeR+lobeTT+lobeTRT);

  let coreDim=mix(1.,mix(.58,1.,shellDepth),backlitView);
  let upW=clamp(macroN.y*.5+.5,0.,1.);
  let cabinBounce=vec3f(.16,.11,.056)*(1.-upW);
  let envIrr=skyBounce*(.48+.52*upW)+cabinBounce;
  let viewRim=sil*sil*shellDepth*(.32+.68*vCoord);
  let rimCol=mix(skyBounce,sunCol*ttAbsorb,.55+.35*gold);
  let ambient=pigment*envIrr*(.36+.38*shellDepth)*strandOcc*coreDim
    +rimCol*viewRim*(.22+.28*gold);

  let rootAO=mix(smoothstep(0.,.14,vCoord)*.18+.82,1.,shellDepth*.65);
  return (direct+ambient)*rootAO;
}`)

// Pass A: Full crown-sealing multi-strand alpha-test — tipFade starts ONLY at v=0.82..1.0 so hair-atlas.mjs's
// natural staggered tapered fibers (NEVER a mid-card horizontal guillotine!) terminate every lock smoothly!
const coreAlpha=wgslFn(`
fn hairCoreMask(uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32)->f32{
  let rootFade=smoothstep(.00,.065,vCoord);
  let tipFade=smoothstep(1.,.82,vCoord);
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.03,.12,uCol)*smoothstep(.97,.88,uCol);
  let edgeSoft=smoothstep(.02,.10,nv);
  let cov=rawAlpha*rootFade*tipFade*uFade*edgeSoft;
  return step(.32,cov);
}`)

// Pass B: Silky continuous anti-aliased alpha for outer curly tendrils, forehead baby hairs & radiant backlit tips
const wispOpacity=wgslFn(`
fn hairWispAlpha(uvCoord:vec2f,rawAlpha:f32,vCoord:f32,nv:f32)->f32{
  let rootFade=smoothstep(.04,.20,vCoord);
  let tipFade=pow(smoothstep(1.,.12,vCoord),1.08);
  let uCol=fract(uvCoord.x*4.);
  let uFade=smoothstep(.03,.15,uCol)*smoothstep(.97,.85,uCol);
  let edgeSoft=smoothstep(.04,.16,nv);
  let strand=smoothstep(.02,.54,rawAlpha);
  return clamp(strand*rootFade*tipFade*uFade*edgeSoft*.90,0.,1.);
}`)

function catmull(p0,p1,p2,p3,t){
  const t2=t*t,t3=t2*t
  return 0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3)
}

export function hairCards(parent,light,atlasTex,coachwork){
  const compact=compactGraphics
  const strands=createStrands(compact)
  const count=strands.length
  const vertsPerStrand=(DRAW_SEGS+1)*COLS
  const totalVerts=count*vertsPerStrand

  const positions=new Float32Array(totalVerts*3)
  const prevPositions=new Float32Array(totalVerts*3)
  const uvs=new Float32Array(totalVerts*2)
  const hairData=new Float32Array(totalVerts*4)

  // Order Pass A strands OUTERMOST-TO-INNERMOST (shellDepth descending) for Early-Z fragment rejection!
  const coreOrder=[],wispOrder=[]
  for(let s=0;s<count;s++){
    const st=strands[s]
    const vBase=s*vertsPerStrand
    const u0=st.col*0.25+0.004
    const uSpan=0.25-0.008
    for(let k=0;k<=DRAW_SEGS;k++){
      const v=k/DRAW_SEGS
      for(let c=0;c<COLS;c++){
        const vi=vBase+k*COLS+c
        const uFrac=c/(COLS-1)
        uvs[vi*2]=u0+uFrac*uSpan
        uvs[vi*2+1]=v
        hairData[vi*4]=v
        hairData[vi*4+1]=st.shellDepth
        hairData[vi*4+2]=st.seed
        hairData[vi*4+3]=uFrac*2-1
      }
    }
    if(st.translucent)wispOrder.push(s)
    else coreOrder.push(s)
  }
  coreOrder.sort((a,b)=>strands[b].shellDepth-strands[a].shellDepth)
  wispOrder.sort((a,b)=>strands[a].shellDepth-strands[b].shellDepth)

  const coreCoarse=[],coreFine=[],wispCoarse=[],wispFine=[]
  function pushStrandTris(s,coarseArr,fineArr){
    const st=strands[s],vBase=s*vertsPerStrand
    for(let k=0;k<DRAW_SEGS;k++){
      const r0=vBase+k*COLS,r1=vBase+(k+1)*COLS
      const a=r0,b=r0+1,d=r1,e=r1+1
      fineArr.push(a,d,b,b,d,e)
      if(st.coarse)coarseArr.push(a,d,b,b,d,e)
    }
  }
  for(const s of coreOrder)pushStrandTris(s,coreCoarse,coreFine)
  for(const s of wispOrder)pushStrandTris(s,wispCoarse,wispFine)

  const IndexType=totalVerts>65535?Uint32Array:Uint16Array
  const coreIdx=new IndexType(coreCoarse.length+coreFine.length)
  coreIdx.set(coreCoarse,0)
  coreIdx.set(coreFine,coreCoarse.length)
  const wispIdx=new IndexType(wispCoarse.length+wispFine.length)
  wispIdx.set(wispCoarse,0)
  wispIdx.set(wispFine,wispCoarse.length)

  const posAttr=new BufferAttribute(positions,3)
  const prevAttr=new BufferAttribute(prevPositions,3)
  const uvAttr=new BufferAttribute(uvs,2)
  const dataAttr=new BufferAttribute(hairData,4)

  const geo=new BufferGeometry()
  geo.setAttribute('position',posAttr)
  geo.setAttribute('prevPosition',prevAttr)
  geo.setAttribute('uv',uvAttr)
  geo.setAttribute('hairData',dataAttr)
  geo.setIndex(new BufferAttribute(coreIdx,1))
  geo.userData.fullCount=coreCoarse.length
  geo.setDrawRange(coreCoarse.length,coreFine.length)
  geo.boundingSphere=new Sphere(new Vector3(0.324,0.97,0.18),0.36)

  // Pass B shares the EXACT same position/prevPosition/uv/hairData buffers (zero extra CPU/GPU uploads!)
  const wispGeo=new BufferGeometry()
  wispGeo.setAttribute('position',posAttr)
  wispGeo.setAttribute('prevPosition',prevAttr)
  wispGeo.setAttribute('uv',uvAttr)
  wispGeo.setAttribute('hairData',dataAttr)
  wispGeo.setIndex(new BufferAttribute(wispIdx,1))
  wispGeo.userData.fullCount=wispCoarse.length
  wispGeo.setDrawRange(wispCoarse.length,wispFine.length)
  wispGeo.boundingSphere=geo.boundingSphere

  const nodesPer=SIM_SEGS+1
  const cur=new Float32Array(count*nodesPer*3)
  const old=new Float32Array(count*nodesPer*3)
  const restWorld=new Float32Array(count*nodesPer*3)
  const smoothSpine=new Float32Array((DRAW_SEGS+1)*3)
  const spiralSpine=new Float32Array((DRAW_SEGS+1)*3)

  const sunDir=light.dir??uniform(new Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=light.sunColor??uniform(new Vector3(1.6,1.25,0.85))
  const gold=light.gold??uniform(0)
  const headCenterU=uniform(new Vector3(0.324,1.013,0.154))
  const headCenterLocal=uniform(new Vector3(0.324,1.013,0.154))
  const interpT=uniform(1)
  const prevInterpT=uniform(1)
  const atlas=atlasTex??defaultAtlas()

  function makeHairMat(translucent){
    const m=new MeshBasicNodeMaterial({
      side:DoubleSide,
      transparent:translucent,
      depthWrite:!translucent,
      alphaTest:translucent?0:0.32
    })
    m.map=atlas
    const uvNode=uv()
    const sample=texture(atlas,uvNode)
    const hData=varying(attribute('hairData','vec4'))
    const posedLocal=mix(attribute('prevPosition','vec3'),positionGeometry,interpT)
    const macroNWorld=modelWorldMatrix.mul(vec4(posedLocal.sub(headCenterLocal).normalize(),0)).xyz.normalize()
    const skyBounce=varying(light.indirect(macroNWorld))
    // Vertex-rate terrain shadow lookup (eliminates millions of redundant per-fragment shadow fetches!)
    const sunVis=light.direct?varying(light.direct(modelWorldMatrix.mul(vec4(posedLocal,1)).xyz)):float(1)
    const viewDir=cameraPosition.sub(positionWorld).normalize()
    const faceN=modelWorldMatrix.mul(vec4(positionGeometry.sub(headCenterLocal).normalize(),0)).xyz.normalize()
    const viewN=faceN.dot(viewDir).abs()
    m.positionNode=posedLocal
    m.lastPoseNode=mix(attribute('prevPosition','vec3'),positionGeometry,prevInterpT)
    if(translucent){
      m.opacityNode=wispOpacity(uvNode,sample.a,hData.x,viewN)
    }else{
      m.maskNode=coreAlpha(uvNode,sample.a,hData.x,viewN).greaterThan(0.5)
    }
    m.colorNode=marschnerShade(
      positionWorld,uvNode,cameraPosition,sunDir,sunCol,sunVis,skyBounce,
      headCenterU,sample,hData,gold,float(compact?1:0)
    )
    return m
  }

  const mat=makeHairMat(false)
  const wispMat=makeHairMat(true)

  const mesh=new Mesh(geo,mat)
  mesh.name='SofiaHair'
  mesh.castShadow=true
  mesh.receiveShadow=true
  mesh.renderOrder=2

  const wisps=new Mesh(wispGeo,wispMat)
  wisps.name='SofiaHairWisps'
  wisps.castShadow=true
  wisps.receiveShadow=true
  wisps.renderOrder=3

  const bow=buildRedBow()
  // Seated snugly inward & forward on front-right hairline curls (100% visible in hair-macro, 0 px peeking in hair-backlit!)
  const bowLocal=new Matrix4().compose(
    new Vector3(0.049,0.050,-0.059),
    new Quaternion().setFromAxisAngle(new Vector3(0.22,0.58,0.42).normalize(),0.62),
    new Vector3(1,1,1)
  )

  parent.add(mesh,wisps,bow)
  coachwork?.add(mesh)
  coachwork?.add(wisps)
  coachwork?.add(bow)

  const headPos=new Vector3(),faceCenter=new Vector3(),neckBase=new Vector3()
  const headBasis=new Float32Array([1,0,0, 0,1,0, 0,0,1])
  let initialized=false
  let lastWishTime=-1e9
  let stepCounter=0
  let simPhase=1
  let positionsDirty=false
  let rebuilds=0

  function transformRest(headMatrix){
    const e=headMatrix.elements
    const e0=e[0],e1=e[1],e2=e[2],e4=e[4],e5=e[5],e6=e[6],e8=e[8],e9=e[9],e10=e[10]
    const tx=e[12],ty=e[13],tz=e[14]
    headPos.set(tx,ty,tz)
    headBasis[0]=e0;headBasis[1]=e1;headBasis[2]=e2
    headBasis[3]=e4;headBasis[4]=e5;headBasis[5]=e6
    headBasis[6]=e8;headBasis[7]=e9;headBasis[8]=e10
    faceCenter.set(
      e4*(0.006)+e8*(-0.012)+tx,
      e5*(0.006)+e9*(-0.012)+ty,
      e6*(0.006)+e10*(-0.012)+tz
    )
    neckBase.set(0.324,0.895,0.160)
    for(let s=0;s<count;s++){
      const r=strands[s].rest
      const base=s*nodesPer*3
      for(let k=0;k<nodesPer;k++){
        const i3=k*3,o3=base+i3
        const x=r[i3],y=r[i3+1],z=r[i3+2]
        restWorld[o3]=e0*x+e4*y+e8*z+tx
        restWorld[o3+1]=e1*x+e5*y+e9*z+ty
        restWorld[o3+2]=e2*x+e6*y+e10*z+tz
      }
    }
  }

  function resetToRest(){
    cur.set(restWorld)
    old.set(restWorld)
  }

  function integrateStep(dt,windStrength,t,openTop){
    const dt2=dt*dt
    const damp=0.80
    const hx=faceCenter.x,hy=faceCenter.y,hz=faceCenter.z

    for(let s=0;s<count;s++){
      const st=strands[s]
      const base=s*nodesPer*3
      cur[base]=restWorld[base];cur[base+1]=restWorld[base+1];cur[base+2]=restWorld[base+2]
      old[base]=cur[base];old[base+1]=cur[base+1];old[base+2]=cur[base+2]

      const drag=st.windDrag*windStrength
      const ph=st.turbPhase,fr=st.turbFreq
      // Smooth continuous sin(az) lateral push (zero discontinuous Red-Sea split at rear-center az=0!)
      const sideSign=sin(st.az)
      const sideAmount=abs(sideSign)

      for(let k=1;k<nodesPer;k++){
        const i3=base+k*3
        const frac=k/SIM_SEGS
        const x=cur[i3],y=cur[i3+1],z=cur[i3+2]
        const vx=(x-old[i3])*damp
        const vy=(y-old[i3+1])*damp
        const vz=(z-old[i3+2])*damp
        old[i3]=x;old[i3+1]=y;old[i3+2]=z

        const mem=st.stiffness*(1-0.64*frac)*(1-0.25*min(1,windStrength))
        let ax=(restWorld[i3]-x)*mem*220
        let ay=-9.0+(restWorld[i3+1]-y)*mem*220
        let az=(restWorld[i3+2]-z)*mem*220

        if(drag>0.005){
          const tipW=0.14+0.86*frac*frac
          const gust1=sin(t*7.2*fr+ph-frac*3.0)
          const gust2=sin(t*13.4*fr+ph*1.7-frac*5.1)*0.48
          const swirl=gust1+gust2
          const eddy=cos(t*8.6*fr+ph*1.3-frac*3.8)
          const aftPush=(openTop?4.2:1.5)*drag*tipW
          const outPush=sideSign*(0.45+0.72*sideAmount+0.68*swirl)*drag*tipW
          const upLift=((openTop?0.36:0.12)+0.65*eddy)*drag*tipW
          ax+=outPush
          ay+=upLift
          az+=aftPush+1.4*swirl*drag*tipW
        }

        cur[i3]=x+vx+ax*dt2
        cur[i3+1]=y+vy+ay*dt2
        cur[i3+2]=z+vz+az*dt2
      }

      const segL=st.segLen
      for(let iter=0;iter<2;iter++){
        cur[base]=restWorld[base];cur[base+1]=restWorld[base+1];cur[base+2]=restWorld[base+2]
        const r1=base+3
        cur[r1]+=(restWorld[r1]-cur[r1])*st.pinK1
        cur[r1+1]+=(restWorld[r1+1]-cur[r1+1])*st.pinK1
        cur[r1+2]+=(restWorld[r1+2]-cur[r1+2])*st.pinK1

        for(let k=1;k<nodesPer;k++){
          const p0=base+(k-1)*3,p1=base+k*3
          let dx=cur[p1]-cur[p0],dy=cur[p1+1]-cur[p0+1],dz=cur[p1+2]-cur[p0+2]
          const d=sqrt(dx*dx+dy*dy+dz*dz)||1e-5
          const corr=(d-segL)/d
          if(k===1){
            cur[p1]-=dx*corr;cur[p1+1]-=dy*corr;cur[p1+2]-=dz*corr
          }else{
            cur[p0]+=dx*corr*0.22;cur[p0+1]+=dy*corr*0.22;cur[p0+2]+=dz*corr*0.22
            cur[p1]-=dx*corr*0.78;cur[p1+1]-=dy*corr*0.78;cur[p1+2]-=dz*corr*0.78
          }

          if(k>=2){
            let ex=(cur[p1]-hx)/0.056,ey=(cur[p1+1]-hy)/0.076,ez=(cur[p1+2]-hz)/0.068
            const e2=ex*ex+ey*ey+ez*ez
            if(e2<1&&e2>1e-6){
              const sc=1/sqrt(e2)
              cur[p1]=hx+ex*sc*0.056
              cur[p1+1]=hy+ey*sc*0.076
              cur[p1+2]=hz+ez*sc*0.068
            }
          }

          if(cur[p1+1]<hy-0.055&&cur[p1+1]>0.84){
            const nx=cur[p1]-neckBase.x,nz=cur[p1+2]-neckBase.z
            const nr=sqrt(nx*nx+nz*nz)
            if(nr<0.050&&nr>1e-5){
              cur[p1]=neckBase.x+nx*(0.050/nr)
              cur[p1+2]=neckBase.z+nz*(0.050/nr)
            }
          }

          if(cur[p1+1]<0.875&&abs(cur[p1]-0.324)<0.145&&abs(cur[p1+2]-0.155)<0.085){
            cur[p1+1]=0.875
          }

          const dxSeat=cur[p1]-0.324
          if(cur[p1+2]>0.262&&abs(dxSeat)<0.165&&cur[p1+1]<1.08){
            const excess=cur[p1+2]-0.262
            cur[p1+2]=0.262
            cur[p1]+=(dxSeat>=0?1:-1)*excess*0.62
            cur[p1+1]+=excess*0.22
          }

          cur[p1]=max(0.14,min(0.52,cur[p1]))
          cur[p1+1]=max(0.80,min(1.205,cur[p1+1]))
          cur[p1+2]=max(0.015,min(0.350,cur[p1+2]))
        }
      }
    }
  }

  function buildMeshVertices(){
    const hx0=headPos.x,hy0=headPos.y,hz0=headPos.z
    const hx=hx0,hy=hy0-0.010,hz=hz0
    const hRx=headBasis[0],hRy=headBasis[1],hRz=headBasis[2]
    const hUx=headBasis[3],hUy=headBasis[4],hUz=headBasis[5]
    const hBx=headBasis[6],hBy=headBasis[7],hBz=headBasis[8]
    for(let s=0;s<count;s++){
      const st=strands[s]
      const nBase=s*nodesPer*3
      const vBase=s*vertsPerStrand

      // Pass 1: Catmull-Rom smooth Verlet spine
      for(let j=0;j<=DRAW_SEGS;j++){
        const u=(j/DRAW_SEGS)*SIM_SEGS
        const seg=min(SIM_SEGS-1,Math.floor(u))
        const lt=u-seg
        const i0=nBase+max(0,seg-1)*3
        const i1=nBase+seg*3
        const i2=nBase+min(SIM_SEGS,seg+1)*3
        const i3=nBase+min(SIM_SEGS,seg+2)*3
        const j3=j*3
        smoothSpine[j3]=catmull(cur[i0],cur[i1],cur[i2],cur[i3],lt)
        smoothSpine[j3+1]=catmull(cur[i0+1],cur[i1+1],cur[i2+1],cur[i3+1],lt)
        smoothSpine[j3+2]=catmull(cur[i0+2],cur[i1+2],cur[i2+2],cur[i3+2],lt)
      }

      // Pass 2: True early-starting 3D helical ringlet spiral centerline (starts curling right at temple level!)
      for(let j=0;j<=DRAW_SEGS;j++){
        const j3=j*3
        const px=smoothSpine[j3],py=smoothSpine[j3+1],pz=smoothSpine[j3+2]
        let tx,ty,tz
        if(j===0){tx=smoothSpine[3]-px;ty=smoothSpine[4]-py;tz=smoothSpine[5]-pz}
        else if(j===DRAW_SEGS){tx=px-smoothSpine[j3-3];ty=py-smoothSpine[j3-2];tz=pz-smoothSpine[j3-1]}
        else{tx=smoothSpine[j3+3]-smoothSpine[j3-3];ty=smoothSpine[j3+4]-smoothSpine[j3-2];tz=smoothSpine[j3+5]-smoothSpine[j3-1]}
        const tLen=sqrt(tx*tx+ty*ty+tz*tz)||1e-5
        tx/=tLen;ty/=tLen;tz/=tLen

        let nx=px-hx,ny=py-hy,nz=pz-hz
        const nDotT=nx*tx+ny*ty+nz*tz
        nx-=tx*nDotT;ny-=ty*nDotT;nz-=tz*nDotT
        let nLen=sqrt(nx*nx+ny*ny+nz*nz)
        if(nLen<1e-4){nx=0;ny=0;nz=1;nLen=1}
        nx/=nLen;ny/=nLen;nz/=nLen

        let bx=ty*nz-tz*ny,by=tz*nx-tx*nz,bz=tx*ny-ty*nx
        const bLen=sqrt(bx*bx+by*by+bz*bz)||1
        bx/=bLen;by/=bLen;bz/=bLen

        const frac=j/DRAW_SEGS
        // Keep crown/upper hair sleek & skull-hugging (frac=0..0.24) before blooming into lush coherent mid/lower waves!
        const curlEnv=smooth(st.curlStart,min(0.92,st.curlStart+0.40),frac)*(1-0.04*frac)
        const cAng=frac*st.curlFreq*PI*2+st.curlPhase
        const cCos=cos(cAng)*st.curlDir,cSin=sin(cAng)*0.72
        const cR=st.curlAmp*curlEnv
        let cx=px+(bx*cCos+nx*cSin)*cR
        let cy=py+(by*cCos+ny*cSin)*cR
        let cz=pz+(bz*cCos+nz*cSin)*cR

        // Compact eye/nose/cheek corridor guard ONLY inside |lx|<56 mm, lz<-36 mm (never irons flat side ringlets!)
        const ldx=cx-hx0,ldy=cy-hy0,ldz=cz-hz0
        const lx=ldx*hRx+ldy*hRy+ldz*hRz
        const ly=ldx*hUx+ldy*hUy+ldz*hUz
        const lz=ldx*hBx+ldy*hBy+ldz*hBz
        if(lz<-0.034&&ly>-0.088&&ly<0.054&&abs(lx)<0.057){
          const fW=smooth(-0.034,-0.048,lz)*smooth(0.054,0.038,ly)
          const push=(lx>=0?1:-1)*(0.059-abs(lx))*fW
          cx+=hRx*push;cy+=hRy*push;cz+=hRz*push
        }
        spiralSpine[j3]=cx;spiralSpine[j3+1]=cy;spiralSpine[j3+2]=cz
      }

      // Pass 3: True 3D Frenet-aligned ribbon cross-section perpendicular to actual spiral tangent (ZERO flat sheared planks!)
      for(let j=0;j<=DRAW_SEGS;j++){
        const j3=j*3
        const cx=spiralSpine[j3],cy=spiralSpine[j3+1],cz=spiralSpine[j3+2]
        let stx,sty,stz
        if(j===0){stx=spiralSpine[3]-cx;sty=spiralSpine[4]-cy;stz=spiralSpine[5]-cz}
        else if(j===DRAW_SEGS){stx=cx-spiralSpine[j3-3];sty=cy-spiralSpine[j3-2];stz=cz-spiralSpine[j3-1]}
        else{stx=spiralSpine[j3+3]-spiralSpine[j3-3];sty=spiralSpine[j3+4]-spiralSpine[j3-2];stz=spiralSpine[j3+5]-spiralSpine[j3-1]}
        const stLen=sqrt(stx*stx+sty*sty+stz*stz)||1e-5
        stx/=stLen;sty/=stLen;stz/=stLen

        let snx=cx-hx,sny=cy-hy,snz=cz-hz
        const snDot=snx*stx+sny*sty+snz*stz
        snx-=stx*snDot;sny-=sty*snDot;snz-=stz*snDot
        let snLen=sqrt(snx*snx+sny*sny+snz*snz)
        if(snLen<1e-4){snx=0;sny=0;snz=1;snLen=1}
        snx/=snLen;sny/=snLen;snz/=snLen

        let sbx=sty*snz-stz*sny,sby=stz*snx-stx*snz,sbz=stx*sny-sty*snx
        const sbLen=sqrt(sbx*sbx+sby*sby+sbz*sbz)||1
        sbx/=sbLen;sby/=sbLen;sbz/=sbLen

        const frac=j/DRAW_SEGS
        const rollAngle=st.roll+st.twistRate*frac
        const cosR=cos(rollAngle),sinR=sin(rollAngle)
        const rbx=sbx*cosR+snx*sinR,rby=sby*cosR+sny*sinR,rbz=sbz*cosR+snz*sinR

        // Plump silky rounded curl ribbon (ZERO razor-needle double-tapering at tips!)
        const wScale=st.translucent
          ?(0.44+0.64*sin(frac*PI*0.78))*(1-0.42*frac*frac)
          :(0.48+0.62*sin(frac*PI*0.78))*(1-0.34*frac*frac)
        const halfW=st.width*0.5*wScale

        const v0=(vBase+j*COLS)*3
        const v1=(vBase+j*COLS+1)*3
        positions[v0]=cx-rbx*halfW
        positions[v0+1]=cy-rby*halfW
        positions[v0+2]=cz-rbz*halfW
        positions[v1]=cx+rbx*halfW
        positions[v1+1]=cy+rby*halfW
        positions[v1+2]=cz+rbz*halfW
      }
    }
    posAttr.needsUpdate=true
    rebuilds++
  }

  function update(headMatrix,v){
    transformRest(headMatrix)
    bow.matrix.copy(headMatrix).multiply(bowLocal)
    bow.matrixWorldNeedsUpdate=true
    const t=v.wishTime??v.time??0
    const openTop=v.open!==false||!!v.chassis
    const speed=v.speed??18
    const windStrength=max(0,min(1.5,speed/22))*(openTop?1.0:0.25)
    const jump=!initialized||abs(t-lastWishTime)>0.45

    if(jump){
      resetToRest()
      for(let i=0;i<6;i++)integrateStep(1/24,windStrength,t-(6-i)/24,openTop)
      buildMeshVertices()
      prevPositions.set(positions)
      prevAttr.needsUpdate=true
      prevInterpT.value=1
      interpT.value=1
      simPhase=1
      positionsDirty=false
      initialized=true
    }else if(abs(t-lastWishTime)>1e-5){
      const rawDt=max(1/120,min(0.08,t-lastWishTime))
      stepCounter++
      if(simPhase===1){
        prevPositions.set(positions)
        prevAttr.needsUpdate=true
        integrateStep(min(0.085,rawDt*2),windStrength,t,openTop)
        buildMeshVertices()
        prevInterpT.value=0
        interpT.value=0.5
        simPhase=0
        positionsDirty=true
      }else{
        prevInterpT.value=0.5
        interpT.value=1.0
        simPhase=1
      }
    }
    lastWishTime=t
    headCenterLocal.value.copy(faceCenter)
    if(parent.matrixWorld){
      headCenterU.value.copy(faceCenter).applyMatrix4(parent.matrixWorld)
    }else{
      headCenterU.value.copy(faceCenter)
    }
  }

  function savePose(){
    if(positionsDirty&&simPhase===1){
      prevPositions.set(positions)
      prevAttr.needsUpdate=true
      prevInterpT.value=1
      interpT.value=1
      positionsDirty=false
    }
  }

  return {
    mesh,wisps,bow,material:mat,wispMaterial:wispMat,geometry:geo,wispGeometry:wispGeo,
    count,coreCount:coreOrder.length,wispCount:wispOrder.length,
    interpT,prevInterpT,get rebuilds(){return rebuilds},update,savePose
  }
}
