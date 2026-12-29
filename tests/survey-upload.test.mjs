import test from 'node:test'
import assert from 'node:assert/strict'
import {RedFormat,RGBAFormat,Texture} from 'three/webgpu'
import {uploadSurvey} from '../src/survey-upload.js'
import {occlusionStrip} from '../src/survey-strip.js'

test('Horizon transfers every red sample, including the short last strip, with no RGB padding',async t=>{
  const saved=globalThis.Worker
  t.after(()=>{if(saved)globalThis.Worker=saved;else delete globalThis.Worker})
  const image=new Uint8ClampedArray(4*3072*3)
  for(let i=0;i<image.length;i+=4)image.set([(i/4*17)%257,123,31,255],i)
  const source=new Blob([image])
  let workers=0
  globalThis.Worker=class{
    postMessage(config){
      if(config){
        workers++
        assert.equal(config.blob,source)
        this.mask=config.mask
      }
      const y=config?0:2,rows=Math.min(2,3-y)
      const rgba=image.subarray(4*3072*y,4*3072*(y+rows))
      const pixels=this.mask?occlusionStrip(rgba):rgba
      queueMicrotask(()=>this.onmessage({data:{width:3072,height:3,y,rows,pixels}}))
    }
    terminate(){workers--}
  }
  for(const name of ['horizon','slopes']){
    const map=new Texture()
    map.name=name
    const mask=name==='horizon',writes=[],ops=[]
    const queue={
      writeTexture(dest,bytes,{bytesPerRow},extent){
        assert.equal(bytesPerRow,3072*(mask?1:4))
        assert.deepEqual(dest.origin,[0,writes.length*2])
        assert.deepEqual(extent,[3072,writes.length?1:2])
        writes.push(Buffer.from(bytes))
        ops.push('write')
      },
      onSubmittedWorkDone(){ops.push('fence');return Promise.resolve()}
    }
    const backend={device:{queue,pushErrorScope(){},popErrorScope(){return null}},
      get(){return {texture:{}}},generateMipmaps(){ops.push('mips')}}
    const renderer={backend,initTexture(target){
      assert.equal(target.format,mask?RedFormat:RGBAFormat)
      assert.equal(target.source.dataReady,false)
      assert.equal(target.mipmapsAutoUpdate,false)
      ops.push('allocate')
    }}
    await uploadSurvey(renderer,map,source,new AbortController().signal)
    assert.equal(workers,0)
    assert.deepEqual(ops,['allocate','write','write','mips','fence'])
    assert.deepEqual(Buffer.concat(writes),Buffer.from(mask?image.filter((_,i)=>i%4===0):image))
  }
})
