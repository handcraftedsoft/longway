// Large building batches span an entire tile. Group triangles along
// their longest horizontal axis without splitting a draw or changing
// any vertex, normal or triangle. Include the actual extents of triangles
// crossing an interval boundary, including sloping roofs and tree cards.
export function stripIndex({p,idx,bounds}){
  const axis=bounds[3]-bounds[0]>bounds[5]-bounds[2]?0:2
  const size=bounds[axis+3]-bounds[axis]
  if(idx.length<12000||size<24)return
  const count=Math.min(48,Math.ceil(size/6))
  const bins=new Uint8Array(idx.length/3)
  const head=new Uint32Array(count),runs=new Float32Array(count*8)
  const scale=count/size
  for(let j=0;j<idx.length;j+=3){
    // Keep a façade plate or leaf quad together. A plate has one light
    // map and two triangles sharing the diagonal from corner 0 to 2.
    const quad=j+5<idx.length&&idx[j]===idx[j+3]&&idx[j+2]===idx[j+4]
    const sum=p[3*idx[j]+axis]+p[3*idx[j+1]+axis]+p[3*idx[j+2]+axis]
    const centre=quad?(sum+p[3*idx[j+5]+axis])*.25:sum/3
    const k=Math.max(0,Math.min(count-1,Math.floor((centre-bounds[axis])*scale)))
    bins[j/3]=k
    if(quad){j+=3;bins[j/3]=k}
    head[k]+=quad?6:3
  }
  let start=0
  for(let k=0;k<count;k++){
    const i=k*8,n=head[k]
    runs.fill(Infinity,i,i+3)
    runs.fill(-Infinity,i+3,i+6)
    runs[i+6]=head[k]=start
    runs[i+7]=start+=n
  }
  const sorted=new Uint16Array(idx.length)
  for(let j=0;j<idx.length;j++){
    const k=bins[Math.floor(j/3)],i=k*8,v=idx[j]
    sorted[head[k]++]=v
    for(let axis=0;axis<3;axis++){
      const x=p[3*v+axis]
      runs[i+axis]=Math.min(runs[i+axis],x)
      runs[i+axis+3]=Math.max(runs[i+axis+3],x)
    }
  }
  let used=0
  for(let i=0;i<runs.length;i+=8)if(runs[i+6]!==runs[i+7]){
    runs.copyWithin(used,i,i+8)
    used+=8
  }
  idx.set(sorted)
  return runs.slice(0,used)
}
