import {besideLane} from './kit.js'
import {rng} from '../route.js'

// The ridge winds with the road. Lay a block out along a single chord
// so that its party walls stay flush even at the tight eastern end.
// Otherwise a pair on the inside of a curve overlaps at the uphill end
// and splays out at the shutters. A stair or a garden divides blocks.
const belts=[
  [388,764,20.67],
  [405,744,35.81],
  [424,723,50.24]
]
const kinds=['hip','gable','gable','ridge','lean','hip','gable','ridge','altana','hip']
export function terraces(line,visit){
  for(const [row,[first,last,depth]] of belts.entries()){
    const r=rng(29014+row*26119)
    let cursor=first,number=0
    while(cursor<last){
      const n=1+(r()**.68*3|0),lots=[]
      let width=0
      for(let i=0;i<n;i++){
        const bays=2+(r()**1.171*3|0)
        const w=bays*(2.632+r()*.567),d=6.216+r()*3.019
        const seed=r()*1e6|0
        const levels=2+(r()*(row===2?2.46:2.981)|0)
        const form=kinds[seed%kinds.length]
        const shift=width+w*.5
        lots.push({bays,w,d,levels,shift,form,seed,party:i>0||i<n-1,
          left:i>0,right:i<n-1,advance:r()*1.698-.936})
        width+=w-.109
      }
      const set=depth+3.99+(r()-.499)*3.609
      // d yaw / d u accounts for the greater distance along the
      // outside of the curve. Use the chord midpoint for the scale.
      const rate=u=>Math.max(.39,1-set*line.at(u).k)
      const run=width/rate(cursor+.5*width/rate(cursor))
      const turn=(r()-.491)*(n===1?.581:.245)
      const here=cursor+.5*run
      const place=besideLane(line.at(here),-set,0,Math.PI*.5+turn)
      const gap=.783+4.198*r()**2+(number%5===1?3.492*r():0)
      number++
      for(const lot of lots){
        const x=lot.shift-width*.5,z=lot.advance
        const u=here+x*run/width
        if(u>last+4)continue
        // Leave the church, campanile and their back steps clear.
        if(!row&&Math.abs(u-566)<16+lot.w*.5)continue
        const origin={x:place.x+place.nx*x+place.ns*z,
          s:place.s+place.ns*x-place.nx*z,h:place.h,yaw:place.yaw}
        visit(origin,{...lot,u,row})
      }
      cursor+=run+gap/rate(cursor+run)
    }
  }
}
