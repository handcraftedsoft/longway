import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {
  BufferAttribute,BufferGeometry,DataTexture,DoubleSide,FrontSide,Group,Matrix4,Mesh,
  MeshBasicMaterial,MeshBasicNodeMaterial,MeshPhysicalNodeMaterial,MeshStandardNodeMaterial,
  Quaternion,Vector3,Vector4
} from 'three/webgpu'
import {float,uniform,vec3} from 'three/tsl'
import {NodeIO} from '@gltf-transform/core'
import {KHRMeshQuantization,EXTMeshoptCompression,EXTTextureWebP} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {picture} from '../src/picture.js'
import {hairCards,extractHairPrimitives} from '../src/wishes/hair.js'
import {dress as dressCompanion,stripClayHorn} from '../src/wishes/skin.js'
import {expression} from '../src/wishes/expression.js'
import {driverHair} from '../src/driver-hair.js'
import sharp from 'sharp'
import {sheepskin} from '../src/sheepskin.js'
import {hide,walnut} from '../src/spyder/upholstery.js'
import {dashboard as spyderDashboard,furniture as spyderFurniture} from '../src/spyder/dashboard.js'
import {folds,foldsMatrix} from '../src/spyder/gaiter.js'
import {spec} from '../src/spyder.js'
import {gestures} from '../src/reaches.js'
import {knobPosition,pivot} from '../src/selector.js'
import {targa as webglTarga} from '../src/webgl/targa.js'

const mockLight={
  indirect:()=>vec3(1),
  direct:()=>float(1),
  polish:()=>vec3(0),
  bounce:vec3(0.2),
  frame:uniform(new Matrix4()),
  window:float(0.5),
  sun:{}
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

test('Sofia hair cards use lean two-pass MeshBasicNodeMaterial with Early-Z core ordering, bounded translucent wisps, rounded crown, curly back locks, half-rate Verlet interpolation, and wind response',()=>{
  const parent=new Group()
  const coachwork=new Set()
  const hair=hairCards(parent,mockLight,null,coachwork)
  assert.ok(hair.material instanceof MeshBasicNodeMaterial,'Hair cards must avoid wasted PCSS/GGX PBR on overdraw')
  assert.equal(hair.material.depthWrite,true,'Pass A core cards must write depth for Early-Z')
  assert.ok(hair.wisps&&hair.wisps.material instanceof MeshBasicNodeMaterial,'Translucent outer wisps pass must exist')
  assert.equal(hair.wisps.material.transparent,true)
  assert.equal(hair.wisps.material.depthWrite,false)
  assert.ok(hair.coreCount>=150,`Expected >=150 opaque-cutout helical core curls, got ${hair.coreCount}`)
  assert.ok(hair.wispCount>=40&&hair.wispCount<=68,`Expected bounded lean translucent wisp budget (40..68) to prevent overdraw, got ${hair.wispCount}`)
  assert.ok(hair.count>=200,'Desktop two-pass helical hair groom should have dense crown + curly wisp coverage')
  assert.ok(hair.bow&&hair.bow.isMesh,'Sculpted front-right satin red ribbon bow mesh must be mounted')
  assert.ok(hair.bow.geometry.getAttribute('position').count>=800,'Satin crimson ribbon bow should use smooth multi-segment loops')
  const bowCol=hair.bow.material.color
  assert.ok(bowCol.r>0.65&&bowCol.r>bowCol.g*4&&bowCol.r>bowCol.b*3,`Expected vivid crimson satin bow, got rgb(${bowCol.r.toFixed(2)},${bowCol.g.toFixed(2)},${bowCol.b.toFixed(2)})`)
  assert.ok(coachwork.has(hair.mesh)&&coachwork.has(hair.wisps))
  assert.equal(hair.mesh.castShadow,true)
  assert.equal(hair.mesh.receiveShadow,true)
  assert.equal(hair.wisps.castShadow,true)
  assert.equal(hair.wisps.receiveShadow,true)
  // LOD contract: fine index count > 2 * coarse index count on both core and wisps
  for(const g of [hair.geometry,hair.wisps.geometry]){
    const coarseCount=g.userData.fullCount
    const fineCount=g.index.count-coarseCount
    assert.ok(fineCount>2*coarseCount&&coarseCount>0&&coarseCount%3===0)
  }

  const headM=new Matrix4().makeTranslation(0.324,1.013,0.154)
  // 1) Rest pose (0 m/s)
  hair.update(headM,{speed:0,open:true,wishTime:0})
  const posAttr=hair.geometry.getAttribute('position')
  const prevAttr=hair.geometry.getAttribute('prevPosition')
  const restPos=new Float32Array(posAttr.array)
  let maxLocalY=-Infinity,minLocalX=Infinity,maxLocalX=-Infinity
  let backMinX=Infinity,backMaxX=-Infinity,backCount=0
  let backMinZ=Infinity,backMaxZ=-Infinity
  for(let i=0;i<posAttr.count;i++){
    const x=restPos[i*3],y=restPos[i*3+1],z=restPos[i*3+2]
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    if(y-1.013>maxLocalY)maxLocalY=y-1.013
    if(x-0.324<minLocalX)minLocalX=x-0.324
    if(x-0.324>maxLocalX)maxLocalX=x-0.324
    if(z>0.154+0.03){
      backCount++
      if(x<backMinX)backMinX=x;if(x>backMaxX)backMaxX=x
      if(z<backMinZ)backMinZ=z;if(z>backMaxZ)backMaxZ=z
    }
  }
  assert.ok(maxLocalY>=0.088,`Expected rounded crown peak >= 0.088 m above head origin, got ${maxLocalY.toFixed(4)}`)
  assert.ok(maxLocalX-minLocalX>=0.20,`Expected voluminous side curl span >= 0.20 m, got ${(maxLocalX-minLocalX).toFixed(4)}`)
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
    assert.ok(e.smile<0.32,`Expected relaxed resting smile < 0.32 at t=${t}, got ${e.smile}`)
    assert.ok(e.jaw<-2.2,`Expected closed resting jaw < -2.2 at t=${t}, got ${e.jaw}`)
    samples.push(e.breath)
  }
  const span=Math.max(...samples)-Math.min(...samples)
  assert.ok(span>1.4,`Expected full smooth breathing oscillation over 4.5s, got span ${span}`)
  const laugh=expression({speed:20,s:1200},{time:8.35,t:8.35,trip:1,age:0,lean:0,glance:1})
  assert.ok(laugh.smile>0.8&&laugh.jaw>2.0,`Expected occasional glance laugh, got smile=${laugh.smile}, jaw=${laugh.jaw}`)
})

