// Copy and compress only the Drop Zone CORE assets that ship with the game.
import {mkdirSync,copyFileSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {simplify,textureCompress,resample,prune,dedup} from '@gltf-transform/functions'
import {MeshoptSimplifier} from 'meshoptimizer'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const refs='/Users/digital_den_agent/bb_prompts/dropzone_refs/assets'
const luts=resolve(root,'node_modules/@takram/three-atmosphere/assets')

function ensure(dir){mkdirSync(dir,{recursive:true})}

async function jpeg(src,dest,width){
  await sharp(src).resize({width,withoutEnlargement:true}).jpeg({quality:86,mozjpeg:true}).toFile(dest)
}

async function compressCapsule(src,dest,ratio){
  await MeshoptSimplifier.ready
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc=await io.read(src)
  await doc.transform(
    prune(),
    dedup(),
    simplify({simplifier:MeshoptSimplifier,ratio,error:.0015}),
    textureCompress({encoder:sharp,targetFormat:'jpeg',resize:[1024,1024],quality:82})
  )
  await io.write(dest,doc)
}

ensure(resolve(root,'public/textures'))
ensure(resolve(root,'public/models'))

const lutNames=[
  'transmittance.bin','irradiance.bin','scattering.bin',
  'single_mie_scattering.bin','higher_order_scattering.bin','stars.bin'
]
for(const name of lutNames){
  copyFileSync(resolve(luts,name),resolve(root,'public/textures/dz-core-'+name.replaceAll('_','-')))
}

await jpeg(resolve(refs,'planet-day/world.topo.bathy.200408.3x5400x2700.jpg'),resolve(root,'public/textures/dz-core-earth-day.jpg'),8192)
await jpeg(resolve(refs,'planet-night/BlackMarble_2016_3km_gray.jpg'),resolve(root,'public/textures/dz-core-earth-night.jpg'),2048)
await jpeg(resolve(refs,'planet-clouds/cloud_combined_2048.jpg'),resolve(root,'public/textures/dz-core-earth-clouds.jpg'),2048)
await jpeg(resolve(refs,'planet-bump/gebco_08_rev_elev_5400x2700.jpg'),resolve(root,'public/textures/dz-core-earth-bump.jpg'),2048)
await jpeg(resolve(refs,'parking/clean_asphalt/clean_asphalt_diff_2k.jpg'),resolve(root,'public/textures/dz-core-asphalt.jpg'),1024)
await jpeg(resolve(refs,'parking/clean_asphalt/clean_asphalt_nor_gl_2k.jpg'),resolve(root,'public/textures/dz-core-asphalt-n.jpg'),1024)

const interior=resolve(refs,'capsule/apollo_interior-medium_resolution.glb')
const exterior=resolve(refs,'capsule/apollo_exterior-150k-4096.glb')
if(existsSync(interior))await compressCapsule(interior,resolve(root,'public/models/dz-core-capsule-interior.glb'),.18)
if(existsSync(exterior))await compressCapsule(exterior,resolve(root,'public/models/dz-core-capsule-exterior.glb'),.22)

const report=['public/textures/dz-core-earth-day.jpg','public/models/dz-core-capsule-interior.glb','public/models/dz-core-capsule-exterior.glb']
  .filter(p=>existsSync(resolve(root,p)))
  .map(p=>p+' '+readFileSync(resolve(root,p)).length)
writeFileSync(resolve(root,'.cache-dz-core-assets.txt'),report.join('\n'))
console.log(report.join('\n'))
