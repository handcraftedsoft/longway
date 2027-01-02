import {stack} from './limestone-stack.js'
import {stoneShadowIndices} from './stone-shadows.js'
import {phaseRate,crossings,LENGTH,snowCover,waterfallMist,coastal,lakeside,forestCover} from './route.js'
import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js'
import {fissures,stratumSamples,rockFace} from './fissures.js'
import {blockStone} from './scarp.js'
import {greywacke,shard} from './greywacke.js'
import {spur} from './spur.js'
import {Fn,If,uniform,uv,normalWorld,positionWorld,positionLocal,cameraPosition,texture,positionGeometry,varying,vec3,vec4,mix,output,wgslFn,materialColor,instanceColor} from 'three/tsl'
import {planes} from './materials.js'
import {air} from './light.js'

const stratify=wgslFn(`
fn stratum(p:vec3f,n:vec3f,eye:vec3f,sun:vec3f,light:vec3f,gold:f32,visible:f32,sky:vec3f,
  scan:vec3f,occlusion:f32,marble:vec3f,shale:vec3f,face:vec3f,ridge:vec3f,large:vec3f,
  small:vec3f,drift:f32,localY:f32,snow:f32,wet:f32,level:f32,wood:f32,beds:vec3f,splits:vec3f,tint:vec3f)->vec3f{
  let up=saturate(n.y);
  let plate=outcrop(beds,splits,n,large);
  let dn=normalize(n+face*.61+ridge*.68+plate.rgb*.76);
  let strata=p.y+p.x*.15+large.r*1.2+small.b*.195;
  let band=.5+.5*sin(strata*1.37+p.z*${phaseRate(.182*1.37)}+sin(strata*.25+p.z*${phaseRate(.182*.25)}));
  let seam=smoothstep(.897,1.,band)*smoothstep(.292,.75,small.r);
  let gouge=clamp(.58+(marble.r-.54)*1.62+(shale.g-.45)*1.35+.65*(small.g-.5),.17,1.);
  let fracture=.374+gouge*.96;
  let bank=1.-smoothstep(.99,9.1,p.y-level);
  let stone=mix(vec3f(.071,.092,.119),vec3f(.219,.256,.284),saturate(large.g*.88+.29*band-.29*seam));
  let sediment=mix(marble*vec3f(.92,.991,1.12),shale*vec3f(1.,1.11,1.49),.37+large.b*.42);
  let mica=smoothstep(.348,.75,shale.r*.68+small.g*.31+marble.g*.22);
  let grain=sediment*(.628+.606*mica);
  let lichen=smoothstep(.645,.831,large.r*.47+small.g*.48+shale.r*.36)*(.37+.41*up);
  let moss=smoothstep(.548,.716,.319*small.b+.64*large.r+.191*shale.g+.082*up);
  let patina=mix(vec3f(.037,.048,.017),vec3f(.138,.179,.064),mica);
  let granite=mix(stone,patina,max(lichen,moss*(.21+.741*bank)))*grain*grain*3.51*fracture;
  let strataTone=weathering(p,marble,shale,large,.809*(1.-smoothstep(77.,314.,length(eye-p))));
  let base=mix(granite,scan,.121);
  let grey=dot(base,vec3f(.279,.61,.111));
  let weathered=mix(base,grey*vec3f(1.01,1.04,1.09),.598-.467*bank);
  // Lighter, less banded granite in the forest. Preserve the mica flecks
  // on the cleavage faces and keep dark stains below the damp joints.
  let polished=.91+.373*min(1.83,grey*5.);
  let stain=clamp(.97+.711*(small.g-.498)+.513*(large.b-.53)-.25*seam,.44,1.32);
  let feldspar=mix(vec3f(.161,.175,.209)*polished,patina,.51*moss)*stain;
  let chip=mix(weathered,feldspar,.792*wood);
  let grit=mix(gouge,.64,.476*wood);
  let raw=strataTone*chip*(.58+.644*grit)*(.81+.27*large.g)*(.39+.61*plate.a);
  let geometric=normalize(cross(dpdx(p),dpdy(p)));
  let actual=geometric*sign(dot(geometric,n));
  // Keep alpine snow strictly on flat fractured ledges & pockets rather than
  // draping rounded boulder sides into smooth white soap blobs.
  let ledge=smoothstep(.36,.74,.58*n.y+.42*actual.y);
  let cover=.84*up+.16*actual.y+.36*(drift-.57)+.24*(large.b-.48)+.56*(small.g-.51)+.32*(shale.g-.39);
  let ice=cover+.16*(plate.a-1.)+.26*(beds.r-.49)+.22*(splits.r-.5)+.18*(small.r-.5)-.18*(1.-actual.y);
  let rim=1.-smoothstep(.024,.678,p.y-level+.311*(shale.r-.42)+.144*(small.b-.5));
  let mantle=smoothstep(.57,.69,ice)*snow*ledge*(1.-rim);
  let gloss=max(rim,.86*wet*smoothstep(.27,.81,small.r+large.b*.38));
  let baseLayer=smoothstep(.01,.32,localY);
  let body=raw*(1.-gloss*.67)*(.71+.277*baseLayer);
  let cavity=(.17+.81*sqrt(occlusion))*(.55+.45*smoothstep(.06,.38,localY))*(.53+.46*grit);
  // Preserve crisp rock fracture & geometric facet relief through snow dusting
  // instead of collapsing snow-capped boulders back to smooth vertex normals.
  let snowRockN=normalize(n+.42*ridge+.28*face+.22*plate.rgb);
  let nd=normalize(mix(mix(dn,snowRockN,mantle*.56),actual,.22-.06*mantle));
  let diffuse=light*max(0.,dot(nd,sun))*visible;
  // Neutralize deep indigo-blue sky tint on shadowed roadside forest boulders.
  let skyN=mix(sky,vec3f(dot(sky,vec3f(.28,.52,.20)))*vec3f(.96,.98,.92),.68);
  let ambient=skyN*vec3f(.23,.24,.23);
  let h=normalize(sun+normalize(eye-p));
  let glint=(gloss+.064)*pow(saturate(dot(h,dn)),mix(35.,190.,gloss))*visible;
  var surface=body*(diffuse+ambient*(.42+.69*cavity))+glint*light;
  if(mantle>.0){
    // Neutral alpine snow caps on flat rocky ledges with subtle cool shade.
    let crown=smoothstep(.54,.92,.64*up+.36*actual.y);
    let frost=mix(vec3f(.74,.78,.84),vec3f(.94,.95,.97),crown);
    let bounced=mix(vec3f(.13,.15,.19),vec3f(.21,.24,.29),crown);
    let scattered=mix(sky*.23,bounced,.52)*(.68+.40*cavity+.16*crown);
    let crystals=frost*(diffuse+scattered)*(.72+.36*drift);
    // NodeMaterial multiplies the result by instanceColor. Remove
    // that mineral stain from the deposited layer alone.
    surface=mix(surface,crystals/max(tint,vec3f(.042)),mantle);
  }
  // Mute distant road-shoulder boulders from high-aerial hillside vantages (eye.y > 160 m)
  // so bare grey stones do not read as white dot-confetti through the forest gap.
  let aerialBoulder=smoothstep(160.,260.,eye.y)*smoothstep(240.,400.,length(eye-p));
  surface=mix(surface,vec3f(.012,.020,.013),aerialBoulder*.88);
  return aerial(surface,p,eye,sun,gold);
}`,[air,fissures,rockFace])
// Evaluate wetting and snow at the rock, even when looking back at the
// last slope or approaching the next one from a kilometre away.
const envelope=(a,b,c,d,t)=>t.smoothstep(a,b).mul(t.smoothstep(c,d).oneMinus())
// Up to the first climate transition all these fields are identically
// zero. Only nearby river levels can wet the broad valley's scree.
const start=a=>a
const valleyEnd=Math.min(snowCover(0,start),waterfallMist(0,start,Math.min),
  lakeside(0,start),coastal(0,start),forestCover(0,start))
