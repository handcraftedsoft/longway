// Group the two large binnacles, the oil pressure gauge between them,
// and the auxiliary bank above the centre stack on one printed sheet.
import * as T from 'three/webgpu'
import {wgslFn,sampler,texture,uniform,uv,normalView,positionViewDirection} from 'three/tsl'
import {piece} from '../automobile.js'
import {artwork,turned} from '../trim.js'
import {clamp,smooth} from '../math.js'
import {counters} from '../instruments.js'

const radians=Math.PI/180
const {cos,sin,PI}=Math
const width=1280,height=1024
const green='#87bb9c',cream='#e7e3cf'
export const bank=[
  // Centre in the seated driver's frame, clear radius, sweep, labels
  [-.424,.807,-.285,53.5,133,'× 100','giri/min',[0,10,20,30,40,50,60,70,80]],
  [-.220,.807,-.285,53.5,134,'km/h','',[0,20,40,60,80,100,120,140,160,180,200,220,240,260,280,300]],
  [-.322,.846,-.309,24,61,'PRESS. OLIO','OIL PRESS.',[0,2,4,6,8]],
  [-.100,.831,-.315,25,58,'AMPS','',[-40,-20,0,20,40]],
  [-.030,.831,-.315,25,60,'ACQUA °C','WATER °F',[40,70,100,130]],
  [ .040,.831,-.315,25,60,'TEMP. OLIO °C','OIL TEMP. °F',[40,70,100,130]],
  [ .110,.831,-.315,25,180,'clock','',[]],
  [ .180,.831,-.315,25,58,'BENZINA','FUEL',['0','¼','½','¾','4/4']]
]

function arc(c,angle,r,rx,ry,color){
  c.save()
  c.rotate(angle*radians)
  c.fillStyle=color
  c.fillRect(-rx*.5,-r,rx,ry)
  c.restore()
}
function circle(c,x,y,r,color){
  c.beginPath()
  c.arc(x,y,r,0,2*PI)
  c.fillStyle=color
  c.fill()
}
function imprint(c,i){
  const [, , , ,range,title,unit,scale]=bank[i]
  const clock=i===6,large=i<2
  const gradient=c.createRadialGradient(-15,80,0,0,0,254)
  for(const [x,v] of [[0,'#1a1a16'],[.68,'#121312'],[.831,'#0f100f'],[1,'#030402']])gradient.addColorStop(x,v)
  c.fillStyle=gradient
  c.fillRect(-256,-256,512,512)
  c.textAlign='center'
  c.textBaseline='middle'
  if(clock){
    for(let j=0;j<60;j++){
      const a=j*6
      if(j%15===0){
        c.fillStyle=green
        c.font='600 56px Arial'
        c.fillText(j===0?'12':String(j/5),166*sin(a*radians),-166*cos(a*radians))
      }else arc(c,a,199,j%5===0?13:2,j%5===0?40:8,green)
    }
    return
  }
  if(!large){
    c.fillStyle='#060708'
    c.fillRect(-232,33,464,56)
    c.fillStyle='#424039'
    c.fillRect(-232,43,464,3)
  }
  const ticks=(i===0?10:5),count=(scale.length-1)*ticks
  for(let k=0;k<=count;k++){
    const major=k%ticks===0,half=i===0&&k%5===0
    const a=range*(k*2/count-1)
    const red=i===0&&k>=58
    if(red)arc(c,a,231,16,10,k>=63?'#e2331b':'#dc8e24')
    arc(c,a,large?216:204,large?major?4:half?2.9:2:major?8:4,
      large?major?24:half?16:8:major?27:13,green)
    if(!major)continue
    const value=scale[k/ticks]
    c.save()
    c.fillStyle=green
    if(large){
      c.rotate(a*radians)
      c.translate(0,-161)
      c.scale(i===1?.52:.646,1)
      c.font='500 43px Arial'
    }else{
      c.translate(151*sin(a*radians),-151*cos(a*radians))
      c.font='600 38px Arial'
      if(i===4||i===5){
        c.fillStyle='#c4bba0'
        c.fillText(Math.round(+value*1.8+32),-13*sin(a*radians),38)
        c.fillStyle=green
      }
    }
    c.fillText(value,0,0)
    c.restore()
  }
  c.fillStyle=green
  c.font=large?'500 20px Arial':'600 41px Arial'
  c.fillText(title,0,large?-107:85)
  if(unit){
    c.font=large?'13px Arial':'600 31px Arial'
    c.fillText(unit,0,large?-85:127)
  }
  if(large){
    c.font='500 11px Arial'
    c.fillText('I T A L I A',0,169)
    c.fillStyle='#726553'
    c.fillRect(-62,125,124,1.3)
    c.fillRect(-64,126,128,1)
    for(const x of [-119,119]){
      circle(c,x,0,4,'#050503')
      circle(c,x+1,0,2,'#6b685f')
    }
    if(i===0){
      for(const x of [-54,0,54]){
        circle(c,x,91,14,'#514134')
        circle(c,x,91,12,x?'#09251e':'#271107')
      }
    }else{
      for(const sign of [-1,1]){
        const w=sign<0?147:118
        c.fillStyle='#5b5244';c.fillRect(-w/2-1,64*sign-19,w+2,38)
        c.fillStyle='#090806';c.fillRect(-w/2,64*sign-18,w,36)
      }
    }
  }
}

