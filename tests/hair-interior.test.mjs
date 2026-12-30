import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {
  DataTexture,DoubleSide,FrontSide,Group,Matrix4,MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,MeshStandardNodeMaterial,Quaternion,Vector3
} from 'three/webgpu'
import {vec3} from 'three/tsl'
import {NodeIO} from '@gltf-transform/core'
import {KHRMeshQuantization,EXTMeshoptCompression,EXTTextureWebP} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {picture} from '../src/picture.js'
import {hairCards} from '../src/wishes/hair.js'
import {expression} from '../src/wishes/expression.js'
import {driverHair} from '../src/driver-hair.js'
import {sheepskin} from '../src/sheepskin.js'
import {hide,walnut} from '../src/spyder/upholstery.js'
import {folds,foldsMatrix} from '../src/spyder/gaiter.js'
import {spec} from '../src/spyder.js'
import {gestures} from '../src/reaches.js'
import {knobPosition,pivot} from '../src/selector.js'
import {shifter} from '../src/shifter.js'

const mockLight={
  indirect:()=>vec3(1),
  polish:()=>vec3(0),
  bounce:vec3(0.2)
}
const mockTex=new DataTexture(new Uint8Array([128,128,128,255]),1,1)
const mockAssets={'valdora-saddle':mockTex,'valdora-walnut':mockTex,hide:mockTex}

async function readCoatGlb(){
  await MeshoptDecoder.ready
  const io=new NodeIO()
    .registerExtensions([KHRMeshQuantization,EXTMeshoptCompression,EXTTextureWebP])
    .registerDependencies({'meshopt.decoder':MeshoptDecoder})
  const doc=await io.read('public/models/coat.glb')
  return doc.getRoot().listNodes().find(n=>n.getName()==='Coat')
}

test('Desktop High picture budgets remain locked at or above baseline while compact scales down',()=>{
  const high=picture('high',false)
  assert.ok(high.cube>=512&&high.sun>=4096&&high.sky>=5120)
  assert.equal(high.cube,512)
  assert.equal(high.sun,4096)
  assert.equal(high.sky,5120)
  const phoneHigh=picture('high',true)
  assert.ok(phoneHigh.cube<high.cube&&phoneHigh.sun<high.sun&&phoneHigh.sky<high.sky)
})

test('Sofia hair cards use MeshBasicNodeMaterial, rounded crown, curly back locks, half-rate Verlet interpolation, and wind response',()=>{
  const parent=new Group()
  const coachwork=new Set()
  const hair=hairCards(parent,mockLight,null,coachwork)
  assert.ok(hair.material instanceof MeshBasicNodeMaterial,'Hair cards must avoid wasted PCSS/GGX PBR on overdraw')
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
  let maxLocalY=-Infinity
  let backMinX=Infinity,backMaxX=-Infinity,backCount=0
  let backMinZ=Infinity,backMaxZ=-Infinity
  for(let i=0;i<posAttr.count;i++){
    const x=restPos[i*3],y=restPos[i*3+1],z=restPos[i*3+2]
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    if(y-1.013>maxLocalY)maxLocalY=y-1.013
    if(z>0.154+0.03){
      backCount++
      if(x<backMinX)backMinX=x;if(x>backMaxX)backMaxX=x
      if(z<backMinZ)backMinZ=z;if(z>backMaxZ)backMaxZ=z
    }
  }
  assert.ok(maxLocalY>=0.088,`Expected rounded crown peak >= 0.088 m above head origin, got ${maxLocalY.toFixed(4)}`)
  assert.ok(backCount>200&&backMaxX-backMinX>0.09&&backMaxZ-backMinZ>0.025,
    `Expected full curved back hair volume (count=${backCount}, dx=${(backMaxX-backMinX).toFixed(3)}, dz=${(backMaxZ-backMinZ).toFixed(3)})`)

  // 2) Half-rate 12 Hz Verlet + GPU vertex interpolation (odd frames perform zero rebuilds/uploads)
  const rebuilds0=hair.rebuilds
  hair.update(headM,{speed:18,open:true,wishTime:1/24})
  const evenInter=hair.interpT.value
  const rebuildsAfterEven=hair.rebuilds
  hair.update(headM,{speed:18,open:true,wishTime:2/24})
  const oddInter=hair.interpT.value
  const rebuildsAfterOdd=hair.rebuilds
  assert.equal(rebuildsAfterEven-rebuilds0,1,'Even frame should run exactly one rebuild')
  assert.equal(rebuildsAfterOdd-rebuildsAfterEven,0,'Odd frame should skip CPU rebuild/upload via GPU interpolation')
  assert.equal(evenInter,0.5)
  assert.equal(oddInter,1.0)
  assert.equal(hair.prevInterpT.value,0.5)

  // 3) Open-top highway speed (24 m/s): wind must displace tips aft (+Z) significantly more than at rest
  hair.update(headM,{speed:24,open:true,wishTime:1.0})
  const openPos=new Float32Array(posAttr.array)
  let zRest=0,zOpen=0,rmsOpen=0
  for(let i=0;i<posAttr.count;i++){
    const dx=openPos[i*3]-restPos[i*3],dy=openPos[i*3+1]-restPos[i*3+1],dz=openPos[i*3+2]-restPos[i*3+2]
    zRest+=restPos[i*3+2];zOpen+=openPos[i*3+2]
    rmsOpen+=dx*dx+dy*dy+dz*dz
  }
  rmsOpen=Math.sqrt(rmsOpen/posAttr.count)
  const aftShift=(zOpen-zRest)/posAttr.count
  assert.ok(rmsOpen>0.004,`Expected visible open-top wind displacement, got ${rmsOpen}`)
  assert.ok(aftShift>0.002,`Expected hair tips to stream aft (+Z) at 24 m/s, got ${aftShift}`)

  // 4) Closed roof at 24 m/s should displace strictly less than open-top at 24 m/s
  hair.update(headM,{speed:24,open:false,wishTime:2.0})
  let zClosed=0
  for(let i=0;i<posAttr.count;i++)zClosed+=posAttr.array[i*3+2]
  const closedAft=(zClosed-zRest)/posAttr.count
  assert.ok(closedAft<aftShift,`Expected closed roof wind shift (${closedAft}) < open-top (${aftShift})`)

  // 5) savePose updates prevPosition buffer when interpT reached 1.0
  hair.savePose()
  for(let i=0;i<posAttr.array.length;i+=29){
    assert.equal(prevAttr.array[i],posAttr.array[i])
  }
})

