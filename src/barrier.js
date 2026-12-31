import {wingLength,throatLength} from './bridge-profile.js'
// One stick spans four metres. Use the same test across chunk boundaries
// for placement, the flared terminal and the nearest sight post.
export function barrier(r,side){
  // Leave the level pull-in by the priority sign clear. The narrowing
  // has its own continuous two-sided guard, beginning at the wing nose.
  if(r.crossing){
    const distance=Math.max(r.crossing.from-r.d,r.d-r.crossing.to)
    // A normal pressing runs four metres past its survey post before
    // the 4.25 m buried terminal. Leave the priority bay clear of both.
    if(distance>=wingLength&&distance<Math.max(throatLength,wingLength+16))return false
  }
  return r.tunnel<.02&&(
    side>0&&r.lake>.61&&r.shore<39||
    side<0&&r.coast>.46&&r.beach<.595||
    !!r.crossing&&r.d>=r.crossing.from-4&&r.d<r.crossing.to+4
  )
}

// A four metre pressing followed by a flared and buried terminal.
// Keep the collision centre and visual profile tied to these dimensions.
export const railOffset=3.779
export function railEnd(t){
  return {width:railOffset+.86*t*t,height:.603-.922*t*t,reach:4.25*t}
}