test('Driver short hair cards build smooth mipmapped continuous-alpha scalp geometry clearing bare nape skin',()=>{
  const head=new Group()
  const dh=driverHair(head,mockLight)
  assert.ok(dh.count>=220,`Expected >=220 cohesive tapered short hair locks over dark espresso root bed, got ${dh.count}`)
  assert.ok(dh.mesh.material instanceof MeshBasicNodeMaterial)
  assert.equal(dh.mesh.material.side,DoubleSide)
  assert.equal(dh.mesh.material.transparent,true,'Driver hair should use continuous anti-aliased alpha (zero stipple dither)')
  assert.equal(dh.mesh.castShadow,true,'Driver short hair cards should cast shadows')
  assert.ok(dh.mesh.material.map instanceof DataTexture)
  assert.equal(dh.mesh.material.map.generateMipmaps,true,'Driver hair atlas must enable mipmaps to prevent distance stipple aliasing')
  const pos=dh.geometry.getAttribute('position')
  let minY=Infinity
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    if(y<minY)minY=y
    assert.ok(Math.abs(x)<0.14&&y>=0.108&&y<0.32&&Math.abs(z)<0.16,
      `Driver hair card outside scalp/nape bounds: (${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)})`)
  }
  assert.ok(minY>=0.108,`Expected nape hairline clearance >= 0.108 m (zero dots on bare neck skin), got ${minY.toFixed(4)}`)
  dh.update({speed:22,open:true,time:1.5})
})

