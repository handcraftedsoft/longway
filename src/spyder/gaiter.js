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
// An irregular set of folds under compression with a double return
// below the retaining band. Last column is skylight inside each crease.
const sections=[
  [63,.91,0,.19],[62.2,1.85,0,.27],[60.6,2.46,.02,.31],[59.4,2.85,.045,.34],
  [58.2,3.4,.075,.48],[56.5,4.1,.13,.56],[53.5,5.0,.18,.38],[49.0,6.2,.20,.24],
  [45.5,7.4,.24,.18],[42.5,8.6,.32,.16],[40.8,9.8,.48,.24],[40.5,11.2,.56,.36],
  [41.0,12.8,.62,.48],[42.0,14.6,.68,.68],[42.5,16.4,.72,.88],[42.2,18.2,.75,.98],
  [40.8,20.0,.78,.99],[38.5,22.0,.80,.95],[35.2,24.0,.82,.91],[31.8,26.0,.82,.84],
  [29.0,27.8,.80,.74],[27.6,29.4,.76,.62],[26.8,30.8,.72,.56],[26.6,32.2,.68,.54],
  [26.9,33.8,.66,.58],[27.9,35.8,.64,.70],[28.8,38.0,.62,.86],[28.4,40.4,.60,.94],
  [27.2,43.0,.58,.98],[25.6,46.0,.56,.99],[23.8,49.5,.52,.97],[22.2,53.2,.46,.93],
  [20.6,57.2,.40,.96],[19.0,61.2,.34,.98],[17.6,65.2,.28,.98],[16.0,69.2,.22,.96],
  [14.4,72.8,.16,.95],[13.1,75.6,.09,.94],[12.5,77.2,.04,.95],[11.9,78,0,.74],
  [11.9,79,0,.593],[12.3,79.5,0,.89],[12.1,82,0,1],[11.65,84.2,0,1],
  [10.3,85.6,0,.98],[8,86,0,.81],[7,85.6,0,.53]
]

// Cut on the bias. The lower fold lies almost flat on the tunnel on
// the driver's side. The next fold twists up to the collar on the right.
// Pinch points stay in the same leather as the lever moves across gates.
export function folds(){
  const n=96
  const geo=new T.LatheGeometry(sections.map(([r,h])=>new T.Vector2(r*.001,h*.001)),n)
  const {position,uv}=geo.attributes
  const dart=[]
  for(let i=0;i<=n;i++){
    const a=i*2*PI/n
    const flank=sin(a+.63)
    for(const [j,[r,h,w,value]] of sections.entries()){
      const k=i*sections.length+j
      const b=a-.014*h+.12*sin(3*a+h*.055)
      // Sharp collapsed calfskin accordion creases instead of bulbous melted blobs
      const pleatH=Math.abs(sin(h*.185+.55*sin(2*a-.4)))
      const sharpValley=Math.pow(1-Math.abs(sin(3*b-.08*h+.4)),2.4)
      const fineCrinkle=Math.abs(sin(5*b+.14*h-.25))-.5
      const twist=3.8*sin(a+.31)+2.1*sin(2*a-.47)+1.1*cos(3*a+.84)
      const pinch=Math.max(0,sin(4*b+2.76))**6
      const lift=w*(twist*.65+2.65*cos(2*a-1.39+.045*h)-1.6*sharpValley)
      const y=h+Math.max(lift,-Math.max(0,h-2.75)*.58)
      const facet=1.6*sin(2*b+.6)+.85*cos(3*b-.41)
      const creaseDip=-3.4*sharpValley+2.2*(pleatH-.5)+1.05*fineCrinkle-3.2*pinch
      const sweep=sin(2*a-.04*h+.25)*sin(h*.098-.514)
      const rho=r+w*(facet+creaseDip+2.5*sweep)
      const x=rho*sin(a)+w*(.92-.048*h),z=rho*cos(a)+w*(flank*2.05-.65)
      position.setXYZ(k,x*.001,y*.001,z*.001)
      const creaseAO=Math.max(.18,Math.min(1,value*(1.-w*(.42*sharpValley+.24*pinch-.06*fineCrinkle))))
      uv.setXY(k,i/n,creaseAO)
      if(i===24&&h<=78)dart.push([x*.001004,y*.001,z*.001004])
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
  return {geo,dart}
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
  const {geo,dart}=folds()
  // Dry matte-satin Italian calfskin with crisp darkened crease valleys (zero glossy caramel shine!)
  const leather=hide(a,light,0xc28a52,.74,1.15,base.y)
  const openness=uv().y
  const creases=openness.smoothstep(.52,.98)
  const shine=light.polish(5.8,.0015,.014)
  leather.colorNode=leather.colorNode.mul(openness.mul(.78).add(.22))
  leather.emissiveNode=leather.emissiveNode.mul(openness.mul(.55).add(.15)).add(shine.mul(creases))
  piece(boot,geo,leather,0,0,0)
  const dartStitch=new T.MeshStandardMaterial({color:0x8a582b,roughness:.82})
  sweep(boot,dartStitch,dart,.00020,69)
  const collarBind=new T.MeshStandardMaterial({color:0x8e5d30,roughness:.84})
  piece(boot,new T.TorusGeometry(.01195,.00026,6,36),collarBind,0,.0792,0).rotation.x=-PI*.5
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
