import {MeshStandardNodeMaterial,DoubleSide,Vector3} from 'three/webgpu'
import {cameraPosition,diffuseColor,faceDirection,normalWorld,positionGeometry,positionWorld,
  uniform,vec3,wgslFn} from 'three/tsl'
import {emboss} from '../trim.js'

const weave=wgslFn(`
fn pullover(p:vec3f)->f32{
  let st=vec2f(p.x+p.z*.79,p.y-p.z*.43);
  let rib=st.x*1650.+1.24*cos(st.y*2146.);
  let thread=.091*cos(rib)+.042*sin(3.*rib+st.y*2700.);
  return thread*(1.-smoothstep(.00086,.0028,max(length(dpdx(p)),length(dpdy(p)))));
}`)

// Warm dermal subsurface wrap + subtle peach-fuzz rim for procedural child hands
const handSSS=wgslFn(`
fn handSSS(base:vec3f,nW:vec3f,wPos:vec3f,camPos:vec3f,sunDir:vec3f,sunCol:vec3f,sky:vec3f)->vec3f{
  let N=normalize(nW);
  let V=normalize(camPos-wPos);
  let L=normalize(sunDir);
  let nl=dot(N,L);
  let wrap=max(vec3f(0.),vec3f(smoothstep(-.45,.82,nl),smoothstep(-.18,.90,nl),smoothstep(-.06,.95,nl))-vec3f(max(0.,nl)));
  let fuzz=pow(1.-max(0.,dot(N,V)),3.2)*smoothstep(-.2,.6,nl);
  return base*wrap*vec3f(.18,.085,.045)*sunCol*.42+vec3f(.14,.10,.07)*fuzz*sunCol*.24+base*sky*.038*vec3f(1.04,.98,.92);
}`)

export function fabrics(light){
  const skyVec=light.indirect(normalWorld)
  const sky=skyVec.dot(vec3(.25,.65,.1))
  const sunDir=light.dir??uniform(new Vector3(0.45,0.55,-0.70).normalize())
  const sunCol=light.sunColor??uniform(new Vector3(1.5,1.25,0.9))

  const skinMat=new MeshStandardNodeMaterial({vertexColors:true,roughness:.74,envMapIntensity:.12,side:DoubleSide})
  skinMat.emissiveNode=handSSS(diffuseColor.rgb,normalWorld,positionWorld,cameraPosition,sunDir,sunCol,skyVec)

  const clothMat=new MeshStandardNodeMaterial({vertexColors:true,roughness:.86,side:DoubleSide})
  const detail=weave(positionGeometry).toVar()
  clothMat.colorNode=vec3(detail.add(1))
  clothMat.normalNode=emboss(detail.mul(.00062)).mul(faceDirection)
  clothMat.emissiveNode=diffuseColor.rgb.mul(sky).mul(.023).mul(vec3(1.08,.99,.91))

  return {skin:skinMat,cloth:clothMat}
}
