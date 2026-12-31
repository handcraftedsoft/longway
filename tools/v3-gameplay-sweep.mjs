import {browserForWorld,openCar,checkExposure,stops,views as VIEWS} from './v3-witness.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
import {mkdirSync,writeFileSync,appendFileSync,existsSync,readFileSync} from 'node:fs'

const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4196/'
const TAG=process.env.TAG||'00-baseline'
const OUT='.cache/v3/views/'+TAG
const SWEEP=OUT+'/sweep'
const COMP='.cache/v3/comparison'
mkdirSync(SWEEP,{recursive:true})
mkdirSync(COMP,{recursive:true})

const STOPS=stops()

// Measure % of non-sky pixels crushed below luma < 8 (Rec.709).
// Sky exclusion: top 40% of image where B > R + 12 and luma > 70.
// For Driver view, exteriorCrushPct masks cleanly to the unobstructed central
// windscreen opening (x in [30%, 67%], y in [10%, 47%]) excluding A-pillars,
// mirror housing, headliner, and black dash cowl.
async function measureShadowCrush(bytes,viewId){
  const {data,info}=await sharp(bytes).raw().toBuffer({resolveWithObject:true})
  const {width,height,channels}=info
  assert.deepEqual([width,height],[1920,1080])
  const skyLimit=Math.floor(height*0.40)
  const extX0=viewId==='driver'?Math.floor(width*0.30):0
  const extX1=viewId==='driver'?Math.floor(width*0.67):width
  const extY0=viewId==='driver'?Math.floor(height*0.10):0
  const extY1=viewId==='driver'?Math.floor(height*0.47):Math.floor(height*0.55)
  let nonSky=0,crushed=0,extNonSky=0,extCrushed=0,bright=0,total=0
  for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
      const k=(y*width+x)*channels
      const r=data[k],g=data[k+1],b=data[k+2]
      const luma=0.2126*r+0.7152*g+0.0722*b
      if(luma>=242)bright++
      total+=luma
      if(y<skyLimit&&b>r+12&&luma>70)continue
      nonSky++
      if(luma<8)crushed++
      if(x>=extX0&&x<extX1&&y>=extY0&&y<extY1){
        extNonSky++
        if(luma<8)extCrushed++
      }
    }
  }
  return {
    mean:total/(width*height),brightPct:bright*100/(width*height),
    nonSky,crushed,crushPct:nonSky?crushed*100/nonSky:0,
    exteriorCrushPct:extNonSky?extCrushed*100/extNonSky:0,
  }
}

function pct(arr,p){
  if(!arr.length)return 0
  const s=[...arr].sort((a,b)=>a-b)
  return s[Math.min(s.length-1,Math.floor(p*(s.length-1)))]
}

const results={tag:TAG,timestamp:new Date().toISOString(),stops:STOPS.length,views:{}}
const buckets={chase:[],cinema:[],driver:[]}

// The capture path uses the game's own Director, camera rig, WebGPU
// temporal resolve and all 16 High samples. Drive the paused exposures
// directly so the compositor does not throttle hundreds of camera cuts.
// Only the public camera modes are allowed. Never override a Cinema cut.
async function photograph(camera,stop,view,outPath){
  const {page,errors}=camera
  const result=await page.evaluate(async ({s,u,branch,view})=>{
    const {rt,director,drive,quality}=window.endlessRoad
    if(director.override)throw Error('Unexpected camera override')
    if(view===1){
      await rt.world.requireRegion(s)
      await rt.stream(s)
      if(!drive.state.assistance)drive.pilot(true)
      if(branch)drive.place(branch,u)
      else drive.seek(s)
    }
    director.set(view)
    const v=drive.state
    const {shot,id}=director.frame(v,0,16/9)
    if(shot.override||shot.view!==view)throw Error('Unexpected lens '+shot.view+' at '+s)
    const count=16
    for(let i=1;i<count;i++)await rt.freeze(v,shot,i,count)
    // Read the final presented texture before handing the WebGPU canvas
    // back to the compositor. Page screenshots can catch an earlier swap.
    const submission=rt.freeze(v,shot,count,count)
    const image=rt.world.renderer.domElement.toDataURL('image/jpeg',.93)
    await submission
    const {width,height,w,h,scale,frame}=rt.profile
    const {cube,views,camera}=rt.world
    return {image,quality,width,height,w,h,scale,frame,count,draws:rt.profile.draws,fov:camera.fov,
      position:camera.position.toArray(),orientation:camera.quaternion.toArray(),mode:director.mode,cut:id,cockpit:v.cockpit,
      car:v.chassis?'spyder':'targa',open:v.open,color:v.color,s:v.s,u:v.u,branch:v.branch,
      compact:views.compact,cube:cube.width,override:!!director.override}
  },{...stop,view})
  assert.deepEqual(errors,[])
  checkExposure({...stop,car:'targa',open:false,color:1,view},result)
  const {image,...info}=result
  assert.ok(image.startsWith('data:image/jpeg;base64,'))
  writeFileSync(outPath,Buffer.from(image.split(',')[1],'base64'))
  return info
}