test('Delivered coat.glb keeps intact shoulders, smooth neckline, glove parity, and 3D sculpted dorsal keyhole',async()=>{
  const coatNode=await readCoatGlb()
  assert.ok(coatNode)
  const tr=coatNode.getTranslation(),sc=coatNode.getScale()
  const prim=coatNode.getMesh().listPrimitives()[0]
  const posAttr=prim.getAttribute('POSITION')
  const armAttr=prim.getAttribute('_ARM')
  const ud=coatNode.getExtras()
  const palms=[ud.leftPalm,ud.rightPalm].map((b,i)=>
    new Matrix4().compose(new Vector3(...ud.arms[i][2]),new Quaternion(...b),new Vector3(1,1,i?-1:1)).invert())
  let leftHand=0,rightHand=0,shoulderVerts=0,maxNeckY=-Infinity
  const archZ=[],rimZ=[]
  const v=[0,0,0,0],p=[0,0,0],pt=new Vector3()
  for(let i=0;i<armAttr.getCount();i++){
    armAttr.getElement(i,v)
    posAttr.getElement(i,p)
    const x=p[0]*sc[0]+tr[0],y=p[1]*sc[1]+tr[1],z=p[2]*sc[2]+tr[2]
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    if(v[2]>0.5){
      if(v[3]<0.5)leftHand++
      else rightHand++
      pt.set(x,y,z).applyMatrix4(palms[v[3]>=0.5?1:0]).multiplyScalar(1000)
      const arch=Math.hypot((pt.x-41)*1.43,(pt.y+5)*0.84)-18.5
      if(pt.z<-3.8){
        if(arch<-2)archZ.push(pt.z)
        else if(arch>0.5&&arch<3.2)rimZ.push(pt.z)
      }
    }
    if(y>0.88)shoulderVerts++
    if(v[0]+v[1]+v[2]===0&&y>0.925&&y>maxNeckY)maxNeckY=y
  }
  assert.ok(leftHand>5000,`Left glove hand vertices expected >5000, got ${leftHand}`)
  assert.ok(rightHand>5000,`Right glove hand vertices expected >5000, got ${rightHand}`)
  const ratio=rightHand/leftHand
  assert.ok(ratio>0.75&&ratio<1.35,`Expected matched glove subdivision parity, got right/left=${ratio.toFixed(2)}`)
  assert.ok(shoulderVerts>=1000,`Expected intact shoulder geometry (>=1000 verts y>0.88 vs R8 broken 718), got ${shoulderVerts}`)
  assert.ok(maxNeckY<0.990,`Expected clamped smooth neckline without collar spikes (<0.990 m), got ${maxNeckY.toFixed(4)}`)
  assert.ok(archZ.length>=60&&rimZ.length>=40,`Expected Pass-3 dense sculpted dorsal keyhole verts (${archZ.length}/${rimZ.length})`)
  const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
  const stepMm=mean(archZ)-mean(rimZ)
  assert.ok(stepMm>=3.0,`Expected >=3.0 mm steep physical 3D dorsal keyhole recess step, got ${stepMm.toFixed(2)} mm`)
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
    let clips=0,minShaft=Infinity
    const knobPos=knobPosition({chassis:spec,gear},new Vector3())
    const shaftDir=knobPos.clone().sub(pivot)
    const shaftLenSq=shaftDir.lengthSq()
    for(const rp of rightPts){
      worldP.copy(rp).multiplyScalar(sc[0]).add(fakeMesh.position).applyMatrix4(pose[5])
      localG.copy(worldP).applyMatrix4(invG)
      if(localG.y>0.002&&localG.y<0.086){
        const bin=Math.max(0,Math.min(19,Math.floor(localG.y/0.005)))
        if(Math.hypot(localG.x,localG.z)<sliceR[bin]-0.001)clips++
      }
      // Also confirm hand clears upper chrome shift shaft & knob (not buried behind lever!)
      const proj=Math.max(0,Math.min(1,worldP.clone().sub(pivot).dot(shaftDir)/shaftLenSq))
      const closest=pivot.clone().addScaledVector(shaftDir,proj)
      const dShaft=worldP.distanceTo(closest)
      if(dShaft<minShaft)minShaft=dShaft
    }
    assert.equal(clips,0,`Expected 0 right-glove verts inside gaiter for gear ${gear}, got ${clips}`)
    assert.ok(minShaft>=0.025,`Expected right glove >=25 mm clear of shift shaft on gear ${gear}, got ${(minShaft*1000).toFixed(1)} mm`)
  }
})

