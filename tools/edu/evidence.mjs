// Derive the actual diagram coordinates, asset counts and annotations.
// Keep the video copy honest if this is rerun against a changed asset.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {Vector3,PerspectiveCamera} from 'three/webgpu'
import sharp from 'sharp'
import {root,take,rate,fps} from './shots.mjs'
import {mountainGrid,ridgeLines,U,V,COUNT,BLOCK} from '../../src/mountain-grid.js'
import {frameCar} from '../../src/lens.js'
import {sealHeight,sealSteps} from '../../src/road-profile.js'
import {route,LENGTH,chapters} from '../../src/route.js'
import {rollingRadius} from '../../src/stance.js'
import {exposure} from '../../src/optics.js'
import {shaftRPM,ratios,inputTeeth} from '../../src/gearbox.js'
import {pineModel} from '../../src/pine.js'
import {halton} from '../../src/develop.js'
import cuts from '../../src/engine-cuts.json' with {type:'json'}
import {wheelbase} from '../../src/steering.js'
const plates=root+'/plates'
fs.mkdirSync(plates,{recursive:true})
const h=new Uint16Array(fs.readFileSync('public/terrain/massif.bin').buffer)
const {xyz,clusters}=mountainGrid(h,false)
const bits=ridgeLines(h)
const {v,shot}=take('hero').at(-1)
const camera=new PerspectiveCamera(36,16/9,.059,41000)
frameCar(camera,v,shot)
const point=(k,u,v)=>new Vector3().fromArray(xyz,3*(k*COUNT+v*(U+1)+u))
const screen=p=>{
  const q=p.clone().project(camera)
  return [(q.x+1)*960,(1-q.y)*540]
}
const k=853,col=20,row=40
const verts=[],rows=[]
for(let j=0;j<=V;j++)for(let i=0;i<=U;i++)verts.push(point(k,i,j).toArray())
for(let i=0;i<V;i++)rows.push(bits[k*V+i])
const corners=[[0,0],[1,0],[0,1],[1,1]].map(([dx,dy])=>point(k,col+dx,row+dy).y)
const stored=[0,1,33,34].map(i=>h[k*BLOCK+4+row*33+col+i])
assert.deepEqual(corners,[2856,2851.75,2854,2855.25])
assert.deepEqual(stored.map(n=>n/16-128),corners)
assert.equal((bits[k*V+row]>>>col)&1,1)
assert.equal(clusters,1218)
const peak=screen(point(k,18,27))
assert.ok(Math.abs(peak[0]-1145)<1&&Math.abs(peak[1]-125)<1)
const patch={k,verts,rows,col,row,corners,stored,peak,box:verts.map(a=>screen(new Vector3(...a)))}
const ribbon=[...sealSteps.slice(1).reverse().map(x=>-x),...sealSteps].map(x=>[x,sealHeight(x)*1000])
assert.equal(sealHeight(0)-sealHeight(3.25),.039)
const profile=Array.from({length:1081},(_,i)=>{const r=route(i*LENGTH/1080);return [r.x,r.h]})
const car=fs.readFileSync('public/models/targa.glb')
const glb=JSON.parse(car.toString('utf8',20,20+car.readUInt32LE(12)))
const tris=glb.meshes.flatMap(o=>o.primitives).reduce((n,p)=>n+glb.accessors[p.indices].count/3,0)
const fir=pineModel(2)
assert.deepEqual([tris,wheelbase,fir.index.length/3,fir.far.length/3],[557590,2.268,2000,536])
const offset=Array.from({length:32},(_,i)=>[halton(i+1,2)-.5,halton(i+1,3)-.5])
const angle=18*exposure/rollingRadius
const wheel={rollingRadius,exposure,distance:18*exposure,degrees:angle*180/Math.PI,checks:Math.trunc(27*angle)}
assert.deepEqual([rollingRadius,exposure,wheel.distance,angle.toFixed(3),wheel.checks],[.314,1/48,.375,'1.194',32])
assert.equal(LENGTH,32400)
const rpm=[shaftRPM(4,18),shaftRPM(3,18)]
const teeth=[4,3].map(n=>[Math.round(ratios[n]*inputTeeth[n]),inputTeeth[n]])
assert.deepEqual(teeth,[[25,26],[28,23]])
const asset='public/textures/seal.webp'
const info=await sharp(asset).metadata()
assert.deepEqual([info.width,info.height,info.channels],[2048,2048,3])
for(const [i,name] of ['red','green','blue','packed'].entries()){
  const img=sharp(asset).extract({left:763,top:372,width:196,height:196})
  if(i<3)img.extractChannel(i)
  await img.png().toFile(plates+'/'+name+'.png')
}
const sprays='public/textures/sprays.webp'
const spray=await sharp(sprays).metadata()
assert.equal(spray.hasAlpha,true)
await sharp(sprays).extract({left:0,top:0,width:768,height:768}).extractChannel(3).png().toFile(plates+'/needles.png')
const sound=execFileSync('ffmpeg',['-v','error','-i','public/sound/flat-four.flac','-f','f32le','-ac','1','-ar','32000','pipe:1'],{maxBuffer:1e7})
const mono=new Float32Array(sound.buffer,sound.byteOffset,sound.length/4)
const loops=Object.entries(cuts).filter(([,c])=>c.length===3).map(([name,[s,d,rpm]])=>{
  const mid=Math.round((s+d/2)*32000)
  const shape=Array.from({length:800},(_,i)=>mono[mid-1280+Math.floor(i*3.2)])
  return {name,rpm,shape}
})
assert.equal(loops.length,8)
assert.deepEqual(['low','cruise','pulling','high'].map(name=>cuts[name][2]),[1500,2400,3000,4200])
const evidence={patch,ribbon,profile,chapters,tris,offset,wheel,rpm,teeth,loops}
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
if(process.argv.includes('--all')){
  // Confirm the attachments used for the labelled insets, then check
  // that each reveal changes the image and the last one returns to the
  // original still. The game can vary the grain between exposures.
  for(const [path,w,h] of [
    [plates+'/faces.png',3072,512],[root+'/motion/cabin/0000-rear.png',619,170],
    [root+'/motion/cabin/0000-wing.png',220,220],
    ...Array.from({length:6},(_,i)=>[plates+'/cube'+i+'.png',512,512])
  ]){
    const {width,height}=await sharp(path).metadata()
    assert.deepEqual([width,height],[w,h],path)
  }
  let previous
  for(const name of ['land','ribbon','wire','build0','build1','build2','build3','build4','hero']){
    const current=await sharp(plates+'/'+name+'.png').removeAlpha().raw().toBuffer()
    assert.equal(current.length,1920*1080*3)
    if(previous){
      let d=0
      for(let j=0;j<current.length;j++)d+=Math.abs(previous[j]-current[j])
      const delta=d/current.length
      console.log(name,'mean change (0–255)',delta.toFixed(3))
      assert.ok(name==='hero'?delta<1:delta>.3,'Inspect the frame reveal at '+name)
    }
    previous=current
  }
  // Depth is the reversed-Z attachment, never reconstructed from RGB.
  const {near,far}=read(plates+'/lens.json')
  const depth=new Float32Array(fs.readFileSync(plates+'/depth.f32').buffer)
  const metres=d=>near/(near/far+(1-near/far)*d)
  assert.equal(depth.length,1920*1080)
  const pixels=Buffer.alloc(depth.length*3)
  const ramp=[[8,15,35],[38,75,116],[75,147,178],[103,229,213],[253,226,166]]
  for(let i=0;i<depth.length;i++){
    if(depth[i]===0){pixels.set([9,14,33],i*3);continue}
    const t=Math.max(0,Math.min(3.9999,4-4*Math.log(metres(depth[i])/3)/Math.log(15000/3)))
    const j=Math.floor(t)
    for(let c=0;c<3;c++)pixels[i*3+c]=Math.round(ramp[j][c]+(ramp[j+1][c]-ramp[j][c])*(t-j))
  }
  await sharp(pixels,{raw:{width:1920,height:1080,channels:3}}).png().toFile(plates+'/z.png')
  evidence.probes=[[1145,138],[769,839]].map(([x,y])=>({x,y,metres:metres(depth[1920*y+x])}))
  console.log('Eye depths',evidence.probes)
  assert.ok(evidence.probes[0].metres>9600&&evidence.probes[0].metres<12100)
  assert.ok(evidence.probes[1].metres>7&&evidence.probes[1].metres<9)
  for(const name of ['before','current'])evidence[name]=read(plates+'/'+name+'.json')
  evidence.section=read(plates+'/section.json')
  const sample=(name,s)=>evidence[name].find(m=>m.s===s)
  const old=sample('before',29680),now=sample('current',29680)
  assert.deepEqual([old.x,old.y],[now.x,now.y])
  assert.deepEqual([now.x,now.y],[evidence.section.pose.x,evidence.section.pose.y])
  assert.ok(old.peak>60&&now.peak<2,'The ridge comparison no longer demonstrates occlusion')
  assert.ok(Math.abs(sample('before',29840).peak-sample('current',29840).peak)<.5,'Clear sun control changed')
  assert.ok(Math.abs(evidence.section.nearest.length-evidence.section.measured)<1)
  const keys=['hero','survey','sun','slow','hand','tach','drive']
  for(const k of keys)evidence[k]=read(root+'/motion/'+k+'/data.json').map(({v,knob,distance,sun,target})=>({
    rpm:v.rpm,speed:v.speed,gear:v.gear,s:v.s,clutch:v.clutch,kick:v.kick,blip:v.blip,progress:v.shift,knob,target,distance,sun,surge:v.surge
  }))
  const {drive,hand,tach,slow}=evidence
  assert.ok(evidence.sun.every(f=>Number.isFinite(f.sun?.peak)))
  assert.ok(evidence.sun[0].sun.peak<2&&evidence.sun.at(-1).sun.peak>80)
  for(const take of [drive,hand,tach,slow])assert.equal(take.length,11*fps)
  assert.deepEqual(drive.map(({gear},i)=>[i,gear]).filter(([i,g])=>!i||drive[i-1].gear!==g),
    [[0,4],[104,0],[110,3],[223,0],[229,4]])
  const mount=read(root+'/motion/mount/data.json')
  assert.equal(mount.length,slow.length)
  for(const [j,{v,shot}] of mount.entries()){
    assert.equal(v.surge,slow[j].surge)
    assert.equal(v.rpm,slow[j].rpm)
    assert.ok(shot.cockpit)
    assert.ok(Math.abs(shot.back-.253-v.surge)<1e-10)
  }
  for(let i=0;i<drive.length;i++){
    assert.equal(drive[i].rpm,hand[i].rpm)
    assert.equal(drive[i].gear,hand[i].gear)
    assert.equal(drive[i].gear,tach[i].gear)
    assert.equal(drive[i].rpm,tach[i].rpm)
  }
  for(let j=0;j<slow.length;j+=8)assert.ok(Math.abs(slow[j].rpm-drive[85+j/8].rpm)<1e-5)
  const recording=new Float32Array(fs.readFileSync(root+'/motion/drive/game.f32').buffer)
  assert.equal(recording.length,rate*2*11)
  evidence.peaks=Array.from({length:1320},(_,i)=>{
    let power=0
    for(let n=i*800;n<i*800+800;n++)power+=recording[n]**2
    return Math.sqrt(power/800)
  })
  console.log('Sun',evidence.before,evidence.current)
}
console.log({peak,corners,stored,clusters,tris,wheel,rpm})
fs.writeFileSync(root+'/facts.json',JSON.stringify(evidence))
