import {harakeke} from './harakeke.js'
import {thicket} from './scrub.js'
import {fir,firMaterial,windfall} from './conifers.js'
import {octahedralImpostor} from './impostor.js'
import * as T from 'three/webgpu'
import {uv,texture,sampler,attribute,varying,positionLocal,positionWorld,cameraPosition,wgslFn,vec4,vec3,vec2,cos,sin,float,uniform,modelWorldMatrix} from 'three/tsl'
import {air} from './light.js'

// A gold leaf in a dry hummock and an olive one in a seep must keep
// their colour as resolved strands give way to the seed-head atlas.
export const fescue=wgslFn(`
fn fescue(b:vec4f,age:f32) -> vec3f {
  let green=smoothstep(.29,.694,b.w+.23*(fract(9.318*b.z)-.55)-.456*(age-.51));
  let straw=mix(vec3f(.177,.109,.047),vec3f(.558,.421,.219),age);
  let damp=mix(vec3f(.058,.056,.011),vec3f(.273,.249,.081),age);
  return mix(straw,damp,green)*(.75+.43*fract(2.381*b.z))*vec3f(.877,.914,1.071);
}`)

const blade=wgslFn(`
fn frond(pos:vec3f,site:vec4f,sprig:vec4f,eye:vec3f,time:f32,phase:vec4f) -> vec3f {
  let towards=normalize(vec2f(eye.z-site.z,site.x-eye.x));
  let c=cos(sprig.z-.5);let s=sin(sprig.z-.5);
  let right=vec2f(towards.x*c+towards.y*s,-towards.x*s+towards.y*c);
  let a=smoothstep(.01,.94,pos.y);
  let sway=(.034*sin(time*2.2+site.x*.52+site.z*.24+phase.z)+.027*cos(site.z*.12+phase.w+time*.81))*a*min(sprig.x,1.3);
  let skew=(fract(sprig.z*35.456)-.5)*.26*(pos.y-.28)*site.w;
  let tangent=right*(pos.x*site.w+skew);
  // Westerlies bend a whole tussock. Share the permanent lean of
  // the crown with its individual stems at the change in detail.
  let tilt=step(15.5,sprig.y)*(.356+.507*(fract(sprig.z*35.456)-.25));
  let xz=tangent+vec2f(sway,0.)+vec2f(1.,.387)*tilt*sprig.x*a;
  return site.xyz+vec3f(xz.x,pos.y*sprig.x*(1.-.271*tilt),xz.y);
}`)
const needles=wgslFn(`
fn bladeLighting(tex:vec4f,st:vec2f,b:vec4f,sun:vec3f,light:vec3f,p:vec3f,eye:vec3f,gold:f32,lit:f32)->vec4f {
  let h=st.y;
  let forest=step(7.95,b.y);
  let alpine=step(15.5,b.y);
  let shrub=step(3.95,b.y)*(1.-forest);
  let seed=b.z;
  let varieties=mix(vec3f(.747,.607,.326),vec3f(.257,.204,.089),seed);
  let rich=smoothstep(.46,.836,1.21*b.w+.43*seed-.12);
  let color=mix(varieties,vec3f(.114,.148,.038)*(.62+.39*seed),max(forest,rich*.739));
  let d=length(eye-p);
  let sunFacing=saturate(sun.x*(st.x-.5)+.6);
  let ao=smoothstep(0.,.73,h);
  let shade=mix(.193,.89,ao);
  let mature=mix(color*.82,vec3f(.658,.543,.232),smoothstep(.297,.882,tex.r)*.442);
  let glints=smoothstep(.361,.758,tex.b);
  let seedhead=mix(mature,vec3f(.759,.68,.37),glints*.37);
  let chaff=mix(fescue(b,tex.r),vec3f(.693,.571,.304),glints*glints*.341);
  let bract=mix(seedhead,chaff,alpine);
  let reed=bract*mix(.56+.171*alpine,1.,ao)*(.243+.06*alpine+2.23*tex.g*tex.g+glints*.207);
  let crown=mix(vec3f(.038,.052,.026),vec3f(.079,.103,.053),seed);
  let leaf=mix(vec3f(.119,.096,.076)*tex.g,crown*tex.g*1.65,smoothstep(.015,.09,tex.r));
  let fir=leaf*(.41+.87*tex.b)*(.71+.45*tex.r);
  let shrubbery=mix(vec3f(.014,.027,.008),vec3f(.059,.069,.022),seed);
  let leafLight=clamp(.089+2.57*tex.g*tex.g+.426*tex.b+.164*tex.r,.13,1.226);
  let tips=smoothstep(.421,.928,tex.b);
  let bush=mix(shrubbery,vec3f(.247,.189,.089),tips*.279)*leafLight;
  let scrub=1.-step(.2,abs(b.y-6.));
  let paired=scrub>.5&&b.w<0.;
  let tint=select(b.w,-1.-b.w,paired);
  let pine=mix(fir,bush,scrub)*(.72+.46*tint)*mix(.48,1.,ao);
  let main=mix(reed,pine,shrub)*(.42+sunFacing*.59)*(vec3f(.211,.252,.306)+.571*light*mix(lit,1.,.107*alpine));
  let trunk=.54*(1.-smoothstep(.134,.227,abs(st.x-.5)));
  let root=select(1.,smoothstep(.013,.235,h)+trunk,shrub>.1);
  let scrubEdge=smoothstep(.06,.297,h+.042*tex.r);
  // Card-only shrubs stay rooted all the way to the lens. For paired
  // roots keep a full silhouette until the forks are well established.
  let mask=mix(1.,scrubEdge*select(1.,smoothstep(27.+14.*seed,91.,d),paired),scrub);
  let terrace=step(31.5,b.y);
  let reach=mix(vec2f(63.,97.),vec2f(216.,356.),terrace);
  let distanceToBank=smoothstep(159.,433.,eye.z-p.z);
  let high=scrub*smoothstep(2.6,4.93,b.x)*distanceToBank;
  let spread=fract(11.31*seed);
  let woodland=mix(vec2f(527.+98.*spread,751.+78.*spread),vec2f(1030.+125.*spread,1390.+130.*spread),high);
  let fade=mix(reach,woodland,shrub);
  let thin=alpine*(1.-smoothstep(8.,28.,d));
  let clump=terrace*smoothstep(46.,127.,d);
  let opacity=tex.a*mix(1.596+clump*.681,1.24,shrub)*mask*min(1.,root)*(1.-smoothstep(fade.x,fade.y,d))*mix(.75-.37*thin+.25*smoothstep(10.,29.,d),1.,shrub);
  let canopy=main*mix(1.,.839+.337*tex.b+.081*seed,scrub)*(.847+.46*smoothstep(.038,.658,st.y));
  let right=normalize(vec2f(eye.z-p.z,p.x-eye.x)+vec2f(.0001));
  let rim=dot(right,sun.xz)*(st.x-.5);
  let facet=smoothstep(.291,.816,st.y+.653*rim+.372*(tex.g-.451)+.34*(tex.b-.576)+.276*(seed-.5));
  let mantle=mix(vec3f(.426,.52,.674),vec3f(1.486,1.487,1.54),facet);
  let side=1.03+.654*(fract(7.346*seed)-.5);
  let cover=scrub*smoothstep(2.6,4.6,b.x)*smoothstep(198.,501.,d);
  let toned=mix(main,canopy*mix(vec3f(1.),mantle*side,cover),shrub);
  // Occluded roots in the lee of the wind, amber backlit tips.
  let sheaf=clamp(.533+.536*smoothstep(.067,.61,h+.193*rim)+.196*(seed-.5),.398,1.164);
  let straw=main*vec3f(1.013,.957,.891)*sheaf;
  return vec4f(aerial(mix(toned,straw,clump),p,eye,sun,gold),opacity);
}`,[air,fescue])
// Precompute species quadrant, yaw trig, tint and fade once per vertex so
// the octahedral impostor fragment pass avoids redundant transcendental work.
const impostorGeom=wgslFn(`
fn impostorGeom(b:vec4f,site:vec4f,winter:f32)->vec4f{
  let seed=b.z;
  let yaw=fract(seed*17.31)*6.2831853;
  let lario=step(39.5,b.y);
  var quad=vec2f(0.,0.);
  if(lario>.5){
    let k=u32(round(b.y))-40u;
    quad=vec2f(f32(k&1u),f32((k>>1u)&1u));
  }else{
    let snowy=winter*smoothstep(98.,145.,site.y);
    let larch=step(b.y,4.5)*step(.35,fract(seed*13.7));
    let mossy=smoothstep(.62,.85,b.w)*step(.45,fract(seed*5.9));
    if(snowy>.38){quad=vec2f(0.,1.);}
    else if(larch>.5){quad=vec2f(1.,0.);}
    else if(mossy>.5){quad=vec2f(1.,1.);}
  }
  return vec4f(quad,cos(yaw),sin(yaw));
}`)
const impostorTone=wgslFn(`
fn impostorTone(b:vec4f,site:vec4f,eye:vec3f)->vec4f{
  let seed=b.z;
  let d=length(eye-site.xyz);
  let spread=fract(11.31*seed);
  let lario=step(39.5,b.y);
  // Porto Lario hillside forest stays crisp all the way across the bay (up to 1650 m).
  let nearF=mix(527.+98.*spread,1180.+180.*spread,lario);
  let farF=mix(751.+78.*spread,1620.+200.*spread,lario);
  let fade=smoothstep(nearF,farF,d);
  let alpineTint=mix(vec3f(.86,.91,.89),vec3f(1.08,1.03,.88),fract(seed*7.13))*(.76+.42*b.w);
  let larioTint=mix(vec3f(.62,.76,.56),vec3f(.96,.98,.72),fract(seed*7.13))*(.72+.44*b.w);
  return vec4f(mix(alpineTint,larioTint,lario),fade);
}`)