// Keep the same twelve regression witnesses first, then render all 32.4 km.
// A checkpoint contains the actual build and camera settings. Resume only
// an interrupted run of this tag, never a page from a different build.
const journal=OUT+'/sweep-cameras.jsonl'
const build=createHash('sha256')
  .update(await (await fetch(URL_BASE)).text())
  .update(readFileSync(new URL(import.meta.url)))
  .update(readFileSync(new URL('./v3-witness.mjs',import.meta.url))).digest('hex')
function records(){
  const map=new Map()
  if(existsSync(journal)){
    for(const line of readFileSync(journal,'utf8').trim().split('\n').filter(Boolean)){
      const entry=JSON.parse(line)
      assert.equal(entry.build,build,'Build or cameras changed. Recapture the full sweep.')
      map.set(entry.file,entry)
    }
  }
  return map
}
const filename=(view,i)=>view.id+'-'+String(i+1).padStart(2,'0')+'.jpg'
const frames=STOPS.flatMap((stop,i)=>VIEWS.map(view=>({stop,i,view,file:filename(view,i)})))

// Release the shared browser lock between regions. Each process still
// uses the normal launcher and all 16 samples at every station. Composition
// runs outside the GPU queue only after verifying the entire journal.
async function photographRegion(start,end){
  const recorded=records()
  let browser,camera
  try{
    for(let i=start;i<end;i++){
      const stop=STOPS[i]
      if(VIEWS.every(v=>{
        const file=filename(v,i),entry=recorded.get(file)
        if(!entry||!existsSync(SWEEP+'/'+file))return false
        return entry.digest===createHash('sha256').update(readFileSync(SWEEP+'/'+file)).digest('hex')
      }))continue
      if(!browser){
        browser=await browserForWorld()
        const where=stop.branch?'branch='+stop.branch+'&u='+stop.u:'s='+stop.s
        camera=await openCar(browser,URL_BASE,{car:'targa',query:'car=targa&'+where+'&view=1',color:1,open:false})
        await camera.page.evaluate(()=>window.endlessRoad.rt.suspend())
      }
      for(const v of VIEWS){
        const file=filename(v,i),outPath=SWEEP+'/'+file
        const info=await photograph(camera,stop,v.view,outPath)
        assert.deepEqual(camera.errors,[])
        const digest=createHash('sha256').update(readFileSync(outPath)).digest('hex')
        appendFileSync(journal,JSON.stringify({file,build,digest,...info})+'\n')
      }
      console.log(new Date().toISOString(),stop.label,(i+1)+'/'+STOPS.length)
    }
    if(camera)await camera.close()
  }finally{if(browser)await browser.close()}
}

