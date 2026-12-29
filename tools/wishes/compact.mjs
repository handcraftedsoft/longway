import {NodeIO} from '@gltf-transform/core'
import {EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization} from '@gltf-transform/extensions'
import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer'
import sharp from 'sharp'

// Shrink the embedded maps before transfer. Both draw ranges, all
// influences and the window clearances use the original geometry.
const io=new NodeIO().registerExtensions([EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization])
  .registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})

export async function compactPassenger(bytes){
  await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready])
  const doc=await io.readBinary(bytes)
  for(const map of doc.getRoot().listTextures()){
    const [w,h]=map.getSize()
    const image=await sharp(map.getImage()).resize(w/2,h/2)
      .webp({quality:93,smartSubsample:true}).toBuffer()
    map.setImage(image)
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  return io.writeBinary(doc)
}