function letterpress(){
  return artwork(width,height,c=>{
    c.fillStyle='#0c0b0a'
    c.fillRect(0,0,width,height)
    for(let i=0;i<bank.length;i++){
      const size=i<2?640:210
      c.save()
      c.translate(((i<2?i:i-2)+.5)*size,(i<2?0:640)+size*.5)
      c.scale(size/512,size/512)
      imprint(c,i)
      c.restore()
    }
    // The final strip contains two sets of numerals, including the
    // reverse red tenths counter. Change their UV address at 100 m.
    c.textAlign='center';c.textBaseline='middle';c.font='500 38px monospace'
    for(let j=0;j<20;j++){
      const x=j*64+32,y=935
      const film=c.createLinearGradient(x,y-24,x,y+24)
      film.addColorStop(0,j<10?'#080808':'#411009')
      film.addColorStop(.42,j<10?'#413c36':'#ad2312')
      film.addColorStop(1,j<10?'#15100c':'#6b1d14')
      c.fillStyle=film;c.fillRect(x-16,y-23,32,46)
      c.fillStyle=cream;c.fillText(j%10,x,y+1)
    }
  })
}

const countersAndBulbs=wgslFn(`
fn tripMeter(art:texture_2d<f32>,sampleArt:sampler,st:vec2f,km:vec2f,signal:f32)->vec3f{
  let px=vec2f(st.x,1.-st.y)*vec2f(1280.,1024.);
  let p=(px-vec2f(960.,320.))*.8;
  var address=st;
  if(abs(abs(p.y)-64.)<16.){
    let trip=p.y>0.;
    let n=select(5.,4.,trip);
    let spot=p.x/29.+.5*n;
    if(spot>=0.&&spot<n){
      let digit=floor(select(km.x,km.y,trip)/pow(10.,n-1.-floor(spot))+.00001)%10.;
      let index=digit+select(0.,10.,trip&&floor(spot)==3.);
      let centre=vec2f(index*64.+32.,935.);
      let pos=centre+vec2f((fract(spot)-.5)*36.,(p.y-64.*sign(p.y))*1.25);
      address=vec2f(pos.x/1280.,1.-pos.y/1024.);
    }
  }
  let print=textureSampleGrad(art,sampleArt,address,dpdx(st),dpdy(st)).rgb;
  let lamp=length(p-vec2f(-512.+54.*signal,91.));
  let glow=(1.-smoothstep(6.,12.,lamp))+.324*(1.-smoothstep(4.,28.,lamp));
  return print*.482+abs(signal)*glow*vec3f(.121,1.736,.312);
}`)

export function readings(v,target){
  const rpm=v.rpm??0,travel=v.travel??v.s??0
  const oil=smooth(0,560,rpm),heat=1-Math.exp(-Math.max(v.time??0,0)/129)
  target[0]=rpm/8000
  target[1]=(v.speed??0)*3.6/300
  target[2]=oil*(.283+.471*smooth(0,3960,rpm))
  target[3]=.5+.054*oil+.024*smooth(2300,3340,rpm)
  target[4]=(.138+.423*heat)*oil
  target[5]=(.121+.479*heat)*oil
  target[7]=(1-(travel%162000)*.637/162000)*oil
  for(let i=0;i<8;i++)target[i]=bank[i][4]*(1-2*clamp(target[i]))*radians
  const time=10*3600+8*60+(v.time??0)
  target[6]=-time*PI/21600
  target[8]=-time*PI/1800
  target[9]=-Math.floor(time)*PI/30
  return target
}

