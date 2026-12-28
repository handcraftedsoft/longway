// Frame server and lossless handoff from the editorial canvas to FFmpeg.
// The local server exposes only the film's inputs, only on loopback.
import fs from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {chromium} from 'playwright'
import {root,fps} from './shots.mjs'
import {scenes} from './timeline.mjs'
import assert from 'node:assert/strict'
const preview=process.argv.includes('--preview')
const check=process.argv.includes('--proof')
const encode=process.argv.includes('--encode')
// An editorial timing adjustment can be confined to the first closed
// GOP. Keep these revisions separate until assembly explicitly uses them.
const intros=process.argv.includes('--intros')
assert.ok(!intros||encode,'Use --intros with --encode')
const selection=process.argv.slice(2).filter(x=>!x.startsWith('--'))
const list=scenes.filter(s=>!selection.length||selection.includes(s.key))
assert.ok(list.length&& (preview||check||encode),'Choose --preview, --proof or --encode and optional scene names.')
const folder=root+'/'+(intros?'intros':encode?'rolls':check?'proof':'preview')
await fs.mkdir(folder,{recursive:true})
const html=`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/addons/":"/three/examples/jsm/"}}</script>`
const types={jpg:'image/jpeg',png:'image/png',js:'text/javascript',mjs:'text/javascript',json:'application/json',svg:'image/svg+xml',glb:'model/gltf-binary'}
let job,frameCounter=0
const server=createServer(async(req,res)=>{
  try{
    if(req.url==='/'&&req.method==='GET'){
      res.writeHead(200,{'Content-type':'text/html'});res.end(html);return
    }
    if(req.method==='POST'&&req.url==='/image'&&job){
      assert.equal(+req.headers['content-length'],1920*1080*4)
      const index=Number(req.headers['x-frame'])
      const encoder=job
      const pixels=Buffer.allocUnsafe(1920*1080*4)
      let bytes=0
      for await(const part of req)bytes+=part.copy(pixels,bytes)
      assert.equal(bytes,pixels.length)
      assert.equal(encoder,job)
      // The browser can lose a local response after the frame reached
      // FFmpeg. A retry acknowledges that index without writing it twice.
      if(index===frameCounter){
        const ready=job.stdin.write(pixels)
        ++frameCounter
        if(!ready)await once(job.stdin,'drain')
      }else assert.equal(index,frameCounter-1)
      res.writeHead(204);res.end();return
    }
    const name=req.url.slice(1)
    if(!/^(three\/(build|examples\/jsm)|tools\/edu|media|src|public)\/[\w./-]+$/.test(name)||name.includes('..')||req.method!=='GET'){
      res.writeHead(404);res.end();return
    }
    const file=name.startsWith('three/')?'node_modules/'+name:name.replace(/^media\//,root+'/')
    const {size}=await fs.stat(file)
    res.writeHead(200,{'Content-length':size,'Content-type':types[file.split('.').at(-1)]||'application/octet-stream',
      'Cache-Control':'no-store'})
    createReadStream(file).pipe(res)
  }catch(e){console.error(req.url,e.message);res.writeHead(500);res.end()}
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const started=Date.now()
const labelOf=s=>String(s.start).padStart(3,'0')+'-'+s.key
const existing=new Set(encode&&process.argv.includes('--resume')?await fs.readdir(folder):[])
const queue=list.filter(s=>!existing.has(labelOf(s)+'.mp4'))
async function render(browser,batch){
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.stack))
  page.on('requestfailed',req=>console.warn(req.url(),req.failure()?.errorText))
  page.on('console',m=>{
    if(m.type()==='error'&&!m.location().url.endsWith('/image'))errors.push(m.text())
    else console.log(m.text())
  })
  await page.goto('http://127.0.0.1:'+server.address().port+'/')
  await page.evaluate(async()=>{
    const {film}=await import('/tools/edu/film.js')
    window.show=await film()
    window.saveFrame=async(key,index)=>{
      const g=await show(key,index,true)
      // A Blob keeps this 8 MB payload out of the DevTools event stream.
      const pixels=g.getImageData(0,0,1920,1080).data
      for(let attempt=0;;attempt++){
        try{
          const response=await fetch('/image',{method:'POST',headers:{'X-Frame':String(index)},body:new Blob([pixels])})
          if(!response.ok)throw Error('Frame transport failed at '+key+' '+index)
          return
        }catch(e){
          if(attempt===2||!(e instanceof TypeError))throw e
          console.warn('Retrying local transfer',key,index,e.message)
        }
      }
    }
  })
  for(const scene of batch){
    const {key,duration}=scene,n=(intros?2:duration)*fps
    const label=labelOf(scene)
    if(!encode){
      const samples=process.env.AT?process.env.AT.split(',').map(t=>Math.floor(+t*fps)):check?
        [0,8,20,39,Math.floor(.25*n),Math.floor(.5*n),Math.floor(.75*n),n-32,n-5]:
        [Math.floor(n*.64)]
      for(const i of samples){
        const url=await page.evaluate(async({key,i})=>{
          const g=await show(key,i,true)
          return g.canvas.toDataURL('image/jpeg',.96)
        },{key,i})
        await fs.writeFile(folder+'/'+label+'-'+String(i).padStart(4,'0')+'.jpg',Buffer.from(url.split(',')[1],'base64'))
      }
    }else{
      const target=folder+'/'+label+'.mp4'
      const partial=target+'.'+process.pid+'.temp.mp4'
      frameCounter=0
      job=spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-video_size','1920x1080','-framerate',String(fps),'-i','pipe:0',
        '-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p',
        '-color_range','tv','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
        '-an','-c:v','libx264','-profile:v','high','-level:v','4.1','-threads','5','-preset','slow','-pix_fmt','yuv420p',
        '-crf','16','-maxrate','18M','-bufsize','28M','-g','60','-refs','4','-bf','2','-movflags','+faststart',partial],
        {stdio:['pipe','ignore','inherit']})
      const done=once(job,'close')
      for(let a=0;a<n;a+=30){
        await page.evaluate(async({key,a,b})=>{
          for(let i=a;i<b;i++)await saveFrame(key,i)
        },{key,a,b:Math.min(n,a+30)})
        if(frameCounter%90===0)await page.requestGC()
        if(errors.length)throw Error(errors.join('\n'))
        if(a%150===0)console.log(key,frameCounter,'frames at',((Date.now()-started)/1000).toFixed(1)+'s')
      }
      job.stdin.end()
      assert.equal((await done)[0],0)
      job=null
      assert.equal(frameCounter,n)
      await fs.rename(partial,target)
    }
    if(errors.length)throw Error(errors.join('\n'))
    console.log(label,((Date.now()-started)/1000).toFixed(1)+'s',encode?frameCounter:'preview')
  }
}
// Chrome's blob store can keep shared-memory buffers beyond a page's
// lifetime. Bound its working set even when writing 100 GB of raw pixels.
const batchSize=intros?12:encode?3:list.length
try{
  for(let i=0;i<queue.length;i+=batchSize){
    const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-background-timer-throttling']})
    try{await render(browser,queue.slice(i,i+batchSize))}
    finally{
      if(job)job.kill()
      await browser.close()
    }
  }
}finally{server.close()}