test('Spyder walnut(), hide(), and 4-panel gaiter folds() instantiate valid physical/node materials and wider boot waist',()=>{
  const wMat=walnut(mockAssets,mockLight)
  assert.ok(wMat instanceof MeshPhysicalNodeMaterial)
  assert.ok(wMat.colorNode&&wMat.normalNode&&wMat.roughnessNode&&wMat.emissiveNode)
  assert.ok(wMat.clearcoat>=0.90&&wMat.roughness>=0.10&&wMat.roughness<=0.25)
  const hMat=hide(mockAssets,mockLight,0xcf873e,0.56,1.35,0.578)
  assert.ok(hMat instanceof MeshStandardNodeMaterial)
  assert.ok(hMat.colorNode&&hMat.normalNode&&hMat.roughnessNode&&hMat.emissiveNode)
  const {geo,dart,seams}=folds()
  assert.ok(dart.length>14)
  assert.equal(seams.length,4,'4-panel sewn shift boot must produce 4 vertical stitched seams')
  for(const s of seams)assert.ok(s.length>30)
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

test('Targa Merino sheepskin wraps bolsters with plush sculpted cushion + soft translucent wool fuzz, clears backrest, and toggles cleanly',()=>{
  const body=new Group()
  const coachwork=new Set()
  const fleece=sheepskin(body,mockLight,coachwork)
  assert.equal(fleece.seats.length,2)
  assert.equal(fleece.seats[0].material.side,FrontSide)
  assert.equal(fleece.seats[0].material.transparent,true,'Upper wool fuzz halo shells use soft continuous alpha (zero camo flakes)')
  assert.equal(fleece.seats[0].material.depthWrite,false)
  assert.equal(fleece.seats[0].children.length,1,'Each seat should carry an opaque thick sculpted Merino cushion base')
  assert.equal(fleece.seats[0].children[0].material.depthWrite,true)
  assert.ok(fleece.seats[0].children[0].renderOrder<fleece.seats[0].renderOrder,'Opaque cushion renders before upper wool fuzz halo')
  assert.ok(coachwork.has(fleece.seats[0])&&coachwork.has(fleece.seats[1]))
  for(const [si,m] of fleece.seats.entries()){
    const seatX=si===0?-0.337:0.337
    const pos=m.geometry.getAttribute('position')
    const basePos=m.children[0].geometry.getAttribute('position')
    assert.ok(pos.count>4000,'Desktop High sheepskin should have dense multi-shell geometry')
    const p=new Vector3()
    let maxDx=0,maxSquabY=-Infinity,baseMaxSquabY=-Infinity,maxBackY=-Infinity
    for(let i=0;i<basePos.count;i++){
      const by=basePos.getY(i),bz=basePos.getZ(i)
      if(bz<0.10&&by>baseMaxSquabY)baseMaxSquabY=by
    }
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i)
      assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z))
      const dx=Math.abs(p.x-seatX)
      if(dx>maxDx)maxDx=dx
      if(p.z<0.10&&p.y>maxSquabY)maxSquabY=p.y
      if(p.y>0.56){
        if(p.y>maxBackY)maxBackY=p.y
        const maxZ=0.2796+(p.y-0.75)*0.2415+0.006
        assert.ok(p.z<=maxZ,`Backrest sheepskin vertex clips behind leather at y=${p.y.toFixed(3)}: z=${p.z.toFixed(4)} > ${maxZ.toFixed(4)}`)
      }
    }
    assert.ok(maxDx>=0.26,`Expected sheepskin to wrap inboard & outboard bolsters (|dx|>=0.26 m), got ${maxDx.toFixed(3)} m`)
    assert.ok(maxBackY>=0.995,`Expected sheepskin backrest to wrap top shoulder (>=0.995 m), got ${maxBackY.toFixed(3)} m`)
    assert.ok(maxSquabY-baseMaxSquabY>=0.014,`Expected plush wool fuzz loft >= 14 mm above cushion base, got ${((maxSquabY-baseMaxSquabY)*1000).toFixed(1)} mm`)
  }
  fleece.update({wishes:true,cockpit:false})
  assert.equal(fleece.seats[0].visible,true)
  assert.equal(fleece.seats[1].visible,false)
  fleece.update({wishes:false,cockpit:true})
  assert.equal(fleece.seats[0].visible,false)
  assert.equal(fleece.seats[1].visible,true)
})

