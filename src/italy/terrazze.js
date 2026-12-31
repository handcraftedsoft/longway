import {besideLane} from './kit.js'
import {rng} from '../route.js'

// Organic contour-hugging Varenna hillside layout. Houses cluster tightly
// along curved contour chords with varied 3-6 storey heights, bold forward/back
// setbacks, varied footprints, contour-following rotations, and narrow vertical
// stepped alleys (vicoli) slicing between clusters rather than straight rows.
const fullBelts=[
  [356,784,15.8],
  [364,778,26.2],
  [374,770,37.2],
  [388,758,49.0],
  [404,744,62.0]
]
const compactBelts=[
  [388,764,20.67],
  [405,744,35.81],
  [424,723,50.24]
]
const kinds=['hip','gable','stepped','ridge','turret','dormer','lean','altana','stepped','gable','lean','hip']
export function terraces(line,visit,compact=false){
  const belts=compact?compactBelts:fullBelts
  for(const [row,[first,last,depth]] of belts.entries()){
    const r=rng(29014+row*26119)
    let cursor=first,number=0
    while(cursor<last){
      // Desktop packs 2-5 varied townhouses shoulder-to-shoulder into organic
      // clusters separated by narrow vertical stair lanes (1.7-3.4 m).
      const n=compact?(1+(r()**.68*3|0)):(2+(r()**.76*3.6|0))
      const lots=[]
      let width=0
      for(let i=0;i<n;i++){
        // Mix narrow tall 1-2 bay Lombardy tower houses with wider 3-5 bay palazzi.
        const bays=compact?(2+(r()**1.28*3|0)):(r()<.16?1:2+(r()**1.15*3.2|0))
        const w=compact?bays*(2.38+r()*.56):(bays===1?4.1+r()*1.2:bays*(2.35+r()*.68))
        const d=compact?(6.4+r()*3.3):(5.6+r()*4.6)
        const seed=r()*1e6|0
        // Break the roofline: 3 to 6 floors across the slope, with slender
        // narrow houses often rising 5-6 storeys above adjacent 3-4 storey roofs.
        let levels
        if(compact){
          const maxLevels=row===2?2.46:2.981
          levels=Math.min(5,2+(r()*maxLevels|0))
        }else{
          const roll=r()
          const tallBoost=(bays<=2&&seed%4===0)?1:0
          // Authentic Varenna height spread: mix 2-3 storey cottages, 4 storey
          // townhouses, 5 storey palazzi, and occasional slender 6 storey accents.
          const base=roll<.08&&row<=1?2:roll<.28?3:roll<.66?4:roll<.90?5:6
          levels=Math.min(6,Math.max(2,base+tallBoost-(row===4&&roll>.72?1:0)))
        }
        const form=kinds[seed%kinds.length]
        const shift=width+w*.5
        // Strong forward/back stagger breaks horizontal rows into an organic stack.
        const advance=compact?(r()*1.698-.936):((r()-.48)*5.2+(i%2?.72:-.72))
        // Subtle per-parcel twist on edge/standalone houses follows rocky contours.
        const twist=compact?0:(i===0||i===n-1?(r()-.5)*.18:(r()-.5)*.08)
        lots.push({bays,w,d,levels,shift,form,seed,party:i>0||i<n-1,
          left:i>0&&Math.abs(advance)<1.6,right:i<n-1&&Math.abs(advance)<1.6,advance,twist})
        width+=w-(compact?.12:.22)
      }
      // Contour wave shifts clusters uphill/downhill smoothly across the bay so
      // no two neighboring sections line up along a rigid straight belt.
      const estU=cursor+width*.5
      const contour=compact?0:(4.4*Math.sin(estU*.031+row*1.25)+2.6*Math.cos(estU*.058-row*.8))
      const set=Math.max(13.8,depth+contour+(compact?3.99+(r()-.499)*3.609:1.6+(r()-.48)*5.4))
      const rate=u=>Math.max(.39,1-set*line.at(u).k)
      const run=width/rate(cursor+.5*width/rate(cursor))
      const contourSlope=compact?0:(.13*Math.cos(estU*.031+row*1.25)-.08*Math.sin(estU*.058-row*.8))
      const turn=(r()-.491)*(n===1?.56:compact?.21:.30)+contourSlope
      const here=cursor+.5*run
      const place=besideLane(line.at(here),-set,0,Math.PI*.5+turn)
      const gap=compact?
        (.783+4.198*r()**2+(number%5===1?3.492*r():0)):
        (1.65+1.85*r()**1.6+(number%3===1?1.75*r():0))
      number++
      for(const lot of lots){
        const x=lot.shift-width*.5,z=lot.advance
        const u=here+x*run/width
        if(u>last+5)continue
        // Leave the church, campanile and their immediate court clear in row 0.
        if(!row&&Math.abs(u-566)<16+lot.w*.5)continue
        const origin={x:place.x+place.nx*x+place.ns*z,
          s:place.s+place.ns*x-place.nx*z,h:place.h,yaw:place.yaw+(lot.twist||0)}
        visit(origin,{...lot,u,row})
      }
      cursor+=run+gap/rate(cursor+run)
    }
  }
}