const valleyRivers=crossings.filter(c=>c.from-228<valleyEnd)
function channelLevel(d,level,rivers){
  for(const {from,to,water} of rivers){
    level=d.greaterThanEqual(from-228).and(d.lessThanEqual(to+228)).select(water,level)
  }
  return level
}
function climate(l){
  return varying(Fn(()=>{
    const d=l.chart.sub(positionWorld.z).div(LENGTH).fract().mul(LENGTH).toVar()
    const value=vec4(0).toVar()
    If(d.lessThan(valleyEnd),()=>{
      value.z.assign(channelLevel(d,-400,valleyRivers))
    }).Else(()=>{
      const snow=snowCover(d,envelope)
      const wet=waterfallMist(d,envelope,(a,b,c)=>a.max(b).max(c))
      const level=lakeside(d,envelope).greaterThan(.43).select(4.1,
        coastal(d,envelope).greaterThan(.39).select(-.6,-400.))
      value.assign(vec4(snow,wet,channelLevel(d,level,crossings),forestCover(d,envelope)))
    })
    return value
  })())
}
function crag(a,l,original,fractured=false,shared=false){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
  const p=l.mapPoint(positionWorld),n=normalWorld
  // On phones the broken edges, river shards and overhangs share a
  // single double-sided pipeline. Preserve the physical grain size
  // and filtering bias in the material uniforms of the smaller shards.
  const grain=shared?p.mul(uniform(fractured?4:1)):fractured?p.mul(4.):p
  const bias=fractured?-.59:0
  const tri=planes(grain,n,shared?uniform(bias):bias)
  const big=tri(a.clouds,.012),small=tri(a.clouds,.209)
  const weather=climate(l)
  const fullBump=l.fastShadow?l.fastShadow.lessThan(.5).select(1,0):1
  mat.colorNode=stratify(p,n,l.mapPoint(cameraPosition),l.dir,l.sunColor,l.gold,l.visibility(positionWorld,n),l.local(n),
    original?texture(original.map,uv()).rgb:tri(a.rock,.049).mul(.441),original?.aoMap?texture(original.aoMap,uv()).r:1,
    tri(a.rock,.089),tri(a.shale,.322),tri(a['rock-n'],.089,true,fullBump),tri(a['shale-n'],.322,true,fullBump),
    big,small,tri(a.powder,.17,false,weather.x).r,varying(positionGeometry).y,weather.x,weather.y,weather.z,weather.w,...stratumSamples(a,grain),instanceColor.rgb)
  return mat
}
import * as T from 'three/webgpu'

