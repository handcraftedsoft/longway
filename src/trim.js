import * as T from 'three/webgpu'
import {wgslFn,normalViewGeometry,positionView} from 'three/tsl'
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
// Solid rubber for the switch collars and ignition fittings.
export function vinyl(light,color,roughness){
  const rubber=new T.MeshStandardNodeMaterial({color,roughness})
  rubber.emissiveNode=light.polish(roughness*6,.004,.068)
  return rubber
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
