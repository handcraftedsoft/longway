import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Matrix4} from 'three/webgpu'
import {spec} from '../src/spyder.js'
import {ProbeMetal} from '../src/probe-metal.js'
import {bank,readings} from '../src/spyder/instruments.js'
import {cockpitHub} from '../src/grip.js'
import {knobPosition,pivot,length} from '../src/selector.js'
import {folds,foldsMatrix} from '../src/spyder/gaiter.js'

const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b)
const read=v=>readings(v,new Float64Array(10))

test('The open GT has two main dials around the steering axis, oil between, five on the centre stack',()=>{
  assert.equal(bank.length,8)
  near((bank[0][0]+bank[1][0])/2,cockpitHub.x)
  near(bank[2][0],cockpitHub.x)
  assert.ok(bank[2][1]>bank[0][1])
  assert.equal(bank[0][6],'giri/min')
  assert.equal(bank[1][5],'km/h')
  for(let i=0;i<bank.length;i++)for(let j=0;j<i;j++){
    const [x,y,,r]=bank[i],[u,v,,s]=bank[j]
    assert.ok(Math.hypot(x-u,y-v)>(r+s+10)*.001,'bezel contact '+i+' '+j)
  }
})

test('Gauge sweeps agree with print, oil, heat and all three clock hands follow the simulation',()=>{
  const off=read({}),cruise=read({rpm:4000,speed:150/3.6})
  const hot=read({rpm:4000,speed:150/3.6,time:60,travel:132000})
  assert.ok(off.every(Number.isFinite))
  near(off[0],133*Math.PI/180)
  near(off[1],134*Math.PI/180)
  near(cruise[0],0)
  near(cruise[1],0)
  assert.ok(cruise[2]<off[2])
  assert.ok(hot[4]<cruise[4]&&hot[5]<cruise[5])
  assert.ok(hot[7]>cruise[7])
  near(cruise[6]-hot[6],Math.PI/360)
  near(cruise[8]-hot[8],Math.PI/30)
  near(cruise[9]-hot[9],2*Math.PI)
  const spinning=read({rpm:9500,speed:135})
  near(spinning[0],-off[0])
  near(spinning[1],-off[1])
})

test('Every GT gate and cross-gate keeps the leather cuff on the shaft with a fixed base',()=>{
  const base=new Vector3(.014,.578,-.138)
  const collar=new Vector3(0,.086,0),edge=new Vector3(.063,0,0)
  const matrix=new Matrix4(),tip=new Vector3()
  for(let from=0;from<=5;from++)for(let to=0;to<=5;to++)for(let k=0;k<=50;k++){
    const v={chassis:spec,gear:to,shiftFrom:from,shiftTo:to,shift:k/50}
    knobPosition(v,tip).sub(pivot)
    near(tip.length(),length)
    foldsMatrix(matrix,tip.normalize())
    near(edge.clone().applyMatrix4(matrix).distanceTo(base.clone().add(edge)),0)
    const cuff=collar.clone().applyMatrix4(matrix).sub(pivot)
    near(cuff.clone().cross(tip).length(),0)
    assert.ok(cuff.length()>.238&&cuff.length()<length-.046)
  }
})

test('The driver reaches the left spindle on the sloping GT receiver',()=>{
  const p=new Vector3(.046-.074,.656-.655,-.294+.294+.0235)
  p.applyAxisAngle(new Vector3(1,0,0),-.286).add(new Vector3(0,.613,-.266))
  near(spec.tunerKnob.distanceTo(p),0)
  assert.doesNotThrow(()=>structuredClone(spec))
})

test('The sheared gaiter clears the underlay and cannot pull free of its ring',()=>{
  const {geo,dart}=folds()
  const {position,normal}=geo.attributes
  const tip=new Vector3(),point=new Vector3(),base=new Vector3(.014,.578,-.138)
  const matrix=new Matrix4()
  for(let gear=0;gear<=5;gear++){
    knobPosition({chassis:spec,gear},tip).sub(pivot).normalize()
    foldsMatrix(matrix,tip)
    let neck=0,lip=0
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i)
      const r=Math.hypot(point.x,point.z),h=point.y
      const sample=point.applyMatrix4(matrix).sub(base)
      assert.ok(sample.y>.00044,'cut through metal underlay')
      if(h<.001){
        assert.ok(Math.abs(Math.hypot(sample.x,sample.z)-.063)<.0008)
        lip++
      }
      if(h>.0859){
        const dy=sample.y
        sample.x-=matrix.elements[4]*dy
        sample.z-=matrix.elements[6]*dy
        near(Math.hypot(sample.x,sample.z),r)
        neck++
      }
    }
    assert.ok(lip>=32&&neck===lip)
  }
  assert.ok(dart.length>14)
  for(let i=0;i<normal.count;i++)
    near(point.fromBufferAttribute(normal,i).length(),1,.00001)
})

test('Probe-plated parts use ambient fill only for diffuse light',()=>{
  const m=new ProbeMetal({roughness:.098,metalness:.963})
  const model=m.setupLightingModel()
  let samples=0
  model.indirectRadiance(()=>{samples++})
  assert.equal(samples,0)
  assert.equal(m.lights,true)
  near(m.metalness,.963)
  assert.equal(typeof model.direct,'function')
  assert.equal(typeof model.indirectDiffuse,'function')
})
