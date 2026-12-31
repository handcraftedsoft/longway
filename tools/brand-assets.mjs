// One release policy. Deliberately independent of preferences, URL flags and
// runtime material visibility. Both the packer check and CI use this value.
import {readFileSync,readdirSync} from 'node:fs'
import {relative,resolve} from 'node:path'
import {createHash} from 'node:crypto'

export const BRAND_ASSETS=false

// Some lettering used to be individual triangles merged into the same mesh
// as the bumpers. A texture/name search alone cannot catch an older export.
// Require a visual review when either body or a baked route card changes.
const reviewed={
  'harbour.webp':'fec7281bfa90fa0db0b646fef2f64f7250960fb49bc3d11c2b9818e9cbeb3b31',
  'harbour-small.webp':'df0e176e3ba808137eec404b80a07d24b09bf0c1086fab47cf6ef00aabe98e42',
  'pass.webp':'bf3159c4a06bb9c3412d16e75b5544f83df597e431366e909cea8ce5f81be19e',
  'pass-small.webp':'e11480e83e3f969330029d9ee2613e13183059baab2c7ba48beb142337f1c0d6',
  'cover.webp':'033dfdaf9b5341b224c9cd1c8db4c4ef6e9ef7413002bf7db07b4027c731c1e6',
  'dusk-small.webp':'854a00d01a5639fdadff3933b4a37fd9faf25ee7454c316ae3ac9dce8e9ba463',
  'dusk.webp':'dcdccd817355b6a9fff4769aa0e313ffe534d8561f0bba0e2a80a711afb3d44b',
  'forest-small.webp':'7f1e9126f065ea82cc63ce0f9e048ba4a7c893d0cc55bdaeb0ada366789d8b13',
  'forest.webp':'512133fe1ede06340c1cb641933af171a2bb3a24ebead3a581e1d6ae51b6eeee',
  'lake-small.webp':'21d31f5b8d567d4a8c91014bde7292f504b60f4b68eed8e26a6eec472fe15fba',
  'lake.webp':'9ea00efc8511126a9637232adb11b5dd100177baab28f42616f0aaa895f61294',
  'opening-small.webp':'13c821aae570d27d76edf5325d5c2139f0f82b2a40c1f7ce7f4ea940e49be412',
  'snow-small.webp':'2e0592f498ee8e8192d74f67d277048593897cbcdab8c015142bc06d1e6e9113',
  'snow.webp':'af49c2279a6fc3d01a8cec58caf0f1f924562193817f497b6ae05177604bd801',
  'valdora.glb':'ffe3f42f5d06a769c8a8a4cf74de1328a0367f53e745ca105119e1fa2600a20c',
  'targa.glb':'9d09dee8ad7d275efeddbca4b3c64b7a1c776a9e8ccf7174b55348e8737bb859',
  // The mobile bodies have fewer triangles and a different binary
  // layout. Check those exports independently of their full meshes.
  'models/webgl/targa.glb':'a52846223b69b222b4960b86ad896cad6cc3320c9b9ed43aa71518b848380466',
  'models/webgl/valdora.glb':'2bbaffdec35f294a7beed3c5f091c1b0b2874a0ccaa8c8eda18791118ea54f25',
  'touring.bin':'942fa9fba5b28e7fd845750811588902372a34b702a91cb91944fb8943ed0db0',
}
const namePattern=/porsche|maserati|ghibli|stuttgart/i
const markPattern=/badge|crest|emblem|trident|wordmark|manufacturer[-_ ]?logo/i
export function unmarked(path,data){
  if(BRAND_ASSETS)return
  const body=Buffer.isBuffer(data)?data:Buffer.from(data)
  const leaf=path.split('/').at(-1).replace(/-[\w-]{8}(?=\.[^.]+$)/,'')
  if(namePattern.test(path)||markPattern.test(path))throw Error('Branded asset path: '+path)
  const text=body.toString('latin1')
  if(namePattern.test(text)||/\bp\x00o\x00r\x00s\x00c\x00h\x00e/i.test(text))
    throw Error('Manufacturer in '+path)
  // Terrain and whitecaps legitimately have crests. Check the GLB scene
  // names and actual image/model URLs, not arbitrary shader variables.
  const glb=leaf.endsWith('.glb')&&body.length>=20&&body.readUInt32LE(0)===0x46546c67
  if(glb&&markPattern.test(text.slice(20,20+body.readUInt32LE(12)))||
     /(?:crest|emblem|badge|wordmark|trident)[\w.-]*\.(?:webp|svg|png|jpg|glb|bin)\b|\bVDO\b/.test(text)&&/\.(?:html|js|json|css|svg)$/.test(leaf))
    throw Error('Manufacturer mark in '+path)
  const key=path.match(/(?:^|\/)(models\/webgl\/(?:targa|valdora)\.glb)$/)?.[1]??leaf
  if(reviewed[key]&&createHash('sha256').update(body).digest('hex')!==reviewed[key])
    throw Error('Review changed vehicle artwork before publishing: '+path)
  return key
}
export function inspectBuild(dir){
  const found=new Set()
  for(const file of readdirSync(dir,{recursive:true,withFileTypes:true})){
    if(file.isFile()){
      const path=resolve(file.parentPath,file.name)
      found.add(unmarked(relative(dir,path),readFileSync(path)))
    }
  }
  if(!BRAND_ASSETS)for(const name of Object.keys(reviewed)){
    if(!found.has(name))throw Error('Missing reviewed artwork: '+name)
  }
  return found.size
}
