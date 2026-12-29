// Loaded only with the open GT. All dimensions within the cockpit are
// expressed relative to the seated driver. Exterior stations are in the
// axle-midpoint frame used by the coachbuilder and the tyre solver.
import * as T from 'three/webgpu'
import {texture,uv,vec3,vec2,positionGeometry,uniform} from 'three/tsl'
import chassis from './valdora.json' with {type:'json'}
import {piece,block,sweep,consolidate} from './automobile.js'
import {artwork,turned,vinyl,die} from './trim.js'
import {swatches} from './paint.js'
import {column} from './switches.js'
import {radio} from './fascia.js'
import {rear} from './rearview.js'
import {band,clamp,smooth} from './math.js'

export const spec={...chassis,palette:[
  {name:'Ferro',code:'AG 42',rgb:0x767d80,metal:.332},
  {name:'Blu notte',code:'BL 71',rgb:0x213953,chip:0x284965,metal:.292},
  ...swatches.slice(2)
]}
export const mirror={...rear,mount:[0,1.062,.096],eye:[0,1.062,.120],aim:[-.001,1.072,1.105]}

const {PI,sin,cos}=Math
const radians=PI/180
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
  const {metal,bakelite,satin}=trim
  // Laminated rim. Lay down curved fibres in rim coordinates so
  // end grain never shows up in the middle of the bend.
  const wood=new T.MeshStandardNodeMaterial({roughness:.225})
  const p=positionGeometry
  const cross=p.xy.length().sub(.184)
  const wave=texture(a.clouds,p.xy.mul(2.03))
  const bark=texture(a.hide,vec2(cross.add(p.z.mul(.614)).mul(1.48),p.x.sub(p.y)).add(wave.r.mul(.014)))
  const lines=cross.mul(1788).add(p.z.mul(2053)).add(wave.r.mul(5.3)).sin()
  wood.colorNode=vec3(.302,.089,.019).mul(lines.mul(.153).add(bark.r.mul(.54)).add(.73))
  wood.emissiveNode=light.polish(.98,.048,.58)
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
  piece(wheel,new T.TorusGeometry(.19737,.00067,5,128),metal,0,0,0)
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
  turned(wheel,metal,0,0,0,[[28,18],[34,21],[35,28],[30,31],[26,31],[24,29],[0,28]])
  const enamel=new T.MeshStandardNodeMaterial({color:0x0b2334,roughness:.172})
  enamel.emissiveNode=light.polish(.68,.11,.31)
  turned(wheel,enamel,0,0,0,[[24,27],[27,30],[24,34],[18,36],[11,37],[0,37.4]],56)
  for(let j=0;j<6;j++){
    const x=.04*cos(j*PI/3),y=.04*sin(j*PI/3)
    turned(wheel,metal,x,y,0,[[3,21],[3.2,22],[2.7,23.5],[1.7,23.5]],12)
    turned(wheel,bakelite,x,y,0,[[0,22],[1.5,22],[1.5,23.4],[0,23.4]],6)
  }
  consolidate(wheel)
  return wheel
}

