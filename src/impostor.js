import {wgslFn} from 'three/tsl'
import {air} from './light.js'
import impostorMeta from './impostor-meta.json' with {type:'json'}

export {impostorMeta}
export const IMPOSTOR_PACKS=Object.freeze({alpine:'impostor',lario:'lario-impostor'})
export function impostorPackMeta(pack='lario'){
  const key=IMPOSTOR_PACKS[pack]??pack
  const entries=impostorMeta[key]
  if(!Array.isArray(entries)||!entries.length)throw new RangeError('Unknown impostor pack: '+pack)
  return entries
}

// 64-view (8x8) depth-correct octahedral impostor shader (3-view barycentric
// blend with depth-offset parallax stepping) for TreeGen Studio atlases.
// Each 2048x2048 sheet packs four 1024x1024 (8x8 x 128px) tree species quadrants.
// Helper cameras (cube probe / planar water reflection) use 1 nearest view
// with 0 parallax steps to eliminate reflection overdraw without main-view loss.
const octBasis=wgslFn(`
fn octBasis(d:vec3f)->mat3x3f{
  let up=select(vec3f(0.,1.,0.),vec3f(0.,0.,1.),abs(d.y)>.999);
  let r=normalize(cross(up,d));
  return mat3x3f(r,cross(d,r),d);
}`)
const octUnfold=wgslFn(`
fn octUnfold(e:vec2f)->vec3f{
  let p=e*2.-1.;
  var n=vec3f(p.x,p.y,1.-abs(p.x)-abs(p.y));
  if(n.z<0.){
    let s=select(vec2f(-1.),vec2f(1.),n.xy>=vec2f(0.));
    n=vec3f((1.-abs(n.yx))*s,n.z);
  }
  return normalize(n);
}`)
const octRotateY=wgslFn(`
fn octRotateY(v:vec3f,c:f32,s:f32)->vec3f{
  return vec3f(v.x*c+v.z*s,v.y,v.z*c-v.x*s);
}`)
const octCoord=wgslFn(`
fn octCoord(quad:vec2f,id:vec2f,xy:vec2f,pad:f32)->vec2f{
  let cell=clamp(xy*.5+.5,vec2f(pad),vec2f(1.-pad));
  let uv=(id+cell)/8.;
  // Atlases are stored top-down (flipY=false), whereas WebGL capture V is bottom-up.
  return (quad+vec2f(uv.x,1.-uv.y))*.5;
}`)

