import {chromium} from 'playwright'
import {watchGPU} from '../browser-checks.mjs'
import {execFileSync} from 'node:child_process'
import {base} from './shots.mjs'

// Replay *only* the two former shader expressions, with all other scene
// state, assets, rendering and camera settings pinned to the current tree.
function priorShader(source){
  const before=execFileSync('git',['show','1207128^:src/massif.js'],{encoding:'utf8'})
  for(const [first,last] of [['const mist=wgslFn(','const shade=wgslFn('],
    ['const scatter=varying(mist(','const mesh=new T.Mesh(geo,mat)']]){
    const a=source.indexOf(first),b=source.indexOf(last,a)
    const c=before.indexOf(first),d=before.indexOf(last,c)
    if(Math.min(a,b,c,d)<0||a>=b||c>=d)throw Error('Unknown shader revision')
    source=source.slice(0,a)+before.slice(c,d)+source.slice(b)
  }
  if(source.includes('const mountainWeights=')||!source.includes('const strength=scatter.a.add(1)'))throw Error('Shader patch failed')
  return source
}
export async function session(fn,{w=1920,old=false,historySwitch=false}={}){
  const h=w*9/16
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
  const problems=[]
  const check=()=>{if(problems.length)throw Error(problems.join('\n').slice(0,3000))}
  try{
    const page=await browser.newPage({viewport:{width:w,height:h}})
    await watchGPU(page)
    await page.routeWebSocket(/./,()=>{})
    page.setDefaultTimeout(240000)
    page.on('pageerror',e=>problems.push(e.stack))
    page.on('console',m=>{if(m.type()==='error')problems.push(m.text());else if(m.type()==='warning')console.warn(m.text().slice(0,280))})
    page.on('response',r=>{if(r.status()>=400)problems.push(r.url()+' '+r.status())})
    let patched=0
    if(historySwitch)await page.route('**/src/temporal.js*',async route=>{
      const response=await route.fetch()
      const original=await response.text()
      const body=original.replace('camera.far,+reset,exposure/','camera.far,+(reset||window.eduNoHistory),exposure/')
      if(body===original)throw Error('Unexpected temporal uniform')
      patched++
      return route.fulfill({response,body})
    })
    if(old)await page.route('**/src/massif.js*',async route=>{
      const response=await route.fetch()
      const body=priorShader(await response.text())
      patched++
      return route.fulfill({response,body})
    })
    await page.goto(base+'?lab&w='+w+'&h='+h+'&quality=high')
    await page.waitForFunction(()=>window.ready!==undefined)
    await page.evaluate(()=>window.ready)
    if((old||historySwitch)&&patched!==1)throw Error('Expected a single capture hook')
    check()
    const info=await page.evaluate(setup)
    if(!info.backend||info.canvas[0]!==w||info.canvas[1]!==h||info.cube!==512){
      throw Error('Expected desktop WebGPU on High at '+w+' × '+h+'; got '+JSON.stringify(info))
    }
    console.log(info,old?'prior ridge shader':'current renderer')
    await fn(page,check)
    check()
  }finally{await browser.close()}
}

