// All exports are decoded from the delivered video after muxing.
// --draft is a proof of the contact sheet using canvas JPEGs only.
// Proofs always stay in the cache and cannot become deliverables.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {tc,scenes,length} from './timeline.mjs'
import {root,out,fps} from './shots.mjs'
const draft=process.argv.includes('--draft')
const film=out+'/endless-road-realism.mp4'
const frame=async n=>{
  const rgb=execFileSync('ffmpeg',['-v','error','-nostdin','-threads','3','-ss',(n/fps).toFixed(7),'-i',film,'-an',
    '-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{maxBuffer:1920*1080*3+1024})
  assert.equal(rgb.length,1920*1080*3)
  return sharp(rgb,{raw:{width:1920,height:1080,channels:3}})
}
const proofFiles=draft?await fs.readdir(root+'/proof'):[]
const proof=n=>{
  const {key,start}=scenes.find(s=>n<s.end*fps)
  const match=proofFiles.filter(s=>s.includes('-'+key+'-'))
  const err=s=>Math.abs(parseInt(s.slice(-8,-4))+start*fps-n)
  return sharp(root+'/proof/'+match.sort((a,b)=>err(a)-err(b))[0])
}
const chapter=(name,t)=>Math.round((scenes.find(s=>s.key===name).start+t)*fps)
const shots=[
  ['01-the-southern-alps',chapter('opening',5.6)],
  ['02-one-patch-of-the-peak',chapter('grid',7.63)],
  ['03-the-hidden-sun',chapter('sightline',8.3)],
  ['04-the-912-targa',chapter('shell',8.4)],
  ['05-mirror-cameras',chapter('mirror',6.1)],
  ['06-sixteen-samples',chapter('samples',8.5)],
  ['07-wheel-exposure',chapter('wheel',161/fps)],
  ['08-downshift',chapter('concert',111/fps)],
  ['09-building-the-frame',chapter('stack',204/fps)],
  ['10-lake-pukaki',chapter('chase',5)]
]
if(!draft){
  await fs.mkdir(out+'/stills',{recursive:true})
  for(const [name,n] of shots){
    const image=await frame(n)
    await image.png({compressionLevel:6}).toFile(out+'/stills/'+name+'.png')
    console.log('Still',name,n)
  }
}

const columns=5,rows=8,w=576,h=324,gap=18,margin=46,top=191,stride=h+73
const width=columns*w+(columns-1)*gap+margin*2,height=top+stride*rows+14
const pieces=[]
const svg=[]
const words=(x,y,value,size,colour,weight=600,face='Helvetica Neue',anchor='start')=>svg.push(
  '<text x="'+x+'" y="'+y+
  '" font-size="'+size+'" fill="'+colour+'" text-anchor="'+anchor+'" font-weight="'+weight+
  '" font-family="'+face+', sans-serif">'+value+'</text>')
const white='#f8f9ff',mint='#72eed1',mute='#afbdd4'
const mark=await sharp('public/mark.svg',{density:360}).resize(100,100).png().toBuffer()
pieces.push({input:mark,left:margin,top:48})
words(margin+126,91,'ENDLESS ROAD    /    CONTACT SHEET',30,mint,700)
words(margin+123,152,'How Endless Road draws the Southern Alps',62,white,700)
words(width-margin,92,'1920 × 1080    /    30 fps    /    '+tc(length),32,white,650,'Menlo','end')
words(width-margin,150,'40 evenly spaced frames',31,mute,500,'Helvetica Neue','end')
const frames=[]
for(let j=0;j<rows*columns;j++){
  const n=234+305*j
  frames.push(n)
  const shot=draft?proof(n):await frame(n)
  const thumbnail=await shot.resize(w,h,{fit:'fill',kernel:'lanczos3'}).png().toBuffer()
  const x=margin+j%columns*(w+gap),y=top+Math.floor(j/columns)*stride
  pieces.push({input:thumbnail,left:x,top:y})
  words(x,y+h+42,tc(n/fps),30,mint,620,'Menlo')
  words(x+w-1,y+h+42,'#'+String(j+1).padStart(2,'0'),26,mute,550,'Menlo','end')
}
pieces.push({input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'">'+svg.join('')+'</svg>'),left:0,top:0})
const target=draft?root+'/draft-sheet.jpg':out+'/contact-sheet.jpg'
await sharp({create:{width,height,channels:3,background:'#0b1225'}}).composite(pieces)
  .jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile(target)
if(!draft)await fs.writeFile(root+'/exports.json',JSON.stringify({frames,shots},null,2))
console.log('Contact sheet',target,width,height)