export function bladeMat(a,l) {
  const m=new T.MeshBasicNodeMaterial({side:T.DoubleSide,alphaTest:.368,fog:false})
  m.name='Meadow / grass and scrub cards'
  const site=attribute('place','vec4'),sprig=attribute('species','vec4')
  m.positionNode=blade(positionLocal,site,sprig,cameraPosition.sub(modelWorldMatrix.element(3).xyz),l.t,l.reeds)
  const b=varying(sprig),st=uv()
  // Select the atlas cell once per vertex. A rounded interpolant just
  // below an integer would wrap to a different species inside a quad,
  // corrupting both the alpha sample and its mip derivatives.
  const direction=sprig.z.mul(43.225).fract().step(.5)
  const u=st.x.sub(.5).mul(direction.mul(2).sub(1)).add(.5)
  const atlas=vec2(u.mul(.242).add(.004).add(sprig.y.mod(4).mul(.25)),st.y.mul(.48).add(.01).add(float(1).sub(sprig.y.div(4).floor().mod(2)).mul(.5)))
  const sample=texture(a.flora,varying(atlas))
  const lit=l.foliage(positionWorld,vec3(0,1,0))
  const color=needles(sample,st,b,l.dir,l.sunColor,positionWorld,cameraPosition,l.gold,lit)
  m.colorNode=color.rgb
  m.opacityNode=color.a
  return m
}

