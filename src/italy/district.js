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
  // Build two materials on desktop harbour: an opaque pass (no discard/maskNode)
  // so Apple Silicon TBDR hardware Hidden Surface Removal rejects occluded walls
  // behind stacked hillside houses before fragment shading, and a cutout pass
  // strictly for trim/shrubs (leaves, vines, arches, rose window).
  function buildMaterial(cutout){
    const material=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.84})
    material.name=cutout?'Lario / cutout trim':'Lario / painted façades'
    const ink=varying(attribute('ink','vec4'))
    const slot=ink.w.mul(255).round()
    const lime=slot.equal(P.lime)
    const rows=maps.compact?Q.rows:4
    const cell=vec2(slot.mod(8),slot.div(8).floor().mod(rows))
    const divisor=vec2(8,rows),range=uv().mul(vec2(1,-1))
    const address=cell.add(range.fract().mul(64/66).add(1/66)).div(divisor)
    const local=range.mul(64/66).div(divisor)
    const grain=texture(map,address).grad(dFdx(local),dFdy(local))
    const vine=slot.equal(P.glicine)
    const volume=slot.greaterThanEqual(Q.twig).and(slot.lessThanEqual(Q.ash))
      .or(slot.equal(Q.cedar)).or(slot.equal(Q.crown))
    const leaf=maps.compact?slot.equal(P.leaves).or(volume):slot.equal(P.leaves)
    if(cutout){
      material.maskNode=vine.select(grain.g.lessThan(.562),leaf.select(grain.r.greaterThan(.046),true))
      if(maps.compact)material.maskNode=volume.select(grain.g.greaterThan(.034),material.maskNode)
      const offset=uv().sub(.5)
      const arch=slot.equal(P.arch),rose=slot.equal(P.rose)
      const circle=vec2(offset.x,arch.select(offset.y.max(0),offset.y))
      material.maskNode=arch.or(rose).select(circle.dot(circle).lessThan(.239),material.maskNode)
    }
    const tint=ink.rgb.pow(2.2)
    const wX=positionWorld.x,wY=positionWorld.y,wZ=positionWorld.z
    material.colorNode=grain.rgb.mul(tint)
    if(maps.compact){
      const snow=slot.equal(Q.firn)
      const sky=normalWorldGeometry.y.abs().smoothstep(.31,.924)
      const drift=grain.r.sub(.838).mul(2.31).add(.86).clamp(.22,1.16)
      const ice=tint.mul(drift).mul(vec3(.99,1.00,1.02))
      material.colorNode=snow.select(ice,material.colorNode)
      material.aoNode=snow.select(mix(.62,.44,sky),1)
      material.emissiveNode=snow.select(ice.mul(mix(vec3(.062,.068,.082),vec3(.072,.084,.106),sky)),vec3(0))
    }
    if(maps.intonaco){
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
      const x=positionLocal.x.mul(normalLocal.z).sub(positionLocal.z.mul(normalLocal.x))
      const coat=vec2(x,positionLocal.y.negate()).mul(vec2(.294,.283))
      const grainUV=maps.botteghe?lime.select(coat,range):range
      const at=index.add(grainUV.fract().mul(31/32).add(1/64)).div(delta)
      const scale=grainUV.mul(31/32).div(delta)
      const sample=map=>texture(map,at).grad(dFdx(scale),dFdy(scale)).rgb
      const rgb=sample(base),bump=sample(relief)
      const wet=slot.equal(P.tidal).select(positionWorld.y.add(rgb.r.mul(.32)).smoothstep(4.33,4.735).oneMinus(),0)
      // Multi-scale non-separable mottled moss, lichen & weathered patina on terracotta roofs,
      // plus subtle patchy stucco wear and damp plinths on plastered side walls.
      const coppi=slot.equal(P.coppi)
      const roofMacro=wX.mul(.23).add(wZ.mul(.19)).sin().add(wX.mul(.11).sub(wZ.mul(.29)).cos().mul(.78))
      const roofMicro=wX.mul(.67).sub(wZ.mul(.51)).cos().add(wX.mul(.93).add(wZ.mul(.41)).sin().mul(.6))
      const mossMask=roofMacro.mul(.28).add(roofMicro.mul(.18)).add(rgb.r.sub(.5).mul(.45)).smoothstep(.12,.68)
      const tilePatch=roofMacro.mul(.075).add(roofMicro.mul(.045)).add(.94).clamp(.78,1.08)
      const plasterWall=slot.equal(P.plaster)
      const stuccoBroad=wX.mul(.17).add(wY.mul(.23)).add(wZ.mul(.13)).sin()
        .add(wZ.mul(.19).sub(wY.mul(.14)).cos().mul(.65)).mul(.075)
      const stuccoFine=wX.mul(.59).sub(wY.mul(.73)).add(wZ.mul(.41)).cos().mul(.055)
      const sideWear=stuccoBroad.add(stuccoFine).add(.955).clamp(.74,1.10)
      const dampWave=wX.mul(.85).add(wZ.mul(.47)).sin().mul(.36).add(wZ.mul(.73).sub(wX.mul(.31)).cos().mul(.30))
      const sidePlinth=wY.sub(6.2).add(dampWave).smoothstep(2.9,0.).mul(.38)
      // Scattered peeling-plaster patches near street/water plinths exposing raw weathered stone
      const peelNoise=wX.mul(.83).add(wY.mul(1.11)).sub(wZ.mul(.47)).sin()
        .add(wZ.mul(1.07).sub(wX.mul(.61)).add(wY.mul(.53)).cos().mul(.72))
      const sidePeel=peelNoise.smoothstep(.88,1.32).mul(wY.sub(6.0).smoothstep(3.8,.2)).mul(.55)
      const rawStone=vec3(.19,.18,.165).mul(rgb.r.mul(.6).add(.65))
      const agedBase=mix(rgb.mul(tint).mul(sideWear),rawStone,sidePeel)
      const agedWall=agedBase.mul(vec3(1).sub(sidePlinth.mul(vec3(.60,.64,.72))))
      const coppiBase=rgb.mul(tint).mul(tilePatch)
      const roofTone=coppi.select(mix(coppiBase,coppiBase.mul(vec3(.78,.82,.68)),mossMask.mul(.48)),plasterWall.select(agedWall,rgb.mul(tint)))
      material.colorNode=built.select(roofTone.mul(wet.mul(-.522).add(1)),material.colorNode)
      const n=built.select(bump.rg,vec2(.5))
      const z=n.mul(2).sub(1).lengthSq().oneMinus().max(.025).sqrt().mul(.5).add(.5)
      material.normalNode=normalMap(vec3(n,z),vec2(1.08))
      material.roughnessNode=built.select(bump.b.sub(wet.mul(.407)).add(plasterWall.select(sidePlinth.mul(.25).add(sidePeel.mul(.18)),0)).clamp(.22,.965),.768)
      if(maps.ormeggi){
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
        // Weathered Lombardy granite flagstones: non-separable rotated multi-scale
        // grain (zero polka-dot grid), stronger kerb/wall grime, worn darker
        // pedestrian wear path, and subtle slab-to-slab variation on P.corte.
        const stain=ambient.oneMinus().mul(bump.b.mul(.72).add(.42))
        const flagWarp=bump.r.sub(.5).mul(2.1).add(bump.b.sub(.5).mul(1.3))
        const flagBroad=wX.mul(.29).add(wZ.mul(.17)).add(flagWarp).sin()
          .add(wX.mul(.13).sub(wZ.mul(.37)).add(flagWarp.mul(.6)).cos().mul(.72)).mul(.055)
        const flagMid=wX.mul(.89).sub(wZ.mul(.61)).add(bump.g.mul(2.6)).sin()
          .add(wX.mul(.47).add(wZ.mul(1.13)).cos().mul(.58)).mul(.045)
        const grimeSpot=wX.mul(.53).add(wZ.mul(.79)).add(bump.b.mul(3.1)).sin()
          .add(wX.mul(1.07).sub(wZ.mul(.41)).cos().mul(.82)).smoothstep(.88,1.58).mul(.13)
        const corteSlab=slot.equal(P.corte).select(bump.r.sub(.5).mul(.16).add(flagMid.mul(1.1)),0)
        const footWear=distance.y.sub(1.9).abs().smoothstep(1.85,.25).mul(.11)
        const flagstone=flagBroad.add(flagMid).add(corteSlab).add(.705).sub(grimeSpot).sub(footWear).clamp(.52,.94)
        const patina=vec3(.94,.915,.88).sub(stain.mul(vec3(1.28,1.20,1.10))).mul(flagstone)
        material.colorNode=walk.select(material.colorNode.mul(patina),material.colorNode)
        const wetEdge=positionWorld.y.smoothstep(4.85,4.15)
        material.roughnessNode=slot.equal(P.tidal).select(mix(.78,.22,wetEdge),walk.select(bump.b.sub(footWear.mul(1.3)).add(grimeSpot.mul(.32)).clamp(.40,.94),material.roughnessNode))
      }
    }
    if(maps.botteghe){
      const signs=maps.botteghe
      signs.colorSpace=T.SRGBColorSpace
      signs.flipY=false
      signs.anisotropy=8
      const juice=slot.equal(P.spremute)
      const graphic=slot.greaterThanEqual(P.linen).and(slot.lessThan(P.hull)).or(juice)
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
        const runoff=light.oneMinus()
        // Uneven capillary damp rising-moisture plinth + peeling plaster patches
        // near ground level + multi-scale faded stucco + dark rain-streak runoff
        // under eaves, cornices, balconies, and sills.
        const dampWave=wX.mul(.83).add(wZ.mul(.41)).sin().mul(.36).add(wZ.mul(.71).sub(wX.mul(.29)).cos().mul(.32))
        const plinth=wY.sub(6.2).add(dampWave).smoothstep(2.9,0.).mul(.44)
        const broadPatch=wX.mul(.16).add(wY.mul(.21)).add(wZ.mul(.11)).sin()
          .add(wZ.mul(.18).sub(wY.mul(.15)).cos().mul(.65)).mul(.085)
        const finePatch=wX.mul(.57).sub(wY.mul(.73)).add(wZ.mul(.37)).sin().mul(.055)
        const blotch=broadPatch.add(finePatch).add(.955).clamp(.72,1.12)
        const rainStreak=runoff.mul(wX.mul(1.7).add(wZ.mul(.53)).sin().mul(.20).add(.98))
        const dirt=vec3(1).sub(rainStreak.mul(vec3(.68,.72,.78)).add(plinth.mul(vec3(.74,.76,.84)))).mul(blotch)
        const limePeel=wX.mul(.89).add(wY.mul(1.14)).sub(wZ.mul(.43)).sin()
          .add(wZ.mul(1.03).sub(wX.mul(.59)).add(wY.mul(.47)).cos().mul(.72)).smoothstep(.90,1.34)
          .mul(wY.sub(6.0).smoothstep(3.4,.15)).mul(.52)
        const agedLime=mix(material.colorNode.mul(dirt),vec3(.175,.168,.155),limePeel)
        material.aoNode=lime.select(light.pow(1.62),material.aoNode)
        material.colorNode=lime.select(agedLime,material.colorNode)
      }
      material.roughnessNode=painted.select(.323,material.roughnessNode)
      material.emissiveNode=slot.equal(P.linen).select(transfer.rgb.mul(tint).mul(.136),vec3(0))
    }
    if(maps.powder){
      const snow=slot.equal(P.firn),zinc=slot.equal(P.zinc),slate=slot.equal(P.schist)
      const crust=texture(maps.powder,uv()).rgb
      const bank=texture(maps.drift,uv().mul(1.91)).rg
      const rock=texture(maps.shale,uv()).rgb
      const shelf=cutStone(maps,l,slot,tint)
      const cut=texture(maps.shale,uv().mul(vec2(1.625,2.614)).add(bank.mul(.16))).rgb
      const blade=positionWorld.y.mul(2.4).add(bank.x.mul(1.2)).sin().mul(.5).add(.5)
      const verticalCut=normalWorldGeometry.y.abs().smoothstep(.86,.22)
      const roadSpray=tint.r.smoothstep(.86,.42).mul(verticalCut)
      const veins=cut.r.sub(.45).mul(.32).add(rock.r.sub(.5).mul(.22)).add(blade.sub(.5).mul(.06).mul(verticalCut))
      const rawSnow=crust.g.mul(.52).add(.66).add(veins.mul(.42)).clamp(.36,1.18).mul(vec3(1.01,1.015,1.025))
      const colour=mix(rawSnow,rawSnow.mul(vec3(.66,.63,.59)),roadSpray.mul(.72))
      material.colorNode=snow.select(tint.mul(colour),slate.select(shelf.colour,
        zinc.select(tint.mul(crust.r.add(.273)),material.colorNode)))
      const n=bank.add(vec2(0,blade.sub(.5).mul(.035).mul(verticalCut))).clamp(0,1)
      const z=n.mul(2).sub(1).lengthSq().oneMinus().max(.025).sqrt().mul(.5).add(.5)
      const snowN=normalMap(vec3(n,z),vec2(1.15))
      material.normalNode=slate.select(shelf.normal,snow.select(snowN,material.normalNode))
      material.roughnessNode=zinc.select(crust.r.mul(.205).add(.214),
        snow.select(crust.g.mul(.44).add(.38),material.roughnessNode))
      material.metalnessNode=zinc.select(.552,0)
      const sky=normalWorldGeometry.y.abs().smoothstep(.48,.927).mul(tint.r.smoothstep(.391,.784))
      material.aoNode=snow.select(mix(.74,.48,sky),material.aoNode??1)
      const bounce=tint.mul(colour).mul(mix(vec3(.062,.068,.084),vec3(.076,.090,.114),sky))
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
      if(cutout)material.maskNode=letters.select(print.r.greaterThan(.248),material.maskNode)
      material.colorNode=slot.greaterThanEqual(P.title).and(slot.lessThanEqual(P.spruce)).select(letters.select(tint,print.rgb.mul(tint)),material.colorNode)
    }
    const scatter=material.colorNode.mul(vec3(.206,.237,.186))
    const surface=cutout?mix(output.rgb,output.rgb.min(material.colorNode.mul(2.45)).add(scatter),leaf.select(1,0)):output.rgb
    material.outputNode=vec4(air(surface,positionWorld,cameraPosition,l.dir,l.gold),output.a)
    return material
  }
  const splitOpaque=!maps.compact&&!maps.powder
  const cutoutMat=buildMaterial(true)
  const opaqueMat=splitOpaque?buildMaterial(false):cutoutMat
  let canopy
  if(maps.fronde){
    const map=maps.fronde
    map.flipY=false
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    canopy=new T.MeshStandardNodeMaterial({map,alphaTest:.377,side:T.DoubleSide,roughness:.912})
    canopy.name='Lario / backlit foliage'
    const ink=varying(attribute('ink','vec4'))
    const slot=ink.w.mul(255).round()
    const tint=ink.rgb.pow(2.2)
    const volume=slot.greaterThanEqual(8)
    const narrow=slot.greaterThanEqual(2).and(slot.lessThanEqual(4))
    const pigment=texture(map,uv()).bias(volume.select(-.28,-.291))
    const face=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs()
    // A grazing slice tends to integrate all of its leaves into one
    // thin line. Let the perpendicular samples carry the crown here.
    const faceFade=volume.select(face.smoothstep(.16,.52),face.smoothstep(.047,.319))
    const alpha=faceFade.mul(.863).add(.137)
    // Muted cool olive, cypress, and slate-green variation on near-brow 3D trees
    // calibrated to match the luminance of the cooled Monte di Vezio impostor forest
    // (avoiding dark ink-blot patches above the upper village roofs).
    const crownVar=positionWorld.x.mul(.13).add(positionWorld.z.mul(.09)).sin()
      .add(positionWorld.z.mul(.11).sub(positionWorld.x.mul(.07)).cos().mul(.6)).mul(.28).add(.5).clamp(0,1)
    const leafTint=tint.mul(mix(vec3(.78,.86,.82),vec3(.94,.95,.84),crownVar))
    canopy.colorNode=vec4(pigment.rgb.mul(leafTint),pigment.a.mul(volume.or(narrow).select(alpha,1)))
    const sunDot=normalWorld.dot(l.dir).max(0)
    const wrapSun=normalWorld.dot(l.dir).mul(.5).add(.5)
    const backlight=pigment.rgb.mul(leafTint).mul(vec3(.10,.13,.08)).mul(sunDot.mul(.65).add(.35))
    const canopyBounce=pigment.rgb.mul(leafTint).mul(vec3(.13,.17,.14)).mul(wrapSun.mul(.65).add(.35))
    const twig=output.rgb.min(pigment.rgb.mul(1.45)).add(backlight)
    const grove=output.rgb.min(pigment.rgb.mul(leafTint).mul(2.15))
      .mul(vec3(.88,.94,.90)).add(canopyBounce)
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
    const cutout=layer==='trim'||layer==='shrubs'
    const mat=glass?glaze:layer==='canopy'?canopy:cutout?cutoutMat:opaqueMat
    const mesh=new T.Mesh(geo,mat)
    mesh.name='Hill towns / '+layer
    mesh.castShadow=mesh.receiveShadow=!glass
    mesh.userData.layer=layer
    return mesh
  }
}