const faces=[
  ['km/h',0,300,10,123],['GIRI × 100',0,80,8,124],
  ['ACQUA',40,120,4,83],['OLIO',0,8,4,79],['BENZINA',0,4,4,82],
  ['AMP',-40,40,4,83],['OLIO °C',40,140,5,78]
]
// All seven instruments share a single dial atlas, lens and needle
// material, including the inset brass running lamps and counters.
function dialAtlas(){
  return artwork(1024,768,g=>{
    for(const [i,[units,min,max,steps,arc]] of faces.entries()){
      const large=i<2,r=large?256:100
      g.save()
      g.translate(large?i*512+256:(i-2)*200+100,large?256:624)
      g.scale(r/256,r/256)
      const tint=g.createRadialGradient(0,75,12,0,0,256)
      for(const [k,c] of [[0,'#302e2b'],[.77,'#1d1d1d'],[.935,'#101011'],[1,'#010101']])tint.addColorStop(k,c)
      g.fillStyle=tint
      g.fillRect(-256,-256,512,512)
      g.textAlign='center'
      g.textBaseline='middle'
      const strokes=steps*5
      for(let k=0;k<=strokes;k++){
        const angle=(2*k/strokes-1)*arc*radians
        const a=k%5===0
        g.save()
        g.rotate(angle)
        g.fillStyle=i===1&&k>=31?'#ee5133':'#efe8cf'
        if(i===1&&k>=31)g.fillRect(-14,-232,28,10)
        g.fillRect(a?-2.75:-1.3,-225,a?5.5:2.6,a?29:15)
        g.restore()
        if(a){
          g.fillStyle='#ede9d8'
          g.font=large?'500 34px Arial':'500 43px Arial'
          const n=k/5,value=min+(max-min)*n/steps
          const label=i===4?['0','¼','½','¾','4/4'][n]:String(value)
          g.fillText(label,163*sin(angle),-163*cos(angle))
        }
      }
      g.font=large?'20px Arial':'500 33px Arial'
      g.fillStyle='#f1ddaf'
      g.fillText(units,0,large?-73:93)
      if(i===0){
        g.font='500 36px monospace'
        for(const [j,x] of [...'037812'].entries()){
          g.fillStyle=j===5?'#d5ccb1':'#0a0a08'
          g.fillRect(-91+j*31,81,29,41)
          g.fillStyle=j===5?'#39211c':'#e2dbc6'
          g.fillText(x,-76+j*31,103)
        }
      }else if(i===1){
        for(const x of [-58,0,58]){
          g.beginPath();g.arc(x,103,17,0,2*PI)
          g.fillStyle='#474136';g.fill()
          g.beginPath();g.arc(x,103,14,0,2*PI)
          g.fillStyle=x?'#0a2925':'#43300f';g.fill()
        }
      }
      if(large){
        g.font='500 12px Arial'
        g.fillStyle='#dedac5';g.fillText('I T A L I A',0,162)
      }
      g.restore()
    }
  })
}

function instruments(dashboard,interior,trim,light){
  const ink=new T.MeshBasicNodeMaterial()
  const indicator=uniform(0)
  const centre=vec2(indicator.mul(58).add(768),359)
  const bulb=uv().mul(vec2(1024,-768)).add(vec2(0,768)).sub(centre).length()
  const filament=bulb.smoothstep(7,16).oneMinus().add(bulb.smoothstep(7,37).oneMinus().mul(.27))
  ink.colorNode=texture(dialAtlas(),uv()).rgb.mul(.729).add(light.polish(3.26,.018,.094))
    .add(vec3(.039,1.22,.216).mul(filament).mul(indicator.abs()))
  const sweep=new T.MeshStandardMaterial({color:0xf6e7c9,emissive:0x988769})
  const {metal,bakelite,pad}=trim
  const pivots=[]
  for(let i=0;i<7;i++){
    const large=i<2, r=large?56:26
    const x=large?-.322+(i-.5)*.139:.046+(i-4)*.067
    const y=large?.821:.831,z=large?-.297:-.29
    turned(dashboard,bakelite,x,y,z,[[0,-30],[r+8,-29],[r+8,5],[r+6,12],[r,11],[r,0],[0,0]])
    turned(dashboard,metal,x,y,z,[[r+5,5],[r+6,9],[r+5,11],[r+4.5,11],[r+3,10],[r+3,6]])
    turned(dashboard,pad,x,y,z,[[r,5],[r+4.1,10],[r+3,13],[r+1,13],[r-1,10],[r-2,1]])
    const disk=new T.CircleGeometry(r*.001,64),st=disk.attributes.uv
    const edge=large?512:200
    for(let j=0;j<st.count;j++)st.setXY(j,((large?i:i-2)+st.getX(j))*edge/1024,
      1-((large?0:524)+(1-st.getY(j))*edge)/768)
    piece(dashboard,disk,ink,x,y,z+.0012)
    const hand=block(interior,sweep,x,y,z+.0044,r*.000042,r*.00107,.00082,.00029)
    hand.geometry.translate(0,r*.000327,0)
    pivots.push(hand)
    turned(dashboard,bakelite,x,y,z,[[0,6],[r*.19,6],[r*.18,9],[r*.14,9.5],[0,10]],24)
    turned(dashboard,metal,x,y,z,[[r*.11,9.1],[r*.12,10],[r*.09,10.3],[r*.085,9.6]],24)
  }
  return {update(v){
    indicator.value=v.hands?.lamp||0
    const rpm=v.rpm??v.speed*94
    const supply=smooth(0,600,rpm)
    const oil=smooth(0,3500,rpm)*.59+.11*supply
    const fill=1-((v.travel??v.s)%32400)*.58/32400
    const samples=[v.speed*3.6/300,rpm/8000,.59*supply,oil,fill,.5+.06*supply,.52*supply]
    for(let i=0;i<7;i++)pivots[i].rotation.z=faces[i][4]*(1-2*clamp(samples[i]))*radians
  }}
}

