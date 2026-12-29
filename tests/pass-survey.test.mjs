import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {unpack} from '../src/italy/giau.js'
import {surveyField} from '../src/italy/earthworks.js'
import {path} from '../src/turnoffs.js'
import {route} from '../src/route.js'

const survey=readFileSync(new URL('../public/terrain/gusela.bin',import.meta.url))
test('The pass rejects partial, oversized and misrouted surveys before mesh allocation',async()=>{
  const fail=/Incomplete pass survey/
  await assert.rejects(unpack(survey.subarray(0,10)),fail)
  await assert.rejects(unpack(survey.subarray(0,survey.length-1)),fail)
  for(const [offset,value] of [[0,0],[4,500000],[8,4920524],[12,0],[16,0]]){
    const bad=Buffer.from(survey)
    bad.writeUInt32LE(value,offset)
    await assert.rejects(unpack(bad),fail)
  }
})

test('Ra Gusela, the towers and the high ridge retain their survey crests, sun paths and road clearance',async()=>{
  const data=await unpack(survey)
  const {p,n,idx,uv,stone}=data
  const count=p.length/3
  assert.ok(survey.length<3.25*1048576)
  assert.ok(Object.values(data).reduce((sum,x)=>sum+x.byteLength,0)<17*1048576)
  assert.ok(count>200000&&count<300000)
  assert.equal(uv.length,2*count)
  assert.equal(stone.length,4*count)
  assert.equal(n.length,p.length)
  assert.ok(idx instanceof Uint32Array&&idx.length%3===0&&idx.every(i=>i<count))
  const spans=[[3464,14853,600.56],[3743,14606,489.63],[2821,15739,635.28]]
  const top=spans.map(()=>0)
  const {closest}=surveyField(path('pass',0))
  let coverage=0
  for(let i=0;i<count;i++){
    const k=i*3,x=p[k],h=p[k+1],s=-p[k+2]
    assert.ok(Math.abs(Math.hypot(n[k],n[k+1],n[k+2])-1)<.00001)
    for(let j=0;j<spans.length;j++){
      if(Math.abs(x-spans[j][0])<2&&Math.abs(s-spans[j][1])<2)top[j]=Math.max(top[j],h)
    }
    const main=route(s),ramp=s<14488&&closest(x,s)
    if(h>main.h-8)assert.ok(Math.abs(x-main.x)>26)
    if(ramp&&h>ramp.h-8)assert.ok(ramp.dist>19)
    for(let j=0;j<6;j++){
      const v=j<2?uv[i*2+j]*255:stone[i*4+j-2]
      if(v<42)coverage|=1<<j
      if(v>164)coverage|=1<<(6+j)
    }
  }
  for(let j=0;j<spans.length;j++)assert.ok(Math.abs(top[j]-spans[j][2])<.2)
  assert.equal(coverage,4095,'flat visibility, cavity, drift, wind or slope field')
})
