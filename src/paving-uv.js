import {vec2} from 'three/tsl'

// The road strip, its reflected image in the body and rubber laid on
// it share one survey. Rotate each layer a little differently, with
// an integral number of aggregate repeats at every 2880 m UV reset.
export const stoneMap=v=>vec2(v.x.mul(.232).add(v.y.mul(101/2880)),v.y.mul(605/2880).sub(v.x.mul(.092)))
export const chipMap=v=>vec2(v.x.mul(.548).add(v.y.mul(490/2880)),v.y.mul(1495/2880).sub(v.x.mul(.22)))
export const sealMap=v=>vec2(v.x.mul(1549/2880).add(v.y.mul(171/2880)),v.y.mul(1549/2880).sub(v.x.mul(171/2880)))
