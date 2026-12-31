// Exercise the production compute kernel. Compare quads by their first
// vertex because workgroups are free to claim output ranges in any order.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {gridShader,emitGrid} from '../src/grid-view.js'
import {patchList} from '../src/patch-list.js'
import {quads} from '../src/quads.js'
import {watchGPU} from './browser-checks.mjs'

function ribbon(cols,rows,base){
  const p=new Float32Array((base+cols*(rows+1))*3)
  for(let y=0;y<=rows;y++)for(let x=0;x<cols;x++){
    const k=3*(base+y*cols+x)
    p[k]=x
    p[k+1]=.2*Math.sin(x*.1+y)
    p[k+2]=y
  }
  return quads(p,base,cols,rows)
}
function reference(boxes,planes,ordered=false){
  const tris=[]
  for(let k=0;k<boxes.length;k+=8){
    const [x,y,z,start,a,b,c,shape]=boxes.slice(k,k+8)
    if(planes.some(([i,j,h,d])=>x*i+y*j+z*h+d+Math.abs(i)*a+Math.abs(j)*b+Math.abs(h)*c<0))continue
    const step=shape>>7
    for(let row=0;row<=((shape>>3)&15);row++)for(let col=0;col<=(shape&7);col++){
      const u=start+row*step+col,v=u+step
      tris.push([u,u+1,v,v,u+1,v+1])
    }
  }
  return ordered?tris:tris.sort((a,b)=>a[0]-b[0])
}

const browser=await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage()
  await watchGPU(p)
  const errors=[]
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await p.goto('http://localhost/')
  for(const [cols,rows,base,packed] of [[33,32,0,true],[31,17,9,true],[38,45,139887,false],[3,1,57,false]]){
    const boxes=ribbon(cols,rows,base)
    for(const x of [-100,14,100])for(const ordered of [false,true]){
      const planes=[[1,0,0,5],[-1,0,0,x],[0,0,1,4],[0,0,-1,34],[0,1,0,4],[0,-1,0,4]]
      const expected=reference(boxes,planes)
      const records=new Uint32Array(boxes.length/8*3),draw=new Uint32Array([0,1,0,0,0])
      const clip=planes.map(([x,y,z,constant])=>({normal:{x,y,z},constant}))
      const count=patchList(new Float32Array(boxes),clip,0,records,draw,packed)
      const stable=ordered?{list:[...records],draw:[...draw],count}:null
      const {args,found,guard,emitted}=await p.evaluate(async({code,planes,boxes,packed,len,stable})=>{
        const adapter=await navigator.gpu.requestAdapter()
        const device=await adapter.requestDevice()
        try{
          const pipeline=await device.createComputePipelineAsync({layout:'auto',
            compute:{module:device.createShaderModule({code}),entryPoint:'main'}})
          const U=GPUBufferUsage
          const buffer=(a,usage=U.STORAGE)=>{
            const b=device.createBuffer({size:a.byteLength,usage:usage|U.COPY_DST|U.COPY_SRC})
            device.queue.writeBuffer(b,0,a)
            return b
          }
          // Clip also holds two projection rows for sub-pixel lake coverage.
          // Keep them zero for a plain ribbon, as in gridView.submit.
          const clip=new Float32Array(36)
          clip.set(planes.flat())
          clip[24]=Number(packed)
          const view=buffer(clip,U.UNIFORM)
          const count=buffer(new Uint32Array(stable?.draw??[0,1,0,0,0]))
          const cells=buffer(stable?new Uint32Array(stable.list):new Float32Array(boxes))
          const index=buffer(new Uint32Array(len*(packed?3:6)+1).fill(0xffffffff))
          const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
            entries:(stable?[cells,index]:[view,cells,index,count]).map((buffer,binding)=>({binding,resource:{buffer}}))})
          const read=device.createBuffer({size:index.size+20,usage:U.MAP_READ|U.COPY_DST})
          const enc=device.createCommandEncoder()
          const pass=enc.beginComputePass()
          pass.setPipeline(pipeline)
          pass.setBindGroup(0,group)
          pass.dispatchWorkgroups(stable?stable.count:boxes.length/8)
          pass.end()
          enc.copyBufferToBuffer(count,0,read,0,20)
          enc.copyBufferToBuffer(index,0,read,20,index.size)
          device.queue.submit([enc.finish()])
          await read.mapAsync(GPUMapMode.READ)
          const data=read.getMappedRange()
          const args=[...new Uint32Array(data,0,5)]
          const words=new (packed?Uint16Array:Uint32Array)(data,20)
          const found=[]
          for(let i=0;i<args[0];i+=6)found.push([...words.slice(i,i+6)])
          return {args,emitted:found.slice(),found:found.sort((a,b)=>a[0]-b[0]),guard:new Uint32Array(data).at(-1)}
        }finally{device.destroy()}
      },{code:ordered?emitGrid:gridShader,planes,boxes,packed,len:rows*(cols-1),stable})
      assert.deepEqual(args,[expected.length*6,1,0,0,0])
      assert.equal(guard,0xffffffff)
      assert.deepEqual(found,expected)
      if(ordered)assert.deepEqual(emitted,reference(boxes,planes,true))
      console.log({cols,rows,base,packed,x,ordered,quads:found.length})
    }
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
