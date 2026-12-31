import * as T from 'three/webgpu'
import {texture,sampler,wgslFn,vec2,uv,positionWorld} from 'three/tsl'
import {PAGES,soilLayout,SPAN,passSoil} from './sod.js'
import {TILE,mod} from './route.js'

// The contact sheet has one bilinear level. Using its explicit LOD
// lets the far field return before both taps, also on the split page.
const contacts=wgslFn(`
fn contacts(sheet:texture_2d<f32>,sm:sampler,at:vec2f,shift:vec2f,w:f32)->vec2f{
  if(w==0.){return vec2f(0.);}
  return vec2f(textureSampleLevel(sheet,sm,at,0.).r,
    textureSampleLevel(sheet,sm,at+shift,0.).g)*w;
}`)

// Each row maps to a fixed position in road space, independent of camera
// direction, lens cuts and world recentering.
export function shade(renderer,light,compact=false){
  const {width,height}=soilLayout(compact)
  const map=new T.DataTexture(new Uint8Array(width*height*PAGES*2),width,height*PAGES,T.RGFormat)
  map.name='Meadow / crown contact'
  map.wrapT=T.RepeatWrapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  renderer.initTexture(map)
  const gpu=renderer.backend.get(map).texture
  const {device}=renderer.backend
  const seen=[]
  const v=uv(),row=v.y.div(TILE)
  const offset=vec2(light.dir.x,light.dir.z.negate()).mul(.393)
  const depth=positionWorld.z.sub(light.axle.z).abs().smoothstep(87,152).oneMinus()
  let u=v.x.div(SPAN).add(.5),y=row,shadow=offset.div(vec2(SPAN,TILE*PAGES))
  let side=v.x.abs().smoothstep(29,37).oneMinus()
  if(!compact){
    const {from,to,seam,left,span}=passSoil
    const station=light.chart.sub(positionWorld.z)
    const split=station.greaterThanEqual(from).and(station.lessThan(to))
    const hill=v.x.greaterThan(seam)
    // Overlap the masks laterally and clamp each bilinear footprint
    // to its own rows. The following half-page can be 400 m away.
    const half=row.floor().add(hill.select(.5,0))
    const t=row.fract().mul(.5).clamp(1/height,.5-1/height)
    const shifted=t.add(offset.y.div(TILE*2)).clamp(1/height,.5-1/height)
    const delta=vec2(offset.x.div(hill.select(span,SPAN)),shifted.sub(t).div(PAGES))
    shadow=split.select(delta,shadow)
    y=split.select(half.add(t),row)
    side=split.select(v.x.smoothstep(-37,-29).mul(v.x.smoothstep(left+span-19,left+span-4).oneMinus()),side)
    u=split.and(hill).select(v.x.sub(left).div(span),u)
  }
  const st=vec2(u,y.div(PAGES))
  light.imprint=contacts(texture(map),sampler(map),st,shadow,depth.mul(side))
  return (s,corridor)=>{
    const tile=Math.floor(s/TILE)
    for(let i=tile-1;i<=tile+2;i++){
      const page=mod(i,PAGES)
      const image=corridor.get(i)?.sod
      if(!image||seen[page]===image)continue
      seen[page]=image
      device.queue.writeTexture({texture:gpu,origin:[0,page*height,0]},image,{bytesPerRow:width*2},[width,height])
    }
  }
}
