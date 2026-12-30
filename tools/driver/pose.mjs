// Pose the jacket, arms, hands and legs on the actual seat / wheel / pedals.
// This is the retargeting rig. Feet and wrists are targets, and knees and
// elbows have pole vectors. Bake four influences per vertex into a neutral
// driving pose and retain the two arm chains for the steering solver.
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {meshopt,prune,textureCompress} from '@gltf-transform/functions'
import {MeshoptEncoder} from 'meshoptimizer'
import {Matrix4,Quaternion,Vector3} from 'three'
import sharp from 'sharp'
import fs from 'node:fs'
import {rightHand,tailor} from './grips.mjs'
import {fingerPoses,gestures,range} from './fingers.mjs'

const input='.cache/reference/driver/'
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder})
const doc=await io.read(input+'dog-walker-rig.glb'),root=doc.getRoot()
const skin=root.listSkins()[0],joints=skin.listJoints()
const mesh=root.listMeshes()[0],prim=mesh.listPrimitives()[0]
const V=(...a)=>new Vector3(...a)
const pts=Object.fromEntries(joints.map(j=>[j.getName(),V(...j.getWorldTranslation())]))
const Q=()=>new Quaternion()
const {sqrt,max,min}=Math
const delta=(a,b)=>a.clone().sub(b)
const basis=(d,x)=>{
  const a=d.clone().normalize(),c=V().crossVectors(a,x).normalize(),b=V().crossVectors(c,a)
  return Q().setFromRotationMatrix(new Matrix4().makeBasis(a,b,c))
}
const swivel=(p,q)=>Q().setFromUnitVectors(p.normalize(),q.normalize())
const left=V(1,0,0),up=V(0,1,0)
const upright=Q().setFromAxisAngle(up,Math.PI)
const lean=Q().setFromAxisAngle(left,.205).multiply(upright)
const seat=V(-.333,.548,.107),k=.91,pose={}
const body=p=>delta(p,pts.hips).multiplyScalar(k).applyQuaternion(lean).add(seat)
function joint(name,loc,q,grip=0){
  pose[name]={loc,q,grip}
}
function point(bone,child,base,end,parent,grip=0){
  const org=delta(pts[child],pts[bone]).applyQuaternion(parent)
  const rot=swivel(org,delta(end,base)).multiply(parent)
  joint(bone,base,rot,grip)
  return rot
}
function elbow(a,b,from,to,end,pole){
  const u=pts[from].distanceTo(pts[to])*k, v=pts[to].distanceTo(pts[end])*k
  const side=delta(b,a)
  const d=side.length()
  if(d>u+v+.01||d<Math.abs(u-v))throw new Error('Unreachable '+end+' '+d)
  const x=(d*d+u*u-v*v)/(2*d),y=sqrt(max(0,u*u-x*x))
  side.normalize()
  const angle=pole.clone().addScaledVector(side,-pole.dot(side)).normalize()
  return a.clone().addScaledVector(side,x).addScaledVector(angle,y)
}
for(const [name,p] of Object.entries(pts))joint(name,body(p),lean)
const steering=V(-.322,.79,-.151),axis=V(0,.46,1).normalize(),top=V(0,1,-.46).normalize()
let leftPalm,rightPalm,targets
for(const s of [-1,1]){
  const side=s<0?'L':'R', bone=name=>name+'_'+side
  const thigh=bone('thigh'),calf=bone('calf'),foot=bone('foot')
  const hip=body(pts[thigh])
  const shoe=V(-.331+s*.11,.271,-.54)
  const knee=elbow(hip,shoe,thigh,calf,foot,V(s*.26,1,-.6))
  point(thigh,calf,hip,knee,upright)
  point(calf,foot,knee,shoe,upright)
  const pitch=Q().setFromAxisAngle(left,.479).multiply(upright)
  joint(foot,shoe,pitch)
  joint(bone('toe'),delta(pts[bone('toe')],pts[foot]).multiplyScalar(k).applyQuaternion(pitch).add(shoe),pitch)

  const upper=bone('upperarm'),fore=bone('forearm'),hand=bone('hand')
  const a=s<0?.375:.282
  const radial=left.clone().multiplyScalar(Math.cos(a)*s).addScaledVector(top,Math.sin(a))
  const lateral=top.clone().multiplyScalar(Math.cos(a)).addScaledVector(left,-s*Math.sin(a))
  const handle=(r,z,h=0)=>steering.clone().addScaledVector(radial,.188+r).addScaledVector(axis,z).addScaledVector(lateral,h)
  const shoulder=body(pts[upper]),wrist=handle(.017,.087,-.021)
  const e=elbow(shoulder,wrist,upper,fore,hand,V(s*.22,-1,.33))
  const qa=point(upper,fore,shoulder,e,lean,.03)
  const qb=point(fore,hand,e,wrist,qa,.36)
  const q0=basis(delta(pts[bone('middle_01')],pts[hand]),delta(pts[bone('index_01')],pts[bone('pinky_01')]))
  const q1=basis(delta(handle(.03,-.002),wrist),lateral)
  if(s<0)leftPalm=q1.clone()
  else rightPalm=q1.clone()
  const palm=q1.multiply(q0.invert())
  joint(hand,wrist,palm,1)
  function fingers(into){
    const articulated={}
    for(const name of ['index','middle','ring','pinky','thumb']){
      const b1=bone(name+'_01'),b2=bone(name+'_02'),b3=bone(name+'_03')
      let p=delta(pts[b1],pts[hand]).multiplyScalar(k).applyQuaternion(palm).add(wrist)
      const targets=into(name)
      let last=palm
      for(const [i,b] of [b1,b2,b3].entries()){
        const onward=i===0?delta(pts[b2],pts[b1]):delta(pts[b3],pts[b2])
        const q=swivel(onward.clone().applyQuaternion(last),delta(targets[i],p)).multiply(last)
        articulated[b]={loc:p,q,grip:1}
        p=onward.multiplyScalar(k).applyQuaternion(q).add(p)
        last=q
      }
    }
    return articulated
  }
  Object.assign(pose,fingers(name=>{
    const height=({index:.027,middle:.008,ring:-.011,pinky:-.028,thumb:.028})[name]
    return name==='thumb'?[handle(-.028,.026,.038),handle(-.019,.003,.046),handle(-.013,-.008,.048)]:
      [handle(.022,-.026,height),handle(-.006,-.028,height),handle(-.023,-.012,height)]
  }))
  if(s<0)targets=fingerPoses(wrist,leftPalm,fingers)
  else rightHand(targets,wrist,rightPalm,fingers,handle(-.011,.007))
}

