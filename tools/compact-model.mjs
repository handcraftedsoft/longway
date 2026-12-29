import {NodeIO} from '@gltf-transform/core'
import {EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization} from '@gltf-transform/extensions'
import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer'
import sharp from 'sharp'

// Shrink the embedded maps before transfer. Leave the meshes, material
// assignments, skin weights and texture formats intact.
const io=new NodeIO().registerExtensions([EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization])
  .registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})

export async function compactModel(bytes){
  await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready])
  const doc=await io.readBinary(bytes)
  for(const map of doc.getRoot().listTextures()){
    const [w,h]=map.getSize()
    const image=sharp(map.getImage()).resize(Math.max(1,w>>1),Math.max(1,h>>1))
    if(map.getMimeType()==='image/jpeg')image.jpeg({quality:94,chromaSubsampling:'4:4:4'})
    else if(map.getMimeType()==='image/webp')image.webp({quality:93,smartSubsample:true})
    map.setImage(await image.toBuffer())
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  return io.writeBinary(doc)
}
