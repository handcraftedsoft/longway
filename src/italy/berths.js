// Fixed chart coordinates. The camera origin advances every few tiles.
export const berths={x:284,s:5700,w:192,h:480}

// Two promenades, the narrow one to the left of the centreline, laid
// out end to end in three panels of the mooring chart's spare channel.
// Neighbouring panels overlap by 24 pixels to keep mip edges continuous.
export const pavement={
  from:359,to:791,pitch:2.5,columns:3,pad:12,
  inshore:112,outshore:119,across:13.7
}
