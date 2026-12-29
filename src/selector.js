import {Vector3} from 'three/webgpu'
import {mix,smooth} from './math.js'
import {gate,rail} from './gearbox.js'

// 902 dog-leg gate in body space. -Z is towards the windscreen.
//     R   2   4
//     1   3   5
// Both the gloved hand and the chrome shaft solve from this ball centre.
export const pivot=new Vector3(0,.424,-.132)
export const length=.323,radius=.0275
const slot=[0,1,-1,1,-1,1]

export function knobPosition(v,point){
  const p=v.shift??1
  const from=p<1?v.shiftFrom:v.gear??4
  const to=p<1?v.shiftTo:from
  // Leave the selected slot, traverse ONLY at neutral, then seat the
  // synchroniser. Straight-through changes need no pause across the gate.
  const rails=v.chassis?.rail??rail,slots=v.chassis?.slot??slot
  const same=rails[from]===rails[to]
  const x=.038*mix(rails[from],rails[to],smooth(gate.out,gate.across,p))
  const travel=same?mix(slots[from],slots[to],smooth(gate.grip,gate.in,p)):
    slots[from]*smooth(gate.out,gate.grip,p)+slots[to]*smooth(gate.across,gate.in,p)
  const z=-.014+.044*travel
  return point.set(x,Math.sqrt(length*length-x*x-z*z),z).add(pivot)
}