// Dedicated 64-view depth-correct octahedral tree impostor material.
// Separated from bladeMat so grass/tussocks pay zero impostor VGPR cost,
// and trees pay zero flora/needles shading cost.
export function impostorMat(a,l,albedoKey='impostor-albedo',surfaceKey='impostor-surface',label='Woodland / octahedral impostors') {
  const m=new T.MeshBasicNodeMaterial({side:T.DoubleSide,alphaTest:.34,fog:false})
  m.name=label
  const helper=uniform(0)
  m.userData.helper=helper
  const site=attribute('place','vec4'),sprig=attribute('species','vec4')
  const localEye=cameraPosition.sub(modelWorldMatrix.element(3).xyz)
  m.positionNode=blade(positionLocal,site,sprig,localEye,l.t,l.reeds)
  const metaA=varying(impostorGeom(sprig,site,l.highland))
  const metaB=varying(impostorTone(sprig,site,localEye))
  const lit=l.foliage(positionWorld,vec3(0,1,0))
  const color=octahedralImpostor(
    texture(a[albedoKey]),texture(a[surfaceKey]),sampler(a[albedoKey]),
    uv(),metaA.xy,metaA.zw,positionWorld,cameraPosition,
    l.dir,l.sunColor,l.local(vec3(0,1,0)),lit,l.gold,metaB.xyz,metaB.w,helper
  )
  m.colorNode=color.rgb
  m.opacityNode=color.a
  return m
}
export function instances(parent,geo,mat,count,shadows=true){
  const mesh=new T.InstancedMesh(geo,mat,count)
  mesh.castShadow=shadows;mesh.receiveShadow=shadows
  parent.add(mesh);mesh.userData.shared=true
  return mesh
}
export function nature(a,l){
  const brush=thicket(a,l)
  const registry={scrub:{geometry:brush.geo,proxy:brush.proxy,material:brush.mat,range:'detail',shadow:true}}
  Object.assign(registry,harakeke(l))
  return registry
}

export function* woodland(a,l){
  const canopy=firMaterial(a,l)
  yield ['windfall',{geometry:windfall(),material:canopy,range:'detail',shadow:true}]
  for(let i=0;i<4;i++)yield ['pine'+i,{...fir(i),material:canopy,range:'canopy',shadow:true}]
}
