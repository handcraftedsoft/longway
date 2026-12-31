// Hard normals, fractured faces and UV seams split many stones at the
// same position. The opaque sun pass reads only XYZ. Reuse an earlier
// vertex only when all three float words are identical. Keep the same
// triangles in the same order so the indirect draw remains valid.
export function stoneShadowIndices(geometry){
  const source=geometry.index?.array
  const {position}=geometry.attributes
  if(!source||position.itemSize!==3||position.isInterleavedBufferAttribute||
    !(position.array instanceof Float32Array))return
  return shadowPositions(position.array,source)
}

// Also used on the tile worker, after masonry strips are in draw order.
export function shadowPositions(array,source){
  const bits=new Uint32Array(array.buffer,array.byteOffset,array.length)
  const first=new Map()
  const remap=new Int32Array(array.length/3).fill(-1)
  let shadow
  for(let j=0;j<source.length;j++){
    const id=source[j]
    let to=remap[id]
    if(to===-1){
      const i=3*id,key=bits[i]+'/'+bits[i+1]+'/'+bits[i+2]
      to=first.get(key)
      if(to===undefined){first.set(key,id);to=id}
      remap[id]=to
    }
    if(to!==id){
      shadow??=source.slice()
      shadow[j]=to
    }
  }
  return shadow
}