test('Child facial expression relaxes at rest (closed jaw) and laughs on glances with smooth breathing',()=>{
  const samples=[]
  for(let t=0;t<4.5;t+=0.25){
    const e=expression({speed:18,s:1200},{time:t,t,trip:1,age:0,lean:0,glance:0})
    assert.equal(typeof e.breath,'number')
    assert.ok(e.breath>=-1.2&&e.breath<=1.2)
    assert.ok(e.smile<0.45,`Expected relaxed resting smile < 0.45 at t=${t}, got ${e.smile}`)
    assert.ok(e.jaw<-1.0,`Expected closed resting jaw < -1.0 at t=${t}, got ${e.jaw}`)
    samples.push(e.breath)
  }
  const span=Math.max(...samples)-Math.min(...samples)
  assert.ok(span>1.4,`Expected full smooth breathing oscillation over 4.5s, got span ${span}`)
  const laugh=expression({speed:20,s:1200},{time:8.35,t:8.35,trip:1,age:0,lean:0,glance:1})
  assert.ok(laugh.smile>0.8&&laugh.jaw>2.0,`Expected occasional glance laugh, got smile=${laugh.smile}, jaw=${laugh.jaw}`)
})

test('Driver short hair cards build finite scalp geometry with procedural DataTexture',()=>{
  const head=new Group()
  const dh=driverHair(head,mockLight)
  assert.ok(dh.count>=100,`Expected >= 100 layered short hair cards, got ${dh.count}`)
  assert.ok(dh.mesh.material instanceof MeshBasicNodeMaterial)
  assert.equal(dh.mesh.material.side,DoubleSide)
  assert.ok(dh.mesh.material.map instanceof DataTexture)
  const pos=dh.geometry.getAttribute('position')
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    assert.ok(Math.abs(x)<0.14&&y>0.03&&y<0.32&&Math.abs(z)<0.16,
      `Driver hair card outside scalp bounds: (${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)})`)
  }
  dh.update({speed:22,open:true,time:1.5})
})

