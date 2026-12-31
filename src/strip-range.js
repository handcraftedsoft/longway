// All district meshes use tile-relative XYZ with translation only.
// Keep the contiguous span between the first and last potentially
// visible strip. Retaining gaps is cheaper than splitting draw calls.
// A 10 cm halo covers shader leaf sway and packed-coordinate rounding.
function intersects(strip,i,planes,y,z){
  for(let j=0;j<6;j++){
    const p=planes[j],n=p.normal
    const d=n.x*strip[n.x<0?i:i+3]+n.y*(y+strip[n.y<0?i+1:i+4])+n.z*(z+strip[n.z<0?i+2:i+5])
    if(d+p.constant<-.10)return false
  }
  return true
}

export function stripRange(strip,frustum,y,z,out,mask){
  let i=0,j=strip.length-8
  while(i<=j&&(!intersects(strip,i,frustum.planes,y,z)||mask?.hidden(strip,i,y,z)))i+=8
  while(j>i&&(!intersects(strip,j,frustum.planes,y,z)||mask?.hidden(strip,j,y,z)))j-=8
  out.start=i<=j?strip[i+6]:0
  out.count=i<=j?strip[j+7]-out.start:0
  return out
}