export function fascia(dash,interior,a,trim,light){
  const {pad,metal,bakelite,satin}=trim
  const saddle=vinyl(a,light,0xbd7b4e,.562,7.3)
  const cord=vinyl(a,light,0x7f4928,.734,8.6)
  // The padded cowl overlaps the stitched leather. The dial bezels
  // protrude through the skin, a few millimetres clear of the glass.
  block(dash,saddle,.036,.765,-.367,1.398,.258,.136,.037)
  block(dash,pad,.032,.91,-.451,1.44,.058,.312,.026)
  block(dash,pad,-.322,.886,-.368,.31,.045,.19,.021)
  block(dash,saddle,.046,.65,-.366,.287,.338,.131,.029)
  for(const s of [-1,1]){
    block(dash,saddle,.046+s*.135,.57,-.224,.031,.199,.272,.015).rotation.x=.24
    block(dash,cord,.046+s*.116,.638,-.29,.0025,.19,.004,.001)
  }
  // Passenger grab rail, glovebox recess, bright piping and sprung lock.
  block(dash,cord,.46,.747,-.298,.464,.117,.006,.011)
  block(dash,saddle,.46,.747,-.295,.46,.112,.01,.012)
  block(dash,metal,.46,.724,-.289,.454,.0036,.005,.0014)
  sweep(dash,saddle,[[.267,.842,-.31],[.278,.842,-.257],[.317,.842,-.246],[.612,.842,-.246],[.65,.842,-.26],[.659,.842,-.308]],.016,36)
  turned(dash,metal,.467,.783,-.289,[[11,-2],[11,3],[8,6],[0,6]])
  block(dash,bakelite,.467,.783,-.282,.01,.001,.001)
  for(const x of [-.632,-.598,-.564,-.53,-.496]){
    for(const y of [.732,.775]){
      turned(dash,metal,x,y,-.296,[[0,-7],[8,-7],[8,3],[6,6],[0,6]],20)
      turned(dash,bakelite,x,y,-.292,[[3,1],[3,11],[5,12],[5,21],[4,23],[0,23]],16).rotation.x=.26
    }
  }
  turned(dash,metal,-.631,.667,-.296,[[0,-4],[14,-3],[14,3],[11,4],[0,5]])
  turned(dash,bakelite,-.631,.667,-.291,[[0,-2],[6,2],[6,9],[13,12],[13,21],[10,23],[0,23]])
  for(const x of [-.059,.151]){
    const y=.739
    turned(dash,metal,x,y,-.297,[[0,-4],[36,-3],[36,0],[33,4],[32,5],[0,4]])
    turned(dash,bakelite,x,y,-.294,[[0,0],[33,0],[32,4],[30,6],[29,0],[0,0]])
    for(let i=-4;i<=4;i++){
      const z=Math.sqrt(.029**2-(i*.006)**2)
      block(dash,pad,x,y+i*.006,-.291,2*z,.0028,.0057,.001).rotation.x=.44
    }
    block(dash,pad,x,y,-.287,.004,.055,.008,.001)
    turned(dash,satin,x,y,-.284,[[0,0],[6,0],[5,4],[0,4]],24)
  }
  const wheel=timberWheel(a,trim,light)
  const tuner=radio(dash,trim,light)
  const dials=instruments(dash,interior,trim,light)
  const stalks=column(dash,metal,bakelite,pad)
  return {wheel,dials,tuner,stalks}
}
