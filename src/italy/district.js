import * as T from 'three/webgpu'
import {positionLocal,normalLocal,positionWorld,cameraPosition,output,attribute,varying,texture,mix,normalWorld,normalWorldGeometry,normalMap,vec2,vec3,vec4,uv,dFdx,dFdy} from 'three/tsl'
import {air} from '../light.js'
import {berths,pavement} from './berths.js'
import {windows} from './rooms.js'
import {cutStone} from './cut-stone.js'
import {pattern as P,pocket as Q} from './patterns.js'
import {setBounds} from '../relief.js'

// Signs, street furniture, houses and boats have the same surface
// layout. Passing the *unwrapped* UV gradients avoids blurred mortar
// seams where a repeat would otherwise select a very low mip.
export function district(maps,l,cube){
  const glaze=maps.saloni&&windows(maps.saloni,cube,l)
  const map=maps.borghi
  map.flipY=false
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=2
  const material=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.84})
  material.name='Lario / painted façades'
  const ink=varying(attribute('ink','vec4'))
  const slot=ink.w.mul(255).round()
  const lime=slot.equal(P.lime)
  const rows=maps.compact?Q.rows:4
  const cell=vec2(slot.mod(8),slot.div(8).floor().mod(rows))
  const divisor=vec2(8,rows),range=uv().mul(vec2(1,-1))
  const address=cell.add(range.fract().mul(64/66).add(1/66)).div(divisor)
  const local=range.mul(64/66).div(divisor)
  const grain=texture(map,address).grad(dFdx(local),dFdy(local))
  // The vine cell leaves white space between the hanging racemes.
  // The crown cells use the opposite key, with deep gaps between
  // sprays. Keep both in the opaque batch and the same RGB atlas.
  const vine=slot.equal(P.glicine)
  const volume=slot.greaterThanEqual(Q.twig).and(slot.lessThanEqual(Q.ash))
    .or(slot.equal(Q.cedar)).or(slot.equal(Q.crown))
  const leaf=maps.compact?slot.equal(P.leaves).or(volume):slot.equal(P.leaves)
  material.maskNode=vine.select(grain.g.lessThan(.562),leaf.select(grain.r.greaterThan(.046),true))
  if(maps.compact)material.maskNode=volume.select(grain.g.greaterThan(.034),material.maskNode)
  // Stone frames surround the curved glass. Clip the printed corners
  // to the leadwork instead of covering patches of limewash with them.
  const offset=uv().sub(.5)
  const arch=slot.equal(P.arch),rose=slot.equal(P.rose)
  const circle=vec2(offset.x,arch.select(offset.y.max(0),offset.y))
  material.maskNode=arch.or(rose).select(circle.dot(circle).lessThan(.239),material.maskNode)
  const tint=ink.rgb.pow(2.2)
  material.colorNode=grain.rgb.mul(tint)
  if(maps.compact){
    // A single small plate serves the village and the plough cuts.
    // Cool the ice in diffuse shade and vary the shade of gravel.
    const snow=slot.equal(Q.firn)
    const sky=normalWorldGeometry.y.abs().smoothstep(.31,.924)
    const drift=grain.r.sub(.838).mul(2.31).add(.86).clamp(.22,1.16)
    const ice=tint.mul(drift).mul(vec3(.987,1.052,1.109))
    material.colorNode=snow.select(ice,material.colorNode)
    material.aoNode=snow.select(mix(.437,.162,sky),1)
    material.emissiveNode=snow.select(ice.mul(mix(vec3(.073,.096,.206),vec3(.023,.086,.323),sky)),vec3(0))
  }
  if(maps.intonaco){
    // Full gradients, including under a foreshortened cornice. The
    // physical shelf has a wrapped gutter on all four sides and uses
    // the original face tangent, not the discontinuous atlas UV.
    const base=maps.intonaco,relief=maps['intonaco-n']
    base.colorSpace=T.SRGBColorSpace
    base.flipY=relief.flipY=false
    base.anisotropy=relief.anisotropy=8
    const walk=slot.equal(P.corte).or(slot.equal(P.lido))
    const stone=lime.select(P.plaster,walk.select(slot.equal(P.corte).select(P.setts,P.paving),slot))
    const arch=stone.greaterThanEqual(P.tidal).and(stone.lessThanEqual(P.setts))
    const built=stone.greaterThan(.5).and(stone.lessThan(5.5)).or(arch)
    const id=arch.select(stone.sub(P.tidal-5),stone.sub(1)).clamp(0,7)
    const delta=vec2(4,2),index=vec2(id.mod(4),id.div(4).floor())
    // Wall UVs address the one-off indirect-light plate. Metric
    // plaster uses an orthogonal projection tied to the tile so the
    // grain stays put through every floating-origin rebase.
    const x=positionLocal.x.mul(normalLocal.z).sub(positionLocal.z.mul(normalLocal.x))
    const coat=vec2(x,positionLocal.y.negate()).mul(vec2(.294,.283))
    const grainUV=maps.botteghe?lime.select(coat,range):range
    const at=index.add(grainUV.fract().mul(31/32).add(1/64)).div(delta)
    const scale=grainUV.mul(31/32).div(delta)
    const sample=map=>texture(map,at).grad(dFdx(scale),dFdy(scale)).rgb
    const rgb=sample(base),bump=sample(relief)
    const wet=slot.equal(P.tidal).select(positionWorld.y.add(rgb.r.mul(.32)).smoothstep(4.33,4.735).oneMinus(),0)
    material.colorNode=built.select(rgb.mul(tint).mul(wet.mul(-.522).add(1)),material.colorNode)
    const n=built.select(bump.rg,vec2(.5))
    const z=n.mul(2).sub(1).lengthSq().oneMinus().max(.025).sqrt().mul(.5).add(.5)
    material.normalNode=normalMap(vec3(n,z),vec2(1.08))
    material.roughnessNode=built.select(bump.b.sub(wet.mul(.407)).clamp(.22,.965),.768)
    if(maps.ormeggi){
      // High-frequency contact against steps, planted beds and café
      // furniture. In alpha so both light fields travel in one texture.
      const {from,to,pitch,columns,pad,inshore,outshore,across}=pavement
      const width=berths.w*4,height=berths.h*4
      const distance=uv().mul(pitch)
      const along=distance.x.sub(from).mul(columns/(to-from))
      const part=along.floor().clamp(0,columns-1)
      const x=distance.y.mul(across)
      const acrossWalk=slot.equal(P.lido).select(x.add(outshore),x.negate().add(inshore))
      const within=along.sub(part).mul(height-2*pad).add(pad)
      const at=vec2(part.mul(width/columns).add(acrossWalk),within).div(vec2(width,height))
      const du=distance.y.mul(across/width)
      const dv=along.mul(1-2*pad/height)
      const uvGrad=vec2(du,dv)
      const sky=texture(maps.ormeggi,at).grad(dFdx(uvGrad),dFdy(uvGrad)).a
      const ambient=sky.mul(sky).clamp(.12,1)
      material.aoNode=walk.select(ambient,1)
      // The sheltered joints darken first as water collects at the
      // base of a wall. Keep the top of a polished sett brighter.
      const stain=ambient.oneMinus().mul(bump.b.mul(.54).add(.31))
      const flagstone=positionWorld.x.mul(.37).sin().mul(positionWorld.z.mul(.31).cos()).mul(.075).add(.955)
      const patina=vec3(1).sub(stain.mul(vec3(1,.955,.88))).mul(flagstone)
      material.colorNode=walk.select(material.colorNode.mul(patina),material.colorNode)
      // Wet glossy stone along the tidal quay wall near water level (y < 4.7 m).
      const wetEdge=positionWorld.y.smoothstep(4.85,4.15)
      material.roughnessNode=slot.equal(P.tidal).select(mix(.78,.22,wetEdge),material.roughnessNode)
    }
  }
  if(maps.botteghe){
    const signs=maps.botteghe
    signs.colorSpace=T.SRGBColorSpace
    signs.flipY=false
    signs.anisotropy=8
    const juice=slot.equal(P.spremute)
    const graphic=slot.greaterThanEqual(P.linen).and(slot.lessThan(P.hull)).or(juice)
    // The two pairs of enamel plates share squares, each with eight
    // pixels of bleed on all sides before mip filtering.
    const square=slot.equal(P.piazza)
    const lower=square.or(juice)
    const narrow=lower.or(slot.equal(P.registration)).or(slot.equal(P.number))
    const id=juice.select(P.number-P.linen,square.select(P.registration-P.linen,slot.sub(P.linen).clamp(0,15)))
    const XY=vec2(id.mod(4),id.div(4).floor())
    const size=vec2(31/32,narrow.select(15/32,31/32))
    const offset=vec2(1/64,lower.select(33/64,1/64))
    const st=XY.add(range.fract().mul(size).add(offset)).mul(.25)
    const d=lime.select(uv(),range.mul(size).mul(.25))
    const transfer=texture(signs,lime.select(uv(),st)).grad(dFdx(d),dFdy(d))
    // Slat shadows are too fine to survive the first few mips of the
    // colour image. Filter the louvre pitch separately from wood grain.
    const painted=slot.equal(P.hull),shutter=slot.equal(P.louvre)
    const row=uv().y.mul(32)
    const weight=dFdx(row).abs().add(dFdy(row).abs()).smoothstep(.192,.721).oneMinus()
    const seam=row.fract()
    const blade=seam.smoothstep(.029,.222).mul(.598).add(.456)
      .add(seam.smoothstep(.841,.936).mul(.218))
    const slat=weight.mix(1,blade)
    const enamel=tint.mul(transfer.rgb)
    const grain=shutter.select(enamel.mul(slat).mul(.812),enamel)
    material.colorNode=painted.select(tint,graphic.select(grain,material.colorNode))
    if(maps.ormeggi){
      const light=transfer.a
      // Weathered plaster: stronger rain-runoff stains under sills and
      // subtle damp rising patina along lower street plinths.
      const runoff=light.oneMinus()
      const plinth=positionWorld.y.sub(6.2).smoothstep(1.8,0.).mul(.16)
      const blotch=positionWorld.x.mul(.43).sin().mul(positionWorld.y.mul(.61).cos()).mul(.055).add(1)
      const dirt=vec3(1).sub(runoff.mul(vec3(.44,.52,.60)).add(plinth.mul(vec3(.62,.68,.72)))).mul(blotch)
      material.aoNode=lime.select(light.pow(1.48),material.aoNode)
      material.colorNode=lime.select(material.colorNode.mul(dirt),material.colorNode)
    }
    material.roughnessNode=painted.select(.323,material.roughnessNode)
    // Preserve the weave in the transmitted light under awnings.
    material.emissiveNode=slot.equal(P.linen).select(transfer.rgb.mul(tint).mul(.136),vec3(0))
  }
  if(maps.powder){
    const snow=slot.equal(P.firn),zinc=slot.equal(P.zinc),slate=slot.equal(P.schist)
    const crust=texture(maps.powder,uv()).rgb
    const bank=texture(maps.drift,uv().mul(1.91)).rg
    const rock=texture(maps.shale,uv()).rgb
    const shelf=cutStone(maps,l,slot,tint)
    // Salt and exposed gravel collect in narrow horizontal plough-blade
    // strata along the cut face, with icy crust breakup on the upper bank.
    const cut=texture(maps.shale,uv().mul(vec2(1.625,2.614)).add(bank.mul(.16))).rgb
    const blade=positionWorld.y.mul(11.5).add(bank.x.mul(3.4)).sin().mul(.5).add(.5)
    const verticalCut=normalWorldGeometry.y.abs().smoothstep(.86,.22)
    const roadSpray=tint.r.smoothstep(.86,.42).mul(verticalCut)
    const veins=cut.r.sub(.421).mul(1.88).add(rock.r.sub(.51).mul(1.18)).add(blade.sub(.5).mul(.36).mul(verticalCut))
    const rawSnow=crust.g.mul(.84).add(.42).add(veins.mul(1.62)).clamp(.22,1.24).mul(vec3(1.01,1.065,1.095))
    const colour=mix(rawSnow,rawSnow.mul(vec3(.66,.63,.59)),roadSpray.mul(.72))
    material.colorNode=snow.select(tint.mul(colour),slate.select(shelf.colour,
      zinc.select(tint.mul(crust.r.add(.273)),material.colorNode)))
    const n=bank.add(vec2(0,blade.sub(.5).mul(.14).mul(verticalCut))).clamp(0,1)
    const z=n.mul(2).sub(1).lengthSq().oneMinus().max(.025).sqrt().mul(.5).add(.5)
    const snowN=normalMap(vec3(n,z),vec2(4.25))
    material.normalNode=slate.select(shelf.normal,snow.select(snowN,material.normalNode))
    material.roughnessNode=zinc.select(crust.r.mul(.205).add(.214),
      snow.select(crust.g.mul(.44).add(.38),material.roughnessNode))
    material.metalnessNode=zinc.select(.552,0)
    // Snow at the back of a drift receives the same open blue sky as
    // the underlying slope. On a vertical cut the asphalt and the other
    // side of the drift provide a much larger part of the indirect light.
    const sky=normalWorldGeometry.y.abs().smoothstep(.48,.927).mul(tint.r.smoothstep(.391,.784))
    material.aoNode=snow.select(mix(.76,.07,sky),material.aoNode??1)
    const bounce=tint.mul(colour).mul(mix(vec3(.048,.062,.162),vec3(.016,.088,.395),sky))
    // Weathered zinc has a broad skylight highlight between the folds.
    material.emissiveNode=zinc.select(tint.mul(vec3(.074,.099,.133)).mul(crust.r.add(.27)),
      snow.select(bounce,slate.select(shelf.colour.mul(vec3(.052,.107,.184)),vec3(0))))
    const posters=maps.albergo
    posters.colorSpace=T.SRGBColorSpace
    posters.flipY=false
    posters.anisotropy=8
    const card=slot.sub(P.title).clamp(0,7),paper=vec2(4,2)
    const corner=vec2(card.mod(4),card.div(4).floor())
    const st=corner.add(range.fract().mul(31/32).add(1/64)).div(paper)
    const scale=range.mul(31/32).div(paper)
    const print=texture(posters,st).grad(dFdx(scale),dFdy(scale))
    const letters=slot.equal(P.title)
    material.maskNode=letters.select(print.r.greaterThan(.248),material.maskNode)
    material.colorNode=slot.greaterThanEqual(P.title).and(slot.lessThanEqual(P.spruce)).select(letters.select(tint,print.rgb.mul(tint)),material.colorNode)
  }
  // Thin leaves transmit sky light even on the lee of an evergreen.
  // Keep the glancing specular term on the stonework and painted boats.
  const scatter=material.colorNode.mul(vec3(.206,.237,.186))
  const surface=mix(output.rgb,output.rgb.min(material.colorNode.mul(2.45)).add(scatter),leaf.select(1,0))
  material.outputNode=vec4(air(surface,positionWorld,cameraPosition,l.dir,l.gold),output.a)
  let canopy
  if(maps.fronde){
    const map=maps.fronde
    map.flipY=false
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    canopy=new T.MeshStandardNodeMaterial({map,alphaTest:.377,side:T.DoubleSide,roughness:.912})
    canopy.name='Lario / backlit foliage'
    const volume=slot.greaterThanEqual(8)
    const narrow=slot.greaterThanEqual(2).and(slot.lessThanEqual(4))
    const pigment=texture(map,uv()).bias(volume.select(-.787,-.291))
    const face=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs()
    // A grazing slice tends to integrate all of its leaves into one
    // thin line. Let the perpendicular samples carry the crown here.
    const alpha=face.smoothstep(.047,.319).mul(.863).add(.137)
    // Add per-crown world-space variation so hillside trees break up into
    // distinct olive, cypress, and plane tones rather than a uniform carpet.
    const crownVar=positionWorld.x.mul(.13).sin().mul(positionWorld.z.mul(.11).cos()).mul(.5).add(.5)
    const leafTint=tint.mul(mix(vec3(.78,.86,.74),vec3(1.06,1.02,.84),crownVar))
    canopy.colorNode=vec4(pigment.rgb.mul(leafTint),pigment.a.mul(volume.or(narrow).select(alpha,1)))
    const sunDot=normalWorld.dot(l.dir).max(0)
    const backlight=pigment.rgb.mul(leafTint).mul(vec3(.19,.24,.11)).mul(sunDot.mul(.65).add(.35))
    const twig=output.rgb.min(pigment.rgb.mul(2.35)).add(backlight)
    const grove=output.rgb.min(pigment.rgb.mul(leafTint).mul(2.65))
      .mul(vec3(.52,.66,.54)).add(backlight.mul(.62))
    const bounced=volume.select(grove,twig)
    canopy.outputNode=vec4(air(bounced,positionWorld,cameraPosition,l.dir,l.gold),1)
  }
  return function place({layer,data}){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(data.p,3))
    geo.setAttribute('normal',new T.BufferAttribute(data.n,4,true))
    geo.setAttribute('ink',new T.BufferAttribute(data.ink,4,true))
    geo.setAttribute('uv',new T.BufferAttribute(data.uv,2,data.uv instanceof Uint16Array))
    geo.setIndex(new T.BufferAttribute(data.idx,1))
    setBounds(geo,data.bounds)
    const glass=layer==='glazing'
    const mesh=new T.Mesh(geo,glass?glaze:layer==='canopy'?canopy:material)
    mesh.name='Hill towns / '+layer
    mesh.castShadow=mesh.receiveShadow=!glass
    mesh.userData.layer=layer
    return mesh
  }
}
