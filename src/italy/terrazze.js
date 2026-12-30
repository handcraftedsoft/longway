import {besideLane} from './kit.js'
import {rng} from '../route.js'

// The ridge winds with the road. Lay each tight medieval cluster out along
// a single chord so party walls stay flush shoulder-to-shoulder even on
// the curving bay. Narrow stepped alleys (contrade) or pocket gardens divide
// clusters across five steeply rising Varenna hillside tiers.
const fullBelts=[
  [358,782,16.4],
  [366,776,26.6],
  [376,768,37.4],
  [390,756,48.6],
  [406,742,60.2]
]
const compactBelts=[
  [388,764,20.67],
  [405,744,35.81],
  [424,723,50.24]
]
const kinds=['hip','gable','gable','ridge','lean','hip','gable','ridge','altana','hip']
export function terraces(line,visit,compact=false){
  const belts=compact?compactBelts:fullBelts
  for(const [row,[first,last,depth]] of belts.entries()){
    const r=rng(29014+row*26119)
    let cursor=first,number=0
    while(cursor<last){
      // Desktop packs 3-6 irregular townhouses shoulder-to-shoulder per cluster,
      // separated only by tight stepped alleys (1.6-3.8 m) rather than wide gaps.
      const n=compact?(1+(r()**.68*3|0)):(2+(r()**.72*4|0))
      const lots=[]
      let width=0
      for(let i=0;i<n;i++){
        const bays=2+(r()**1.28*3|0)
        const w=bays*(2.38+r()*.56),d=6.4+r()*3.3
        const seed=r()*1e6|0
        // Authentic Varenna verticality: narrow tall 4-5 storey ochre/madder houses
        // wedged directly beside lower 2-3 storey roofs.
        const tallBonus=(!compact&&bays===2&&seed%3===0)?1:0
        const maxLevels=compact?(row===2?2.46:2.981):(row>=3?3.15:3.45)
        const levels=Math.min(5,2+(r()*maxLevels|0)+tallBonus)
        const form=kinds[seed%kinds.length]
        const shift=width+w*.5
        const advance=compact?(r()*1.698-.936):(r()*2.55-1.28)
        lots.push({bays,w,d,levels,shift,form,seed,party:i>0||i<n-1,
          left:i>0,right:i<n-1,advance})
        width+=w-.12
      }
      const set=depth+(compact?3.99+(r()-.499)*3.609:2.15+(r()-.48)*3.1)
      // d yaw / d u accounts for the greater distance along the
      // outside of the curve. Use the chord midpoint for the scale.
      const rate=u=>Math.max(.39,1-set*line.at(u).k)
      const run=width/rate(cursor+.5*width/rate(cursor))
      const turn=(r()-.491)*(n===1?.52:.21)
      const here=cursor+.5*run
      const place=besideLane(line.at(here),-set,0,Math.PI*.5+turn)
      const gap=compact?
        (.783+4.198*r()**2+(number%5===1?3.492*r():0)):
        (1.55+2.05*r()**1.8+(number%4===2?1.85*r():0))
      number++
      for(const lot of lots){
        const x=lot.shift-width*.5,z=lot.advance
        const u=here+x*run/width
        if(u>last+4)continue
        // Leave the church, campanile and their immediate court clear in row 0.
        if(!row&&Math.abs(u-566)<16+lot.w*.5)continue
        const origin={x:place.x+place.nx*x+place.ns*z,
          s:place.s+place.ns*x-place.nx*z,h:place.h,yaw:place.yaw}
        visit(origin,{...lot,u,row})
      }
      cursor+=run+gap/rate(cursor+run)
    }
  }
}
