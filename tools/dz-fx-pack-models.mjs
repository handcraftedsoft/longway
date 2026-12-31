#!/usr/bin/env node
// Convert dropzone_refs aircraft into unmarked, meshopt-compressed FX GLBs.
// Source files stay outside the repo. Liveries are stripped by dropping textures.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {NodeIO} from '@gltf-transform/core'
import {EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization} from '@gltf-transform/extensions'
import {simplify,prune,dedup} from '@gltf-transform/functions'
import {MeshoptDecoder,MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
import {scanModelBrands} from '../src/dropzone/fx/models.js'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const refs='/Users/digital_den_agent/bb_prompts/dropzone_refs/assets'
const jobs=[
  {src:`${refs}/aircraft-airliner/boeing-787-dreamliner.glb`,dst:'public/models/dz-fx-airliner.glb',ratio:0.08},
  {src:`${refs}/aircraft-fighters/mcdonnell-douglas-f-15-eagle.glb`,dst:'public/models/dz-fx-fighter.glb',ratio:0.12},
  {src:`${refs}/aircraft-helicopter/bell-uh-1-huey.glb`,dst:'public/models/dz-fx-helicopter.glb',ratio:0.12},
  {src:`${refs}/aircraft-supersonic/lockheed-martin-x-59-quesst.glb`,dst:'public/models/dz-fx-supersonic.glb',ratio:0.12}
]

await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready])
const io=new NodeIO()
  .registerExtensions([EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization])
  .registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})

function neutralize(doc,label){
  const root=doc.getRoot()
  root.listMaterials().forEach((material,i)=>{
    material.setName(`${label}-mat-${i}`)
    material.setBaseColorTexture(null)
    material.setMetallicRoughnessTexture(null)
    material.setNormalTexture(null)
    material.setEmissiveTexture(null)
    material.setOcclusionTexture(null)
    material.setBaseColorFactor([0.78,0.8,0.82,1])
    material.setMetallicFactor(0.18)
    material.setRoughnessFactor(0.46)
    material.setExtras({})
  })
  root.listTextures().forEach(texture=>{
    texture.setName('')
    texture.dispose()
  })
  root.listTextures().forEach(texture=>texture.dispose())
  root.listMeshes().forEach((mesh,i)=>mesh.setName(`${label}-mesh-${i}`))
  root.listNodes().forEach((node,i)=>node.setName(`${label}-node-${i}`))
  root.listScenes().forEach((scene,i)=>scene.setName(`${label}-scene-${i}`))
  root.listAnimations().forEach(animation=>animation.dispose())
  root.getAsset().generator='endless-road-dz-fx'
  root.getAsset().copyright=''
}

for(const job of jobs){
  const doc=await io.readBinary(readFileSync(job.src))
  neutralize(doc,job.dst.split('/').pop().replace('.glb',''))
  await doc.transform(
    prune(),
    dedup(),
    simplify({simplifier:MeshoptSimplifier,ratio:job.ratio,error:0.003,lockBorder:false}),
    prune()
  )
  neutralize(doc,job.dst.split('/').pop().replace('.glb',''))
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  const bytes=await io.writeBinary(doc)
  const hits=scanModelBrands(bytes)
  if(hits.length)throw new Error(`${job.dst} still contains ${hits.join(',')}`)
  mkdirSync(resolve(root,'public/models'),{recursive:true})
  writeFileSync(resolve(root,job.dst),bytes)
  console.log(job.dst,bytes.length,'bytes')
}
