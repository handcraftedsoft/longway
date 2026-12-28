// Cross section of the in-game massif. Intersect its triangles with the
// vertical plane through the camera and the projected solar centre.
// Check the first hit against the renderer's depth in that direction.
import {session} from './browser.mjs'
import {initial} from '../../src/drive.js'
import {Director} from '../../src/director.js'
import {mountainGrid,ridgeLines,COUNT,U,V} from '../../src/mountain-grid.js'
import fs from 'node:fs'
import {root} from './shots.mjs'
import assert from 'node:assert/strict'
import {Vector3,PerspectiveCamera} from 'three/webgpu'
import {halton} from '../../src/develop.js'
import {frameCar} from '../../src/lens.js'
const dir=root+'/plates'
const s=29680
if(!process.argv.includes('--cached'))await session(async(page,check)=>{
  const v=initial(s),shot=new Director(3).frame(v,1/30).shot
  const data=await page.evaluate(async pose=>{
    await at(pose.v.s)
    setLayers()
    for(let i=0;i<6;i++)await expose(pose,{cut:!i,save:false})
    for(let i=1;i<=16;i++)await expose(pose,{n:16,freeze:i,save:false})
    const {x,y,peak}=await sunPeak()
    const {camera,light,renderer}=lab.world,tex=lab.temporal.image
    const view=light.dir.value.clone().normalize()
    const forward=camera.getWorldDirection(view.clone())
    const {bytes,near,far}=await depth()
    const D=new Float32Array(Uint8Array.fromBase64(bytes).buffer)[1920*y+x]
    const pixel=await renderer.readRenderTargetPixelsAsync(tex,x,y,1,1)
    const rgba=Array.from(new Float16Array(pixel.buffer,pixel.byteOffset,4))
    const length=near/(near/far+(1-near/far)*D)/view.dot(forward)
    return {eye:camera.position.toArray(),view:view.toArray(),chart:light.chart.value,
      axle:light.axle.value.toArray(),x,y,peak,rgba,D,length}
  },{v,shot})
  check()
  fs.writeFileSync(dir+'/sight.json',JSON.stringify(data))
})
const pose=JSON.parse(fs.readFileSync(dir+'/sight.json'))
console.log(pose)
const heights=new Uint16Array(fs.readFileSync('public/terrain/massif.bin').buffer)
const {xyz,centres,boxes,clusters}=mountainGrid(heights,false),bits=ridgeLines(heights)
const eye=new Vector3(...pose.eye),dirToSun=new Vector3(...pose.view)
const v=initial(s),shot=new Director(3).frame(v,1/30).shot
v.origin=pose.chart
const cam=new PerspectiveCamera(36,16/9,.059,41000)
frameCar(cam,v,shot)
assert.ok(cam.position.distanceTo(eye)<.0001)
const projected=eye.clone().add(dirToSun).project(cam)
assert.equal(Math.floor((1+projected.x)*960),pose.x)
assert.equal(Math.floor((1-projected.y)*540),pose.y)
// Trace the actual last sample of this pixel, including the game's
// projection jitter. An unjittered solar ray hits a different triangle.
cam.setViewOffset(1920,1080,halton(16,2)-.5,halton(16,3)-.5,1920,1080)
const sun=new Vector3((pose.x+.5)/960-1,1-(pose.y+.5)/540,.5).unproject(cam).sub(eye).normalize()
const forward=cam.getWorldDirection(new Vector3())
const measured=pose.length*dirToSun.dot(forward)/sun.dot(forward)
const axis=new Vector3(sun.x,0,sun.z).normalize(),across=new Vector3(-axis.z,0,axis.x)
const cos=axis.dot(sun),tan=sun.y/cos
const sections=[],hits=[]
for(let k=0;k<clusters;k++){
  const dz=pose.chart-32400*Math.floor((centres[k*COUNT]+pose.chart-pose.axle[2])/32400+.5)
  const mid=new Vector3().fromArray(boxes,k*8).sub(eye)
  mid.z+=dz
  const radius=Math.hypot(boxes[k*8+4],boxes[k*8+6])
  if(Math.abs(mid.dot(across))>radius||mid.dot(axis)<-radius)continue
  const points=Array.from({length:COUNT},(_,i)=>{
    const p=new Vector3().fromArray(xyz,3*(k*COUNT+i)).sub(eye)
    p.z+=dz
    return {distance:p.dot(axis),side:p.dot(across),height:p.y}
  })
  const mask=boxes[k*8+3]
  const address=(x,y)=>{
    const foldU=(y===0&&mask&1)||(y===V&&mask&2)
    const foldV=(x===0&&mask&4)||(x===U&&mask&8)
    return (foldU?x&~1:x)+(U+1)*(foldV?y&~1:y)
  }
  function triangle(...indices){
    const cross=[]
    for(let j=0;j<3;j++){
      const a=points[indices[j]],b=points[indices[(j+1)%3]]
      if((a.side<0)===(b.side<0))continue
      const q=a.side/(a.side-b.side)
      cross.push([a.distance+q*(b.distance-a.distance),a.height+q*(b.height-a.height)])
    }
    if(cross.length!==2)return
    const [[x,y],[xx,yy]]=cross.sort((a,b)=>a[0]-b[0])
    if(xx<0||xx-x<1e-5)return
    sections.push([[x,y],[xx,yy]])
    const h=y-x*tan,H=yy-xx*tan
    if(h*H<=0){
      const t=x+(xx-x)*h/(h-H)
      if(t>0)hits.push({t,length:t/cos,y:t*tan,k,indices})
    }
  }
  for(let y=0;y<V;y++)for(let x=0;x<U;x++){
    const a=address(x,y),b=address(x+1,y),c=address(x,y+1),d=address(x+1,y+1)
    const ridge=(bits[k*V+y]>>>x)&1
    triangle(a,b,ridge?d:c);triangle(c,ridge?a:b,d)
  }
}
hits.sort((a,b)=>a.t-b.t)
sections.sort((a,b)=>a[0][0]-b[0][0])
const nearest=hits[0]
console.log('Depth along pixel ray',measured,'first mesh hit',nearest)
assert.ok(nearest&&Math.abs(nearest.length-measured)<1)
assert.equal(pose.rgba[3],1)
fs.writeFileSync(dir+'/section.json',JSON.stringify({pose,measured,nearest,tan,sections:sections.filter(([p])=>p[0]<5800)}))
