// The horizon survey is an occlusion mask. The renderer and BC encoder
// read red only. Don't transfer the canvas's three unused channels or
// allocate mip levels for them on the graphics device.
export function occlusionStrip(rgba){
  const data=new Uint8Array(rgba.length/4)
  for(let i=0;i<data.length;i++)data[i]=rgba[i*4]
  return data
}