test('WebGL2 targa() exercises real non-coach Targa and coach Spyder interior mount & update paths',async()=>{
  const prevDoc=globalThis.document,prevPath2D=globalThis.Path2D
  const noop=()=>{},grad=()=>({addColorStop:noop})
  const ctx=new Proxy({},{get:(_,k)=>k==='measureText'?()=>({width:12}):k==='createLinearGradient'||k==='createRadialGradient'?grad:noop,set:()=>true})
  globalThis.Path2D=class{}
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>ctx})}
  const coatNode=await readCoatGlb()
  const prim=coatNode.getMesh().listPrimitives()[0]
  function buildCoatGroup(){
    const geo=new BufferGeometry()
    const pos=prim.getAttribute('POSITION'),arm=prim.getAttribute('_ARM')
    geo.setAttribute('position',new BufferAttribute(pos.getArray().slice(),3,pos.getNormalized()))
    geo.setAttribute('_arm',new BufferAttribute(arm.getArray().slice(),4,true))
    const mesh=new Mesh(geo,new MeshBasicMaterial({color:0x222222}))
    mesh.name='Coat'
    mesh.position.fromArray(coatNode.getTranslation())
    mesh.scale.fromArray(coatNode.getScale())
    mesh.userData=structuredClone(coatNode.getExtras())
    const g=new Group()
    g.add(mesh)
    return g
  }
  function mockShell(){
    const g=new Group()
    for(const c of ['LF','LB','RF','RB']){
      const w=new Group();w.name='wheel'+c
      const u=new Group();u.name='upright'+c
      g.add(w,u)
    }
    for(const n of ['bladeL','bladeR','springL','springR']){
      const p=new Group();p.name=n;g.add(p)
    }
    return g
  }
  const env={sun:uniform(new Vector4(0.45,0.55,-0.7,0)),layers:uniform(2)}
  const road={x:0,y:0,z:0,yaw:0,pitch:0,bank:0,k:0,grade:0,tunnel:0,lamps:0}
  const state={s:100,u:0,offset:0,speed:18,rpm:3600,wheel:0.12,time:5,gear:3,shift:1,shiftFrom:3,shiftTo:3,color:0,open:true,cockpit:false}
  try{
    // 1) Non-coach Targa WebGL2 path: shifter mounts on body at exact pivot, dash updates cleanly
    const targaScene=new Group()
    const targaAssets={targa:mockShell(),coat:buildCoatGroup(),portrait:new Group(),hide:mockTex,claret:new Group(),honey:new Group()}
    const tCar=webglTarga(targaScene,targaAssets,env)
    assert.ok(tCar.dash.lever,'Non-coach WebGL2 Targa must create its gear lever')
    assert.equal(tCar.dash.lever.joint.parent,tCar.body,'Targa shifter must mount directly on body without cell offset')
    assert.ok(tCar.dash.lever.joint.position.distanceTo(pivot)<1e-6)
    for(const cockpit of [false,true]){
      tCar.update({...state,cockpit},road)
      assert.ok(tCar.dash.mount.position.toArray().every(Number.isFinite))
    }

    // 2) Coach Spyder WebGL2 path: lever is null (no misplaced Targa knob), 3-spoke walnut wheel mounts on cell
    const spyderScene=new Group()
    const spyderAssets={valdora:mockShell(),coat:buildCoatGroup(),portrait:new Group(),hide:mockTex}
    const coach={spec,linkHeadlamps:()=>noop,fitDriver:noop}
    const sCar=webglTarga(spyderScene,spyderAssets,env,coach)
    assert.equal(sCar.dash.lever,null,'Coach Spyder WebGL2 must not mount the Targa shifter')
    assert.ok(sCar.cell!==sCar.body&&sCar.cell.position.distanceTo(new Vector3(...spec.cell))<1e-6)
    assert.ok(sCar.dash.mount.children.length>=6,'Spyder WebGL2 steering mount should hold 3-spoke walnut/alloy wheel')
    for(const cockpit of [false,true]){
      sCar.update({...state,cockpit,chassis:spec},road)
      assert.ok(sCar.dash.mount.position.toArray().every(Number.isFinite))
    }
  }finally{
    globalThis.document=prevDoc
    globalThis.Path2D=prevPath2D
  }
})

