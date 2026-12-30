// Loaded only with the open GT. All dimensions within the cockpit are
// expressed relative to the seated driver. Exterior stations are in the
// axle-midpoint frame used by the coachbuilder and the tyre solver.
import * as T from 'three/webgpu'
import {tunnel} from './spyder/tunnel.js'
import {gaiter} from './spyder/gaiter.js'
import {instruments} from './spyder/instruments.js'
import {hornCap} from './spyder/plating.js'
import {walnut} from './spyder/upholstery.js'
import {dashboard,furniture} from './spyder/dashboard.js'
export {wireScreen,lacquer,cover,tailGlass,chromium,carcass,silvered} from './spyder/brightwork.js'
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
export const mirror={...rear,...chassis.rearMirror,eye:[0,1.062,.120],aim:[-.001,1.072,1.105]}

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
  const rim=new T.TorusGeometry(.184,.01365,22,208)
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
    for(const [x,r] of [[.066,.01135],[.098,.00947],[.125,.00753],[.148,.00584]]){
      const hole=new T.Path()
      hole.absarc(x,0,r,0,2*PI,true)
      shape.holes.push(hole)
    }
    const plate=die(shape,.003,.000727)
    const pos=plate.attributes.position
    for(let i=0;i<pos.count;i++)pos.setZ(i,pos.getZ(i)+.015*(.178-pos.getX(i))/.155)
    plate.computeVertexNormals()
    piece(wheel,plate,satin,0,0,-.002).rotation.z=angle
    // Molded black ferrule collar where each alloy spoke seats into the walnut rim
    const collar=piece(wheel,new T.BoxGeometry(.009,.044,.0095),bakelite,.169*cos(angle),.169*sin(angle),-.0015)
    collar.rotation.z=angle
    for(const offset of [-.076,.076]){
      const a=angle+offset
      turned(wheel,metal,.184*cos(a),.184*sin(a),0,[[0,12],[2.1,13],[2.2,13.54],[0,14.1]],12)
    }
  }
  // The aluminium flange sits proud of the stamped spokes. The button
  // is held in its own sprung sleeve, with a recessed black annulus.
  turned(wheel,bakelite,0,0,0,[[29,-42],[34,-36],[38,-17],[41,8],[46,11],[46,15.2],[0,15.2]])
  turned(wheel,metal,0,0,0,[[45,14],[46.9,15],[47,17.1],[45,18.3],[43,18.3]])
  turned(wheel,satin,0,0,0,[[32,14],[45,16],[45,21.4],[44,22],[32,22],[29,17]],72)
  turned(wheel,bakelite,0,0,0,[[26,19],[36.6,21],[36.6,24.1],[35,24.7],[0,24.7]])
  turned(wheel,satin,0,0,0,[[30,22],[36.6,25],[36.2,26],[35.8,38],[34,40.2],[27,40.6]],72)
  turned(wheel,metal,0,0,0,[[35,36],[36,38.9],[35.9,40.4],[34.6,41.5],
    [33,41.9],[30,41.9],[29,40.8],[28,39],[0,37]],72)
  turned(wheel,bakelite,0,0,0,[[27,39],[30,40],[30,42],[29,46.3],[27,47.2],[23,47.3],[0,45]],64)
  turned(wheel,metal,0,0,0,[[22,45],[25.2,46.1],[25.9,47.7],[25.3,48.5],
    [24.7,48.75],[24.4,48.1],[23.4,47.6]],72)
  turned(wheel,hornCap(light),0,0,0,[[24.42,46],[24.6,48.3],[24,49.36],
    [22,50.29],[19,51.32],[15,52.31],[10.3,53.14],[5,53.51],[0,53.69]],72)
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
