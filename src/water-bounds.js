// Cross-sections of the actual water meshes. A delta belongs to its
// receiving basin. Its wide ribbon covers both banks, including the
// upstream meanders beyond the end of the bridge. On a standalone
// stream the full grid bends with the course.
import {LENGTH,bend,crossings,smooth} from './route.js'
const basins=[
  [3560,11000,1,3530,4.1,-1],
  [18800,34100,-1,22200,-.6,1]
]
export const lakes=[
  ...basins,
  ...crossings.filter(c=>!basins.some(b=>c.water===b[4])).map(c=>[c.from-7,c.to+7,0,c.span,c.water,c.flow])
]
export const deltaBounds=c=>[c.from-151,c.to+164]
// Keep current in the side braids when the river meets the lake.
// The terrain's erosion mask falls locally between overlapping banks.
// Reusing those minima on the water creates pale ribbons of still lake.
export function deltaCurrent(c,d,course,erosion){
  let active=smooth(.012,.761,erosion)
  if(c.braided){
    const radius=(c.to-c.from)*.5
    const arc=(d-c.from-radius-bend(course,c.from))/radius
    const channel=smooth(1.59,1.01,Math.abs(arc))*smooth(c.span,.67*c.span,Math.abs(course))
    active=Math.max(active,channel)
  }
  const distance=course+12*Math.sin(d*.083+course*.045)
  return active*smooth(231,16,distance)
}
const deltas=crossings.filter(c=>basins.some(b=>b[4]===c.water)).map(c=>[...deltaBounds(c),c.span,c.water])

export function waterLevel(r,off){
  const d=r.d
  for(const [from,to,span,h] of deltas){
    if(d>=from&&d<=to&&Math.abs(off)<=span)return h
  }
  for(const [from,to,side,span,h,flow] of lakes){
    if(side){
      const s=d<from?d+LENGTH:d
      if(s>to)continue
      // The shelf south of the harbour extends west of the road.
      const west=side>0&&s>=4200&&s<=5400?-260:0
      if(off*side>=west&&off*side<=span)return h
    }else if(Math.abs(off)<=span){
      const s=d-bend(off*flow,from+7)
      if(s>=from&&s<=to)return h
    }
  }
  return -Infinity
}
