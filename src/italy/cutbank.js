// Skirt of exposed dolostone behind the refuge. Follow the same triangle
// contact surface as the boulders and bury the ends in the snow. The
// local expansion stops at the edge of the terrace above the car park.
import {footing} from '../footing.js'
import {band,noise,hash,route,TILE,LENGTH,mod,smooth} from '../route.js'
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

export function cutbank(m,tile){
  const start=tile.id*TILE
  if(mod(start,LENGTH)!==13860)return
  const contact=footing(tile.ground,tile.id)
  const rows=363,cols=44
  m.layer='trim'
  m.grid(rows,cols,P.schist,(i,j)=>{
    const anchor=i*347+j*601
    const d=.46+i*.397+.129*(hash(anchor)-.5)
    const s=start+d
    const crown=noise(.129*d,8.17)
    const x=3429.81+j*.351+3.82*(crown-.5)+.175*(hash(anchor+137)-.5)
    const p=contact(s,x-route(s).x)
    const u=x-3436
    const face=band(1.81,21.66,113.2,141.9,d)*band(-5.74,-2.61,3.6,7.61,u)
    // Two joint directions cross folded, broken beds. Leave gaps
    // between the wedges for the original snow and loose scree.
    const vein=noise(.091*d+u*.067,.129*u)
    const dip=p.y+.32*d+4.7*vein+.83*noise(d*.68,u*.34)
    const plane=.833*d-.41*u+8.18*noise(d*.113,u*.057)+2.9*noise(u*.313,d*.642)
    const joint=1.-Math.abs(Math.sin(plane*1.13))
    const foot=Math.abs(Math.sin(1.27*dip))
    const ledge=smooth(.18,.42,foot)
    const wear=noise(1.313*d,u*.672)
    const fractured=noise(d*.269-u*.153,u*.31)
    const shelf=noise(.547*d,.398*u)
    const depth=.427*ledge+.857*shelf+1.113*fractured+.534*vein-.7*joint
    const breakage=.306*wear+.321*hash(anchor+16)-.346
    const amount=face*((depth-1.48)*1.18+breakage)-1.3*(1.-face)
    const y=p.y+.616*amount+.457*breakage
    const colour=.282+.289*ledge+.306*wear+.197*foot-.306*joint+.288*fractured
    const tone=dim(vein>.79?0x504a46:0x414142,colour)
    return [[p.x-.61*amount,y,-d],(d+.7*u)*.135,(.61*p.y+.69*u)*.153,tone]
  })
  m.layer='structure'
}
