import {coversWaterRow} from './water-visibility.js'

// Compile the same regular 8 x 16 patches as the compute culler, in
// source order. A patch has 1..128 quads. The destination is counted in
// quads, independent of whether the target mesh uses 16- or 32-bit indices.
// Keep the CPU view test conservative across float/half-ULP differences.
export function patchList(boxes,planes,dz,records,draw,packed=false,terrain,matrix,rows=0){
  let n=0,cells=0
  next: for(let i=0;i<boxes.length;i+=8){
    const x=boxes[i],y=boxes[i+1],z=boxes[i+2]+dz
    const a=boxes[i+4],b=boxes[i+5],h=boxes[i+6]
    for(let j=0;j<6;j++){
      const p=planes[j],dir=p.normal
      const distance=dir.x*x+dir.y*y+dir.z*z+p.constant
      const extent=Math.abs(dir.x)*a+Math.abs(dir.y)*b+Math.abs(dir.z)*h
      if(distance+extent<-.012)continue next
    }
    // Water's box already spans the largest displaced crest and trough.
    // Ground itself never takes this path, so there is no cyclic proof.
    if(terrain?.covered(x,y,z,a,b,h))continue
    if(rows&&!coversWaterRow(matrix,rows,x,y,z,a,b,h))continue
    const shape=boxes[i+7]
    records[n++]=boxes[i+3]
    records[n++]=shape|(packed?0x80000000:0)
    records[n++]=cells
    cells+=((shape&7)+1)*(((shape>>3)&15)+1)
  }
  draw[0]=cells*6
  return n/3
}

// The dense index buffer belongs to one mesh. Coarser levels and the
// shadow caster never write into it. A patch can survive across lenses
// only when its source, extent, packing AND output address still match.
// Walk in draw order. The changed records compact toward the front of
// the scratch list, keeping their original GPU destination offsets.
export function changedPatches(records,count,resident,previous){
  let end=0
  for(let i=0;i<count*3;i+=3){
    const start=records[i],shape=records[i+1],first=records[i+2]
    if(i<3*previous&&resident[i]===start&&resident[i+1]===shape&&resident[i+2]===first)continue
    resident[i]=records[end++]=start
    resident[i+1]=records[end++]=shape
    resident[i+2]=records[end++]=first
  }
  return end/3
}
