import * as T from 'three/webgpu'
import {cubeTexture,reflectVector,positionLocal,normalLocal,positionWorld,cameraPosition,normalView,screenCoordinate,output,attribute,varying,texture,sampler,mix,normalWorldGeometry,normalMap,vec2,vec3,vec4,float,uv,dFdx,dFdy,wgslFn,Fn,If} from 'three/tsl'
import {shoreAir} from '../light.js'
import {lightCanopy} from './lamina.js'
import {berths,pavement} from './berths.js'
import {windows} from './rooms.js'
import {cutStone} from './cut-stone.js'
import {pattern as P,pocket as Q} from './patterns.js'
import {setBounds} from '../relief.js'
import {ProbeMetal} from '../probe-metal.js'

// Keep explicit derivatives in uniform control flow. The paving
// visibility strip, wall paint and sign art each cover only a subset
// of the materials in a shared district draw. Even anisotropic taps
// can be skipped when a triangle uses another finish.
const finishSample=wgslFn(`
fn finishSample(used:bool,at:vec2f,local:vec2f,mapTex:texture_2d<f32>,sm:sampler)->vec4f{
  let dx=dpdx(local);
  let dy=dpdy(local);
  if(!used){return vec4f(1.);}
  return textureSampleGrad(mapTex,sm,at,dx,dy);
}`)

