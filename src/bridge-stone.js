import * as T from 'three/webgpu'
import {positionWorld,cameraPosition,uv,output,attribute,varying,texture,normalMap,vec2,vec3,vec4,wgslFn} from 'three/tsl'
import {air} from './light.js'
import {setBounds} from './relief.js'

// Existing valley rock supplies the aggregate and tangent-space relief.
// Use metres for the coursing. Hide mortar narrower than a sample instead
// of allowing distant spandrels to flash as they rotate past the car.
const stone=wgslFn(`
fn archStone(st:vec2f,chip:vec3f,grain:vec3f,ink:vec3f,kind:f32)->vec3f{
  let pixel=length(fwidth(st));
  // Poured concrete takes shallow aggregate and formwork streaks.
  // Keep joints in the stone arches out of the column faces.
  if(kind==6.){
    let wash=smoothstep(.51,.82,chip.g*.78+grain.g*.22);
    return ink*(.82+.217*chip.r+.11*grain.b)*mix(vec3f(1.),vec3f(.85,.867,.825),wash);
  }
  // Painted metal and rubber do not use the cut-stone courses.
  if(kind>=2.){return ink;}
  let q=st+.049*(chip.rg-.52)+.015*(grain.gb-.48);
  let row=floor(q.y/.318);
  let random=fract(13.767*fract(1.3937*row+.192));
  let pitch=.477+.351*random;
  let cuts=vec2f(q.x/pitch+2.37*random,q.y/.318);
  let inside=.5-abs(fract(cuts)-.5);
  let nearest=min(inside.x*pitch,inside.y*.318);
  let blockId=fract(dot(floor(cuts),vec2f(.31917,.17138))+.245*random);
  let close=1.-smoothstep(.046,.219,pixel);
  let weather=mix(.5,blockId,close);
  let depth=(1.-smoothstep(.003,.014+pixel*.5,nearest))*(1.-smoothstep(.011,.081,pixel));
  let chips=(chip*vec3f(.78,.73,.71)+.57)*(grain.r*.42+.81);
  // Rain leaches through the joints and collects in shaded beds.
  let trail=smoothstep(.46,.73,grain.g*.22+chip.r*.58+.26*mix(.5,fract(cuts.x+.33*random),close));
  let stain=mix(vec3f(1.),vec3f(.58,.564,.474),trail);
  let bloom=mix(vec3f(.814,.826,.758),vec3f(1.071,.996,.917),weather);
  let ashlar=ink*chips*(.74+.46*weather)*stain*bloom;
  let courses=mix(ashlar,ink*.285,depth);
  let dressed=ink*mix(vec3f(1.),chips,.858)*mix(vec3f(1.),stain,.49);
  return select(select(ink,dressed,kind==1.),courses,kind==0.);
}`)

export function stonework(maps,l){
  const material=new T.MeshStandardNodeMaterial()
  material.name='Crossings / stone and deck iron'
  const ink=varying(attribute('ink','vec4'))
  const tint=ink.rgb.pow(2.2)
  const kind=ink.w.mul(255).round()
  const broad=uv().mul(.314),fine=uv().mul(1.47)
  material.colorNode=stone(uv(),texture(maps.rock,broad).rgb,texture(maps.rock,fine).rgb,tint,kind)
  const ridge=texture(maps['rock-n'],broad).rg
  const z=ridge.mul(2).sub(1).lengthSq().oneMinus().max(.031).sqrt().mul(.5).add(.5)
  material.normalNode=normalMap(vec3(ridge,z),vec2(kind.lessThan(2).select(.936,kind.equal(6).select(.211,0))))
  material.roughnessNode=kind.equal(2).select(.42,.857)
  material.metalnessNode=kind.equal(2).select(.61,0)
  material.emissiveNode=kind.equal(4).select(tint.mul(.3),vec3(0))
  material.outputNode=vec4(air(output.rgb,positionWorld,cameraPosition,l.dir,l.gold),1)
  return ({data,layer})=>{
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.BufferAttribute(data.p,3))
    geometry.setAttribute('normal',new T.BufferAttribute(data.n,4,true))
    geometry.setAttribute('ink',new T.BufferAttribute(data.ink,4,true))
    geometry.setAttribute('uv',new T.BufferAttribute(data.uv,2))
    geometry.setIndex(new T.BufferAttribute(data.idx,1))
    setBounds(geometry,data.bounds)
    if(data.strips)geometry.userData.strips=data.strips
    if(data.shadowIndices)geometry.userData.shadowIndices=data.shadowIndices
    const mesh=new T.Mesh(geometry,material)
    mesh.name='Crossings / '+layer
    mesh.receiveShadow=mesh.castShadow=true
    mesh.userData.layer=layer
    return mesh
  }
}
