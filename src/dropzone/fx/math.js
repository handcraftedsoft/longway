export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
export const mix=(a,b,t)=>a+(b-a)*t
export const saturate=x=>clamp(x,0,1)
export function smoothstep(a,b,x){
  const t=saturate((x-a)/((b-a)||1e-9))
  return t*t*(3-2*t)
}
export function hash(n){
  const x=Math.sin(n*127.1+311.7)*43758.5453
  return x-Math.floor(x)
}
export function rng(seed){
  let s=(seed>>>0)||1
  return ()=>{
    s=Math.imul(s^s>>>15,s|1)
    s^=s+Math.imul(s^s>>>7,s|61)
    return ((s^s>>>14)>>>0)/4294967296
  }
}
export function hypot3(a,b){
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
}
export function copy3(v){return [v[0],v[1],v[2]]}
export function add3(a,b,s=1){return [a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s]}
