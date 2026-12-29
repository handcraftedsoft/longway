// Produce a small printed sheet for the refuge, ski room and trailhead.
// Neither the fonts nor the source scans are required in a browser.
import {mkdir,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import sharp from 'sharp'
import {rng} from '../src/route.js'

const src='.cache/v3/plates',w=512,b=8,core=w-2*b
await mkdir(src,{recursive:true})
async function material(name,angle=0){
  const file=name+'_diff_1k.jpg',path=src+'/'+file
  try{await access(path)}catch{
    execFileSync('curl',['-fsSL','--retry','2',
      `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${name}/${file}`,'-o',path])
  }
  return sharp(path).rotate(angle).resize(core,core).removeAlpha().raw().toBuffer()
}
const r=rng(198481)
const boards=await material('stained_pine',90),rough=await material('rough_pine_door')
const cut=await material('old_planks_02',90)
const spruce='#38241a',cream='#ffefcd',navy='#17263c'
const type=(x,y,label,size,ink=cream,face='Georgia',weight=400,ls=0)=>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="${face}" font-size="${size}" letter-spacing="${ls}" font-weight="${weight}" fill="${ink}">${label}</text>`
const rect=(x,y,w,h,colour,stroke='none',n=1)=>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${colour}" stroke="${stroke}" stroke-width="${n}"/>`
const tiles=[]
const byte=x=>Math.max(0,Math.min(255,Math.round(x)))
async function tile(W,H,base,art,fibre=boards,wear=.67){
  const pixels=await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${rect(0,0,W,H,base)+art}</svg>`))
    .resize(core,core,{fit:'fill'}).removeAlpha().raw().toBuffer()
  for(let i=0;i<fibre.length;i+=3){
    const t=.41*fibre[i]+.45*fibre[i+1]+.14*fibre[i+2]
    const factor=1+wear*((t/151-1)*.845+.177*(r()-.5))
    for(let k=0;k<3;k++)pixels[i+k]=byte(pixels[i+k]*factor)
  }
  const i=tiles.length
  const input=await sharp(pixels,{raw:{width:core,height:core,channels:3}})
    .extend({top:b,bottom:b,left:b,right:b,extendWith:'repeat'}).png().toBuffer()
  tiles.push({input,left:i%4*w,top:(i>>2)*w})
}
// Letter masks, including the fine hairlines on the painted whitewash.
await tile(1270,134,'black',type(635,102,'RIFUGIO LE TORRI',97,'white','Georgia',700,6),cut,.15)
await tile(1030,217,spruce,rect(12,10,1006,197,'none','#d6a977',4)+
  type(515,89,'C A M E R E     •     R I S T O R O',44,cream,'Arial',600,1)+
  type(515,173,'Passo delle Torri    ·    2243 m',63,cream,'Georgia'))
await tile(809,211,'#efe5c9',type(405,156,'Bar  •  Caffè',126,spruce,'Georgia',700),cut,.414)
const special=['Canederli in brodo','Polenta e funghi','Tagliatelle al ragù','Strudel di mele','','Vin brulé','Cioccolata calda']
await tile(595,930,'#202834',type(297,103,'Oggi',76)+rect(64,148,468,4,'#cfb37c')+
  special.map((s,i)=>type(297,245+86*i,s,42,'#f4efe4')).join('')+
  type(297,858,'BUON APPETITO',27,'#cfb37c','Arial',700,6),rough,.365)
await tile(315,438,'#fff7f0',rect(0,0,315,172,'#932b21')+rect(134,18,48,136,'white')+
  rect(90,62,136,48,'white')+type(158,249,'S O S',67,navy,'Arial',700)+
  type(158,377,'112',116,navy,'Arial',700),rough,.19)
await tile(620,273,'#f0ecda',type(310,113,'DEPOSITO SCI',66,navy,'Arial',700,3)+
  type(310,222,'SKIRAUM   →',73,navy,'Arial',700,2),cut,.311)
await tile(300,416,'#233e33',rect(6,6,288,404,'none',cream,4)+type(150,73,'APERTO',51)+
  type(150,172,'8.00 – 18.00',44)+type(150,268,'CUCINA',31)+type(150,337,'11.00 – 15.00',34),cut,.37)
await tile(800,900,'#dbad7a','',boards,1.52)
await sharp({create:{width:4*w,height:2*w,channels:3,background:'#faf3e7'}})
  .composite(tiles).webp({quality:93,effort:5}).toFile('public/textures/albergo.webp')
