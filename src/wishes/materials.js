import {MeshStandardNodeMaterial,DoubleSide} from 'three/webgpu'
import {cameraPosition,diffuseColor,faceDirection,normalWorld,positionGeometry,positionWorld,uv,vec3,wgslFn} from 'three/tsl'
import {emboss} from '../trim.js'

// Follow each curl in its rest frame. Let fine strands disappear below
// a pixel without taking the broad highlights on the waves with them.
const strand=wgslFn(`
fn strand(p:vec3f,st:vec2f)->f32{
  let wave=st.x*6.283+st.y*.84+.18*sin(8.9*st.y+41.*p.x);
  let coarse=wave*6.+.36*sin(53.*p.y);
  let fine=wave*22.+sin(wave*3.)+.32*sin(p.y*451.);
  let k=1.-smoothstep(.6,3.5,fwidth(coarse));
  let l=1.-smoothstep(.5,3.25,fwidth(fine));
  return k*(.171*sin(coarse)+.103*sin(coarse*1.93))+
    l*(.185*sin(fine)+.096*sin(2.75*fine)+.092*cos(fine*1.62));
}`)
const weave=wgslFn(`
fn pullover(p:vec3f)->f32{
  let st=vec2f(p.x+p.z*.79,p.y-p.z*.43);
  let rib=st.x*1650.+1.24*cos(st.y*2146.);
  let thread=.091*cos(rib)+.042*sin(3.*rib+st.y*2700.);
  return thread*(1.-smoothstep(.00086,.0028,max(length(dpdx(p)),length(dpdy(p)))));
}`)

export function fabrics(light){
  const sky=light.indirect(normalWorld).dot(vec3(.25,.65,.1))
  function soft(roughness,wrap,grain){
    const m=new MeshStandardNodeMaterial({vertexColors:true,roughness,side:DoubleSide})
    if(grain){
      const detail=grain.toVar()
      m.colorNode=vec3(detail.add(1))
      m.normalNode=emboss(detail.mul(.00062)).mul(faceDirection)
    }
    m.emissiveNode=diffuseColor.rgb.mul(sky).mul(wrap).mul(vec3(1.08,.99,.91))
    return m
  }
  const hair=soft(.67,.041,strand(positionGeometry,uv()))
  const rim=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().oneMinus().pow(3)
  hair.emissiveNode=hair.emissiveNode.add(diffuseColor.rgb.mul(rim).mul(sky).mul(.29))
  return {hair,skin:soft(.69,.046),cloth:soft(.86,.023,weave(positionGeometry)),gloss:soft(.226,.033)}
}
