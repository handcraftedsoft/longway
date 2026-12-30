import * as T from 'three/webgpu'
import {uv,texture,positionGeometry,vec3,vec2} from 'three/tsl'
import {piece,block,sweep,consolidate} from '../automobile.js'
import {turned,emboss} from '../trim.js'
import {pivot,length,radius} from '../selector.js'
import {hide} from './upholstery.js'

// The selector is cranked towards the driver. The ring stays fixed to
// the tunnel. Only the neck follows the polished shaft through the gate.
const base=new T.Vector3(.014,.578,-.138)
const lift=.086
export function foldsMatrix(matrix,tip){
  const h=base.y+lift-pivot.y
  const x=(pivot.x+h*tip.x/tip.y-base.x)/lift
  const z=(pivot.z+h*tip.z/tip.y-base.z)/lift
  return matrix.makeShear(0,0,x,z,0,0).setPosition(base)
}

const {sin,cos,PI}=Math
// Clean tailored conical base profile (ZERO bulbous dough rings — all folds come from
// crisp angular 4-panel leather buckling between 4 vertical stitched panel seams!).
const sections=[
  [63,.91,0,.19],[62.2,1.85,0,.27],[60.6,2.46,.02,.32],[59.4,2.85,.045,.36],
  [58.2,3.4,.08,.48],[56.5,4.1,.14,.58],[53.8,5.0,.20,.52],[50.8,6.2,.26,.46],
  [48.2,7.4,.34,.48],[46.0,8.6,.42,.54],[44.2,9.8,.50,.62],[42.8,11.2,.58,.70],
  [41.5,12.8,.64,.76],[40.3,14.6,.70,.82],[39.1,16.4,.75,.86],[37.9,18.2,.78,.88],
  [36.7,20.0,.82,.90],[35.4,22.0,.84,.90],[34.0,24.0,.86,.90],[32.6,26.0,.86,.90],
  [31.3,27.8,.84,.88],[30.1,29.4,.82,.86],[29.0,30.8,.80,.84],[28.0,32.2,.78,.84],
  [27.0,33.8,.76,.84],[25.9,35.8,.74,.86],[24.7,38.0,.72,.88],[23.5,40.4,.70,.90],
  [22.3,43.0,.68,.92],[21.0,46.0,.64,.94],[19.6,49.5,.58,.95],[18.3,53.2,.52,.95],
  [17.1,57.2,.44,.96],[16.0,61.2,.36,.97],[15.0,65.2,.28,.97],[14.1,69.2,.20,.96],
  [13.3,72.8,.14,.95],[12.7,75.6,.07,.94],[12.3,77.2,.03,.95],[11.9,78,0,.74],
  [11.9,79,0,.593],[12.3,79.5,0,.89],[12.1,82,0,1],[11.65,84.2,0,1],
  [10.3,85.6,0,.98],[8,86,0,.81],[7,85.6,0,.53]
]

