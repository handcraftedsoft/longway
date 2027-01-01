import * as T from 'three/webgpu'
import {piece,consolidate} from './automobile.js'
import {rimRadius} from './grip.js'
import {die,turned,bright} from './trim.js'
import {trimPanel} from './cabin-trim.js'

const {PI,sin,cos}=Math

// Both rim charts run once round the circumference. The grip scallops
// move only the underside, leaving the steering axis and hand path fixed.
export function woodRim(wheel,light,radius,tube){
  const rim=new T.TorusGeometry(radius,tube,24,224)
  const {position,uv}=rim.attributes
  for(let i=0;i<position.count;i++){
    const a=2*PI*uv.getX(i),z=position.getZ(i)
    if(z<0)position.setZ(i,z*(1+.115*sin(42*a)))
  }
  rim.computeVertexNormals()
  const varnish=trimPanel('rim',light,0x88451c,.22)
  varnish.emissiveNode=light.polish(1.21,.038,.31)
  piece(wheel,rim,varnish,0,0,0)
}

export function hornCap(light){
  const resin=trimPanel('horn',light,0x171716,.29)
  resin.emissiveNode=light.polish(3.18,.018,.092)
  return resin
}

export function slottedSpoke(){
  const shape=new T.Shape()
  shape.moveTo(.022,.018)
  shape.lineTo(.156,.0087)
  shape.lineTo(.181,.013)
  shape.lineTo(.181,-.013)
  shape.lineTo(.156,-.0087)
  shape.lineTo(.022,-.018)
  shape.closePath()
  const slot=new T.Path()
  slot.absarc(.066,0,.005,PI/2,3*PI/2,false)
  slot.absarc(.137,0,.0036,-PI/2,PI/2,false)
  slot.closePath()
  shape.holes.push(slot)
  return shape
}

export function wheelAssembly(a,{bakelite},light){
  const wheel=new T.Group()
  woodRim(wheel,light,rimRadius,.01124)
  const silver=bright(light,0xd2c8b4,.189,.214)
  const spokes=trimPanel('spokes',light,0xc6bcac,.32,.78)
  spokes.emissiveNode=light.polish(2.1,.105,.24)
  // Thin dished blades with a pressed slot. Keep the pad plain and
  // small enough to see both lower instrument sectors past it.
  for(const angle of [.137,PI-.137,-PI/2]){
    const shape=slottedSpoke()
    const plate=die(shape,.0033,.00064)
    const p=plate.attributes.position
    for(let i=0;i<p.count;i++)p.setZ(i,p.getZ(i)+.021*(.18-p.getX(i))/.158)
    plate.computeVertexNormals()
    piece(wheel,plate,spokes,0,0,-.0015).rotation.z=angle
    turned(wheel,silver,rimRadius*cos(angle),rimRadius*sin(angle),0,[[0,9],[2.6,10.8],[2.5,11.75],[0,12]],18)
  }
  turned(wheel,bakelite,0,0,0,[[26,-51],[31,-44],[31,0],[44,12],[44,18],[0,18]])
  turned(wheel,silver,0,0,0,[[39,17],[45,19],[45.5,22],[44,24],[36,24],[35,21],[0,21]],72)
  turned(wheel,hornCap(light),0,0,0,[[36,22],[38,25],[38,33],[36,38],[31,40],[16,41.6],[0,42]],72)
  for(let j=0;j<6;j++){
    const angle=PI*(j+.5)/3
    turned(wheel,bakelite,.041*cos(angle),.041*sin(angle),0,[[0,23],[1.9,24],[1.7,24.7],[0,24.8]],12)
  }
  consolidate(wheel)
  return wheel
}
