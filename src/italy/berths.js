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