// Runs in the game tab. No hooks or global state in the shipping build.
async function setup(){
  const {camera,renderer,light,cube,auto}=lab.world
  const {device}=renderer.backend
  const canvas=document.querySelector('#road')
  const {frame}=await import('/src/route.js')
  const {Sound}=await import('/src/audio.js')
  const {dialFaces}=await import('/src/instruments.js')
  window.dials=()=>dialFaces().image.toDataURL('image/png')
  window.audio=async list=>{
    const ctx=new OfflineAudioContext(2,list.length*1600,48000)
    const sound=new Sound(()=>{},e=>{throw e})
    sound.radio=false
    sound.enabled=true
    await sound.open(ctx)
    for(const [i,{v}] of list.entries())sound.update(v,frame(v.s),i/30)
    const mix=await ctx.startRendering(),pcm=new Float32Array(mix.length*2)
    let sum=0
    for(let c=0;c<2;c++){
      const x=mix.getChannelData(c)
      for(let i=0;i<x.length;i++){pcm[i*2+c]=x[i];sum+=x[i]*x[i]}
    }
    if(!(sum>0))throw Error('Invalid engine mix')
    return encode(pcm)
  }
  function encode(a){
    const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
    let binary=''
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return btoa(binary)
  }
  async function copy(source,layer=0){
    const {texture}=renderer.backend.get(source)
    const {width,height,format}=texture
    const bpp={depth32float:4,rgba16float:8}[format]
    if(!bpp||!(texture.usage&GPUTextureUsage.COPY_SRC))throw Error('Unreadable '+format+' '+texture.usage)
    const pitch=Math.ceil(width*bpp/256)*256
    const buffer=device.createBuffer({size:pitch*height,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const encoder=device.createCommandEncoder()
    encoder.copyTextureToBuffer({texture,origin:[0,0,layer]},{buffer,bytesPerRow:pitch},[width,height])
    device.queue.submit([encoder.finish()])
    await buffer.mapAsync(GPUMapMode.READ)
    const raw=new Uint8Array(buffer.getMappedRange()),bytes=new Uint8Array(width*height*bpp)
    for(let y=0;y<height;y++)bytes.set(raw.subarray(y*pitch,y*pitch+width*bpp),y*width*bpp)
    buffer.unmap();buffer.destroy()
    return {width,height,bytes}
  }
  // Make a display copy of an HDR attachment with a fixed per-channel
  // Reinhard curve and sRGB transfer. Do not feed it back into the scene.
  const lut=Float32Array.from({length:32768},(_,i)=>{
    const h=new Float16Array(Uint16Array.of(i).buffer)[0],x=2.3*h/(1+2.3*h)
    return Math.round(255*(x<=.0031308?x*12.92:1.055*Math.pow(x,1/2.4)-.055))
  })
  async function attachment(texture,layer=0,mirror=false){
    const {bytes,width:w,height:h}=await copy(texture,layer)
    const linear=new Uint16Array(bytes.buffer)
    const el=document.createElement('canvas');el.width=w;el.height=h
    const g=el.getContext('2d'),pic=g.createImageData(w,h)
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=4*(y*w+x),q=4*(y*w+(mirror?w-1-x:x))
      for(let j=0;j<3;j++)pic.data[q+j]=lut[linear[p+j]]||0
      pic.data[q+3]=255
    }
    g.putImageData(pic,0,0)
    return el.toDataURL('image/png')
  }
  window.cubeFaces=async()=>Promise.all(Array.from({length:6},(_,i)=>attachment(cube.texture,i)))
  window.mirrors=()=>Promise.all([attachment(auto.dash.image.texture,0,true),attachment(auto.dash.roundImage.texture,0,true)])
  window.depth=async()=>{
    const {bytes}=await copy(lab.temporal.image.depthTexture)
    return {near:camera.near,far:camera.far,bytes:encode(bytes)}
  }
  window.sunPeak=async()=>{
    const target=lab.temporal.image,point=light.dir.value.clone().add(camera.position).project(camera)
    const x=Math.floor((1+point.x)*target.width/2),y=Math.floor((1-point.y)*target.height/2)
    if(x<16||x>=target.width-16||y<12||y>=target.height-12)return {x,y,peak:null}
    const block=await renderer.readRenderTargetPixelsAsync(target,x-16,y-12,32,24)
    const samples=new Float16Array(block.buffer,block.byteOffset,32*24*4)
    let peak=0
    for(let i=0;i<samples.length;i+=4)peak=Math.max(peak,samples[i])
    return {x,y,peak}
  }
  window.setLayers=({specular=1,shadows=1,aerial=1,grade=1}={})=>{
    Object.assign(light.specular,{value:specular})
    light.shadows.value=shadows;light.aerial.value=aerial
    lab.temporal.stock.grade.value=grade
  }
  window.expose=async({v,shot},params={})=>{
    const {cut=false,shutter=1,freeze=0,n=16,save=true,png=false,solar=false,rear=false}=params
    const job=freeze?lab.freeze(v,shot,freeze,n):lab.render(v,shot,params.dt??1/30,cut,cut,shutter)
    // The swap chain is valid synchronously until the next presentation.
    const image=save?canvas.toDataURL(png?'image/png':'image/jpeg',.96):null
    await job
    await lab.streaming
    const reading=solar?await sunPeak():null
    const aux=rear?await mirrors():null
    const distance=camera.position.distanceTo(auto.car.position)
    return {image,reading,aux,distance}
  }
  window.at=async(s)=>{await lab.stream(s)}
  return {backend:renderer.backend.isWebGPUBackend,arch:device.adapterInfo?.architecture,canvas:[canvas.width,canvas.height],cube:cube.width}
}
