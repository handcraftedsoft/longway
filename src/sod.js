// Two surface masks follow the positions of individual crowns. R measures
// ground contact, G stores undergrowth density for short directional shade.
import {TILE,LENGTH,mod} from './route.js'
export const SOIL_W=512,SOIL_H=960,SPAN=80,PAGES=4
// The phone retains the same 80 by 180 m plot and all of its roots.
// Rasterize directly into a smaller stamp field in the worker. The
// peak includes up to 18 CPU tiles as well as four texture pages.
export function soilLayout(compact){
  return compact?{width:SOIL_W/2,height:SOIL_H/2}:{width:SOIL_W,height:SOIL_H}
}
// The climb folds back across the same terrain row several times.
// On the eight graded tiles split a page lengthwise. The lower half
// follows the original road. The upper half reaches all four turns.
export const passSoil={from:73*TILE,to:81*TILE,left:24,span:414,seam:32}
export function imprint(stamps,compact=false,id=0){
  const explicit=typeof compact==='number'
  const {width,height}=explicit?{width:compact,height:id}:soilLayout(compact)
  const data=new Uint8Array(width*height*2)
  const s=explicit?-1:mod(id*TILE,LENGTH)
  const split=!explicit&&!compact&&s>=passSoil.from&&s<passSoil.to
  const rows=split?height/2:height
  stamp(stamps,data,width,rows,0,-SPAN/2,SPAN)
  if(split)stamp(stamps,data,width,rows,rows,passSoil.left,passSoil.span)
  return data
}
function stamp(stamps,data,width,height,base,left,span){
  const sx=width/span,sy=height/TILE
  for(let i=0;i<stamps.length;i+=4){
    const u=(stamps[i]-left)*sx-.5
    const v=stamps[i+1]*sy-.5
    const r=Math.min(4.3,stamps[i+2])
    const seed=stamps[i+3]
    const rx=.68+sx*r,ry=.68+sy*r
    const l=Math.max(0,Math.floor(u-rx)),t=Math.max(0,Math.floor(v-ry))
    const rr=Math.min(width-1,Math.ceil(u+rx)),b=Math.min(height-1,Math.ceil(v+ry))
    for(let y=t;y<=b;y++){
      const dy=(y-v)/ry
      let k=((y+base)*width+l)*2
      for(let x=l;x<=rr;x++,k+=2){
        const dx=(x-u)/rx
        const a=1-dx*dx-dy*dy
        if(a<0)continue
        const w=a*a*seed
        data[k]=Math.round(data[k]+(255-data[k])*w)
        data[k+1]=Math.round(data[k+1]+(255-data[k+1])*a*seed*Math.min(1,r*1.731))
      }
    }
  }
}
