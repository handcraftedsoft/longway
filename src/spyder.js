// Loaded only with the open GT. All dimensions within the cockpit are
// expressed relative to the seated driver. Exterior stations are in the
// axle-midpoint frame used by the coachbuilder and the tyre solver.
import * as T from 'three/webgpu'
import {tunnel} from './spyder/tunnel.js'
import {gaiter} from './spyder/gaiter.js'
import {instruments} from './spyder/instruments.js'
import {walnut} from './spyder/upholstery.js'
import {dashboard,furniture} from './spyder/dashboard.js'
export {wireScreen,lacquer,cover,tailGlass,chromium} from './spyder/brightwork.js'
export {aperture,dress,laminate} from './spyder/upholstery.js'
import chassis from './valdora.json' with {type:'json'}
import {piece,consolidate} from './automobile.js'
import {turned,die} from './trim.js'
import {swatches} from './paint.js'
import {column} from './switches.js'
import {consoleStack,tunerKnob} from './spyder/console.js'
import {rear} from './rearview.js'
import {band,clamp,smooth} from './math.js'

export const spec={...chassis,tunerKnob,palette:[
  {name:'Ferro',code:'AG 42',rgb:0x5e5d59,chip:0x777672,metal:.494},
  {name:'Blu notte',code:'BL 71',rgb:0x1c3653,chip:0x284965,metal:.383},
  ...swatches.slice(2)
]}
export const mirror={...rear,mount:[0,1.062,.096],eye:[0,1.062,.120],aim:[-.001,1.072,1.105]}

const {PI,sin,cos}=Math
// The headlamp doors and carriers share a shaft. Both are authored in the
// parked pose, so there is no need to upload moving vertices or separate
// panels per side. Only expose the extra glass draws during the stroke.
export function linkHeadlamps(shell){
  const doors=shell.getObjectByName('eyelids')
  const units=shell.getObjectByName('reflectors')
  const {y,z,travel}=chassis.headlamps
  let angle
  function move(level,time,flashed=-Infinity){
    const stroke=Math.max(smooth(.01,.37,level),band(0,.224,.535,.853,time-flashed))
    if(angle===stroke)return
    angle=stroke
    units.visible=stroke>0
    const pitch=stroke*travel,c=1-cos(pitch),s=sin(pitch)
    doors.rotation.x=units.rotation.x=pitch
    doors.position.set(0,y*c+z*s,z*c-y*s)
    units.position.copy(doors.position)
  }
  return Object.assign(move,{units})
}

// The driver sits 116 mm lower. Flex at the knee to put the soles on
// the raised footboard. The vertex stream also feeds the shadow pass,
// so the shoes cannot cast a phantom shadow below the sill.
export function fitDriver(coat){
  const p=coat.geometry.attributes.position
  for(let i=0;i<p.count;i++){
    const y=p.getY(i)*coat.scale.y+coat.position.y
    if(y>=.59)continue
    const rise=.216*clamp((.59-y)/.419)**1.59
    p.setY(i,p.getY(i)+rise/coat.scale.y)
  }
}

function timberWheel(a,trim,light){
  const wheel=new T.Group()
  const {metal,bakelite,alloy:satin}=trim
  const wood=walnut(a,light)
  const rim=new T.TorusGeometry(.184,.0135,18,192)
  // Scallops on the reverse of the wood follow the fingertips.
  const rings=rim.attributes.position
  for(let i=0;i<rings.count;i++){
    const a=Math.atan2(rings.getY(i),rings.getX(i))
    const z=rings.getZ(i)
    if(z<0)rings.setZ(i,z*(1+.105*sin(a*42)))
  }
  rim.computeVertexNormals()
  piece(wheel,rim,wood,0,0,0)
  piece(wheel,new T.TorusGeometry(.19738,.00043,6,160),trim.cord,0,0,0)
  for(const angle of [.086,PI-.086,-PI/2]){
    const shape=new T.Shape()
    shape.moveTo(.023,.0248)
    shape.lineTo(.139,.0167)
    shape.quadraticCurveTo(.159,.0162,.179,.022)
    shape.lineTo(.179,-.022)
    shape.quadraticCurveTo(.159,-.0162,.139,-.0167)
    shape.lineTo(.023,-.0248)
    shape.closePath()
    for(const [x,r] of [[.066,.0113],[.097,.0092],[.124,.0075],[.146,.00545]]){
      const hole=new T.Path()
      hole.absarc(x,0,r,0,2*PI,true)
      shape.holes.push(hole)
    }
    const plate=die(shape,.003,.00052)
    const pos=plate.attributes.position
    for(let i=0;i<pos.count;i++)pos.setZ(i,pos.getZ(i)+.015*(.178-pos.getX(i))/.155)
    plate.computeVertexNormals()
    piece(wheel,plate,satin,0,0,-.002).rotation.z=angle
    for(const offset of [-.076,.076]){
      const a=angle+offset
      turned(wheel,metal,.184*cos(a),.184*sin(a),0,[[0,12],[2.1,13],[2.2,13.54],[0,14.1]],12)
    }
  }
  turned(wheel,bakelite,0,0,0,[[34,-21],[39,-18],[44,7],[45,15],[44,19],[0,19]])
  turned(wheel,satin,0,0,0,[[29,15],[46,16],[46,21],[44,22],[32,22],[29,17]])
  turned(wheel,bakelite,0,0,0,[[30,19],[37,21],[37,26],[35.7,28],[32,29],[0,29]])
  turned(wheel,metal,0,0,0,[[28,20],[34,23],[34,27],[33,31],[30,33],[26,33],[24,29],[0,28]])
  turned(wheel,bakelite,0,0,0,[[24,31],[28,32.1],[27,33.6],[25,34.4],[0,34.4]])
  const enamel=new T.MeshStandardNodeMaterial({color:0x035088,roughness:.172})
  enamel.emissiveNode=light.polish(1.281,.009,.119)
  turned(wheel,enamel,0,0,0,[[23,30],[25,33],[23,35.5],[18,36],[11,37],[0,37.4]],56)
  for(let j=0;j<6;j++){
    const x=.04*cos(j*PI/3),y=.04*sin(j*PI/3)
    turned(wheel,metal,x,y,0,[[3,21],[3.2,22],[2.7,23.5],[1.7,23.5]],12)
    turned(wheel,bakelite,x,y,0,[[0,22],[1.5,22],[1.5,23.4],[0,23.4]],6)
  }
  consolidate(wheel)
  return wheel
}

export function fascia(dash,interior,a,trim,light){
  trim=furniture(a,light,trim)
  const {pad,metal,bakelite}=trim
  dashboard(dash,trim)
  tunnel(dash,a,trim)
  const wheel=timberWheel(a,trim,light)
  const tuner=consoleStack(dash,trim,light)
  const dials=instruments(dash,interior,trim,light)
  const stalks=column(dash,metal,bakelite,pad)
  return {wheel,dials,tuner,stalks,selector:gaiter(dash,a,light,trim)}
}
