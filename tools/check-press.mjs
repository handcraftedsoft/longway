// Compare sliced and unsliced encoder output on the GPU, including
// the unused rows of the last workgroup. Works without BC sampling
// support, since the actual encoder writes plain storage buffers.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {surfaceCode,surfaceRows,surfaceRange} from '../src/press.js'
import {watchGPU} from './browser-checks.mjs'

const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const errors=[]
  await watchGPU(page)
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto('http://localhost/')
  const width=3072,height=356
  const groups=['aggregate','mineral','occlusion','masks'].map(entryPoint=>{
    const colour=entryPoint==='aggregate'||entryPoint==='masks'
    const rows=surfaceRows(width,height,colour)
    const uniform=new Uint32Array(4),strips=[]
    for(let y=0;y<height;y+=rows){
      const n=Math.min(rows,height-y)
      strips.push({size:n,uniform:surfaceRange(uniform,y,n).slice()})
    }
    strips.unshift({size:height,uniform:surfaceRange(uniform).slice()})
    return {entryPoint,strips:strips.map(s=>({...s,uniform:[...s.uniform]}))}
  })
  const results=await page.evaluate(async({width,height,code,groups})=>{
    const d=await (await navigator.gpu.requestAdapter()).requestDevice()
    try{
      const T=GPUTextureUsage,B=GPUBufferUsage
      const image=seed=>{
        const texture=d.createTexture({size:[width,height],format:'rgba8unorm',usage:T.COPY_DST|T.TEXTURE_BINDING})
        const bytes=new Uint32Array(width*height)
        for(let i=0;i<bytes.length;i++)bytes[i]=seed=(Math.imul(seed,1664525)+1013904223)>>>0
        d.queue.writeTexture({texture},bytes,{bytesPerRow:width*4},[width,height])
        return texture.createView()
      }
      const source=image(27),topo=image(391)
      const module=d.createShaderModule({code})
      const stride=width/4*16,n=height/4,size=stride*(n+8)
      const blank=new Uint32Array(size/4).fill(0xefaaffee)
      const u=d.createBuffer({size:16,usage:B.UNIFORM|B.COPY_DST})
      const dst=d.createBuffer({size,usage:B.STORAGE|B.COPY_DST|B.COPY_SRC})
      const read=d.createBuffer({size,usage:B.COPY_DST|B.MAP_READ})
      const results=[]
      for(const {entryPoint,strips} of groups){
        const pipe=await d.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint}})
        const entries=[{binding:0,resource:source},{binding:1,resource:{buffer:dst}},{binding:5,resource:{buffer:u}}]
        if(entryPoint==='occlusion')entries.push({binding:4,resource:topo})
        const group=d.createBindGroup({layout:pipe.getBindGroupLayout(0),entries})
        let reference,covered=0,guard=0,changed=0,different=0
        for(const {uniform,size:rows} of strips){
          d.queue.writeBuffer(u,0,new Uint32Array(uniform))
          d.queue.writeBuffer(dst,0,blank)
          const enc=d.createCommandEncoder(),pass=enc.beginComputePass()
          pass.setPipeline(pipe);pass.setBindGroup(0,group)
          pass.dispatchWorkgroups(Math.ceil(width/32),Math.ceil(rows/32))
          pass.end()
          enc.copyBufferToBuffer(dst,0,read,0,size)
          d.queue.submit([enc.finish()])
          await read.mapAsync(GPUMapMode.READ)
          const words=new Uint32Array(read.getMappedRange()),end=rows/4*stride/4
          for(let i=end;i<end+7*stride/4;i++)if(words[i]!==blank[i])guard++
          if(!reference)reference=words.slice(0,end)
          else{
            for(let i=0;i<end;i++){
              if(words[i]!==reference[covered+i])different++
              if(words[i]!==blank[i])changed++
            }
            covered+=end
          }
          read.unmap()
        }
        results.push({entryPoint,different,changed,covered,guard})
      }
      return results
    }finally{d.destroy()}
  },{width,height,code:surfaceCode,groups})
  assert.equal(results.length,4)
  for(const row of results){
    console.log(row)
    assert.equal(row.covered,width*height/4)
    assert.ok(row.changed>.99*row.covered)
    assert.equal(row.guard,0)
    assert.equal(row.different,0)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
