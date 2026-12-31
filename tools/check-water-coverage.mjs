// Compare the lake alone at native resolution, before exposure, TAA or
// foreground occlusion can conceal holes. Both draws use the same
// animation sample and subpixel lens shift. Test the built preview too.
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {lakes} from '../src/water-bounds.js'
const {URL_BASE='http://localhost:4178/',N=8}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  await watchGPU(page)
  await page.routeWebSocket(/./,()=>{})
  const errors=[]
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.text().startsWith('Lake '))console.log(m.text())
  })
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(URL_BASE+'?lab&w=1920&h=1080&quality=high')
  await page.waitForFunction(()=>window.ready!=null,null,{timeout:120000})
  await page.evaluate(()=>window.ready)
  const result=await page.evaluate(async ({n,basins})=>{
    const {renderer,scene,camera,reflection}=lab.world
    const {device}=renderer.backend
    const a=lab.temporal.image.clone(),b=a.clone()
    a.textures.length=b.textures.length=1
    if(a.width!==1920||a.height!==1080||a.samples)throw Error('Expected a single-sample 1920 × 1080 exposure')
    const code=`
    struct Stats {change:atomic<u32>, missing:atomic<u32>,sky:atomic<u32>,hits:atomic<u32>}
    @group(0) @binding(0) var full:texture_depth_2d;
    @group(0) @binding(1) var clipped:texture_depth_2d;
    @group(0) @binding(2) var<storage,read_write> stats:Stats;
    @compute @workgroup_size(8,8)
    fn main(@builtin(global_invocation_id) id:vec3u){
      let p=id.xy;
      if(any(p>=textureDimensions(full))){return;}
      let old=textureLoad(full,p,0);
      let now=textureLoad(clipped,p,0);
      if(old!=now){atomicAdd(&stats.change,1u);}
      if(old==0.){return;}
      atomicAdd(&stats.hits,1u);
      if(old>now*1.0001){atomicAdd(&stats.missing,1u);}
      if(now==0.){atomicAdd(&stats.sky,1u);}
    }`
    const test=device.createComputePipeline({layout:'auto',compute:{module:device.createShaderModule({code}),entryPoint:'main'}})
    const stats=device.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC})
    const read=device.createBuffer({size:24,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
    const view=t=>renderer.backend.get(t.depthTexture).texture.createView({mipLevelCount:1})
    let bind
    const sums={views:0,drawn:0,clipped:0,total:0,changed:0,missing:0,sky:0}
    const stations=[2610,2770,2895,3599,4150,5420,6530,8038,8176,8288,8520,9800,11004,2770+32400].map(s=>[s,0])
    for(const [id,[from,to,sign]] of basins.entries()){
      if(sign)continue
      for(const s of [from-1180,from-97,(from+to)/2,to+112,to+1160])stations.push([s,id])
    }
    const coverage=new Map()
    const normal=scene.onBeforeRender
    for(const [s,id] of stations){
      await lab.stream(s)
      const shot={back:8,side:2,height:1.8,tilt:.02,fov:35}
      await lab.render({s,speed:18,time:s/18,travel:s,offset:1.63,color:0},shot,1/24,true,true)
      const lake=reflection.group.children.find(o=>o.userData.id===id)
      if(!lake||!lake.userData.rows)throw Error('Missing water grid '+id+' at '+s)
      const {index,attributes}=lake.geometry
      if((attributes.position.count<=65535)!==(index.array instanceof Uint16Array))
        throw Error('Unexpected index width for water grid '+id)
      const states=[...scene.children,...reflection.group.children].map(o=>[o,o.visible])
      scene.onBeforeRender=function(...args){
        reflection.group.visible=true
        for(const o of reflection.group.children)o.visible=o===lake
        normal.apply(this,args)
        // The ordinary cull may re-enable the mountain or foliage.
        for(const o of scene.children)o.visible=o===reflection.group
      }
      const eye=camera.position.clone()
      const target=renderer.getRenderTarget()
      for(let i=0;i<n;i++){
        camera.position.copy(eye)
        camera.position.y+=[0,-1.25,1,15,34,.7,3,5][i%8]
        camera.position.x+=Math.sin(i*.8)*i
        const angle=[0,.06,.42,1.43,1.7,2.97,3.44,5.47][i%8]
        camera.lookAt(eye.x+100*Math.sin(angle),eye.y-2,eye.z-100*Math.cos(angle))
        camera.setViewOffset(a.width,a.height,(i*.23%1)-.5,(i*.63%1)-.5,a.width,a.height)
        renderer.updateFrame(1/24)
        for(const [j,dest] of [a,b].entries()){
          lake.userData.rows=!!j
          renderer.setRenderTarget(dest)
          renderer.render(scene,camera)
          const enc=device.createCommandEncoder()
          const args=renderer.backend.get(lake.geometry.indirect).buffer
          enc.copyBufferToBuffer(args,0,read,j*4,4)
          device.queue.submit([enc.finish()])
        }
        bind??=device.createBindGroup({layout:test.getBindGroupLayout(0),
          entries:[view(a),view(b),{buffer:stats}].map((resource,binding)=>({resource,binding}))})
        const enc=device.createCommandEncoder()
        enc.clearBuffer(stats)
        const pass=enc.beginComputePass()
        pass.setPipeline(test)
        pass.setBindGroup(0,bind)
        pass.dispatchWorkgroups(Math.ceil(a.width/8),Math.ceil(a.height/8))
        pass.end()
        enc.copyBufferToBuffer(stats,0,read,8,16)
        device.queue.submit([enc.finish()])
        await read.mapAsync(GPUMapMode.READ)
        const [before,after,changed,missing,sky,hits]=new Uint32Array(read.getMappedRange())
        read.unmap()
        if(!before&&hits)throw Error('An unrelated surface entered the lake depth pass at '+s)
        sums.drawn+=before/3;sums.clipped+=after/3
        sums.changed+=changed;sums.missing+=missing;sums.sky+=sky;sums.total+=hits
        coverage.set(id,(coverage.get(id)||0)+hits)
        sums.views++
        if(changed||i===0)console.log('Lake '+[s,i,before/3,after/3,hits,changed,missing,sky].join(' '))
      }
      renderer.setRenderTarget(target)
      scene.onBeforeRender=normal
      for(const [o,v] of states)o.visible=v
      camera.clearViewOffset()
    }
    for(const [id,samples] of coverage)if(!samples)throw Error('Empty depth test on grid '+id)
    return {...sums,byBasin:Object.fromEntries(coverage)}
  },{n:+N,basins:lakes})
  console.log(JSON.stringify(result))
  if(errors.length||!result.total||result.clipped>=result.drawn||result.changed){
    console.error(errors.slice(0,4))
    throw Error('Lake depth comparison failed')
  }
}finally{await browser.close()}
