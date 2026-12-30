import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Group,Matrix4,Vector3} from 'three/webgpu'
import {vec3} from 'three/tsl'
import {NodeIO} from '@gltf-transform/core'
import {KHRMeshQuantization,EXTMeshoptCompression,EXTTextureWebP} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {picture} from '../src/picture.js'
import {hairCards} from '../src/wishes/hair.js'
import {expression} from '../src/wishes/expression.js'
import {sheepskin} from '../src/sheepskin.js'

const mockLight={indirect:()=>vec3(1)}

test('Desktop High picture budgets remain locked at or above baseline while compact scales down',()=>{
  const high=picture('high',false)
  assert.ok(high.cube>=512&&high.sun>=4096&&high.sky>=5120)
  assert.equal(high.cube,512)
  assert.equal(high.sun,4096)
  assert.equal(high.sky,5120)
  const phoneHigh=picture('high',true)
  assert.ok(phoneHigh.cube<high.cube&&phoneHigh.sun<high.sun&&phoneHigh.sky<high.sky)
})

test('Sofia hair cards respond to car speed and open-top wind, preserve LOD & velocity history, and keep finite collision-safe geometry',()=>{
  const parent=new Group()
  const coachwork=new Set()
  const hair=hairCards(parent,mockLight,null,coachwork)
  assert.ok(hair.count>=150,'Desktop hair groom should have rich multi-layer ribbons')
  assert.ok(coachwork.has(hair.mesh))
  assert.equal(hair.mesh.castShadow,true)
  assert.equal(hair.mesh.receiveShadow,true)
  // LOD contract: fine index count > 2 * coarse index count (stored on geometry.userData.fullCount)
  const coarseCount=hair.geometry.userData.fullCount
  const fineCount=hair.geometry.index.count-coarseCount
  assert.ok(fineCount>2*coarseCount&&coarseCount>0&&coarseCount%3===0)

  const headM=new Matrix4().makeTranslation(0.324,1.013,0.154)
  // 1) Rest pose (0 m/s)
  hair.update(headM,{speed:0,open:true,wishTime:0})
  const posAttr=hair.geometry.getAttribute('position')
  const prevAttr=hair.geometry.getAttribute('prevPosition')
  const restPos=new Float32Array(posAttr.array)
  for(let i=0;i<restPos.length;i++)assert.ok(Number.isFinite(restPos[i]))

  // 2) Open-top highway speed (24 m/s): wind must displace tips aft (+Z) significantly more than at rest
  hair.update(headM,{speed:24,open:true,wishTime:1.0})
  const openPos=new Float32Array(posAttr.array)
  for(let i=0;i<openPos.length;i++)assert.ok(Number.isFinite(openPos[i]))
  // Compute mean aft (+Z) shift and RMS displacement
  let zRest=0,zOpen=0,rmsOpen=0
  for(let i=0;i<posAttr.count;i++){
    zRest+=restPos[i*3+2]
    zOpen+=openPos[i*3+2]
    const dx=openPos[i*3]-restPos[i*3],dy=openPos[i*3+1]-restPos[i*3+1],dz=openPos[i*3+2]-restPos[i*3+2]
    rmsOpen+=dx*dx+dy*dy+dz*dz
  }
  rmsOpen=Math.sqrt(rmsOpen/posAttr.count)
  const aftShift=(zOpen-zRest)/posAttr.count
  assert.ok(rmsOpen>0.004,`Expected visible open-top wind displacement, got ${rmsOpen}`)
  assert.ok(aftShift>0.002,`Expected hair tips to stream aft (+Z) at 24 m/s, got ${aftShift}`)

  // 3) Closed roof at 24 m/s should displace strictly less than open-top at 24 m/s
  hair.update(headM,{speed:24,open:false,wishTime:2.0})
  let zClosed=0
  for(let i=0;i<posAttr.count;i++)zClosed+=posAttr.array[i*3+2]
  const closedAft=(zClosed-zRest)/posAttr.count
  assert.ok(closedAft<aftShift,`Expected closed roof wind shift (${closedAft}) < open-top (${aftShift})`)

  // 4) savePose updates prevPosition buffer for TAA motion vectors
  hair.savePose()
  for(let i=0;i<posAttr.array.length;i+=29){
    assert.equal(prevAttr.array[i],posAttr.array[i])
  }
})

test('Child facial expression includes smooth subtle breathing cycle across time',()=>{
  const samples=[]
  for(let t=0;t<4.0;t+=0.25){
    const e=expression({speed:18,s:1200},{time:t,t,trip:1,age:0,lean:0,glance:0})
    assert.equal(typeof e.breath,'number')
    assert.ok(e.breath>=-1.2&&e.breath<=1.2)
    samples.push(e.breath)
  }
  const span=Math.max(...samples)-Math.min(...samples)
  assert.ok(span>1.4,`Expected full smooth breathing oscillation over 4s, got span ${span}`)
})