test('Delivered coat.glb keeps matched glove subdivision parity and smooth clamped neckline',async()=>{
  const coatNode=await readCoatGlb()
  assert.ok(coatNode)
  const tr=coatNode.getTranslation(),sc=coatNode.getScale()
  const prim=coatNode.getMesh().listPrimitives()[0]
  const posAttr=prim.getAttribute('POSITION')
  const armAttr=prim.getAttribute('_ARM')
  let leftHand=0,rightHand=0,maxNeckY=-Infinity
  const v=[0,0,0,0],p=[0,0,0]
  for(let i=0;i<armAttr.getCount();i++){
    armAttr.getElement(i,v)
    posAttr.getElement(i,p)
    const x=p[0]*sc[0]+tr[0],y=p[1]*sc[1]+tr[1],z=p[2]*sc[2]+tr[2]
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    if(v[2]>0.5){
      if(v[3]<0.5)leftHand++
      else rightHand++
    }
    if(v[0]+v[1]+v[2]===0&&y>0.925&&y>maxNeckY)maxNeckY=y
  }
  assert.ok(leftHand>5000,`Left glove hand vertices expected >5000, got ${leftHand}`)
  assert.ok(rightHand>5000,`Right glove hand vertices expected >5000, got ${rightHand}`)
  const ratio=rightHand/leftHand
  assert.ok(ratio>0.75&&ratio<1.35,`Expected matched glove subdivision parity, got right/left=${ratio.toFixed(2)}`)
  assert.ok(maxNeckY<0.990,`Expected clamped smooth neckline without collar spikes (<0.990 m), got ${maxNeckY.toFixed(4)}`)
})

test('Spyder radio-reach gesture contacts tuner knob and clears shift gaiter across all 5 gears',async()=>{
  const coatNode=await readCoatGlb()
  const tr=coatNode.getTranslation(),sc=coatNode.getScale()
  const prim=coatNode.getMesh().listPrimitives()[0]
  const posAttr=prim.getAttribute('POSITION')
  const armAttr=prim.getAttribute('_ARM')
  // Collect right-hand glove vertices in coat local space
  const rightPts=[]
  const a=[0,0,0,0],p=[0,0,0]
  for(let i=0;i<armAttr.getCount();i++){
    armAttr.getElement(i,a)
    if(a[2]>0.5&&a[3]>=0.5){
      posAttr.getElement(i,p)
      rightPts.push(new Vector3(p[0],p[1],p[2]))
    }
  }
  const fakeMesh={position:new Vector3(...tr),scale:new Vector3(...sc),userData:coatNode.getExtras()}
  const apply=gestures(fakeMesh)
  const {geo}=folds()
  const gPos=geo.attributes.position
  // Build max gaiter radius profile by height slice (local gaiter coords)
  const sliceR=new Float32Array(20)
  for(let i=0;i<gPos.count;i++){
    const h=gPos.getY(i),r=Math.hypot(gPos.getX(i),gPos.getZ(i))
    const bin=Math.max(0,Math.min(19,Math.floor(h/0.005)))
    if(r>sliceR[bin])sliceR[bin]=r
  }
  const pose=Array.from({length:7},()=>new Matrix4())
  const L=new Vector3(),R=new Vector3(),tip=new Vector3(),worldP=new Vector3()
  const gMat=new Matrix4(),invG=new Matrix4(),localG=new Vector3()
  const indexTip=new Vector3(0.148,0.019,0.001)
  const base=new Vector3(0.014,0.578,-0.138)
  const rightPalm=new Quaternion(...fakeMesh.userData.rightPalm)
  const wristLocal=new Vector3(...fakeMesh.userData.arms[1][2]).sub(fakeMesh.position).divideScalar(sc[0])
  const pDec=new Vector3(),qDec=new Quaternion(),sDec=new Vector3(),wristCar=new Vector3(),worldLook=new Quaternion()
  for(let gear=1;gear<=5;gear++){
    pose.forEach(m=>m.identity())
    const v={chassis:spec,gear,shift:1,wheel:0,hands:{tune:{t:0.484,direction:1}}}
    const active=apply(pose,v,L,R)
    assert.equal(active,true)
    pose[5].decompose(pDec,qDec,sDec)
    wristCar.copy(wristLocal).applyMatrix4(pose[5]).multiplyScalar(sc[0]).add(fakeMesh.position)
    worldLook.copy(qDec).multiply(rightPalm)
    const dist=wristCar.clone().add(indexTip.clone().applyQuaternion(worldLook)).distanceTo(spec.tunerKnob)
    assert.ok(dist<0.0045,`Expected fingertip within 4.5 mm of tunerKnob on gear ${gear}, got ${(dist*1000).toFixed(2)} mm`)
    knobPosition({chassis:spec,gear},tip).sub(pivot).normalize()
    foldsMatrix(gMat,tip)
    invG.copy(gMat).invert()
    let clips=0
    for(const rp of rightPts){
      worldP.copy(rp).multiplyScalar(sc[0]).add(fakeMesh.position).applyMatrix4(pose[5])
      localG.copy(worldP).applyMatrix4(invG)
      if(localG.y>0.002&&localG.y<0.086){
        const bin=Math.max(0,Math.min(19,Math.floor(localG.y/0.005)))
        if(Math.hypot(localG.x,localG.z)<sliceR[bin]-0.001)clips++
      }
    }
    assert.equal(clips,0,`Expected 0 right-glove verts inside gaiter for gear ${gear}, got ${clips}`)
  }
})