// Four-panel sewn Italian calfskin shift boot: 4 stiff vertical double-stitched panel seams
// at 90° intervals, flat-faceted panels collapsing inward into crisp angular V-creased
// horizontal & diagonal accordion folds (zero blobby dough bulges!).
export function folds(){
  const n=128
  const geo=new T.LatheGeometry(sections.map(([r,h])=>new T.Vector2(r*.001,h*.001)),n)
  const {position,uv}=geo.attributes
  const seamBase=0.40 // rotates 4 seams so 2 stitched seams clearly catch light in cockpit & gesture views
  const seamSteps=[0,1,2,3].map(k=>Math.round(((seamBase+k*PI*.5)/(2*PI))*n)%n)
  const seams=seamSteps.map(()=>[])
  const triWave=x=>{
    const f=x-Math.floor(x)
    return 1-Math.abs(f*2-1)
  }
  for(let i=0;i<=n;i++){
    const a=i*2*PI/n
    const flank=sin(a+.55)
    // Angular offset inside each 90° leather panel (0 at seam, ±PI/4 at panel center)
    const rel=((a-seamBase)%(PI*.5)+PI*.5)%(PI*.5)
    const dSeam=Math.min(rel,PI*.5-rel) // distance in rad to nearest vertical sewn seam
    const panelMid=1-Math.abs(rel/(PI*.25)-1) // 1 at panel center, 0 at vertical seams
    const panelIdx=Math.floor((((a-seamBase)%(2*PI)+2*PI)%(2*PI))/(PI*.5))
    const seamIndex=seamSteps.indexOf(i%n)
    // Sharp raised piped seam ridge + twin recessed needle-stitch grooves flanking each seam
    const seamRidge=Math.exp(-Math.pow(dSeam/.042,2))*1.65
    const seamGroove=Math.exp(-Math.pow((dSeam-.075)/.040,2))*.85
    for(const [j,[r,h,w,value]] of sections.entries()){
      const k=i*sections.length+j
      const hn=h/78 // normalized height 0..1
      // Per-panel asymmetric phase shift so the 4 sewn panels buckle organically at slightly staggered heights
      const pPhase=panelIdx*.24+.09*sin(2*a-.4)
      // 3 crisp angular horizontal/diagonal accordion fold pleats (sharp V-valleys & taut ridges!)
      const u1=hn*3.25+pPhase+.08*panelMid*sin(a+.6)
      const u2=hn*6.10-pPhase*.7+.06*cos(2*a)
      const t1=triWave(u1)
      const t2=triWave(u2)
      // Sharp folded crest (pow 0.50) and deep crisp V-pinch crease valley (pow 2.5)
      const ridge1=Math.pow(t1,.50)
      const valley1=Math.pow(1-t1,2.5)
      const valley2=Math.pow(1-t2,2.4)
      // Lower-half gravity slump + crisp overhanging horizontal accordion fold creases (matched to spyder/33.jpg!)
      const slump=Math.sin(Math.min(1,hn*1.35)*PI)*4.2*Math.pow(Math.max(0,1-hn),0.65)
      const panelFlat=-2.05*panelMid*panelMid*(.45+.55*w)
      const panelBuckle=(5.2*(ridge1-.45)-7.4*valley1-2.4*valley2)*(.36+.64*panelMid)
      // Natural bias compression droop toward driver side when gear lever leans
      const biasTwist=2.0*sin(a+.28)+1.1*cos(2*a-.5)
      const seamLift=(seamRidge-seamGroove)*w
      const rho=r+w*(slump+panelFlat+panelBuckle+biasTwist*.6)+seamLift
      const yLift=w*(1.4*sin(a+.3)+2.1*(ridge1-.5)*panelMid-2.8*valley1)
      const y=Math.max(h<.95?h:0.65+h*.35,h+Math.max(yLift,-Math.max(0,h-2.5)*.45))
      const x=rho*sin(a)+w*(.65-.032*h),z=rho*cos(a)+w*(flank*1.55-.45)
      position.setXYZ(k,x*.001,y*.001,z*.001)
      // Deep crisp crease valley AO + twin seam-groove shadow
      const creaseAO=Math.max(.15,Math.min(1,value*(1-w*(.62*valley1+.28*valley2)-.24*seamGroove/(.85+1e-4))))
      uv.setXY(k,i/n,creaseAO)
      if(i<n&&seamIndex>=0&&h<=78){
        seams[seamIndex].push([x*.001008,y*.001,z*.001008])
      }
    }
  }
  geo.computeVertexNormals()
  const normal=geo.attributes.normal
  const v=new T.Vector3(),u=v.clone()
  for(let j=0;j<sections.length;j++){
    const k=n*sections.length+j
    v.fromBufferAttribute(normal,j).add(u.fromBufferAttribute(normal,k)).normalize()
    normal.setXYZ(j,v.x,v.y,v.z)
    normal.setXYZ(k,v.x,v.y,v.z)
  }
  return {geo,dart:seams[0],seams}
}

