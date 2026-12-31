import {band} from '../math.js'

// Fixed chart coordinates. The camera origin advances every few tiles.
export const berths={x:284,s:5700,w:192,h:480}

// The green channel represents distance to permanent masonry or piles.
// Hold a second, much shorter falloff in the shader for fender contact.
export const quayFalloff=.074
export function pilingTransmission(distance){
  // Outside the long shade's penumbra, go to a neutral black texel
  // before the chart ends. Keep the edge of the open lake mip-safe.
  const t=Math.max(0,Math.min(1,(distance-19)/15))
  return Math.exp(-quayFalloff*distance)*(1-t*t*(3-2*t))
}

// Two promenades, the narrow one to the left of the centreline, laid
// out end to end in three panels of the mooring chart's spare channel.
// Neighbouring panels overlap by 24 pixels to keep mip edges continuous.
export const pavement={
  from:359,to:791,pitch:2.5,columns:3,pad:12,
  inshore:112,outshore:119,across:13.7
}

// Longitudinal stations, centre offset and half the coping width.
// These three sections replace the approach W-beam in Porto Lario.
export const lakeWalls=[
  [224,343,4.45,.22],
  [782,910,4.45,.22],
  [786,816,-4.55,.23]
]

export const quayWidth=u=>5.2+(6.81+1.37*Math.sin(.036*u))*band(364,409,742,785,u)

// Left-hand shop fronts and the right-hand quay have different setbacks.
export const plazaWidth=u=>6.21+5.1*band(380,412,739,771,u)
export const walkEdge=(u,side)=>side>0?quayWidth(u):-plazaWidth(u)

// All spans below are indexed by the start of a three-metre panel.
export function supported(u){
  return u>=440&&u<473||u>=480&&u<491||u>=608&&u<632||u>=692&&u<719
}
export function balustrade(u,compact){
  if(u<380||u>=767||u>=500&&u<520||u>=569&&u<583||u>=658&&u<674)return false
  if(compact)return true
  if(u>=490&&u<502||u>=519&&u<535||u>=586&&u<606||u>=677&&u<693)return false
  return !supported(u)&&![433,476,552,643,732].some(j=>u>=j-3&&u<j+3)
}