test('Spyder walnut(), hide(), and gaiter folds() instantiate valid physical/node materials and wider boot waist',()=>{
  const wMat=walnut(mockAssets,mockLight)
  assert.ok(wMat instanceof MeshPhysicalNodeMaterial)
  assert.ok(wMat.colorNode&&wMat.normalNode&&wMat.roughnessNode&&wMat.emissiveNode)
  assert.ok(wMat.clearcoat>=0.85&&wMat.roughness>=0.10&&wMat.roughness<=0.25)
  const hMat=hide(mockAssets,mockLight,0xcf873e,0.56,1.35,0.578)
  assert.ok(hMat instanceof MeshStandardNodeMaterial)
  assert.ok(hMat.colorNode&&hMat.normalNode&&hMat.roughnessNode&&hMat.emissiveNode)
  const {geo,dart}=folds()
  assert.ok(dart.length>14)
  const pos=geo.attributes.position
  let lowerMaxR=0
  for(let i=0;i<pos.count;i++){
    const h=pos.getY(i)
    if(h>0.004&&h<0.012){
      const r=Math.hypot(pos.getX(i),pos.getZ(i))
      if(r>lowerMaxR)lowerMaxR=r
    }
  }
  assert.ok(lowerMaxR>=0.042,`Expected fuller lower gaiter skirt radius >= 42 mm, got ${(lowerMaxR*1000).toFixed(1)} mm`)
})

test('Targa Merino sheepskin inserts use FrontSide, clear measured backrest, and toggle with cockpit/wishes',()=>{
  const body=new Group()
  const coachwork=new Set()
  const fleece=sheepskin(body,mockLight,coachwork)
  assert.equal(fleece.seats.length,2)
  assert.equal(fleece.seats[0].material.side,FrontSide)
  assert.ok(coachwork.has(fleece.seats[0])&&coachwork.has(fleece.seats[1]))
  for(const m of fleece.seats){
    const pos=m.geometry.getAttribute('position')
    assert.ok(pos.count>4000,'Desktop High sheepskin should have dense multi-shell geometry')
    const p=new Vector3()
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i)
      assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z))
      if(p.y>0.56){
        const maxZ=0.2796+(p.y-0.75)*0.2415+0.006
        assert.ok(p.z<=maxZ,`Backrest sheepskin vertex clips behind leather at y=${p.y.toFixed(3)}: z=${p.z.toFixed(4)} > ${maxZ.toFixed(4)}`)
      }
    }
  }
  fleece.update({wishes:true,cockpit:false})
  assert.equal(fleece.seats[0].visible,true)
  assert.equal(fleece.seats[1].visible,false)
  fleece.update({wishes:false,cockpit:true})
  assert.equal(fleece.seats[0].visible,false)
  assert.equal(fleece.seats[1].visible,true)
})

test('Non-coach Targa shifter mounts directly on body at exact pivot without cell offset',()=>{
  const prevDoc=globalThis.document
  globalThis.document={
    createElement:()=>({width:0,height:0,getContext:()=>({
      fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},
      set fillStyle(_){},set strokeStyle(_){},set lineWidth(_){},set font(_){},
      set textAlign(_){},set textBaseline(_){}
    })})
  }
  try{
    const body=new Group(),original=new Group(),bakelite=new MeshStandardNodeMaterial()
    const lever=shifter(body,original,bakelite,mockLight)
    assert.equal(lever.joint.parent,body)
    assert.ok(lever.joint.position.distanceTo(pivot)<1e-6)
  }finally{
    globalThis.document=prevDoc
  }
})

test('Zero forbidden manufacturer brand references remain in authored modules and CREDITS',()=>{
  for(const path of ['src/wishes/hair.js','src/wishes/skin.js','src/sheepskin.js','src/driver.js','src/driver-hair.js','public/CREDITS.txt']){
    const text=readFileSync(path,'utf8')
    assert.ok(!/porsche/i.test(text),`Forbidden brand string found in ${path}`)
  }
})
