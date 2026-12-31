import {vec2,vec4,wgslFn} from 'three/tsl'

// Decode sign tags once per vertex. Keep the independently surveyed
// flare (Y) and the paved apron (-Z) additive. Positive Z is tunnel
// coverage. Neither changes aggregate, tyre or repair coordinates.
export function sealState(raw){
  return vec4(raw.x,raw.y.add(raw.z.min(0)),raw.z.max(0),raw.w)
}

// The rolling wear cache follows highway station, while v.y on the
// lakeside lane follows the longer descent. Anchor the cache to the
// same survey on both roads. The lap is exactly 225 cache lengths.
// Avoid blending the opposite edge onto the extra width of the Y.
export const pavementAddress=wgslFn(`
fn pavementAddress(v:vec2f,z:f32,chart:f32,axle:f32,survey:f32)->vec4f{
  // The selector is constant over the mesh. Switching coordinate
  // systems within a primitive breaks the page's implicit derivatives.
  let lario=survey>.5;
  let along=select(v.y,chart%144.-z,lario);
  let edge=1.-smoothstep(3.53,3.94,abs(v.x));
  let resident=1.-smoothstep(48.,58.,abs(z-axle));
  // The shared seal clips the first stroke at u≈30 m to a small
  // triangle. Start in the gap before the first full warning dash.
  let centre=select(1.,step(32.,v.y),lario);
  return vec4f(v.x*.125+.5,along/144.,select(1.,edge*resident,lario),centre);
}`)

// Match the BC4 encoder on GPUs using the uncompressed fallback.
export const wearRoughness=wgslFn(`
fn wearRoughness(c:vec4f)->f32{
  return saturate(.824-c.g*.251-c.b*.078+(c.a-.5)*.19);
}`)

// The road strip, its reflected image in the body and rubber laid on
// it share one survey. Rotate each layer a little differently, with
// an integral number of aggregate repeats at every 2880 m UV reset.
export const stoneMap=v=>vec2(v.x.mul(.232).add(v.y.mul(101/2880)),v.y.mul(605/2880).sub(v.x.mul(.092)))
export const chipMap=v=>vec2(v.x.mul(.548).add(v.y.mul(490/2880)),v.y.mul(1495/2880).sub(v.x.mul(.22)))
export const sealMap=v=>vec2(v.x.mul(1549/2880).add(v.y.mul(171/2880)),v.y.mul(1549/2880).sub(v.x.mul(171/2880)))