/** Return a normalised, y-up geometry, with its pivot on the ground. */
export function unitMesh(scene){
  scene.updateMatrixWorld(true)
  let mesh
  scene.traverse(m=>{ if(m.isMesh&&!mesh)mesh=m })
  const clone=mesh.geometry.clone()
  for(const name of ['position','normal','tangent']){
    const attr=clone.getAttribute(name)
    if(!attr)continue
    const out=new Float32Array(attr.itemSize*attr.count)
    for(let i=0;i<attr.count;i++)for(let j=0;j<attr.itemSize;j++){
      out[i*attr.itemSize+j]=attr.getComponent(i,j)
    }
    clone.setAttribute(name,new T.BufferAttribute(out,attr.itemSize))
  }
  clone.applyMatrix4(mesh.matrixWorld)
  clone.computeBoundingBox()
  const center=clone.boundingBox.getCenter(new T.Vector3()),span=clone.boundingBox.getSize(new T.Vector3())
  clone.translate(-center.x,-clone.boundingBox.min.y,-center.z)
  clone.scale(1/span.x,1/span.y,1/span.z)
  const material=mesh.material.clone()
  material.side=T.DoubleSide
  material.metalness=0
  material.roughness=.94
  material.normalScale.set(1.3,1.3)
  material.color.setRGB(.84,.911,.97)
  return {geometry:clone,material,span}
}
// Re-index existing vertices rather than shrink the boulders. Of the
// original normals, UVs for the scans and fracture highlights, every
// retained point is unchanged. Keep the original culling sphere.
export function smallStone(geometry,triangles=132){
  if(!geometry.index||geometry.index.count<triangles*4||!MeshoptSimplifier.supported)return
  const indices=new Uint32Array(geometry.index.array)
  const [reduced]=MeshoptSimplifier.simplify(indices,geometry.attributes.position.array,3,
    triangles*3,.049,['Permissive'])
  if(!reduced.length||reduced.length>indices.length*.72)return
  const smaller=new T.BufferGeometry()
  smaller.attributes={...geometry.attributes}
  smaller.setIndex(new T.BufferAttribute(new Uint16Array(reduced),1))
  if(!geometry.boundingSphere)geometry.computeBoundingSphere()
  smaller.boundingSphere=geometry.boundingSphere
  return smaller
}
export const simplifierReady=MeshoptSimplifier.ready
export function outcrops(assets,light,compact=false){
  const surfaces=['gravel','basalt','granite'].map(name=>unitMesh(assets[name]))
  for(let i of [0,2]){
    surfaces[i].material=crag(assets,light,surfaces[i].material)
  }
  // Keep the basalt scan's fine normal detail. As for the road posts,
  // a node input keeps its previous-view transform current even though the
  // compacted instances always share one identity world matrix.
  const {color,side,map,normalMap,normalScale,roughness,roughnessMap,aoMap,aoMapIntensity}=surfaces[1].material
  surfaces[1].material=new T.MeshStandardNodeMaterial({
    colorNode:materialColor,color,side,map,normalMap,normalScale,roughness,roughnessMap,aoMap,aoMapIntensity
  })
  const basaltMute=cameraPosition.y.smoothstep(160,260).mul(positionWorld.distance(cameraPosition).smoothstep(240,400))
  surfaces[1].material.outputNode=vec4(mix(output.rgb,vec3(.012,.020,.013),basaltMute.mul(.88)),output.a)
  // A few centimetres to 60 cm. Rounded water-polished stones are much
  // cheaper than the large, fractured hillside scans in the same view.
  const shoal=new T.IcosahedronGeometry(.5,1),surface=shoal.attributes.position
  for(let i=0;i<surface.count;i++){
    const x=surface.getX(i),y=surface.getY(i),z=surface.getZ(i)
    const d=.97+.113*Math.sin(7*x+8*z-6*y)+.083*Math.sin(y*16.3-x*8.4)
    surface.setXYZ(i,x*d,.5+y*d,z*d)
  }
  shoal.computeVertexNormals()
  const silt=new T.MeshBasicNodeMaterial({fog:false})
  const n=normalWorld,p=positionWorld
  const sun=n.dot(light.dir).max(0).mul(light.visibility(p,n)).mul(light.sunColor)
  const grain=texture(assets.scree,light.mapPoint(p).xz.mul(.347)).g
  const mineral=vec3(.282,.304,.337).mul(grain.add(.28))
  const dry=p.y.sub(climate(light).z).smoothstep(-.036,.566)
  const bounce=light.local(n).mul(.242)
  const aerialSilt=cameraPosition.y.smoothstep(160,260).mul(p.distance(cameraPosition).smoothstep(240,400))
  const siltRgb=mix(sun.add(bounce).mul(mineral).mul(dry.mul(.629).add(.371)),vec3(.012,.020,.013),aerialSilt.mul(.88))
  silt.colorNode=air(siltRgb,p,cameraPosition,light.dir,light.gold)
  surfaces.push({geometry:shoal,material:silt})
  const blocks=crag(assets,light,null,false,compact)
  // Closed, outward-facing blocks, including their simplified meshes.
  // Keep scanned rocks, shards and the mirrored water view double-sided.
  const sliced=compact?null:blocks.clone()
  if(!compact)blocks.side=T.FrontSide
  for(let i=0;i<4;i++)surfaces.push({geometry:blockStone(i),material:blocks})
  for(let i=0;i<3;i++)surfaces.push({geometry:stack(i),material:blocks})
  surfaces.push({geometry:shard(),material:crag(assets,light,null,true,compact)})
  for(let i=0;i<3;i++)surfaces.push({geometry:spur(i),material:blocks})
  if(compact){
    // Greywacke has baked vertex occlusion. One shared buffer of
    // unit multipliers lets unoccluded blocks use the same layout.
    const members=surfaces.slice(4)
    const count=Math.max(...members.map(({geometry})=>geometry.attributes.position.count))
    const neutral=new T.BufferAttribute(new Float32Array(count*3).fill(1),3)
    for(const {geometry,material} of members){
      if(!geometry.attributes.color)geometry.setAttribute('color',neutral)
      material.vertexColors=true
    }
  }
  const fields=Object.fromEntries(surfaces.map(({geometry,material},i)=>[
    'stone'+i,{geometry,proxy:i===11?null:smallStone(geometry,i>=12?396:i>=8?168:i<3?66:76),material,tint:true,
      range:i===11?'detail':i>=8?'cape':i===0||i===1||i===3?'detail':'woods',shadow:i!==1&&i!==3,
      sliced:material===blocks?sliced:null}
  ]))
  const cracked=crag(assets,light,null,true,compact)
  cracked.vertexColors=true
  for(let i=0;i<3;i++){
    const geometry=greywacke(i)
    fields['stone'+(15+i)]={geometry,material:cracked,tint:true,range:'woods',shadow:true}
  }
  if(!compact)for(const {shadow,geometry,proxy,material} of Object.values(fields)){
    if(!shadow||material.alphaTest>0)continue
    for(const shape of [geometry,proxy])if(shape)shape.userData.shadowIndices=stoneShadowIndices(shape)
  }
  return fields
}
