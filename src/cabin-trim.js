import * as T from 'three/webgpu'
import {texture,normalMap,uv,vec2,vec3,float} from 'three/tsl'
import {placeCut} from './cabin-maps.js'

// A material name survives consolidation of the fixed fittings. Moving
// parts (rim, selector, horn) keep their original pivots and local UVs.
export function trimPanel(part,light,color,roughness,metalness=0){
  const material=new T.MeshStandardNodeMaterial({color,roughness,metalness})
  material.name='cabin/'+part
  if(light)material.emissiveNode=light.polish(roughness*6,.003,.039)
  return material
}

// Dye is sRGB. The second plate is linear tangent XY, roughness and
// baked visibility. Reconstruct Z after filtering, even on the phone.
export function dressPanel(m,a,shade=float(1)){
  const dye=texture(a.cabinDye,uv()).rgb
  const surface=texture(a.cabinNap,uv())
  const xy=surface.rg.mul(2).sub(1)
  const z=xy.dot(xy).oneMinus().max(.0001).sqrt()
  const visibility=surface.a.mul(.64).add(.36)
  m.map=a.cabinDye
  m.colorNode=dye.mul(shade).mul(visibility)
  m.normalNode=normalMap(vec3(surface.rg,z.mul(.5).add(.5)),vec2(.86))
  m.roughnessNode=surface.b.clamp(.13,.98)
  m.aoNode=m.aoNode?m.aoNode.mul(surface.a):surface.a
  m.userData.cabinUV=true
  return m
}

export function fitPanels(body,a,bake=null){
  if(!a.cabinUV)return
  body.traverse(o=>{
    if(!o.isMesh)return
    const shell=o.geometry.userData.cabinUV
    if(shell){
      bake?.(o,shell)
      return
    }
    if(!o.material.name.startsWith('cabin/'))return
    const key=o.material.name.slice(6)
    if(!placeCut(o,a.cabinUV,key))throw Error('Missing trim cut '+key)
    if(bake)bake(o,key)
    else dressPanel(o.material,a)
  })
}