const bones=fit=>joints.map((j,i)=>{
  const name=j.getName(),{loc,q,grip}=fit[name]||pose[name]
  const inv=new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i,[]))
  const m=new Matrix4().compose(loc,q,V(k,k,k))
  const invRest=new Matrix4().makeTranslation(pts[name].clone().negate())
  const toWorld=new Matrix4().fromArray(j.getWorldMatrix())
  return {m:m.multiply(invRest).multiply(toWorld).multiply(inv),grip,name}
})
const skinning=bones(pose)
for(const target of targets){
  target.joints=bones(target.pose)
  target.points=[]
}
const attrib=n=>prim.getAttribute(n)
const coord=attrib('POSITION'),normals=attrib('NORMAL')
const weights=attrib('WEIGHTS_0'),index=attrib('JOINTS_0')
const count=coord.getCount(),arms=new Uint8Array(count*4)
const {data:dyed,info:dim}=await sharp(prim.getMaterial().getBaseColorTexture().getImage()).removeAlpha().raw().toBuffer({resolveWithObject:true})
const uv=attrib('TEXCOORD_0')
const ease=(a,b,v)=>{
  const t=min(1,max(0,(v-a)/(b-a)))
  return t*t*(3-2*t)
}
const chains=['L','R'].map(side=>{
  const [s,e,h]=['upperarm','forearm','hand'].map(name=>pose[name+'_'+side].loc)
  const elbowAxis=delta(h,s).normalize()
  const gloveAxis=delta(h,e).normalize().addScaledVector(axis,-.72).normalize()
  return {e,h,elbowAxis,gloveAxis,line:delta(h,e).normalize()}
})
const pattern=tailor(joints,skin,pts,k),digits=new Float32Array(count*3)
const drop=new Uint8Array(count),collarBlend=new Float32Array(count)
for(let j=0;j<count;j++){
  const raw=V(...coord.getElement(j,[])),N=V(...normals.getElement(j,[]))
  const p=V(),n=V()
  const joint=index.getElement(j,[]),weight=weights.getElement(j,[])
  digits.set(pattern(raw,joint,weight),3*j)
  let grip=0,face=0
  for(let c=0;c<4;c++){
    const {m,grip:w,name}=skinning[joint[c]]
    p.addScaledVector(raw.clone().applyMatrix4(m),weight[c])
    n.addScaledVector(N.clone().transformDirection(m),weight[c])
    grip+=w*weight[c]
    if(w>0&&weight[c]>0){
      arms[j*4]=min(255,arms[j*4]+Math.round(weight[c]*255))
      arms[j*4+3]=name.endsWith('_R')?255:0
    }
    if(/head|eye_|jaw/.test(name))face+=weight[c]
  }
  if(joint.some((id,c)=>weight[c]&&targets[0].pose[skinning[id].name])){
    for(const target of targets){
      const p=V(),n=V()
      for(const [c,id] of joint.entries()){
        const {m}=target.joints[id]
        p.addScaledVector(raw.clone().applyMatrix4(m),weight[c])
        n.addScaledVector(N.clone().transformDirection(m),weight[c])
      }
      target.points[j]={p,n}
    }
  }
  // Keep every shoulder/trapezius vertex intact; drop only head mesh and
  // inverted underside collar-fold overhangs so zero stair-step holes open.
  const x=j*4,total=arms[x]
  const nUnit=n.clone().normalize()
  if(p.y>1.009&&face>.12||p.y>1.064)drop[j]=1
  if(total===0&&grip<.05&&p.y>.985&&nUnit.y<-.40)drop[j]=1
  // Relax the high collar to clear the neck and chin cleanly without jagged triangles.
  const collar=Math.min(1,Math.max(0,(p.y-.817)/.226))*(1-grip)
  p.y-=collar*.048
  p.x=(p.x+.333)*(1-collar*.108)-.333
  p.z+=collar*.014
  // C1-smooth asymptotic soft-cap across the entire upper neckline & popped collar
  // (slope = 1.0 at y = 0.925, zero radial cliff, zero missing shoulder triangles, < 0.982 m ceiling)
  if(total===0&&grip<.05&&p.y>.925){
    const origY=p.y
    const rNeck=Math.hypot(p.x+.333,p.z-.226)
    const wIn=(1-ease(.065,.122,rNeck))*ease(.925,.990,origY)
    p.y=.925+.054*Math.tanh((origY-.925)/.054)
    if(wIn>1e-4){
      const kIn=1-.16*wIn
      p.x=-.333+(p.x+.333)*kIn
      p.z=.226+(p.z-.226)*kIn
    }
    collarBlend[j]=ease(.925,.995,origY)
  }
  if(total){
    const {e,h,elbowAxis,gloveAxis,line}=chains[arms[x+3]/255]
    if(grip>.15){
      const [u,v]=uv.getElement(j,[])
      const texel=Math.floor(u*dim.width)+dim.width*Math.floor(v*dim.height)
      // Fit the cuff to the driver's wrist, leaving the perforated
      // glove and its contact points on the wooden rim unchanged.
      if(dyed[texel*3]<124){
        const radius=delta(p,h),axial=radius.dot(line)
        radius.addScaledVector(line,-axial)
        const hem=ease(-.102,-.025,axial)
        const crease=.028*Math.cos(axial*204+radius.x*53+radius.y*16)*ease(-.197,-.124,axial)
        p.addScaledVector(line,-.013*hem).addScaledVector(radius,-.104*hem+crease)
      }
    }
    const fore=ease(-.076,.063,delta(p,e).dot(elbowAxis))
    const palm=ease(-.074,.039,delta(p,h).dot(gloveAxis))
    arms[x+2]=Math.round(total*palm)
    arms[x+1]=Math.round((total-arms[x+2])*fore)
    arms[x]=total-arms[x+1]-arms[x+2]
  }
  coord.setElement(j,p.toArray())
  normals.setElement(j,n.normalize().toArray())
}
const tri=prim.getIndices(),source=tri.getArray(),faces=[]
for(let i=0;i<source.length;i+=3){
  if(drop[source[i]]||drop[source[i+1]]||drop[source[i+2]])continue
  faces.push(source[i],source[i+1],source[i+2])
}
// Recompute smooth vertex normals on the eased collar rim so lighting wraps softly without dark bands
const smoothN=new Map()
for(let i=0;i<faces.length;i+=3){
  const a=faces[i],b=faces[i+1],c=faces[i+2]
  if(!collarBlend[a]&&!collarBlend[b]&&!collarBlend[c])continue
  const pa=V(...coord.getElement(a,[])),pb=V(...coord.getElement(b,[])),pc=V(...coord.getElement(c,[]))
  const fn=pb.sub(pa).cross(pc.sub(pa))
  for(const k of [a,b,c]){
    if(!collarBlend[k])continue
    const key=coord.getElement(k,[]).map(v=>Math.round(v*1e5)).join()
    if(!smoothN.has(key))smoothN.set(key,V())
    smoothN.get(key).add(fn)
  }
}
for(let j=0;j<count;j++){
  if(!collarBlend[j])continue
  const key=coord.getElement(j,[]).map(v=>Math.round(v*1e5)).join()
  const sn=smoothN.get(key)
  if(sn&&sn.lengthSq()>1e-12){
    const curN=V(...normals.getElement(j,[])).lerp(sn.clone().normalize(),min(1,collarBlend[j]*.92)).normalize()
    normals.setElement(j,curN.toArray())
  }
}
tri.setArray(new Uint32Array(faces))
prim.setAttribute('WEIGHTS_0',null).setAttribute('JOINTS_0',null)
prim.setAttribute('_ARM',doc.createAccessor().setType('VEC4').setArray(arms).setNormalized(true).setBuffer(root.listBuffers()[0]))
const seams=doc.createAccessor().setType('VEC3').setArray(digits).setBuffer(root.listBuffers()[0])
prim.setAttribute('_PATCH',seams)
// Sculpt real 3D recessed dorsal keyhole vent & knuckle ports with steep physical leather cut
// walls (~4.75 mm keyhole cliff, ~2.95 mm knuckle-port cliff) in exact palm-mm frame matching
// src/driver.js gloveMask(). Evaluated in Pass 3 after ultra-local dorsal vent subdivision (~1.5 mm).
const palmFrames=[['L',leftPalm],['R',rightPalm]].map(([side,basis],i)=>{
  const f=new Matrix4().compose(pose['hand_'+side].loc,basis,V(1,1,i?-1:1))
  return {f,inv:f.clone().invert()}
})
function dorsalMetrics(p,w){
  const side=w[3]>.5?1:0
  const a=p.clone().applyMatrix4(palmFrames[side].inv).multiplyScalar(1000)
  const arch=Math.hypot((a.x-41)*1.43,(a.y+5)*.84)-18.5
  const cnt=max(-2,min(1,Math.round((a.y+1)/18)))
  const port=Math.hypot((a.x-80+max(0,-cnt*cnt*cnt)*1.14)*.93,a.y+1-18*cnt)-4.85
  return {a,arch,port}
}
const dorsalSculpt={
  inZone(p,w){
    const {a,arch,port}=dorsalMetrics(p,w)
    if(a.z>-2.2)return false
    return (arch>-12&&arch<8.5)||(port>-6.5&&port<6.0)
  },
  // Signed mm along outward dorsal normal: negative = inward skin recess, positive = raised leather lip
  offset(p,w){
    const {a,arch,port}=dorsalMetrics(p,w)
    if(a.z>-3.4)return 0
    const dorsal=ease(3.4,6.0,-a.z)
    let h=0
    if(arch<6.2){
      const recess=3.40*ease(0,1.85,-arch)
      const u=(arch-1.45)/1.65
      const lip=1.35*Math.exp(-(u*u))
      h+=lip-recess
    }
    if(port<4.2){
      const pRecess=2.15*ease(0,1.40,-(port+.30))
      const u=(port-1.05)/1.35
      const pLip=.85*Math.exp(-(u*u))
      h+=pLip-pRecess
    }
    return h*dorsal
  }
}
const light=gestures(doc,prim,targets,dorsalSculpt)
seams.dispose()
prim.setAttribute('_CAVITY',doc.createAccessor().setType('SCALAR').setArray(light).setNormalized(true).setBuffer(root.listBuffers()[0]))
const node=root.listNodes().find(n=>n.getMesh())
node.setSkin(null).setName('Coat')
node.setExtras({fingerRange:range,leftPalm:leftPalm.toArray(),rightPalm:rightPalm.toArray(),arms:['L','R'].map(side=>
  ['upperarm','forearm','hand'].map(name=>pose[name+'_'+side].loc.toArray()))})
for(const j of root.listNodes())if(j!==node)j.dispose()
skin.dispose()
root.listScenes()[0].addChild(node)
await MeshoptEncoder.ready
await doc.transform(prune(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[768,768],quality:91}),
  meshopt({encoder:MeshoptEncoder,level:'medium',quantizePosition:15,quantizeNormal:12,quantizeTexcoord:14}))
const out='public/models/coat.glb'
await io.write(out,doc)
console.log(out,prim.getIndices().getCount()/3,Math.round(fs.statSync(out).size/1024)+' KiB')
