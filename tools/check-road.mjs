// Compare actual sampled, hardware-decoded BC blocks to an uncompressed
// reference across the seam of the ring, forward, backward and after seeks.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
const {URL_BASE='http://localhost:4178/'}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:960,height:540}})
 await page.routeWebSocket(/./,()=>{})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
 await page.goto(URL_BASE+'?lab&w=960&h=540')
 await page.evaluate(()=>window.ready)
 const result=await page.evaluate(async()=>{
   const {pavement}=await import('/src/pavement.js')
   const {renderer,pavementCache:bc}=lab.world
   const {backend}=renderer,{device}=backend
   if(!bc.normal)return {skipped:true}
   const raw=pavement(renderer,false)
   const code=`
   @group(0) @binding(0) var a:texture_2d<f32>;
   @group(0) @binding(1) var b:texture_2d<f32>;
   @group(0) @binding(2) var slope:texture_2d<f32>;
   @group(0) @binding(3) var finish:texture_2d<f32>;
   @group(0) @binding(4) var<storage,read_write> out:array<vec4f>;
   @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3u){
     let level=i32(id.z);
     let size=textureDimensions(a,level);
     let p=vec2i((id.xy*size+size/2u)/vec2u(128,256));
     let c=textureLoad(a,p,level);
     let d=textureLoad(b,p,level);
     let xy=textureLoad(slope,p,level).rg;
     let r=textureLoad(finish,p,level).r;
     let expected=saturate(.824-c.g*.251-c.b*.078+(c.a-.5)*.19);
     let err=c-d;
     out[id.x+id.y*128u+id.z*32768u]=vec4f(dot(err,err)*.25,length(xy-.5),abs(r-expected),d.r);
   }`
   const module=device.createShaderModule({code})
   const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}})
   const size=6*32768*16
   const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
   const read=device.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
   const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
     entries:[...[raw.pages,bc.pages,bc.normal,bc.roughness].map((map,binding)=>({binding,resource:backend.get(map).texture.createView()})),{binding:4,resource:{buffer}}]})
   const passes=[]
   for(const s of [0,11,12,24,96,144,132,120,108,2876,2880,32405,3673381,-2]){
     bc.update(s);raw.update(s)
     const enc=device.createCommandEncoder()
     const pass=enc.beginComputePass()
     pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(16,32,6)
     pass.end()
     enc.copyBufferToBuffer(buffer,0,read,0,size)
     device.queue.submit([enc.finish()])
     await read.mapAsync(GPUMapMode.READ)
     const stats=new Float32Array(read.getMappedRange())
     const levels=[]
     for(let i=0;i<6;i++){
       let e=0,n=0,r=0,t=0
       for(let j=0;j<32768;j++){
         const q=(32768*i+j)*4
         e+=stats[q]
         n+=stats[q+1]
         r+=stats[q+2]
         t+=stats[q+3]
       }
       levels.push([Math.sqrt(e/32768),n/32768,r/32768,t/32768])
     }
     read.unmap()
     passes.push({s,levels})
   }
   return {passes,cache:bc.perf,reference:raw.perf}
 })
 // The wear cache is addressed by survey station, independently of
 // branch arc length. Exercise the actual material WGSL on both arms
 // and after camera rebases, including the extended right shoulder.
 const address=await page.evaluate(async()=>{
   const [{pavementAddress,wearRoughness},{path,lanePosition},{TILE,LENGTH,mod,originAt,smooth}]=await Promise.all([
     import('/src/paving-uv.js'),import('/src/turnoffs.js'),import('/src/route.js')
   ])
   const {device}=lab.world.renderer.backend
   const data=[],expected=[]
   function append(x,u,s,origin,axle,along,coverage,survey=1){
     data.push(x,u,origin-s,mod(origin,LENGTH),origin-axle,survey,0,0)
     // Unwrapped phase matters too. A stray jump by an integer
     // repeat changes the implicit mip even at identical wrapped UVs.
     const raw=survey?mod(origin,144)+(along-origin):u
     expected.push([.5+x*.125,mod(along,144)/144,coverage,raw,Number(!survey||u>=32)])
   }
   for(const lap of [-1,0,1,9]){
     const line=path('harbour',lap*LENGTH)
     for(let u=0;u<line.length;u+=3.751){
       const p=line.at(u),{s}=p
       for(const shift of [-2,-1,0,1]){
         const origin=TILE*(Math.floor(s/TILE)+shift)
         for(const x of [-4.29,-3.47,-.61,1.31,3.48,4.52]){
           const at=lanePosition(p,x)
           append(x,u,at.s,origin,s+3,at.s,+(Math.abs(x)<4))
         }
         append(1,u,s,origin,s+68,s,0)
         for(const x of [-3.82,3.68]){
           const at=lanePosition(p,x)
           const fade=(1-smooth(3.53,3.94,Math.abs(x)))*(1-smooth(48,58,53.25))
           append(x,u,at.s,origin,at.s+53.25,at.s,fade)
         }
         append(2,mod(s,2880),s,origin,s-16,s,1,0)
       }
     }
     // Cross the slip chunk bounds and the 1800 m origin reset.
     // The stationary texels on both road strips should survive either
     // camera origin, including the pages just outside the village.
     for(const centre of [5280,5460,6300,6440,6620]){
       for(const delta of [-.01,.01]){
         const s=lap*LENGTH+centre+delta
         for(const move of [-.02,.02]){
           const base=originAt(s+move),x=3.41
           append(x,mod(s,2880),s,base,s+move,s,1,0)
           if(s>=line.from&&s<=line.to){
             const i=line.points.findIndex(p=>p.s>=s)
             const a=line.points[i-1],b=line.points[i]
             const p=line.at(a.u+(s-a.s)/(b.s-a.s)*(b.u-a.u))
             const at=lanePosition(p,x)
             append(x,p.u,at.s,base,s+move,at.s,1)
           }
         }
       }
     }
     for(const u of [29.61,30.5,32.5,34.35,35.04]){
       const {s}=line.at(u)
       append(0,u,s,originAt(s),s,s,1)
     }
     for(const sign of [-1,1])for(const d of [48,53,58])for(const col of [3.53,3.735,3.94]){
       const q=lanePosition(line.at(721),sign*col)
       const lateral=col===3.53?1:col===3.94?0:.5
       const long=d===48?1:d===58?0:.5
       append(sign*col,721,q.s,originAt(q.s),q.s+sign*d,q.s,lateral*long)
     }
     // A switchback on the pass travels backwards in station. Its
     // surface coordinates remain continuous through the apex.
     const pass=path('pass',lap*LENGTH)
     for(const u of [1311.99,1312,1312.01]){
       const {s}=pass.at(u)
       append(1.2,u,s,originAt(s),s,u,1,0)
     }
   }
   const code=pavementAddress().functionNode.code+wearRoughness().functionNode.code+`
     @group(0) @binding(0) var<storage,read> data:array<vec4f>;
     @group(0) @binding(1) var<storage,read_write> result:array<vec4f>;
     @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) q:vec3u){
       let i=q.x;
       if(i>=arrayLength(&result)){return;}
       let a=data[2u*i];
       let address=pavementAddress(a.xy,a.z,a.w,data[2u*i+1u].x,data[2u*i+1u].y);
       let rough=wearRoughness(vec4f(.5,1.,0.,.5));
       let finish=mix(.824,rough,address.z);
       result[i]=vec4f(address.xyz,finish+2.*address.w);
     }`
   const module=device.createShaderModule({code})
   const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}})
   const size=expected.length*16
   const input=device.createBuffer({size:size*2,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
   const output=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
   const read=device.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
   device.queue.writeBuffer(input,0,new Float32Array(data))
   const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
     entries:[input,output].map((buffer,binding)=>({binding,resource:{buffer}}))})
   const enc=device.createCommandEncoder(),pass=enc.beginComputePass()
   pass.setPipeline(pipeline)
   pass.setBindGroup(0,group)
   pass.dispatchWorkgroups(Math.ceil(expected.length/64))
   pass.end()
   enc.copyBufferToBuffer(output,0,read,0,size)
   device.queue.submit([enc.finish()])
   await read.mapAsync(GPUMapMode.READ)
   const uv=new Float32Array(read.getMappedRange())
   let max=0,rawError=0,wrong=0,fadeError=0
   for(const [i,[x,t,f,raw,mark]] of expected.entries()){
     const delta=uv[i*4+1]-t
     max=Math.max(max,Math.abs(delta-Math.round(delta))*144)
     rawError=Math.max(rawError,Math.abs(uv[i*4+1]*144-raw))
     fadeError=Math.max(fadeError,Math.abs(uv[i*4+2]-f))
     const mask=f===0||f===1?uv[i*4+2]===f:Math.abs(uv[i*4+2]-f)<.00002
     const finish=.824-.251*f
     if(!(Math.abs(uv[i*4]-x)<1e-5&&mask&&Math.abs(uv[i*4+3]-(finish+2*mark))<1e-5))wrong++
   }
   read.unmap()
   for(const buffer of [input,output,read])buffer.destroy()
   return {max,rawError,fadeError,wrong,rows:expected.length}
 })
 console.log('Wear cache addressing',address)
 assert.ok(address.rows>32000&&address.max<.0004)
 assert.equal(address.wrong,0)
 assert.ok(address.rawError<.0004&&address.fadeError<.00002)
 assert.deepEqual(errors,[])
 if(result.skipped)console.warn('BC textures unavailable on this device')
 else {
   const levels=result.passes.flatMap(d=>d.levels)
   console.log(result.cache,result.reference)
   console.log('max colour RMS',Math.max(...levels.map(row=>row[0])),'max roughness MAE',Math.max(...levels.map(row=>row[2])))
   for(const [error,slopes,rough,bias] of levels){
     assert.ok(error<.023&&slopes>0&&slopes<.1&&rough<.01&&bias>.38&&bias<.65,JSON.stringify({error,slopes,rough,bias}))
   }
 }
}finally{await browser.close()}
