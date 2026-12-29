import * as T from 'three/webgpu'
import {positionWorld,cameraPosition,output,attribute,varying,texture,mix,vec2,vec3,vec4,uv,dFdx,dFdy} from 'three/tsl'
import {air} from '../light.js'
import {pattern as P} from './patterns.js'
import {setBounds} from '../relief.js'

// Signs, street furniture, houses and boats have the same surface
// layout. Passing the *unwrapped* UV gradients avoids blurred mortar
// seams where a repeat would otherwise select a very low mip.
export function district(map,l){
  map.flipY=false
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=2
  const material=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.84})
  const ink=varying(attribute('ink','vec4'))
  const slot=ink.w.mul(255).round()
  const cell=vec2(slot.mod(8),slot.div(8).floor())
  const divisor=vec2(8,4),range=uv().mul(vec2(1,-1))
  const address=cell.add(range.fract().mul(64/66).add(1/66)).div(divisor)
  const local=range.mul(64/66).div(divisor)
  const grain=texture(map,address).grad(dFdx(local),dFdy(local))
  // The vine cell leaves white space between the hanging racemes.
  // The crown cells use the opposite key, with deep gaps between
  // sprays. Keep both in the opaque batch and the same RGB atlas.
  const vine=slot.equal(P.glicine)
  const leaf=slot.equal(P.leaves)
  material.maskNode=vine.select(grain.g.lessThan(.562),leaf.select(grain.r.greaterThan(.046),true))
  material.colorNode=grain.rgb.mul(ink.rgb.pow(2.2))
  // Thin leaves transmit sky light even on the lee of an evergreen.
  // Keep the glancing specular term on the stonework and painted boats.
  const scatter=material.colorNode.mul(vec3(.206,.237,.186))
  const surface=mix(output.rgb,output.rgb.min(material.colorNode.mul(2.45)).add(scatter),leaf.select(1,0))
  material.outputNode=vec4(air(surface,positionWorld,cameraPosition,l.dir,l.gold),output.a)
  return function place({layer,data}){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(data.p,3))
    geo.setAttribute('normal',new T.BufferAttribute(data.n,3))
    geo.setAttribute('ink',new T.BufferAttribute(data.ink,4,true))
    geo.setAttribute('uv',new T.BufferAttribute(data.uv,2))
    geo.setIndex(new T.BufferAttribute(data.idx,1))
    setBounds(geo,data.bounds)
    const mesh=new T.Mesh(geo,material)
    mesh.name='Hill towns / '+layer
    mesh.castShadow=mesh.receiveShadow=true
    mesh.userData.layer=layer
    return mesh
  }
}
