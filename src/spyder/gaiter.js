import * as T from 'three/webgpu'
import {uv} from 'three/tsl'
import {piece,block,sweep,consolidate} from '../automobile.js'
import {turned} from '../trim.js'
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
  [64,-1,0,.23],[63,1,0,.31],[59,3,.06,.45],[54,4,.21,.69],
  [49,6,.55,.74],[46,9,.66,.93],[44,10,.69,.97],[42,10,.72,.81],
  [37,8,.74,.28],[36,9.8,.84,.38],[40,14,.91,.61],[42,18,.98,.87],
  [41,21,1,1],[38,24,1,1],[29,25,.91,.61],[25,25.5,.83,.49],
  [24,27,.79,.56],[26,30,.72,.72],[29,34,.79,.92],[28,39,.71,1],
  [24,43,.63,.81],[21,46,.56,.72],[19,52,.51,.89],[17,58,.46,.94],
  [14.4,67,.32,.97],[12.4,74,.13,.96],[12,77,0,.85],[10,78,0,.46],
  [10.4,80,0,.67],[11.5,81,0,.91],[11.5,84,0,.95],[10,86,0,1],[7,86,0,.88]
]

function folds(){
  const n=64
  const geo=new T.LatheGeometry(sections.map(([r,h])=>new T.Vector2(r*.001,h*.001)),n)
  const {position,uv}=geo.attributes
  const dart=[]
  for(let i=0;i<=n;i++){
    const a=i*2*PI/n
    for(const [j,[r,h,w,value]] of sections.entries()){
      const k=i*sections.length+j
      const b=a+.006*h+.25*sin(.095*h-1.7)
      const crease=sin(5*b+1.17)+.71*sin(8*b-2.3)+.59*sin(3*b-.44)
      const bias=sin(a+1.36)-.78*cos(3*a-.8)
      const pleat=Math.pow(Math.max(0,sin(6*b-.87)),7)
      const y=h+w*(3.9*bias+3.1*cos(2*a+h*.121)-2.24*pleat)
      const rho=r+w*(3.5*crease-4.1*pleat)
      const x=rho*sin(a)+w*3.5,z=rho*cos(a)-w*3.7
      position.setXYZ(k,x*.001,y*.001,z*.001)
      uv.setXY(k,i/n,value*(1.-w*(.22*pleat-.056*crease)))
      if(i===11&&j<27)dart.push([x*.00101,y*.001,z*.00101])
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

export function gaiter(dash,a,light,{metal,black,cord,bakelite,seam}){
  const rim=new T.Group()
  rim.position.copy(base)
  rim.rotation.x=-PI*.5
  dash.add(rim)
  turned(rim,cord,0,0,0,[[0,-2],[69,-2],[69,0],[67,1.5],[0,1.5]],64)
  turned(rim,black,0,0,0,[[0,0],[64,0],[62,2],[0,2]],64)
  turned(rim,metal,0,0,0,[[60,-3],[66,0],[67,2],[66,5],[65,6.1],
    [61.7,6.1],[60.4,5],[59.5,2],[58,0]],80)
  for(let i=0;i<6;i++){
    const x=.0634*sin(i*PI/3),y=.0634*cos(i*PI/3)
    turned(rim,black,x,y,0,[[0,5],[2.25,6],[2.22,6.3],[0,6.3]],16)
    turned(rim,metal,x,y,0,[[1.91,6.3],[1.79,6.64],[0,6.91]],16)
    block(rim,black,x,y,.00684,.0031,.00045,.00024,.00012).rotation.z=i+.31
  }
  const boot=new T.Group()
  boot.name='Shift gaiter'
  boot.matrixAutoUpdate=false
  const {geo,dart}=folds()
  const leather=hide(a,light,0xc8894b,.565,1.26)
  leather.colorNode=leather.colorNode.mul(uv().y)
  leather.emissiveNode=leather.emissiveNode.mul(uv().y)
  piece(boot,geo,leather,0,0,0)
  sweep(boot,cord,dart,.00061,36)
  piece(boot,new T.TorusGeometry(.01047,.00068,6,36),seam,0,.0792,0).rotation.x=-PI*.5
  const resin=new T.MeshStandardNodeMaterial({color:0x171310,roughness:.238})
  resin.emissiveNode=light.polish(2.44,.023,.114)
  function handle(joint){
    const grip=new T.Group()
    grip.position.y=length
    grip.rotation.x=-PI*.5
    joint.add(grip)
    turned(grip,metal,0,0,0,[[8,-45],[10,-43],[11.7,-42],[12.8,-39],[12.7,-36],[0,-36]])
    turned(grip,resin,0,0,0,[[0,-40],[10,-40],[13,-39],[14,-36],[17,-13],
      [20,1],[25,9],[radius*1000,11],[27,14],[25,17],[23,18.5],[22,18.8],
      [21,18.4],[20.5,18.7],[13,20],[0,20.8]],56)
    turned(grip,bakelite,0,0,0,[[12,-40],[13,-40],[13.1,-38.8],[11.9,-38.5]],32)
    consolidate(grip)
    return grip
  }
  return {boot,handle,metal,sleeve:.238,pose:tip=>foldsMatrix(boot.matrix,tip)}
}