test('Delivered coat.glb gives both left and right driving gloves matched Loop subdivision density',async()=>{
  await MeshoptDecoder.ready
  const io=new NodeIO()
    .registerExtensions([KHRMeshQuantization,EXTMeshoptCompression,EXTTextureWebP])
    .registerDependencies({'meshopt.decoder':MeshoptDecoder})
  const doc=await io.read('public/models/coat.glb')
  const coatNode=doc.getRoot().listNodes().find(n=>n.getName()==='Coat')
  assert.ok(coatNode)
  const prim=coatNode.getMesh().listPrimitives()[0]
  const armAttr=prim.getAttribute('_ARM')
  let leftHand=0,rightHand=0
  const v=[0,0,0,0]
  for(let i=0;i<armAttr.getCount();i++){
    armAttr.getElement(i,v)
    if(v[2]>0.5){
      if(v[3]<0.5)leftHand++
      else rightHand++
    }
  }
  assert.ok(leftHand>5000,`Left glove hand vertices expected >5000, got ${leftHand}`)
  assert.ok(rightHand>5000,`Right glove hand vertices expected >5000 (matched 2-pass subdiv), got ${rightHand}`)
  const ratio=rightHand/leftHand
  assert.ok(ratio>0.75&&ratio<1.35,`Expected matched glove subdivision parity, got right/left=${ratio.toFixed(2)}`)
})

test('Targa Merino sheepskin inserts clear the measured backrest contour and toggle with Sofia passenger state',()=>{
  const body=new Group()
  const coachwork=new Set()
  const fleece=sheepskin(body,mockLight,coachwork)
  assert.equal(fleece.seats.length,2)
  assert.ok(coachwork.has(fleece.seats[0])&&coachwork.has(fleece.seats[1]))
  // Verify all vertices are finite and backrest vertices stay proud of the measured Targa backrest surface
  for(const m of fleece.seats){
    const pos=m.geometry.getAttribute('position')
    assert.ok(pos.count>4000,'Desktop High sheepskin should have dense multi-shell geometry')
    const p=new Vector3()
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i)
      assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z))
      // Backrest vertices (y > 0.56) must sit forward of the measured backrest plane (+0.008 m tolerance for bolster curvature)
      if(p.y>0.56){
        const maxZ=0.2796+(p.y-0.75)*0.2415+0.006
        assert.ok(p.z<=maxZ,`Backrest sheepskin vertex clips behind leather at y=${p.y.toFixed(3)}: z=${p.z.toFixed(4)} > ${maxZ.toFixed(4)}`)
      }
    }
  }
  // Passenger sheepskin hides cleanly when Sofia's child booster is active
  fleece.update({wishes:true})
  assert.equal(fleece.seats[0].visible,true)
  assert.equal(fleece.seats[1].visible,false)
  fleece.update({wishes:false})
  assert.equal(fleece.seats[1].visible,true)
})

test('Spyder interior UV/material fixes, WebGL2 fallback coverage, and zero Porsche references hold',()=>{
  const upholstery=readFileSync('src/spyder/upholstery.js','utf8')
  assert.ok(!upholstery.includes('wrap.mul(1.85)'),'Non-integer walnut wrap seam must stay removed')
  assert.ok(upholstery.includes('triplanar('),'Leather hide/dress should use tri-planar projection')
  const gaiter=readFileSync('src/spyder/gaiter.js','utf8')
  assert.ok(gaiter.includes('base.y'),'Shift gaiter must pass base.y cavity offset to hide()')
  const dash=readFileSync('src/spyder/dashboard.js','utf8')
  assert.ok(dash.includes('ashtrayAlloy'),'Ashtray must use separate ashtrayAlloy material without hub spot')
  const webglTarga=readFileSync('src/webgl/targa.js','utf8')
  assert.ok(webglTarga.includes('tan:')&&webglTarga.includes('welt:'),'WebGL2 finishes must include Spyder tan and welt')
  assert.ok(webglTarga.includes('spyderCockpit'),'WebGL2 fallback must populate Spyder cockpit wheel and gauges')
  // Zero Porsche strings across all newly authored/modified modules and CREDITS
  for(const path of ['src/wishes/hair.js','src/wishes/skin.js','src/sheepskin.js','src/driver.js','public/CREDITS.txt']){
    const text=readFileSync(path,'utf8')
    assert.ok(!/porsche/i.test(text),`Forbidden brand string found in ${path}`)
  }
})
