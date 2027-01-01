import {BufferAttribute,MeshPhysicalNodeMaterial,MeshStandardNodeMaterial} from 'three/webgpu'
import {BrushedTrim,ProbeLacquer,ProbeMetal} from './probe-metal.js'
import {normalMap,texture,uv,vec2,vec3,positionGeometry,mix} from 'three/tsl'

// Only the open car's fixed upholstery and fittings. No passenger,
// exterior finish or instrument print is included in the light atlas.
const hides=new Set(['shell_hide','cards','insert','pockets'])
const pile=new Set(['coir','carpet','lining','panel_leather'])
const bright=new Set(['spokes','fascia','radio'])

function finishFor(key){
  if(key==='shell_leather')return 'seat'
  if(hides.has(key))return 'hide'
  if(pile.has(key))return 'cloth'
  if(bright.has(key))return 'satin'
  if(key==='rim'||key==='knob'||key==='horn')return key
  if(key==='gaiter'||key==='heel')return 'rubber'
  return 'vinyl'
}

function material(finish,a,light,sky,lining){
  const seat=finish==='seat',hide=finish==='hide'||seat,cloth=finish==='cloth',metal=finish==='satin'
  const rim=finish==='rim',knob=finish==='knob'
  const horn=finish==='horn'
  const m=metal?new BrushedTrim():rim?new ProbeLacquer():
    hide||cloth?new MeshPhysicalNodeMaterial():
    finish==='rubber'?new MeshStandardNodeMaterial():new ProbeMetal()
  m.userData.cabinUV=true
  m.name='Targa '+finish
  m.map=a.cabinDye
  const dye=texture(a.cabinDye,uv()).rgb
  const grain=texture(a.cabinNap,uv())
  const transfer=texture(a.trimTransfer,uv(1))
  // The 1024px close cut is unique to each bolster. Its normal
  // components are stored in UV0 tangent space even on rotated cuts.
  const press=seat?texture(a.seatGrain,uv(2)):null
  const tangent=seat?mix(grain.rg,press.rg,.86):grain.rg
  const xy=tangent.mul(2).sub(1)
  const z=xy.dot(xy).oneMinus().max(.0001).sqrt()
  const detail=vec3(tangent,z.mul(.5).add(.5))
  m.colorNode=hide?dye.mul(vec3(.63,.604,.466)):dye
  if(seat)m.colorNode=m.colorNode.mul(press.b.sub(.48).mul(1.59).add(.98).clamp(.18,1.8))
  m.normalNode=normalMap(detail,vec2(metal?.34:cloth?1.19:seat?.88:hide?1.09:.93))
  m.roughnessNode=(seat?mix(grain.b,press.a,.81):grain.b).clamp(.14,.98)

  // Cycles R and G hold 47 cm sky visibility and 18 mm contact/cavity.
  // BA are square-root encoded red/blue diffuse returns under a white
  // sky. Re-light with the live SH zenith, including in tunnels. These
  // nodes feed only Three's indirect lighting, never dye or the sun.
  // The live irradiance already accounts for the sky aperture. Keep
  // the long-range visibility soft on the hides, but retain the short
  // contact ramp down to the bottom of each fluted seam.
  const visibility=hide?transfer.r.sqrt():transfer.r
  const ao=visibility.mul(.85).add(.15)
  const contact=transfer.g.mul(.88).add(.12)
  const red=transfer.b.mul(transfer.b),blue=transfer.a.mul(transfer.a)
  const returnLight=vec3(red,blue.add(red.sub(blue).mul(.21)),blue)
  m.aoNode=ao.mul(contact)
  const ambient=sky.dot(vec3(.24,.67,.09))
  const dome=mix(sky,vec3(ambient),.47)
  m.lightMapNode=dome.mul(returnLight).mul(light.open.mul(1.78).add(.78))

  if(hide||cloth){
    m.sheen=cloth?.245:.072
    m.sheenColor.setHex(cloth?0xd9a775:0xd59065)
    m.sheenRoughness=cloth?.88:.61
    m.specularIntensity=cloth?.21:.71
    if(hide){
      m.sheenNode=dye.mul(.24)
      m.roughnessNode=m.roughnessNode.sub(seat?.086:.048).max(.29)
    }
  }else if(metal){
    m.metalness=.82
    m.anisotropy=.55
    m.roughnessNode=m.roughnessNode.sub(.04).max(.153)
    const diffuseReturn=vec3(1,.898,.791).mul(ambient).mul(.133)
    m.emissiveNode=light.polish(3.7,.275,.38).add(diffuseReturn)
      .mul(contact.mul(.39).add(.61)).mul(dye)
  }else if(rim){
    m.colorNode=dye.mul(vec3(.98,.926,.727))
    m.clearcoat=.91
    m.clearcoatRoughnessNode=grain.b.mul(.48).add(.014)
    m.clearcoatNormalNode=normalMap(detail,vec2(.28))
    m.emissiveNode=light.polish(.96,.084,.55).mul(contact)
  }else if(horn){
    // Taper the longitudinal relief to zero where the lathe converges
    // on its axis, so the plain cap has no radial mark at its pole.
    const outer=positionGeometry.xy.length().smoothstep(.012,.024)
    m.colorNode=mix(vec3(.012,.0115,.0108),dye,outer)
    m.normalNode=normalMap(detail,vec2(outer.mul(.46)))
    m.roughnessNode=mix(.57,grain.b,outer)
    m.aoNode=mix(.69,m.aoNode,outer)
    m.lightMapNode=m.lightMapNode.mul(outer)
    m.emissiveNode=light.polish(5.95,.0028,.081).add(vec3(1,.949,.911).mul(ambient).mul(.0044))
  }else if(knob){
    m.emissiveNode=light.polish(1.92,.033,.16)
  }else if(finish==='vinyl'){
    m.colorNode=dye.mul(vec3(1.18,1.07,.994))
    // A broad return on the matte dash, with no hard reflected
    // aperture along the dashboard's tightly rolled front edge.
    m.normalNode=normalMap(detail,vec2(.68))
    m.roughnessNode=m.roughnessNode.max(.57)
    m.emissiveNode=light.polish(5.58,.006,.036).mul(ao)
      .add(vec3(1,.951,.878).mul(ambient).mul(.0051).mul(contact))
  }
  // The aperture probe excludes most of the tunnel walls when the roof
  // is up. Return the broad scattered reflection from the lit lining,
  // with the live tunnel blend and colour also used by the overheads.
  // Keep the valleys darker than the exposed trim. Outdoors this is zero.
  if(finish==='vinyl'||horn||rim||metal){
    const reflected=mix(lining,vec3(lining.dot(vec3(.25,.68,.07))),.54)
    const returnGain=metal?.014:rim?.0045:horn?.0038:.0054
    m.emissiveNode=m.emissiveNode.add(reflected.mul(returnGain).mul(contact.mul(.59).add(.41)))
  }
  return m
}

export function targaBake(a,light,sky,lining=vec3(0)){
  if(!a.trimUV1||!a.trimTransfer)return null
  const cache=new Map()
  return (mesh,key)=>{
    const data=a.trimUV1.get(key)
    const g=mesh.geometry
    if(data?.length!==2*g.attributes.position.count)throw Error('Invalid cabin light UVs for '+key)
    g.setAttribute('uv1',new BufferAttribute(data,2,true))
    const finish=finishFor(key)
    if(finish==='seat'){
      const st=a.trimUV1.get('seat_grain')
      if(st?.length!==data.length||!a.seatGrain)throw Error('Invalid Targa seat relief')
      g.setAttribute('uv2',new BufferAttribute(st,2,true))
    }
    if(!cache.has(finish))cache.set(finish,material(finish,a,light,sky,lining))
    mesh.material=cache.get(finish)
  }
}
