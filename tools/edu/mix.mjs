// Stereo edit using the project's own four radio masters, raw flat-four
// bank and Web Audio renders. No time stretching or external soundtrack.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {scenes,solos,length} from './timeline.mjs'
import {root,rate,fps} from './shots.mjs'
import cuts from '../../src/engine-cuts.json' with {type:'json'}

const db=n=>10**(n/20)
const decibels=v=>20*Math.log10(Math.max(v,1e-9))
const scene=name=>scenes.find(s=>s.key===name)
const clamp=n=>Math.min(Math.max(0,n),1)
const step=x=>{x=clamp(x);return x*x*(3-2*x)}
const raw=b=>new Float32Array(b.buffer,b.byteOffset,b.byteLength/4)
const bus=new Float32Array(rate*2*length)
const cueList=[]
function audio(name,channels=2){
  return raw(execFileSync('ffmpeg',['-v','error','-i','public/sound/'+name,'-vn','-ar',String(rate),
    '-ac',String(channels),'-f','f32le','pipe:1'],{maxBuffer:64*1024**2}))
}
function add(title,source,start,duration,{offset=0,gain=0,fadeIn=.7,fadeOut=.8,channels=2,gainAt=null}={}){
  const count=Math.round(rate*duration),base=Math.round(start*rate),begin=Math.round(offset*rate)
  assert.ok((begin+count)*channels<=source.length,title+' longer than source')
  assert.ok((base+count)*2<=bus.length,title+' is past the end')
  const factor=db(gain),incoming=rate*fadeIn,outgoing=rate*fadeOut
  for(let n=0;n<count;n++){
    const attack=n>=incoming?1:Math.sin(Math.PI*.5*n/incoming)
    const back=count-1-n
    const release=back>=outgoing?1:Math.sin(Math.PI*.5*back/outgoing)
    const level=factor*attack*release*(gainAt?gainAt(n/rate):1)
    for(let j=0;j<2;j++)bus[2*(base+n)+j]+=source[channels*(begin+n)+j%channels]*level
  }
  cueList.push({title,start,duration,offset,fadeIn,fadeOut,gain})
}
const soloStart=scene('engine').start
const live=scene('concert').start
const returnMusic=scene('stack').start
// The first note rises out of the road. Equal-power overlaps join tracks.
// Ease out of the music during the four solo excerpts. Leave only the
// cockpit mix at the real-time shifts.
add('Slow Water',audio('drift.mp3'),1.35,125.95,{gain:.55,fadeIn:3.5,fadeOut:6.7})
add('Through the Pines',audio('needles.mp3'),120.6,132.95,{gain:1.1,fadeIn:6.7,fadeOut:5.55})
add('Above the Pass',audio('pass.mp3'),248,live-248,{offset:15.93,gain:0,fadeIn:5.55,fadeOut:3.2,
  gainAt:t=>1-.865*step((t+248-soloStart+2.8)/4)})
add('Afterglow',audio('ebb.mp3'),returnMusic-.68,length-returnMusic+.68,{offset:126.95-(length-returnMusic+.68),
  gain:.8,fadeIn:2.47,fadeOut:4.42})

const engine=audio('flat-four.flac',1)
for(const {name,start,duration} of solos){
  const [begin,len,rpm]=cuts[name]
  assert.ok(len>duration)
  const offset=begin+(len-duration)/2
  const piece=engine.subarray(Math.round(offset*rate),Math.round((offset+duration)*rate))
  let energy=0
  for(const v of piece)energy+=v*v
  // Match excerpt levels, including a small correction for the much
  // quieter low-frequency take at equal RMS.
  const gain=-21-decibels(Math.sqrt(energy/piece.length))+({low:1.8,cruise:-.45}[name]??0)
  add(name+' at '+rpm+' rpm',engine,soloStart+start,duration,{offset,gain,channels:1,fadeIn:.091,fadeOut:.113})
}

const game=[
  ['opening','hero',3.45,0,.16,2.82],['route','survey',-3.2,0,1.6,1.8],
  ['sun','sun',.4,0,1.5,1.84],['front','front',1.2,0,.8,1.6],
  ['mirror','cabin',3.1,0,1.05,1.33],['forest','pines',-.95,0,.93,1.21],
  ['spin','side',1.5,0,1.37,1.58],['concert','drive',7.1,0,.12,.49],
  ['cockpit','valley',4.3,0,1.27,.92],['chase','mist',-.1,30,.81,1.06],
  ['drone','lake',-3.2,30,1.4,1.17],['end','coast',1,0,.81,4.56]
]
for(const [key,take,gain,frames,fadeIn,fadeOut] of game){
  const {start,duration}=scene(key)
  const source=raw(fs.readFileSync(root+'/motion/'+take+'/game.f32'))
  add('Web Audio / '+take,source,start,duration,{offset:frames/fps,gain,fadeIn,fadeOut})
}
// A little road noise carries over the musical rest in the reflection
// study. Bring the quiet cruising cabin back just before the live shifts.
add('Tasman Valley / ambience',raw(fs.readFileSync(root+'/motion/front/game.f32')),
  scene('cube').start+3.1,9.65,{gain:-4.5,fadeIn:2.55,fadeOut:2.3})
add('Cabin / lead-in',raw(fs.readFileSync(root+'/motion/hand/game.f32')),
  live-1.27,1.57,{offset:.49,gain:1.9,fadeIn:.84,fadeOut:.31})

// Preserve headroom for AAC. Only round off occasional large transients.
let high=0,limited=0
const knee=.763,cap=.843
for(let i=0;i<bus.length;i++){
  const v=bus[i],x=Math.abs(v)
  if(x>knee){
    bus[i]=Math.sign(v)*(knee+(cap-knee)*Math.tanh((x-knee)/(cap-knee)))
    limited++
  }
  if(x>high)high=x
  if(!Number.isFinite(v))throw Error('Invalid PCM at '+i)
}
console.log('Raw peak',decibels(high).toFixed(2),'dBFS, limited',limited,'/',bus.length)
fs.writeFileSync(root+'/mix.f32',Buffer.from(bus.buffer))
fs.writeFileSync(root+'/mix.json',JSON.stringify(cueList,null,2))