test('Spyder crash pad uses ultra-matte suede and sits elevated above shell_leather to eliminate grazing dash glare',()=>{
  const prevDoc=globalThis.document
  const noop=()=>{},grad=()=>({addColorStop:noop})
  const ctx=new Proxy({},{get:(_,k)=>k==='createLinearGradient'||k==='createRadialGradient'?grad:noop,set:()=>true})
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>ctx})}
  try{
    const trim=spyderFurniture(mockAssets,mockLight,{chrome:new MeshBasicMaterial(),dark:new MeshBasicMaterial(),bakelite:new MeshBasicMaterial(),diamond:new MeshBasicMaterial()})
    assert.ok(trim.pad instanceof MeshPhysicalNodeMaterial,'Crash pad must use MeshPhysicalNodeMaterial')
    assert.ok(trim.pad.roughness>=0.95&&trim.pad.ior<=1.08&&trim.pad.specularIntensity<=0.02&&trim.pad.envMapIntensity<=0.05,
      `Expected ultra-matte suede crash pad, got rough=${trim.pad.roughness} ior=${trim.pad.ior} spec=${trim.pad.specularIntensity} env=${trim.pad.envMapIntensity}`)
    const dash=new Group()
    spyderDashboard(dash,trim)
    const padMeshes=[]
    dash.traverse(o=>{if(o.isMesh&&o.material===trim.pad)padMeshes.push(o)})
    assert.ok(padMeshes.length>=3,'Crash pad top + twin stitched piping lines should be mounted')
    let maxPadY=-Infinity
    for(const m of padMeshes){
      m.updateMatrixWorld(true)
      const p=m.geometry.getAttribute('position')
      const v=new Vector3()
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld)
        if(v.y>maxPadY)maxPadY=v.y
      }
    }
    assert.ok(maxPadY>=0.947,`Expected elevated crash pad clearing baseline dash lip (cellY>=0.947 vs old 0.9417), got ${maxPadY.toFixed(4)}`)
  }finally{
    globalThis.document=prevDoc
  }
})

test('Sofia skin dress() uses zero fragment maskNode discard (preserving Apple Silicon TBDR HSR) and stripClayHorn drops only brown shoulder clay-horn triangles',()=>{
  const g=new BufferGeometry()
  // Tri 0 (coarse) & Tri 2 (fine): brown clay shoulder horn (x=85, y=-105, z=45 mm) -> must be stripped
  // Tri 1 (coarse) & Tri 3 (fine): cream cardigan collar (x=35, y=-135, z=-15 mm, bright RGB 232,220,208) -> must stay
  // Tri 4 (fine): sunlit face cheek (x=35, y=10, z=-50 mm, warm skin RGB 210,160,130) -> must stay
  const pos=new Float32Array([
    0.085,-0.105,0.045, 0.090,-0.108,0.048, 0.082,-0.112,0.042, // horn verts 0,1,2 -> uv (0,0) = brown
    0.035,-0.135,-0.015, 0.042,-0.138,-0.012, 0.032,-0.142,-0.018, // cardigan verts 3,4,5 -> uv (1,0) = cream
    0.035,0.010,-0.050, 0.040,0.008,-0.048, 0.032,0.015,-0.052  // face verts 6,7,8 -> uv (0,0) = brown/warm, y>0
  ])
  const uvs=new Float32Array([
    0,0, 0,0, 0,0,
    1,0, 1,0, 1,0,
    0,0, 0,0, 0,0
  ])
  const nrm=new Float32Array(27).fill(0)
  for(let i=2;i<27;i+=3)nrm[i]=1
  const bones=new Float32Array(36).fill(0)
  const weights=new Float32Array(36).fill(0)
  for(let i=0;i<36;i+=4)weights[i]=1
  g.setAttribute('position',new BufferAttribute(pos,3))
  g.setAttribute('uv',new BufferAttribute(uvs,2))
  g.setAttribute('normal',new BufferAttribute(nrm,3))
  g.setAttribute('_bone',new BufferAttribute(bones,4))
  g.setAttribute('_weight',new BufferAttribute(weights,4))
  // coarse = 6 indices (Tri 0 horn + Tri 1 cardigan), fine = 9 indices (Tri 2 horn + Tri 3 cardigan + Tri 4 face)
  g.setIndex(new BufferAttribute(new Uint16Array([0,1,2, 3,4,5,  0,1,2, 3,4,5, 6,7,8]),1))
  // 2x2 RGBA albedo: (0,0)=dark brown clay hair (132,102,68), (1,0)=cream cardigan (232,220,208)
  const rgba=new Uint8Array([
    132,102,68,255,  232,220,208,255,
    132,102,68,255,  232,220,208,255
  ])
  const newCoarse=stripClayHorn(g,rgba,2,2,6)
  assert.equal(newCoarse,3,'Coarse range should drop horn tri and keep 1 cardigan tri (3 indices)')
  assert.equal(g.index.count,9,'Total index count should drop both horn tris and keep cardigan + face (9 indices)')
  const model={name:'sofia',geometry:g,material:{map:mockTex,normalMap:null},userData:{coarse:newCoarse}}
  const dressed=dressCompanion(model,mockLight,4)
  assert.equal(dressed.material.maskNode,null,'Sofia MeshStandardNodeMaterial must not set fragment maskNode discard')
})

