import * as T from 'three/webgpu'
import {float,sampler,vec2,vec3,wgslFn,normalGeometry,normalViewGeometry,positionGeometry,positionView,texture,uniform} from 'three/tsl'
import {piece} from './automobile.js'
import {compactGraphics} from './picture.js'

const relief=wgslFn(`
fn impress(n:vec3f,p:vec3f,h:f32)->vec3f{
  let u=dpdx(p);let v=dpdy(p);
  let a=cross(v,n);let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(h)+b*dpdy(h))*sign(det)/max(abs(det),1.e-11);
  return normalize(n-slope*min(.88,.48/max(length(slope),.001)));
}`)
export const emboss=height=>relief(normalViewGeometry,positionView,height)

// Branch-skipped dominant-plane tri-planar lookup with explicit gradients:
// runs 1 texture fetch instead of 3 on ~80% of flat interior surfaces while
// keeping UV projections isotropic and zero-stretch across curves & bolsters.
const triplanarFn=wgslFn(`
fn triplanarGrad(tex:texture_2d<f32>,s:sampler,p:vec3f,n:vec3f,scale:f32)->vec3f{
  let ps=p*scale;
  let a1=abs(n);
  let a2=a1*a1;
  let an=a2*a2;
  let w=an/max(.001,an.x+an.y+an.z);
  let dx=dpdx(ps);
  let dy=dpdy(ps);
  var col=vec3f(0.);
  var ws=0.;
  if(w.x>.02){col+=textureSampleGrad(tex,s,ps.yz,dx.yz,dy.yz).rgb*w.x;ws+=w.x;}
  if(w.y>.02){col+=textureSampleGrad(tex,s,ps.xz,dx.xz,dy.xz).rgb*w.y;ws+=w.y;}
  if(w.z>.02){col+=textureSampleGrad(tex,s,ps.xy,dx.xy,dy.xy).rgb*w.z;ws+=w.z;}
  return col/max(.001,ws);
}`)
export function triplanarSample(tex,p,scale){
  const t=texture(tex)
  return triplanarFn(t,sampler(t),p,normalGeometry,float(scale))
}

export function vinyl(a,light,color,roughness=.54,pitch=5){
  const skin=new T.MeshStandardNodeMaterial({color,roughness,envMapIntensity:.10})
  const p=positionGeometry
  const grain=triplanarSample(a.hide,p,pitch).toVar()
  const fleck=grain.r.add(grain.g).sub(1)
  // Deepen recessed lower dash/footwell areas and keep classic pebbled vinyl
  // deep warm satin-black with crisp tactile micro-grain (zero cool slate-blue sky wash!).
  const ao=p.y.smoothstep(.46,.78).mul(.38).add(.62)
  skin.colorNode=uniform(skin.color).mul(vec3(.84,.82,.77)).mul(fleck.mul(1.12).add(1)).mul(ao)
  skin.normalNode=emboss(fleck.mul(.00068))
  skin.roughnessNode=uniform(roughness).sub(fleck.mul(.28)).clamp(.28,.90)
  skin.emissiveNode=light.polish(roughness*6.8,.0010,.014).mul(vec3(1.06,.98,.88)).add(light.bounce.mul(.0010).mul(ao))
    .mul(fleck.mul(.70).add(1))
  return skin
}
export function bright(light,color=0xb4a997,roughness=.201,base=.19){
  const metal=new T.MeshStandardNodeMaterial({color,metalness:.827,roughness})
  metal.emissiveNode=light.polish(.31+roughness*6,base,.462)
  return metal
}

// Profiles are radius and distance along the shaft in millimetres.
// Positive Z is towards the driver. The part origin is in car metres.
export function turned(group,surface,x,y,z,profile,segments=48){
  const points=profile.map(([r,d])=>new T.Vector2(r*.001,d*.001))
  const geometry=new T.LatheGeometry(points,segments).rotateX(Math.PI*.5)
  return piece(group,geometry,surface,x,y,z)
}
export function die(shape,depth=.002,bevel=.00035){
  return new T.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:14})
}
export function artwork(w,h,draw){
  const canvas=document.createElement('canvas')
  const scale=compactGraphics?.625:1
  canvas.width=w*scale;canvas.height=h*scale
  const ctx=canvas.getContext('2d')
  ctx.scale(scale,scale)
  draw(ctx,w,h)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  return map
}