// Signs, street furniture, houses and boats have the same surface
// layout. Passing the *unwrapped* UV gradients avoids blurred mortar
// seams where a repeat would otherwise select a very low mip.
export function district(maps,l,cube){
  const glaze=maps.saloni&&windows(maps.saloni,cube,l)
  // Rebase weathering and wind in a continuous harbour coordinate system.
  // The renderer moves its origin by a whole tile as the car travels.
  const garden=l.ridgePoint?l.ridgePoint(positionWorld).add(vec3(0,0,5400)):positionWorld
  const map=maps.borghi
  map.flipY=false
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=2
  // Build two materials on desktop harbour: an opaque pass (no discard/maskNode)
  // so Apple Silicon TBDR hardware Hidden Surface Removal rejects occluded walls
  // behind stacked hillside houses before fragment shading, and a cutout pass
  // strictly for trim/shrubs (leaves, vines, arches, rose window).
  function buildMaterial(cutout,metalwork=false){
    // Alpine detail is the only district layer with a directional
    // metal return. Keep the SH integral for diffuse light and avoid
    // reflecting the snow a second time as an ambient white sheet.
    const Surface=metalwork?ProbeMetal:T.MeshStandardNodeMaterial
    const finishes=[]
    const read=(...args)=>{
      const value=finishSample(...args).toVar()
      finishes.push(value)
      return value
    }
    const material=new Surface({side:T.DoubleSide,roughness:.84})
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
    const wX=garden.x,wY=garden.y,wZ=garden.z
    const hotelPane=slot.equal(P.hotel)
    const hotelRecess=uv().y.smoothstep(.58,.98).mul(.52)
      .max(uv().x.sub(.5).abs().smoothstep(.34,.49).mul(.36)).oneMinus()
    material.colorNode=hotelPane.select(grain.rgb.mul(tint).mul(hotelRecess),grain.rgb.mul(tint))
    // Shared subtle facade weathering waves (computed once for both P.plaster & P.lime,
    // saving 8 trig ops per Harbour fragment).
    const dampWave=wX.mul(.85).add(wZ.mul(.47)).sin().mul(.14).add(wZ.mul(.73).sub(wX.mul(.31)).cos().mul(.11))
    const broadWave=wX.mul(.17).add(wY.mul(.19)).add(wZ.mul(.13)).sin()
    const rainWave=wX.mul(1.85).add(wZ.mul(1.42)).sin().mul(.5).add(.5)
      .mul(wY.mul(.42).add(wX.mul(.23)).cos().mul(.5).add(.5))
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
      // Randomize only the repeat of the mineral finish. Use the padded
      // lightmap address so a split panel gets one phase on both triangles.
      const shelf=uv().y.greaterThanEqual(.75).select(32,uv().y.greaterThanEqual(.5).select(16,8))
      const plot=uv().mul(shelf).floor()
      const phase=plot.x.mul(.38197).add(plot.y.mul(.17423)).fract()
      const coat=vec2(x,positionLocal.y.negate()).mul(vec2(.294,.283))
        .mul(phase.mul(.16).add(.92)).add(plot.mul(vec2(.337,.783)))
      const grainUV=maps.botteghe?lime.select(coat,range):range
      const at=index.add(grainUV.fract().mul(31/32).add(1/64)).div(delta)
      const scale=grainUV.mul(31/32).div(delta)
      const rgb=read(built,at,scale,texture(base),sampler(base)).rgb
      const bump=read(built,at,scale,texture(relief),sampler(relief)).rgb
      const wet=slot.equal(P.tidal).select(positionWorld.y.add(rgb.r.mul(.32)).smoothstep(4.33,4.735).oneMinus(),0)
      // Continuous multi-frequency weathered Lombardy coppi terracotta variation
      // (eliminating discontinuous 9.2 m grid seams through individual roofs) plus
      // per-house uv().y ground-contact plinth AO for EVERY uphill terrace house!
      const coppi=slot.equal(P.coppi)
      const roofMacro=wX.mul(.19).add(wZ.mul(.16)).sin().add(wX.mul(.11).sub(wZ.mul(.24)).cos().mul(.78))
      const roofMid=wX.mul(.47).sub(wZ.mul(.38)).cos().add(wX.mul(.31).add(wZ.mul(.53)).sin().mul(.68))
      const roofMicro=wX.mul(1.18).sub(wZ.mul(.92)).cos().add(wX.mul(1.62).add(wZ.mul(1.24)).sin().mul(.55))
      const courseTile=wX.mul(2.15).add(wZ.mul(1.78)).sin().mul(.095).add(rgb.r.sub(.5).mul(.36))
      // The photograph already lays the barrel courses along roof
      // space. Emphasise the tight valleys in that filtered texture,
      // so the grooves follow the hips and upper courses of each roof.
      const coppiRidge=rgb.g.smoothstep(.082,.282).mul(.947).add(.258)
      const mossMask=roofMacro.mul(.28).add(roofMid.mul(.26)).add(roofMicro.mul(.20)).add(rgb.r.sub(.5).mul(.54)).smoothstep(-.02,.52)
      const roofHue=mix(vec3(.59,.52,.20),vec3(.98,.94,.34),roofMacro.mul(.24).add(roofMid.mul(.18)).add(.50).clamp(0,1))
      const tilePatch=roofMacro.mul(.13).add(roofMid.mul(.11)).add(roofMicro.mul(.07)).add(courseTile).add(.88).clamp(.48,1.22).mul(coppiRidge)
      const plasterWall=slot.equal(P.plaster)
      // Weathered Lombardy intonaco variation, subtle lime-mortar courses, rain-drip
      // patina, and capillary ground-contact plinth on BOTH waterfront & hillside walls.
      const stuccoBroad=broadWave.mul(.065).add(wY.mul(3.2).sin().mul(.028))
      const stuccoGrain=rgb.r.sub(.5).mul(.22).add(bump.r.sub(.5).mul(.12))
      const sideWear=stuccoBroad.add(stuccoGrain).add(.98).clamp(.80,1.10)
      const quayPlinth=wY.sub(6.2).add(dampWave).smoothstep(1.35,0.).mul(.22)
      const hillPlinth=uv().y.abs().add(dampWave.mul(.18)).smoothstep(.62,0.).mul(.28)
      const sidePlinth=quayPlinth.max(hillPlinth)
      const rainStreak=rainWave.mul(.140)
      const agedWall=rgb.mul(tint).mul(sideWear).mul(vec3(1).sub(sidePlinth.mul(vec3(.50,.54,.60))).sub(rainStreak))
      const wallStone=slot.equal(P.wall)
      const mossTone=broadWave.mul(.35).add(rainWave.mul(.45)).add(.20).clamp(0,1).mul(rgb.g.smoothstep(.20,.60))
      const agedStone=rgb.mul(tint).mul(1.52).mul(mix(vec3(1.04,.99,.91),vec3(.64,.74,.52),mossTone.mul(.48)))
      const coppiBase=rgb.mul(tint).mul(roofHue).mul(tilePatch)
      // Away from the waterline the deeply recessed joints on the
      // retaining walls collect damp humus. Retain the exposed mineral
      // on the upper faces and the existing wet finish on the boatslips.
      const pores=rgb.g.smoothstep(.103,.366)
      const tide=mix(vec3(.422,.581,.665),vec3(.928,1.04,1.10),pores)
      const stoneTint=slot.equal(P.tidal).select(mix(tide,vec3(1),wet),vec3(1))
      const roofTone=coppi.select(mix(coppiBase,coppiBase.mul(vec3(.44,.48,.38)),mossMask.mul(.68)),plasterWall.select(agedWall,wallStone.select(agedStone,rgb.mul(tint).mul(stoneTint))))
      material.colorNode=built.select(roofTone.mul(wet.mul(-.522).add(1)),material.colorNode)
      const n=built.select(bump.rg,vec2(.5))
      const hasOrmeggi=maps.ormeggi&&(!cutout||maps.compact||maps.powder)
      if(!hasOrmeggi){
        const z=n.mul(2).sub(1).lengthSq().oneMinus().max(.025).sqrt().mul(.5).add(.5)
        const nExpr=normalMap(vec3(n,z),vec2(coppi.select(2.25,wallStone.select(1.60,1.08))))
        material.normalNode=l.fastShadow?Fn(()=>{
          const out=normalView.toVar()
          If(l.fastShadow.lessThan(.5),()=>{out.assign(nExpr)})
          return out
        })():nExpr
      }
      material.roughnessNode=built.select(bump.b.sub(wet.mul(.407)).add(plasterWall.select(sidePlinth.mul(.20),0)).add(coppi.select(mossMask.mul(.10),0)).clamp(.22,.965),.768)
      if(hasOrmeggi){
        const {from,to,pitch,columns,pad,inshore,outshore,across}=pavement
        const width=berths.w*4,height=berths.h*4
        const distance=uv().mul(pitch)
        // Clamp ormeggi UV & fade AO cleanly to 1.0 outside [from, to] so northern
        // bastion/approach sidewalks (u > 780) never wrap into stale tree-pit cutouts.
        const inSpan=distance.x.smoothstep(from,from+4).mul(distance.x.smoothstep(to,to-4))
        const along=distance.x.clamp(from,to).sub(from).mul(columns/(to-from))
        const part=along.floor().clamp(0,columns-1)
        const x=distance.y.mul(across)
        const acrossWalk=slot.equal(P.lido).select(x.add(outshore),x.negate().add(inshore))
        const within=along.sub(part).clamp(0,1).mul(height-2*pad).add(pad)
        const at=vec2(part.mul(width/columns).add(acrossWalk),within).div(vec2(width,height))
        const du=distance.y.mul(across/width)
        const dv=along.mul(1-2*pad/height)
        const uvGrad=vec2(du,dv)
        const rawSky=read(walk,at,uvGrad,texture(maps.ormeggi),sampler(maps.ormeggi)).a
        const sky=mix(float(1),rawSky,inSpan)
        const ambient=sky.pow(1.25).clamp(.42,1)
        material.aoNode=walk.select(ambient,1)
        // Weathered Lombardy waterfront paving (P.lido alternating sawn-granite
        // trottatoi runner slabs & porphyry fan-cobble bays, P.corte stone slabs):
        // distinct stone slab joints, bold per-slab tonal variation, kerb/coping
        // grime gutters, and irregular damp rainwater/leaf-tannin stain blotches.
        const isLido=slot.equal(P.lido)
        const stain=ambient.oneMinus().mul(bump.b.mul(.38).add(.22))
        // Sawn Lombardy granite runner strips (narrower kerb, central & outer runners
        // so textured dark porphyry fan-cobbles carry most of the promenade width).
        const kerbBand=distance.y.smoothstep(.58,.48)
        const walkBand=distance.y.sub(2.95).abs().smoothstep(.54,.44)
        const edgeBand=distance.y.smoothstep(5.72,5.88)
        const ribMod=distance.x.div(3.6).fract().sub(.5).abs()
        const ribBand=ribMod.smoothstep(.075,.050)
        const graniteBand=isLido.select(kerbBand.max(walkBand).max(edgeBand).max(ribBand),0)
        // Crisp recessed granite slab mortar joints (1.2 m along runners, plus
        // transverse borders along the edges of every granite strip).
        const slabX=distance.x.div(1.2).floor()
        const slabY=distance.y.div(1.6).floor()
        const slabRand=slabX.mul(17.31).add(slabY.mul(43.17)).sin().mul(43758.5453).fract()
        const bayRand=distance.x.div(3.6).floor().mul(29.73).sin().mul(43758.5453).fract()
        const jointLong=distance.x.div(1.2).fract().sub(.5).abs().smoothstep(.445,.490).mul(graniteBand)
        const borderSeams=distance.y.sub(.53).abs().smoothstep(.055,.012)
          .max(distance.y.sub(2.45).abs().smoothstep(.055,.012))
          .max(distance.y.sub(3.45).abs().smoothstep(.055,.012))
          .max(distance.y.sub(5.80).abs().smoothstep(.055,.012))
          .max(ribMod.sub(.062).abs().smoothstep(.018,.004))
        const joints=isLido.select(jointLong.max(borderSeams).mul(.20),distance.x.div(2.2).fract().sub(.5).abs().smoothstep(.455,.494).mul(.16))
        // Irregular organic damp rainwater/oil/tannin stain pools & kerb grime
        const flagWarp=bump.r.sub(.5).mul(2.8).add(bump.b.sub(.5).mul(1.8))
        const flagBroad=wX.mul(.27).add(wZ.mul(.19)).add(flagWarp).sin()
          .add(wX.mul(.14).sub(wZ.mul(.35)).add(flagWarp.mul(.65)).cos().mul(.78)).mul(.15)
        const grimeSpot=wX.mul(.48).add(wZ.mul(.71)).add(bump.b.mul(3.4)).sin()
          .add(wX.mul(1.06).sub(wZ.mul(.39)).cos().mul(.88)).smoothstep(.30,1.18).mul(.28)
        const kerbGrime=distance.y.smoothstep(1.35,0.).mul(.22).add(distance.y.smoothstep(5.5,7.4).mul(.20))
        const footWear=distance.y.sub(2.95).abs().smoothstep(1.6,.20).mul(.14)
        const toneVar=graniteBand.mix(bayRand.sub(.5).mul(.24),slabRand.sub(.5).mul(.28))
        const flagstone=flagBroad.add(toneVar).add(.33)
          .sub(grimeSpot).sub(footWear).sub(kerbGrime).sub(joints).clamp(.18,.44)
        const mineralTint=mix(vec3(1.,.85,.683),vec3(.625,.564,.518),
          flagBroad.mul(2.8).add(graniteBand.mix(bayRand,slabRand).mul(.62)).add(.18).clamp(0,1))
        const patina=mineralTint.sub(stain.mul(vec3(.50,.46,.42))).max(vec3(.22)).mul(flagstone)
        // Rich dark weathered Lombardy porphyry setts & warm-grey sawn granite runners
        // (matching Denis target quay-street-chase RGB ~115,103,94 instead of bleached cream).
        const graniteGrain=vec3(.22,.20,.185).mul(bump.r.mul(.26).add(.85)).mul(tint)
        const walkBase=mix(material.colorNode.mul(walk.select(vec3(.88,.84,.80),vec3(1))),graniteGrain,graniteBand.mul(.54))
        material.colorNode=walkBase.mul(walk.select(patina,vec3(1)))
        const walkN=walk.select(mix(n,vec2(.5),graniteBand.mul(.48)),n)
        const walkZ=walkN.mul(2).sub(1).lengthSq().oneMinus().max(.025).sqrt().mul(.5).add(.5)
        // Single normalMap evaluation preserving P.coppi roof & P.wall stone relief + P.lido porphyry setts!
        const normScale=coppi.select(2.25,wallStone.select(1.60,isLido.select(mix(1.88,.85,graniteBand),1.08)))
        const nExpr=normalMap(vec3(walkN,walkZ),vec2(normScale))
        material.normalNode=l.fastShadow?Fn(()=>{
          const out=normalView.toVar()
          If(l.fastShadow.lessThan(.5),()=>{out.assign(nExpr)})
          return out
        })():nExpr
        const wetEdge=positionWorld.y.smoothstep(4.85,4.15)
        material.roughnessNode=slot.equal(P.tidal).select(mix(.78,.22,wetEdge),walk.select(bump.b.sub(footWear.mul(1.5)).sub(grimeSpot.mul(.52)).sub(graniteBand.mul(.16)).add(joints.mul(.22)).clamp(.534,.94),material.roughnessNode))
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
      const transfer=read(graphic.or(lime),lime.select(uv(),st),d,texture(signs),sampler(signs))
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
      if(maps.ormeggi&&(!cutout||maps.compact||maps.powder)){
        const light=transfer.a
        const runoff=light.oneMinus()
        // Raytraced indirect-light AO (botteghe.webp alpha), street-level capillary
        // plinth, corner/quoin grime, sill rainwater streaks, and crisp ~0.95 m
        // under-eaves cast-shadow gradient across all 313 P.lime facades (0 verts!).
        const plinth=wY.sub(6.2).add(dampWave).smoothstep(1.15,0.).mul(.18)
        const vX=uv().x,vY=uv().y
        const wallH=vY.greaterThanEqual(.75).select(vY.mul(32).fract().sub(3/64).div(58/64),
          vY.greaterThanEqual(.5).select(vY.mul(16).fract().sub(3/128).div(122/128),
            vY.mul(8).fract().sub(6/256).div(244/256))).clamp(0,1)
        const wallU=vY.greaterThanEqual(.75).select(vX.mul(32).fract().sub(3/64).div(58/64),
          vY.greaterThanEqual(.5).select(vX.mul(16).fract().sub(3/128).div(122/128),
            vX.mul(8).fract().sub(6/256).div(244/256))).clamp(0,1)
        const isShelf=vY.greaterThanEqual(.75)
        const eavesShadow=wallH.smoothstep(.90,.988).mul(.46).add(wallH.smoothstep(.82,.97).mul(.10))
        const cornerGrime=wallU.sub(.5).abs().smoothstep(.38,.498).mul(.16)
        const sillStain=runoff.pow(1.2).mul(rainWave.mul(.28).add(.14)).mul(vec3(.88,.92,.98)).mul(isShelf.select(float(.60),float(1)))
        // Aged sun-baked Lombardy intonaco mottling & lime spalling (0 extra trig ops).
        const blotch=broadWave.mul(.125).add(.94).clamp(.75,1.09).sub(rainWave.mul(.115))
        const dirt=vec3(1).sub(sillStain.add(plinth.mul(vec3(.28,.30,.34))).add(cornerGrime)).max(vec3(.38)).mul(eavesShadow.mul(.66).oneMinus()).mul(blotch)
        const shelfAo=isShelf.select(light.clamp(.42,1),light.clamp(.28,1))
        material.aoNode=lime.select(shelfAo.mul(eavesShadow.mul(.48).oneMinus()),material.aoNode)
        material.colorNode=material.colorNode.mul(lime.select(dirt,vec3(1)))
      }
      material.roughnessNode=painted.select(.323,material.roughnessNode)
      material.emissiveNode=slot.equal(P.linen).select(transfer.rgb.mul(tint).mul(.136),vec3(0))
    }
    if(maps.powder){
      const snow=slot.equal(P.firn),zinc=slot.equal(P.zinc),slate=slot.equal(P.schist),painted=slot.equal(P.hull)
      const crust=texture(maps.powder,uv()).rgb
      // Cross the two powder samples so streaks in the first layer
      // break up on steep cuts as well as on flat snow.
      const uvR=vec2(uv().x.mul(.45).sub(uv().y.mul(.89)),uv().x.mul(.89).add(uv().y.mul(.45)))
      const fineSnow=texture(maps.powder,uvR.mul(2.15)).rgb
      const bank=texture(maps.drift,uv().mul(.95)).rg
      const fineBank=texture(maps.drift,uvR.mul(2.35)).rg
      const shelf=cutStone(maps,l,slot,tint)
      // The blade exposes older ice in the bank. Tint the pits, not
      // the whole snowfield. Retain the higher albedo of new powder.
      const exposed=normalWorldGeometry.y.abs().smoothstep(.92,.54)
      const pockets=crust.g.mul(.59).add(fineSnow.g.mul(.41)).smoothstep(.52,.352).mul(exposed)
      const gritToe=tint.r.smoothstep(.46,.16)
      const gritGrain=fineSnow.r.sub(.5).mul(.28).add(crust.r.sub(.5).mul(.18))
      const rawSnow=crust.g.mul(.51).add(fineSnow.g.mul(.38)).add(.566).clamp(.54,1.16)
        .mul(vec3(.963,.993,1.041)).mul(vec3(1).sub(vec3(.389,.28,.118).mul(pockets)))
        .mul(vec3(1).sub(vec3(.246,.132,.034).mul(exposed)))
      const packed=mix(rawSnow,rawSnow.mul(vec3(.70,.71,.74)).add(gritGrain),gritToe.mul(.68))
      // Blue light filters through the compressed snow on the cut.
      // Preserve white powder on roofs and the windrow crest.
      const colour=packed.mul(mix(vec3(1),vec3(.668,.735,.818),pockets))
      // Render P.hull bodywork cleanly in true vertex-tinted glossy alpine car paint
      // (without maps.botteghe on Pass, P.hull previously fell through to borghi's
      // blue motorway sign cell!).
      material.colorNode=painted.select(tint.mul(.82),snow.select(tint.mul(colour),slate.select(shelf.colour,
        zinc.select(tint.mul(crust.r.add(.273)),material.colorNode))))
      // Brown enamel absorbs light between the reflective letters.
      // Keep their cream stroke and its antialiased boundary intact.
      const enamel=grain.rgb.mul(mix(.26,1.,grain.g.smoothstep(.06,.64)))
      material.colorNode=slot.equal(P.summit).select(enamel.mul(tint),material.colorNode)
      const n0=bank.sub(.5),f0=fineBank.sub(.5)
      const fRot=vec2(f0.x.mul(.45).add(f0.y.mul(.89)),f0.x.mul(-.89).add(f0.y.mul(.45)))
      const n=n0.mul(.78).add(fRot.mul(.82)).clamp(-.46,.46).add(.5)
      const z=n.mul(2).sub(1).lengthSq().oneMinus().max(.025).sqrt().mul(.5).add(.5)
      const snowN=normalMap(vec3(n,z),vec2(exposed.mul(.45).add(1.49)))
      material.normalNode=slate.select(shelf.normal,snow.select(snowN,material.normalNode))
      material.roughnessNode=painted.select(.227,zinc.select(crust.r.mul(.205).add(.214),
        snow.select(mix(.84,.34,fineSnow.b.smoothstep(.58,.90)).add(crust.g.mul(.10)),material.roughnessNode)))
      material.metalnessNode=painted.select(.212,zinc.select(.552,0))
      const sky=normalWorldGeometry.y.abs().smoothstep(.48,.927).mul(tint.r.smoothstep(.391,.784))
      material.aoNode=snow.select(mix(.31,.48,sky),material.aoNode??1)
      const bounce=tint.mul(colour).mul(mix(vec3(.009,.014,.031),vec3(.071,.086,.112),sky))
      material.emissiveNode=zinc.select(tint.mul(vec3(.074,.099,.133)).mul(crust.r.add(.27)),
        snow.select(bounce,slate.select(shelf.colour.mul(vec3(.052,.107,.184)),vec3(0))))
      if(metalwork){
        // Only foreground detail is absent from the car probe. Houses
        // and embankments must never sample the cube they are drawing.
        const grazing=normalWorldGeometry.dot(positionWorld.sub(cameraPosition).normalize()).abs().oneMinus().pow(5)
        const plated=tint.r.mul(.205).add(.016)
        // The snowfield fills most of the lower probe. A thin clear
        // coat reflects it at grazing angles and reveals paint at
        // normal incidence. Use the actual Fresnel coverage here.
        const weight=painted.select(grazing.mul(.48).add(.029),zinc.select(grazing.mul(.25).add(plated),0))
        const image=cubeTexture(cube,reflectVector,painted.select(1.68,2.25))
        const response=image.rgb.min(3.4).mul(weight).mul(l.specular)
        material.emissiveNode=material.emissiveNode.add(response)
      }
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
    const scatter=material.colorNode.mul(vec3(.16,.18,.14))
    // Gentle canopy-floor bounce fill on shaded bark trunks so dense forest bypass
    // trunks (e.g. Main s=5850) retain readable bark texture instead of crushing black.
    const barkFill=slot.equal(P.bark).select(material.colorNode.mul(vec3(.028,.035,.021)),vec3(0))
    const rawSurf=cutout?mix(output.rgb,output.rgb.min(material.colorNode.mul(2.45)).add(scatter),leaf.select(1,0)):output.rgb.add(barkFill)
    // Mute distant highway wayfinding signboards & slip-ramp bollards/rail strictly
    // from high-aerial hillside views (eye.y > 180 m, d > 520 m) — zero effect on
    // driving, quay-street, or quay-drone views.
    const aerialSign=cameraPosition.y.smoothstep(180,280).mul(positionWorld.distance(cameraPosition).smoothstep(520,760))
      .mul(slot.equal(0).or(slot.equal(P.porto)).or(slot.equal(P.portExit)).or(slot.equal(P.pole)))
    // The brown sign is matte vitreous enamel. Its porous print
    // breaks up the broad white return from the snow, while the
    // retroreflective cream lettering and edging remain exposed.
    let finish=rawSurf
    if(maps.powder){
      const enamel=slot.equal(P.summit)
      const pigment=grain.rgb.mul(vec3(.56,.41,.35)).add(.004)
      const scatterLimit=mix(rawSurf.min(pigment),rawSurf,grain.g.smoothstep(.065,.618))
      finish=enamel.select(scatterLimit,rawSurf)
    }
    const surface=mix(finish,vec3(.012,.020,.014),aerialSign.mul(.96))
    material.outputNode=vec4(shoreAir(surface,positionWorld,cameraPosition,l.dir,l.gold,l.lario??0),output.a)
    if(finishes.length){
      const start=cutout?'maskNode':'colorNode'
      const previous=material[start]
      material[start]=Fn(()=>{
        for(const value of finishes)value.toStack()
        return previous
      })()
    }
    return material
  }
  const splitOpaque=!maps.compact&&!maps.powder
  const cutoutMat=buildMaterial(true)
  const opaqueMat=splitOpaque?buildMaterial(false):cutoutMat
  const detail=maps.powder&&cube&&!maps.compact?buildMaterial(true,true):opaqueMat
  let canopy
  if(maps.fronde){
    const map=maps.fronde
    map.flipY=false
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    const leafDither=wgslFn(`
    fn leafDither(p:vec2f,frame:f32)->f32{
      let q=p+vec2f(frame*5.588238,frame*7.123457);
      return fract(52.9829189*fract(dot(q,vec2f(.06711056,.00583715))));
    }`)
    const leafSway=wgslFn(`
    fn leafSway(p:vec3f,wp:vec3f,t:f32,slot:f32)->vec3f{
      if(slot>=7.5||t==0.){return p;}
      let phase=wp.x*.73+wp.z*.61+wp.y*.47;
      let gust=sin(t*1.15+phase)+.45*sin(t*2.37+phase*1.7);
      let flutter=sin(t*4.1+wp.x*2.9+wp.z*2.3)*.012;
      return p+vec3f(gust*.028+flutter,gust*.008,gust*.018-flutter*.7);
    }`)
    // Keep alphaTest=.15 & map intact so src/sun.js preserves dappled leaf shadows,
    // while driving smooth temporal-dithered leaf silhouettes via maskNode.
    canopy=new T.MeshStandardNodeMaterial({map,alphaTest:.15,side:T.DoubleSide,roughness:.88})
    canopy.name='Lario / backlit foliage'
    const ink=varying(attribute('ink','vec4'))
    const slot=ink.w.mul(255).round()
    const tint=ink.rgb.pow(2.2)
    const volume=slot.greaterThanEqual(8)
    const pigment=texture(map,uv()).bias(volume.select(-.18,-.08))
    // The angle of the supporting sheet controls its coverage. A blade
    // normal turned towards us cannot make an edge-on sheet wider.
    // Keep normal-map sampling on the surviving side of the discard.
    const face=normalWorldGeometry.dot(cameraPosition.sub(positionWorld).normalize()).abs()
    // A grazing slice tends to integrate all of its leaves into one
    // thin line. Let the perpendicular samples carry the crown here.
    const laurel=slot.equal(2).or(slot.equal(3))
    const fadeLo=volume.select(.16,laurel.select(.083,.02))
    const fadeHi=volume.select(.52,laurel.select(.32,.24))
    const faceFade=face.smoothstep(fadeLo,fadeHi)
    const alpha=mix(volume.select(.137,laurel.select(.126,.30)),float(1),faceFade)
    const finalAlpha=pigment.a.mul(alpha)
    canopy.maskNode=finalAlpha.greaterThan(mix(.16,.66,leafDither(screenCoordinate.xy,l.frame??float(0))))
    const crownVar=garden.x.mul(.13).add(garden.z.mul(.09)).sin()
      .add(garden.z.mul(.11).sub(garden.x.mul(.07)).cos().mul(.6)).mul(.28).add(.5).clamp(0,1)
    const pigLum=pigment.r.mul(.2126).add(pigment.g.mul(.7152)).add(pigment.b.mul(.0722))
    // Slot seven stores floret luminance in the red channel. Only its
    // red-dominant texels receive a flower colour. Recolouring all of
    // the plant bleaches the stalk and turns the leaves into stripes.
    const bloom=slot.equal(7)
    const mask=bloom.select(pigment.r.sub(pigment.g.mul(1.35)).smoothstep(.012,.066),float(0))
    const isFlower=slot.equal(6).or(mask.greaterThan(.5))
    const petal=pigment.r.mul(.92).add(.038).mul(tint)
    const desat=isFlower.select(float(.045),volume.select(float(.26),float(.157)))
    const cleanPig=mix(pigment.rgb,vec3(pigLum),desat).mul(isFlower.select(vec3(1),volume.select(vec3(.84,.88,.84),vec3(1.066,.926,.691))))
    // Blend groveTree floor/sky-fill by camera elevation: lifted olive shadow
    // fill at low harbour waterline views (preventing RGB 6,13,8 shadow pockets
    // behind upper houses), tapering seamlessly to deep dark olive-slate at
    // high-aerial hillside views (eye.y > 140 m) so 3D crowns fuse invisibly
    // with Monte di Vezio impostors.
    const hiHill=cameraPosition.y.smoothstep(140,260)
    const volLow=tint.max(vec3(.058,.078,.062)).mul(mix(vec3(.88,1.02,.86),vec3(1.06,1.16,.94),crownVar))
    const volHigh=tint.max(vec3(.020,.028,.022)).mul(mix(vec3(.58,.68,.54),vec3(.74,.82,.62),crownVar))
    const volTint=mix(volLow,volHigh,hiHill)
    // The plates already contain measured leaf albedo. Vertex colour
    // describes local occlusion and cultivar rather than a second dye.
    const twigTint=mix(tint,tint.sqrt(),.34)
      .mul(mix(vec3(.81,.84,.79),vec3(.99,.99,.91),crownVar))
    const plantTint=bloom.select(vec3(.76,.81,.68),slot.equal(6).select(tint,twigTint))
    const albedoCol=mix(cleanPig.mul(volume.select(volTint,plantTint)),petal,mask)
    // Keep alphaTest=.15 & map on the material so src/sun.js preserves dappled leaf shadows,
    // while executing ONLY the single maskNode temporal dither discard in the main pass.
    canopy.colorNode=vec4(albedoCol,1)
    // Tilt each blade independently before bending the shading normal
    // up toward the sky. The lower atlas half uses volume slices.
    const relief=maps['fronde-n']
    let blade=normalView
    if(relief){
      relief.flipY=false
      relief.anisotropy=4
      const nUV=uv().mul(vec2(1,2))
      const leafExpr=Fn(()=>{
        const out=normalView.toVar()
        const calc=()=>{
          const leafNormals=finishSample(volume.not(),nUV,nUV,texture(relief),sampler(relief)).rgb
          const turned=normalMap(leafNormals,vec2(1.34,-1.34))
          out.assign(volume.select(normalView,turned))
        }
        if(l.fastShadow)If(l.fastShadow.lessThan(.5),calc)
        else calc()
        return out
      })()
      blade=leafExpr
    }
    canopy.normalNode=blade
    // Waxy Mediterranean leaf cuticle sheen (flowers remain soft matte petals).
    const plane=slot.lessThan(2)
    const cuticle=plane.select(mix(.63,.36,pigLum.smoothstep(.19,.36)),mix(.64,.42,pigLum.smoothstep(.04,.22)))
    canopy.roughnessNode=isFlower.select(float(.72),cuticle)
    // Subtle deterministic tip-weighted breeze flutter on near twigs/flowers (paused t=0).
    canopy.positionNode=leafSway(positionLocal,garden,l.t??float(0),slot)
    lightCanopy(canopy,l,isFlower,volume,hiHill,plane.select(pigLum,-1))
  }
  return function place({layer,data}){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(data.p,3))
    geo.setAttribute('normal',new T.BufferAttribute(data.n,4,true))
    geo.setAttribute('ink',new T.BufferAttribute(data.ink,4,true))
    geo.setAttribute('uv',new T.BufferAttribute(data.uv,2,data.uv instanceof Uint16Array))
    geo.setIndex(new T.BufferAttribute(data.idx,1))
    setBounds(geo,data.bounds)
    if(data.strips)geo.userData.strips=data.strips
    const glass=layer==='glazing'
    const cutout=layer==='trim'||layer==='shrubs'
    const mat=glass?glaze:layer==='canopy'?canopy:cutout?cutoutMat:layer==='detail'?detail:opaqueMat
    const mesh=new T.Mesh(geo,mat)
    mesh.name='Hill towns / '+layer
    if(layer==='canopy'||cutout)mesh.renderOrder=1
    // Inner shrub cones are opaque support meshes: exclude from shadow map so
    // real alpha-tested canopy cards cast dappled leaf shadows instead of solid blobs.
    mesh.castShadow=!glass&&layer!=='shrubs'
    mesh.receiveShadow=!glass
    mesh.userData.layer=layer
    return mesh
  }
}