export function instruments(dash,interior,{metal,bakelite,pad},light){
  const ink=new T.MeshBasicNodeMaterial()
  const signal=uniform(0),km=uniform(new T.Vector2())
  const map=texture(letterpress())
  ink.colorNode=countersAndBulbs(map,sampler(map),uv(),km,signal)
    .add(light.polish(2.21,.0023,.041))
  const rim=new T.MeshStandardNodeMaterial({color:0x181819,roughness:.239,metalness:.52})
  rim.emissiveNode=light.polish(1.71,.033,.221)
  const glass=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false})
  const nv=normalView.dot(positionViewDirection).abs().clamp(0,1)
  glass.opacityNode=nv.oneMinus().pow(2.1).mul(.18).add(.058)
  glass.colorNode=light.polish(.62,.28,.96)
  const enamel=new T.MeshBasicMaterial({color:0xdccfba})
  const scarlet=new T.MeshBasicMaterial({color:0xd73b21})
  const pivots=[]
  for(const [i,[x,y,z,R]] of bank.entries()){
    const big=i<2,r=R*.001
    const cup=new T.Group(),needles=new T.Group()
    dash.add(cup);interior.add(needles)
    cup.position.set(x,y,z)
    cup.rotation.x=big?-.151:-.105
    needles.position.copy(cup.position)
    needles.rotation.copy(cup.rotation)
    const n=big?68:40
    const barrel=big?8:5
    turned(cup,pad,0,0,0,[[0,-73],[R+barrel,-73],[R+barrel,-20],[R+barrel-1,-12],
      [R+barrel-1,-6],[R+2,-5],[R+1,0],[0,0]],n)
    turned(cup,metal,0,0,0,[[R+4,-10],[R+barrel,-8],[R+barrel,-5],[R+4,-4]],n)
    turned(cup,bakelite,0,0,0,[[R+3,-9],[R+4.1,-6],[R+4.3,7],[R+3,9],[R+.3,9],[R,0]],n)
    turned(cup,rim,0,0,0,[[R+3.7,5],[R+5,8],[R+5,13],[R+4.1,15],
      [R+2.1,15.3],[R+.71,14.9],[R-.3,13.8],[R-.5,12],[R+.7,1]],n)
    const disk=new T.CircleGeometry(r,n),st=disk.attributes.uv
    const span=big?640:210
    for(let j=0;j<st.count;j++){
      st.setXY(j,(st.getX(j)+(big?i:i-2))*span/width,1-((big?0:640)+(1-st.getY(j))*span)/height)
    }
    piece(cup,disk,ink,0,0,.0011)
    const lens=new T.RingGeometry(0,r-.00042,n,7),pts=lens.attributes.position
    for(let j=0;j<pts.count;j++){
      pts.setZ(j,.049*r*(1-(pts.getX(j)**2+pts.getY(j)**2)/(r*r)))
    }
    lens.computeVertexNormals()
    piece(cup,lens,glass,0,0,.0122).castShadow=false
    const pin=R*(big?.123:.14)
    turned(cup,bakelite,0,0,0,[[0,5.5],[pin,5.5],[pin,7],[pin*.91,7.3],[0,7.3]],28)
    turned(cup,metal,0,0,0,[[0,7.2],[pin*.86,7.2],[pin*.87,8.6],[pin*.74,9.15],[0,10]],28)
    if(i===6)turned(cup,bakelite,0,-r*.789,.007,[[0,0],[2.4,0],[2.4,7.6],[2,8.1],[0,8.1]],15)
    for(let j=0;j<(i===6?3:1);j++){
      const shape=new T.Shape()
      const long=i===6?(j?.794:.519):.83
      const half=j===2?.009:big?.0129:.026
      shape.moveTo(-half*r*1.8,-r*.16)
      shape.lineTo(-half*r*1.8,r*.073)
      shape.lineTo(-half*r*.36,r*long)
      shape.lineTo(half*r*.36,r*long)
      shape.lineTo(half*r*1.8,r*.073)
      shape.lineTo(half*r*1.8,-r*.16)
      shape.closePath()
      const needle=new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth:.00063})
      const hand=piece(needles,needle,j===2?scarlet:enamel,0,0,.0031+.00101*j)
      pivots[j===0?i:7+j]=hand
    }
  }
  const values=new Float32Array(pivots.length)
  return {update(v){
    km.value.fromArray(counters(v.travel??v.s??0))
    signal.value=v.hands?.lamp||0
    readings(v,values)
    for(let i=0;i<pivots.length;i++)pivots[i].rotation.z=values[i]
  }}
}
