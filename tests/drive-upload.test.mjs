import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Texture} from 'three/webgpu'
import {surveyDecoder,uploadSurvey} from '../src/survey-upload.js'

test('Terrain strips can reuse a decoder only after success, and release it on interruption or world teardown',async t=>{
  const prior=globalThis.Worker
  t.after(()=>{if(prior)globalThis.Worker=prior;else delete globalThis.Worker})
  const live=new Set(),ids=[]
  let serial=0
  globalThis.Worker=class{
    constructor(){this.id=++serial;live.add(this)}
    postMessage({mask,blob}){
      ids.push(this.id)
      if(blob==='stop')return
      const pixels=new Uint8Array(mask?1:4).fill(this.id)
      const data=blob==='fail'?{error:'corrupt tile'}:{pixels,width:1,height:1,rows:1,y:0}
      queueMicrotask(()=>this.onmessage({data}))
    }
    terminate(){assert.ok(live.delete(this))}
  }
  const writes=[]
  const queue={onSubmittedWorkDone(){return Promise.resolve()},writeTexture(_,a){writes.push(...a)}}
  const renderer={initTexture(){},backend:{generateMipmaps(){},get(){return {texture:{}}},
    device:{queue,pushErrorScope(){},popErrorScope(){return null}}}}
  const life=new AbortController(),pool=surveyDecoder(life.signal)
  function upload(blob,signal=life.signal){
    const map=new Texture()
    map.name=blob
    return uploadSurvey(renderer,map,blob,signal,pool)
  }
  await upload('slopes')
  await Promise.all([upload('horizon'),upload('ice')])
  assert.deepEqual(ids,[1,1,2])
  assert.deepEqual(writes,[1,1,1,1,1,2,2,2,2])
  assert.equal(live.size,1)
  assert.equal([...live][0].onmessage,null)
  await assert.rejects(upload('fail'),/corrupt tile/)
  assert.equal(live.size,0)
  const cancel=new AbortController(),paused=upload('stop',cancel.signal)
  cancel.abort()
  await assert.rejects(paused,{name:'AbortError'})
  assert.equal(live.size,0)
  await upload('firn')
  life.abort()
  assert.equal(live.size,0)
  await assert.rejects(upload('horizon'),{name:'AbortError'})
  assert.equal(serial,4)
})