async function readMesh2HairGlb(path){
  await MeshoptDecoder.ready
  const io=new NodeIO()
    .registerExtensions([KHRMeshQuantization,EXTMeshoptCompression,EXTTextureWebP])
    .registerDependencies({'meshopt.decoder':MeshoptDecoder})
  const doc=await io.read(path)
  const root=new Group()
  for(const node of doc.getRoot().listNodes()){
    const meshDef=node.getMesh()
    if(!meshDef)continue
    for(const prim of meshDef.listPrimitives()){
      const geo=new BufferGeometry()
      const map={POSITION:'position',NORMAL:'normal',TANGENT:'tangent',TEXCOORD_0:'uv',COLOR_0:'color',_HAIR_DATA:'_hair_data'}
      for(const [sem,attrName] of Object.entries(map)){
        const acc=prim.getAttribute(sem)
        if(!acc)continue
        geo.setAttribute(attrName,new BufferAttribute(acc.getArray().slice(),acc.getElementSize(),acc.getNormalized()))
      }
      const idx=prim.getIndices()
      if(idx)geo.setIndex(new BufferAttribute(idx.getArray().slice(),1))
      const m=new Mesh(geo,new MeshBasicMaterial())
      m.name=meshDef.getName()||node.getName()
      m.userData=structuredClone(node.getExtras()||{})
      root.add(m)
    }
  }
  return root
}

