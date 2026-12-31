// Street lettering drawn once at print resolution. The town names and
// firms are fictitious. The upper four cells are photographed materials.
import {facades} from './italian-light.mjs'
import sharp from 'sharp'
import {mkdir,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {rng} from '../src/route.js'
import assert from 'node:assert/strict'
import {pattern as P} from '../src/italy/patterns.js'

const dir='.cache/v3/plates'
await mkdir(dir,{recursive:true})
const w=512,b=8,width=w-2*b
const r=rng(32271)
const panels=[]
const byte=n=>Math.max(0,Math.min(255,Math.round(n)))
async function surface(name,tint,contrast=1,retention=.3,rot=0){
  const file=name+'_diff_1k.jpg'
  const path=dir+'/'+file
  try{await access(path)}catch{
    execFileSync('curl',['-fsSL','--retry','2',
      `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${name}/${file}`,'-o',path])
  }
  const raw=await sharp(path).rotate(rot).resize(width,width).raw().toBuffer()
  let total=0
  for(const v of raw)total+=v
  const mean=total/raw.length
  for(let i=0;i<raw.length;i+=3){
    const l=(raw[i]+raw[i+1]+raw[i+2])/3
    for(let j=0;j<3;j++)raw[i+j]=byte(tint[j]*(1+contrast*(l/mean-1)+(raw[i+j]-l)/mean*retention))
  }
  return raw
}
const linen=await surface('rough_linen',[224,222,216],3.71,.027)
const boards=await surface('old_planks_02',[182,162,145],.871,.291,90)
const door=await surface('rough_pine_door',[132,98,76],.691,.186)
const blinds=await surface('worn_shutter',[166,170,162],.743,0)
panels.push(linen,boards,door,blinds)
const cream='#f6e9c7'
function box(x,y,W,H,fill,stroke='none',n=1){
  return `<rect x="${x}" y="${y}" width="${W}" height="${H}" fill="${fill}" stroke="${stroke}" stroke-width="${n}"/>`
}
function type(x,y,t,size,col,font='Georgia',weight=400,tracking=0,style='normal'){
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="${font}" font-size="${size}" letter-spacing="${tracking}" font-weight="${weight}" font-style="${style}" fill="${col}">${t}</text>`
}
async function panel(drawing,x=1200,y=238,wear=.657){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="${y}">${drawing}</svg>`
  const raw=await sharp(Buffer.from(svg)).resize(width,width,{fit:'fill'}).removeAlpha().raw().toBuffer()
  for(let i=0;i<raw.length;i+=3){
    const value=1+((boards[i+1]/162-1)*.656+(r()-.5)*.183)*wear
    for(let j=0;j<3;j++)raw[i+j]=byte(raw[i+j]*value)
  }
  panels.push(raw)
}
const shops=[
  ['FORNO','pane  e  focaccia','#221913','#f2d89b'],
  ['Gelateria','ARTIGIANALE','#f4e6c9','#8c3028'],
  ['BOTTEGA','formaggi e vini','#54202a',cream],
  ['Osteria','DEL  PESCE','#224242','#ece4c8'],
  ['LIBRERIA','sul lago','#e7d5aa','#243342'],
  ['IL MOLO','ristorante','#224359',cream],
  ['Locanda','BELVEDERE','#722f1f',cream],
  ['PASTA','fresca a mano','#f4dda1','#624023']
]
for(let j=0;j<shops.length;j++){
  const [name,legend,base,color]=shops[j]
  const serifs=j%3!==1
  const top=name.toUpperCase()===name
  await panel(box(0,0,1200,238,base)+box(12,11,1176,216,'none',color,4)+
    box(21,20,1158,198,'none',color,1.74)+
    type(600,137,name,top?121:136,color,serifs?'Georgia':'Times New Roman',700,top?11:3,top?'normal':'italic')+
    type(600,195,legend,38,color,'Arial',400,7)+
    [110,1090].map(x=>`<path d="M${x} 78l14 29 27 12-27 11-14 30-14-30-27-11 27-12z" fill="${color}"/>`).join(''))
}
let chalk=box(0,0,430,702,'#192522')+box(13,13,404,676,'none','#e6e3cf',3)+
  type(215,92,'Oggi',62,cream,'Georgia',400,0,'italic')+
  type(215,137,'AL  PORTO',28,cream,'Georgia',400,6)
for(const [i,line] of ['tagliolini','al limone','risotto al pesce','persico','crostata di pere','espresso'].entries())
  chalk+=type(215,237+i*66,line,36,i%2?'#e1e3d6':'#fcdfaa','Georgia',400,0,'italic')
await panel(chalk+type(215,649,'·     ·     ·',42,cream),430,702,.506)
await panel(box(0,0,460,360,'#eee4d5')+box(10,10,440,340,'none','#214364',13)+
  type(230,84,'LUNGOLAGO',37,'#193452','Georgia',700,6)+type(230,278,'18',202,'#24374c','Georgia',700),460,360)
await panel(box(0,0,728,194,'#e7e2cc')+type(364,149,'CO  1764',133,'#1c2732','Georgia',700,8),728,194)
await panel(box(0,0,680,598,'#ecdfc6')+type(340,133,'TRAGHETTO',73,'#245277','Arial',700,3)+
  type(340,199,'P O R T O   L A R I O',42,'#245277')+
  Array.from({length:7},(_,j)=>type(340,273+j*43,`${(8+j*2+'').padStart(2,'0')}.15       ·       ${(8+j*2+'').padStart(2,'0')}.45`,36,'#273e5e','Arial',400,4)).join(''),680,598)
await panel(box(0,0,800,300,'#eee8dd')+box(11,11,778,278,'none','#334864',6)+
  type(400,113,'PIAZZA',63,'#343637','Georgia',400,12)+type(400,223,'San Marco',111,'#30343e','Georgia',400,1,'italic'),800,300)
// The registration and square plaques are wide enough to share a
// single cell. Keep the bleed and sampling rectangles in district.js
// aligned even at the first and last cells.
assert.equal(panels.length,P.hull-P.linen)
assert.equal(P.timetable-P.linen,15)
await panel(box(0,0,1190,266,'#203d31')+box(8,8,1174,250,'none','#e8cd87',5)+
  type(595,144,'Spremute',163,cream,'Georgia',700,2,'italic')+
  type(595,221,'LIMONI   •   ARANCE',43,'#ebcd78','Arial',600,13),1190,266)
const tiles=await Promise.all(panels.map(async(raw,i)=>{
  const slot=P.linen+i,juice=slot===P.hull,second=juice||slot===P.piazza
  const cell=juice?P.number-P.linen:second?P.registration-P.linen:i
  const h=second||slot===P.registration||slot===P.number?w/2:w
  const left=(cell%4)*w,top=(cell>>2)*w+(second?w/2:0)
  assert.ok(top+h<=4*w&&left+w<=4*w,'craft plate is outside the atlas')
  const input=await sharp(raw,{raw:{width,height:width,channels:3}})
    .resize(width,h-b*2,{fit:'fill'})
    .extend({top:b,bottom:b,left:b,right:b,extendWith:'repeat'}).png().toBuffer()
  return {input,left,top}
}))
const ink=await sharp({create:{width:w*4,height:w*4,channels:3,background:'#fff'}})
  .composite(tiles).removeAlpha().raw().toBuffer()
const size={width:w*4,height:w*4}
const light=facades()
await sharp(ink,{raw:{...size,channels:3}}).joinChannel(light,{raw:{...size,channels:1}})
  .webp({quality:93,alphaQuality:96,effort:5}).toFile('public/textures/botteghe.webp')
