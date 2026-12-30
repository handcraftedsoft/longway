import * as T from 'three/webgpu'
import {positionGeometry} from 'three/tsl'
import {TessellateModifier} from 'three/addons/modifiers/TessellateModifier.js'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {block,piece,consolidate} from './automobile.js'
import {rimRadius} from './grip.js'
import {die,vinyl} from './trim.js'

const {PI,sin,cos}=Math
const tau=2*PI

function rim(){
  // The finger recesses are on the underside of the rim. The outside
  // silhouette stays circular, including on the far side of the wheel.
  const tube=new T.TorusGeometry(rimRadius,.0127,26,260)
  const {position:p,uv}=tube.attributes
  for(let i=0;i<p.count;i++){
    const a=tau*uv.getX(i),u=tau*uv.getY(i)
    const flute=(.5+.5*cos(46*a))*Math.max(0,-sin(u))**3
    const radius=.0128-.00191*flute
    const r=rimRadius+cos(u)*radius
    p.setXYZ(i,r*cos(a),r*sin(a),sin(u)*radius*1.066)
  }
  tube.computeVertexNormals()
  return tube
}
function roundedPart(g){
  // Weld the bevel to the press faces. The material samples in part
  // coordinates, so there is no UV seam to preserve here.
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  const solid=mergeVertices(g,.000002)
  solid.computeVertexNormals()
  const p=solid.attributes.position
  solid.setAttribute('uv',new T.BufferAttribute(new Float32Array(p.count*2),2))
  return solid
}
function crown(x,y){return -.51*x*x-1.39*y*y}

function pad(){
  // The four arms curve into a single central pad. Leave an opening
  // above each lever and round over all the contact edges.
  const path=new T.Shape()
  path.moveTo(-.105,.054)
  path.bezierCurveTo(-.053,.034,-.027,.032,0,.032)
  path.bezierCurveTo(.027,.032,.053,.034,.105,.054)
  path.lineTo(.112,.028)
  path.lineTo(.036,.007)
  path.quadraticCurveTo(.032,.006,.032,.003)
  path.lineTo(.032,-.004)
  path.quadraticCurveTo(.032,-.008,.036,-.009)
  path.lineTo(.112,-.029)
  path.lineTo(.105,-.054)
  path.bezierCurveTo(.05,-.035,.027,-.032,0,-.032)
  path.bezierCurveTo(-.027,-.032,-.05,-.035,-.105,-.054)
  path.lineTo(-.112,-.029)
  path.lineTo(-.036,-.009)
  path.quadraticCurveTo(-.032,-.008,-.032,-.004)
  path.lineTo(-.032,.003)
  path.quadraticCurveTo(-.032,.006,-.036,.007)
  path.lineTo(-.112,.028)
  path.closePath()
  const g=new TessellateModifier(.007,14).modify(die(path,.016,.0036))
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i)
    p.setZ(i,p.getZ(i)+crown(x,y))
  }
  return roundedPart(g)
}
function spoke(group,s,t,material){
  const shape=new T.Shape()
  shape.moveTo(.023,.019)
  shape.lineTo(.154,.056)
  shape.quadraticCurveTo(.164,.059,.174,.0575)
  shape.lineTo(.183,.023)
  shape.quadraticCurveTo(.169,.029,.147,.025)
  shape.lineTo(.023,-.005)
  shape.closePath()
  const g=die(shape,.0076,.0024)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i)
    p.setXYZ(i,s*x,t*y,p.getZ(i)+.029-.177*x)
  }
  if(s!==t){
    for(const attr of Object.values(g.attributes)){
      const temp=new T.Vector3()
      for(let i=0;i<attr.count;i+=3){
        temp.fromBufferAttribute(attr,i)
        attr.copyAt(i,attr,i+2)
        attr.setXY(i+2,temp.x,temp.y)
        if(attr.itemSize===3)attr.setZ(i+2,temp.z)
      }
    }
  }
  piece(group,roundedPart(g),material,0,0,0)
}

export function wheelAssembly(a,{bakelite},light){
  const wheel=new T.Group()
  // Hand-burnished 9-and-3 leather grip sheen on wheel rim vs matte pebbled horn pad (matching vdo-912-1969.webp!)
  const leather=vinyl(a,light,0x141312,.36,8.2)
  const wp=positionGeometry
  const gripWear=wp.x.abs().smoothstep(.115,.182).mul(wp.y.abs().smoothstep(.115,0))
  leather.roughnessNode=leather.roughnessNode.sub(gripWear.mul(.12)).clamp(.16,.84)
  leather.emissiveNode=leather.emissiveNode.mul(gripWear.mul(.45).add(1))
  const hard=vinyl(a,light,0x060505,.38,6.4)
  // Deep warm jet-black heavily pebbled 4-spoke butterfly horn pad (matched to vdo-912-1969.webp — zero slate-blue cast!)
  const soft=vinyl(a,light,0x060505,.72,12.8)
  const cord=new T.MeshStandardMaterial({color:0x645542,roughness:.84})
  const binding=new T.MeshStandardMaterial({color:0x0c0b0a,roughness:.57})
  piece(wheel,rim(),leather,0,0,0)
  for(const y of [.0003,.0044]){
    const r=rimRadius-Math.sqrt(.01278**2-y*y)
    piece(wheel,new T.TorusGeometry(r,.00062,6,185),binding,0,0,y)
  }
  for(let j=0;j<203;j++){
    const a=j*tau/203
    const r=rimRadius-.01276
    const stitch=piece(wheel,new T.CylinderGeometry(.00024,.00024,.00481,5,1,true),cord,r*cos(a),r*sin(a),.00258)
    stitch.rotation.set(.58,0,a,'ZXY')
  }
  for(const sign of [-1,1]){
    spoke(wheel,sign,1,hard);spoke(wheel,sign,-1,hard)
    // Fold the narrow ribbed links around the curve at the outer ends
    // of the pad. The raised ribs catch successive window reflections.
    for(let i=-24;i<=24;i++){
      const th=i*.019
      const x=sign*.1188*cos(th),y=.1188*sin(th)
      block(wheel,bakelite,x,y,.042,.0094,.00122,.0011,.00053).rotation.z=sign*th
    }
    const link=new T.TorusGeometry(.1187,.0062,14,49,.965)
    const p=link.attributes.position
    for(let j=0;j<p.count;j++)p.setZ(j,p.getZ(j)*1.48)
    link.computeVertexNormals()
    piece(wheel,link,soft,0,0,.03283).rotation.z=sign>0?-.4825:PI-.4825
  }
  piece(wheel,pad(),soft,0,0,.03)
  consolidate(wheel)
  return wheel
}