export const octahedralImpostor=wgslFn(`
fn impostorShade(
  albedoMap:texture_2d<f32>,surfaceMap:texture_2d<f32>,samp:sampler,
  cardUV:vec2f,quad:vec2f,yawCS:vec2f,p:vec3f,eye:vec3f,
  sunDir:vec3f,sunColor:vec3f,sky:vec3f,lit:f32,gold:f32,tint:vec3f,fade:f32,helper:f32,larioMode:f32
)->vec4f{
  if(fade>.98){return vec4f(0.,0.,0.,0.);}
  let delta=eye-p;
  let dist=length(delta);
  // Enforce a hard near-camera impostor safety guard on Porto Lario so magnified
  // octahedral billboards can never appear close-up in front of any camera.
  let nearGuard=select(1.,smoothstep(38.,58.,dist),larioMode>.5);
  if(nearGuard<.02){return vec4f(0.,0.,0.,0.);}
  let toEye=delta/max(.0001,dist);
  let cYaw=yawCS.x;let sYaw=yawCS.y;
  let localEye=octRotateY(toEye,cYaw,-sYaw);
  let d0=normalize(vec3f(localEye.x,max(0.,localEye.y),localEye.z)+vec3f(0.,.00001,0.));
  let dOct=d0/(abs(d0.x)+abs(d0.y)+abs(d0.z));
  let gridP=(.5+.5*vec2f(dOct.x+dOct.z,dOct.x-dOct.z))*7.;
  let a=min(floor(gridP),vec2f(6.));
  let f=clamp(gridP-a,vec2f(0.),vec2f(1.));
  let upper=f.x+f.y>1.;
  let id0=select(a,a+vec2f(1.,1.),upper);
  let id1=a+vec2f(1.,0.);
  let id2=a+vec2f(0.,1.);
  let w0=select(1.-f.x-f.y,f.x+f.y-1.,upper);
  let w1=select(f.x,1.-f.y,upper);
  let w2=select(f.y,1.-f.x,upper);
  let cardXY=(cardUV*2.-1.)*1.04;
  let viewBasis=octBasis(localEye);
  let pt=viewBasis*vec3f(cardXY,0.);
  var colSum=vec3f(0.);
  var normSum=vec3f(0.);
  var cov=0.;
  let isHelper=helper>.5;
  // Keep near/mid 2048px crowns crisp (mip 0 below 625 m) and preserve good
  // texture-cache locality at distance; tighten 3->2->1 view blend radii.
  let mip=select(clamp(log2(max(1.,dist*.0016)),0.,1.35),1.5,isHelper);
  let pad=.5*exp2(mip)/128.;
  let nearSteps=select(select(select(0,1,dist<170.),2,dist<85.),0,isHelper);
  var ids=array<vec2f,3>(id0,id1,id2);
  var ws=array<f32,3>(w0,w1,w2);
  let taps=select(select(select(1,2,dist<285.),3,dist<170.),1,isHelper);
  if(taps==1){
    if(w1>=w0&&w1>=w2){ids[0]=id1;}
    else if(w2>=w0&&w2>=w1){ids[0]=id2;}
    ws[0]=1.;
  }else if(taps==2){
    // Drop the weakest barycentric view beyond 220 m and renormalise the top two.
    if(w0<=w1&&w0<=w2){ids[0]=id1;ws[0]=w1;ids[1]=id2;ws[1]=w2;}
    else if(w1<=w0&&w1<=w2){ids[1]=id2;ws[1]=w2;}
    let sum=max(.001,ws[0]+ws[1]);
    ws[0]/=sum;ws[1]/=sum;
  }
  for(var i=0;i<taps;i++){
    var w=ws[i];
    if(w<.01){continue;}
    let id=ids[i];
    let k=id/7.;
    let h=vec2f(k.x+k.y-1.,k.x-k.y);
    let capDir=normalize(vec3f(h.x,max(0.,1.-abs(h.x)-abs(h.y)),h.y));
    let capFrame=transpose(octBasis(capDir));
    let q=capFrame*pt;
    let v=capFrame*localEye;
    let denom=max(.35,v.z);
    let uv0=octCoord(quad,id,q.xy,pad);
    var c=textureSampleLevel(albedoMap,samp,uv0,mip);
    // A depth step can reveal a leaf behind an empty starting
    // texel. At distance no step is taken, so avoid that surface read.
    if(nearSteps==0&&c.a<.04){continue;}
    var s=textureSampleLevel(surfaceMap,samp,uv0,mip);
    // Distance-adaptive depth parallax along baked depth (s.b) to prevent ghosting.
    var probe=q.xy;
    for(var st=0;st<nearSteps;st++){
      let z=select(0.,1.-2.*s.b,c.a>.06);
      var nextXY=q.xy+v.xy*(.42*(z-q.z)/denom);
      if(st>0){nextXY=mix(probe,nextXY,.65);}
      probe=nextXY;
      let uv1=octCoord(quad,id,nextXY,pad);
      let cc=textureSampleLevel(albedoMap,samp,uv1,mip);
      if(cc.a<=.05){
        if(st==0){w*=.72;}
        break;
      }
      c=cc;s=textureSampleLevel(surfaceMap,samp,uv1,mip);
    }
    if(c.a<.04){continue;}
    let albedo=c.rgb;
    let nLocal=octUnfold(s.rg);
    let nWorld=octRotateY(nLocal,cYaw,sYaw);
    let weight=c.a*w;
    colSum+=albedo*albedo*weight;
    normSum+=nWorld*weight;
    cov+=weight;
  }
  let alpha=cov*(1.-fade)*nearGuard;
  if(alpha<.02){return vec4f(0.,0.,0.,0.);}
  // TreeGen capture encodes sqrt(linearBase); squaring albedo during accumulation
  // already restores true linear reflectance (no second sqrt!).
  // On Porto Lario / Monte di Vezio, desaturate TreeGen's bright spring-green leaf
  // atlas before tinting so crowns read as natural olive & blue-slate forest with
  // lively sunlit olive tops contrasting against shadowed ravines.
  let rawBase=colSum/max(.0001,cov);
  let lum=dot(rawBase,vec3f(.2126,.7152,.0722));
  let cleanBase=mix(rawBase,vec3f(lum),.36*larioMode);
  let base=cleanBase*tint;
  let n=normalize(normSum+vec3f(0.,.001,0.));
  let nl=max(0.,dot(n,sunDir));
  let back=pow(max(dot(sunDir,-toEye),0.),4.);
  let heightAO=.46+.54*smoothstep(.04,.86,cardUV.y);
  // Eliminate the 325 m shadow-cascade step on Monte di Vezio: fade cast
  // cascade darkening smoothly into natural slope-normal shading before the
  // cascade cutoff so the brow behind the roofs and the upper dome read as
  // ONE continuous wooded mountain with zero horizontal tone step.
  let shadowFade=smoothstep(170.,305.,dist);
  let larioLit=mix(mix(.68,1.,lit),1.,shadowFade);
  let sunLit=select(mix(.16,1.,lit),larioLit,larioMode>.5);
  let direct=sunColor*sunLit*(mix(.05,.06,larioMode)+mix(.58,1.18,larioMode)*nl+.14*back*(1.-nl));
  let shadowBounce=mix(vec3f(.022,.028,.032),vec3f(.020,.032,.042),larioMode);
  let amb=(sky*mix(.32,.54,larioMode)+shadowBounce*(.42+.58*n.y))*heightAO;
  var shaded=base*(direct+amb);
  // Subtle cool forest-slate haze on the mid-valley foothill ridge (>820 m) for
  // low lake-level views — strictly less hazy than massif.js's 2.4-6 km backdrop
  // so aerial perspective stays monotonic with zero bright ghosts in the saddle.
  if(larioMode>.5){
    let lowView=1.-smoothstep(120.,240.,eye.y);
    let farRidge=smoothstep(820.,1450.,dist)*lowView;
    let mistAmt=.14*farRidge;
    let lakeMist=vec3f(.042,.068,.098);
    shaded=mix(shaded,lakeMist,mistAmt);
  }
  return vec4f(aerial(shaded,p,eye,sunDir,gold),alpha);
}`,[air,octBasis,octUnfold,octRotateY,octCoord])