export function gaiter(dash,a,light,{metal,black,cord,bakelite,seam,lean}){
  const rim=new T.Group()
  rim.position.copy(base)
  rim.rotation.x=-PI*.5
  dash.add(rim)
  // Reuse cord material for recessed leather skirt under the chrome retaining bezel
  turned(rim,cord,0,0,0,[[0,-2],[67.6,-2],[67.6,-.2],[66.8,.42],[0,.42]],64)
  turned(rim,black,0,0,0,[[0,-.4],[67.15,0],[66.95,.42],[62,.16],[0,.16]],64)
  turned(rim,metal,0,0,0,[[59,-2],[64,-2],[66.85,.139],
    [67.39,.63],[67.5,1.3],[67.11,1.76],[66.89,2.07],[66.82,6.47],[66.49,7.61],
    [66.17,7.96],[65.64,8.21],[64.37,8.39],[62.51,8.37],[61.36,8.16],[60.84,7.77],
    [60.42,7.25],[60.18,6.71],[60.05,4.87],[59.71,3.22],[59.12,1.45],[58,.22]],96)
  for(let i=0;i<6;i++){
    const x=.0634*sin(i*PI/3),y=.0634*cos(i*PI/3)
    turned(rim,black,x,y,0,[[0,7],[2.45,8],[2.37,8.551],[0,8.551]],16)
    turned(rim,metal,x,y,0,[[2.14,8.45],[1.89,8.81],[1.52,9.18],[0,9.31]],16)
    block(rim,black,x,y,.009245,.0032,.00042,.00024,.00012).rotation.z=i+.31
  }
  const boot=new T.Group()
  boot.name='Shift gaiter'
  boot.matrixAutoUpdate=false
  const {geo,seams}=folds()
  // Dry matte-grained Italian saddle calfskin with deep darkened accordion fold creases
  const leather=hide(a,light,0xb97e46,.78,1.42,base.y)
  const openness=uv().y
  const creases=openness.smoothstep(.58,.98)
  const shine=light.polish(6.4,.0010,.009)
  leather.colorNode=leather.colorNode.mul(openness.mul(.84).add(.16))
  leather.emissiveNode=leather.emissiveNode.mul(openness.mul(.48).add(.12)).add(shine.mul(creases))
  piece(boot,geo,leather,0,0,0)
  // Physical sewn topstitch cords along ALL FOUR vertical panel seams
  const dartStitch=new T.MeshStandardMaterial({color:0x6b3f1a,roughness:.88})
  for(const curve of seams)sweep(boot,dartStitch,curve,.00026,64)
  const collarBind=new T.MeshStandardMaterial({color:0x784920,roughness:.86})
  piece(boot,new T.TorusGeometry(.01195,.00028,6,36),collarBind,0,.0792,0).rotation.x=-PI*.5
  // The handle's top is stippled phenolic, the stem is polished
  // smooth. positionGeometry lies in the handle frame after turning.
  const resin=new T.MeshStandardNodeMaterial({metalness:.012})
  const p=positionGeometry
  const grain=texture(a['valdora-saddle'],vec2(p.x.add(p.z.mul(.56)),p.y).mul(5.43))
  const cap=p.z.smoothstep(.0047,.0085)
  const press=grain.r.sub(.5).mul(2.023).add(grain.b.sub(.5).mul(1.13)).mul(cap)
  resin.colorNode=vec3(.009,.0071,.0067).mul(press.mul(2.11).add(1).add(cap.mul(.575)))
  resin.normalNode=emboss(press.mul(.000286))
  resin.roughnessNode=cap.mul(.336).add(.215).add(press.mul(.26))
  resin.emissiveNode=light.polish(2.41,.036,.137).mul(cap.mul(-.59).add(.91)).mul(press.add(1))
  function handle(joint){
    const grip=new T.Group()
    grip.position.y=length
    grip.rotation.x=-PI*.5
    joint.add(grip)
    turned(grip,metal,0,0,0,[[8,-45],[10,-43],[11.7,-42],[12.8,-39],[12.7,-36],[0,-36]])
    turned(grip,resin,0,0,0,[[0,-40],[13.5,-40],[14.25,-39.6],[14.45,-38],
      [15.69,-12],[16.5,.4],[17.1,3.1],[18.7,4.47],[23.6,5.95],[26.7,6.65],
      [27.4,7.45],[radius*1000,8.95],[27.46,15.48],[27.21,17.56],[26.42,18.54],
      [25.35,19.2],[23.6,19.5],[13.39,20.03],[0,20.3]],64)
    turned(grip,bakelite,0,0,0,[[12,-40],[13,-40],[13.1,-38.8],[11.9,-38.5]],32)
    consolidate(grip)
    return grip
  }
  function pose(tip){
    const m=foldsMatrix(boot.matrix,tip).elements
    lean.set(m[4],m[6])
  }
  return {boot,handle,metal,sleeve:.238,pose}
}