if(process.argv[2]==='--region'){
  await photographRegion(Number(process.argv[3]),Number(process.argv[4]))
  process.exit(0)
}
if(!process.env.SKIP_CAPTURE){
  if(!process.env.RESUME)writeFileSync(journal,'')
  const batch=Number(process.env.BATCH||76)
  assert.ok(Number.isInteger(batch)&&batch>0)
  for(let start=0;start<STOPS.length;start+=batch){
    const job=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--region',start,Math.min(STOPS.length,start+batch)],{stdio:'inherit'})
    if(job.error)throw job.error
    assert.equal(job.status,0,'Capture stopped before station '+(start+batch)+'. Use RESUME=1 with the same build.')
  }
}
const recorded=records()
assert.equal(recorded.size,frames.length,'Missing gameplay evidence')
for(const {file,view,stop,i} of frames){
  const info=recorded.get(file)
  checkExposure({...stop,car:'targa',open:false,color:1,view:view.view},info)
  const bytes=readFileSync(SWEEP+'/'+file)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),info.digest,'Changed frame '+file)
  const m=await measureShadowCrush(bytes,view.id)
  assert.ok(m.mean>1&&m.mean<254,'Empty exposure at '+stop.label)
  buckets[view.id].push({index:i+1,file,label:stop.label,errors:0,cut:info.cut,cockpit:info.cockpit,...m})
  console.log(new Date().toISOString(),file,stop.label,'crush',m.crushPct.toFixed(2)+'%','ext',m.exteriorCrushPct.toFixed(2)+'%')
}
writeFileSync(journal,frames.map(({file})=>JSON.stringify(recorded.get(file))).join('\n')+'\n')

for(const v of VIEWS){
  const frames=buckets[v.id]
  const list=frames.map(f=>f.crushPct)
  results.views[v.id]={
    frames:frames.length,
    meanCrushPct:list.length?list.reduce((a,b)=>a+b,0)/list.length:0,
    p95CrushPct:pct(list,0.95),
    maxCrushPct:list.length?Math.max(...list):0,
    items:frames,
  }
}

writeFileSync(`${OUT}/sweep-metrics.json`,JSON.stringify(results,null,2)+'\n')

// Paginate at full readable tile size. Page one retains all original stops.
const COLS=3,ROWS=4,W=640,H=360,PAD=16,HEAD=32
async function tile(file,label){
  const img=await sharp(file).resize(W,H,{fit:'cover'}).jpeg({quality:90}).toBuffer()
  const safe=label.replace(/&/g,'&amp;').replace(/</g,'&lt;')
  const svg=Buffer.from(`<svg width="${W}" height="${HEAD}"><rect width="${W}" height="${HEAD}" fill="#141416"/><text x="10" y="22" fill="#e8e6e0" font-family="system-ui,sans-serif" font-size="15" font-weight="600">${safe}</text></svg>`)
  return sharp({create:{width:W,height:H+HEAD,channels:3,background:'#141416'}})
    .composite([{input:svg,top:0,left:0},{input:img,top:HEAD,left:0}])
    .png().toBuffer()
}

for(const v of VIEWS){
  const items=results.views[v.id].items
  const pageSize=COLS*ROWS
  assert.equal(items.length,STOPS.length)
  for(let page=0;page*pageSize<items.length;page++){
    const slice=items.slice(page*pageSize,(page+1)*pageSize)
    const composites=[]
    for(const [i,f] of slice.entries()){
      const col=i%COLS,row=Math.floor(i/COLS)
      const buf=await tile(SWEEP+'/'+f.file,f.label+' | crush '+f.crushPct.toFixed(2)+'%')
      composites.push({input:buf,left:PAD+col*(W+PAD),top:PAD+row*(H+HEAD+PAD)})
    }
    const suffix=page?'-'+String(page+1).padStart(2,'0'):''
    const sheetPath=COMP+'/'+TAG+'-sweep-'+v.id+suffix+'.jpg'
    const rows=Math.ceil(slice.length/COLS)
    await sharp({create:{width:COLS*W+(COLS+1)*PAD,height:rows*(H+HEAD)+(rows+1)*PAD,channels:3,background:'#141416'}})
      .composite(composites).jpeg({quality:90}).toFile(sheetPath)
    console.log('sheet',sheetPath)
  }
}
