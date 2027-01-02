// Extract a single channel from RGBA pixel data so monochrome masks and
// auxiliary survey channels never transfer or allocate three unused bytes.
export function channelStrip(rgba,channel=0){
  const data=new Uint8Array(rgba.length/4)
  for(let i=0;i<data.length;i++)data[i]=rgba[i*4+channel]
  return data
}

export function occlusionStrip(rgba){
  return channelStrip(rgba,0)
}