test('Delivered mesh-2-hair sofia-hair.glb and driver-hair.glb import cleanly into hairCards() and driverHair() with valid strandStripAtlas textures and zero inverted WGSL smoothsteps',async()=>{
  // 1) Sofia baked mesh-2-hair GLB -> extractHairPrimitives -> hairCards()
  const sofiaScene=await readMesh2HairGlb('public/models/sofia-hair.glb')
  const parsedSofia=extractHairPrimitives(sofiaScene)
  assert.ok(parsedSofia?.coreGeo&&parsedSofia?.wispGeo,'sofia-hair.glb must export both core (Pass A) and wisp (Pass B) primitives')
  const parent=new Group()
  const coachwork=new Set()
  const hair=hairCards(parent,mockLight,mockTex,coachwork,parsedSofia)
  assert.equal(hair.mode,'mesh-2-hair')
  assert.ok(hair.coreCount>=250,`Expected >=250 mesh-2-hair core cards, got ${hair.coreCount}`)
  assert.ok(hair.wispCount>=40&&hair.wispCount<=68,`Expected bounded mesh-2-hair wisp count (40..68), got ${hair.wispCount}`)
  assert.equal(hair.rebuilds,0,'GPU-driven mesh-2-hair must perform 0 CPU geometry rebuilds per frame')
  assert.equal(hair.mesh.castShadow,true)
  assert.equal(hair.mesh.matrixAutoUpdate,false,'SofiaHair matrix must sync directly to headMatrix for exact sun-streams shadows')
  assert.equal(hair.mesh.material.depthWrite,true)
  assert.equal(hair.wisps.material.transparent,true)
  assert.equal(hair.wisps.material.depthWrite,false)
  for(const attr of ['position','normal','tangent','uv','color','_hair_data']){
    assert.ok(hair.geometry.getAttribute(attr),`sofia-hair.glb core geometry missing required attribute ${attr}`)
  }
  const sPos=hair.geometry.getAttribute('position')
  let sMinY=Infinity,sMaxY=-Infinity,sMinX=Infinity,sMaxX=-Infinity
  for(let i=0;i<sPos.count;i++){
    const x=sPos.getX(i),y=sPos.getY(i),z=sPos.getZ(i)
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    if(y<sMinY)sMinY=y;if(y>sMaxY)sMaxY=y
    if(x<sMinX)sMinX=x;if(x>sMaxX)sMaxX=x
  }
  assert.ok(sMaxY>0.085&&sMaxY<0.16,`Sofia mesh-2-hair crown must align 1:1 with sofia.glb head top (0.085..0.16), got ${sMaxY.toFixed(4)}`)
  assert.ok(sMinY<-0.12&&sMinY>-0.25,`Sofia mesh-2-hair lower curls must reach shoulders (-0.25..-0.12), got ${sMinY.toFixed(4)}`)
  assert.ok(sMaxX-sMinX>=0.20,`Sofia mesh-2-hair side curl span expected >=0.20 m, got ${(sMaxX-sMinX).toFixed(4)}`)
  const headM=new Matrix4().makeTranslation(0.324,1.013,0.154)
  hair.update(headM,{speed:24,open:true,wishTime:1.2})
  assert.ok(hair.windU.value>0.8,`Expected open-top wind uniform >0.8 at 24 m/s, got ${hair.windU.value}`)
  assert.ok(Math.abs(hair.mesh.matrix.elements[12]-0.324)<1e-6,'SofiaHair mesh.matrix must track headMatrix translation')
  hair.update(headM,{speed:24,open:false,wishTime:1.5})
  assert.ok(hair.windU.value<0.4,`Expected closed-roof wind uniform <0.4 at 24 m/s, got ${hair.windU.value}`)
  hair.savePose()

  // 2) Driver baked mesh-2-hair GLB -> driverHair()
  const driverScene=await readMesh2HairGlb('public/models/driver-hair.glb')
  const dParent=new Group()
  const dh=driverHair(dParent,mockLight,driverScene,mockTex)
  assert.equal(dh.mode,'mesh-2-hair')
  assert.ok(dh.count>=220,`Expected >=220 driver mesh-2-hair short cards, got ${dh.count}`)
  assert.equal(dh.mesh.castShadow,true)
  assert.equal(dh.mesh.material.depthWrite,true)
  assert.ok(dh.wisps&&dh.wisps.material.transparent&&!dh.wisps.material.depthWrite)
  const dPos=dh.geometry.getAttribute('position')
  let dMinY=Infinity,dMaxY=-Infinity
  for(let i=0;i<dPos.count;i++){
    const x=dPos.getX(i),y=dPos.getY(i),z=dPos.getZ(i)
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    if(y<dMinY)dMinY=y;if(y>dMaxY)dMaxY=y
    assert.ok(Math.abs(x)<0.13&&y>=0.095&&y<0.30&&Math.abs(z)<0.15,
      `Driver mesh-2-hair vertex out of portrait.glb head bounds: (${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)})`)
  }
  assert.ok(dMaxY>0.23&&dMinY>=0.095,`Driver mesh-2-hair Y span [${dMinY.toFixed(3)}, ${dMaxY.toFixed(3)}] misaligned with portrait.glb`)
  dh.update({speed:20,open:true,time:2.0})

  // 3) Delivered 8-column strandStripAtlas WebP textures contain non-empty multi-fiber alpha & AO
  for(const texPath of ['public/textures/sofia-hair-strip.webp','public/textures/driver-hair-strip.webp']){
    const {data,info}=await sharp(texPath).ensureAlpha().raw().toBuffer({resolveWithObject:true})
    assert.equal(info.width,1024,`${texPath} must be 1024px wide`)
    assert.equal(info.height,1024,`${texPath} must be 1024px tall`)
    let opaque=0,semi=0,aoSum=0
    for(let i=0;i<data.length;i+=4){
      const a=data[i+3]
      if(a>180)opaque++
      else if(a>20)semi++
      if(a>40)aoSum+=data[i+1]
    }
    const px=info.width*info.height
    assert.ok(opaque/px>0.12&&opaque/px<0.78,`${texPath} opaque strand coverage ${(100*opaque/px).toFixed(1)}% outside 12..78%`)
    assert.ok(semi/px>0.03,`${texPath} anti-aliased multi-fiber alpha fringe too sparse (${(100*semi/px).toFixed(1)}%)`)
    assert.ok(aoSum/Math.max(1,opaque+semi)>40,`${texPath} baked AO channel unexpectedly crushed`)
  }

  // 4) Apple Silicon Metal MSL guard: zero inverted numeric smoothstep(hi, lo, x) calls in hair/skin/driver shaders
  const smoothRe=/smoothstep\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,/g
  for(const file of ['src/wishes/skin.js','src/wishes/hair.js','src/driver-hair.js','src/driver.js']){
    const src=readFileSync(file,'utf8')
    let m
    while((m=smoothRe.exec(src))!==null){
      const a=parseFloat(m[1]),b=parseFloat(m[2])
      assert.ok(a<b,`Inverted smoothstep(${m[1]}, ${m[2]}, ...) in ${file} causes undefined Metal MSL behaviour`)
    }
  }
})

test('Zero forbidden manufacturer brand references remain in authored modules and CREDITS',()=>{
  for(const path of ['src/wishes/hair.js','src/wishes/skin.js','src/sheepskin.js','src/driver.js','src/driver-hair.js','public/CREDITS.txt']){
    const text=readFileSync(path,'utf8')
    assert.ok(!/porsche/i.test(text),`Forbidden brand string found in ${path}`)
  }
})
