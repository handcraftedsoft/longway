import {smooth,mix} from './math.js'

// Metres above the road datum. The last two strips slope down into
// the gravel. Interpolate the surveyed heights just like the triangles.
const lip=3.47,joint=3.565,edge=3.627
const notch=.049*smooth(3.51,edge,joint)
export const sealSteps=[0,1.62,3.25,lip,joint,edge]
export const crossfall=.012
export function sealHeight(offset){
  const a=Math.abs(offset)
  const grade=.064-crossfall*a
  if(a<=lip)return grade
  if(a<=joint)return grade-notch*(a-lip)/(joint-lip)
  return grade-notch-(.049-notch)*Math.min(1,(a-joint)/(edge-joint))
}

// A paved fan outside the right edge gives turning traffic a little
// extra shoulder by the sign. Keep both surveyed centrelines intact.
// Skew the flare towards the entrance. A single peak avoids a
// second bend in the painted margin as it rejoins the narrow lane.
export const apron={start:4,span:44,width:2.14}
export function apronWidth(u){
  const t=(u-apron.start)/apron.span
  if(t<=0||t>=1)return 0
  const bulb=6.75*t*(1-t)*(1-t)
  return apron.width*bulb*Math.sqrt(bulb)
}

// The opening fan holds the crown gradient out to the displaced
// paint. The outer asphalt strip then joins the gravel at 3.65 m.
export function apronSurface(offset,width){
  const d=offset-width
  if(d<=lip)return sealHeight(Math.max(0,d))-crossfall*Math.min(width,offset)
  const seam=mix(sealHeight(lip),-.041,Math.min(1,(d-lip)/(3.65-lip)))
  return seam-width*crossfall-.093*Math.max(0,d-3.65)
}
