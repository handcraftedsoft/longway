import * as T from 'three/webgpu'
import {positionGeometry,vec2,texture,vec3} from 'three/tsl'
import {block,piece,sweep} from '../automobile.js'
import {turned,artwork,bright} from '../trim.js'
import {bank} from './instruments.js'
import {plated} from './plating.js'
import {hide} from './upholstery.js'

const {PI,cos,sin}=Math
const center=.039
// Soft contacts on the fitted hide. The rounded rings have deep
// screws into the panel. The top rail excludes most of the skylight.
function recess(skin){
  const map=artwork(1728,512,c=>{
    c.fillStyle='#efebe7'
    c.fillRect(0,0,1728,512)
    c.translate(864,0)
    c.scale(1120,1120)
    c.translate(-center,.94)
    const fade=c.createLinearGradient(0,-.925,0,-.567)
    for(const [x,v] of [[0,'#231f1d'],[.14,'#6c5c50'],[.24,'#c2b2a0'],[.44,'#fff7ee'],[.80,'#e8dfd4'],[1,'#8f7767']])fade.addColorStop(x,v)
    c.fillStyle=fade
    c.fillRect(-.74,-.95,1.56,.55)
    function spot(x,y,r,weight=.81){
      const g=c.createRadialGradient(x,-y,r*.713,x,-y,1.59*r)
      for(const [k,a] of [[0,1],[.38,.81],[.497,.38],[.63,.156],[1,0]])
        g.addColorStop(k,'rgba(18,12,9,'+a*weight+')')
      c.fillStyle=g
      c.fillRect(x-r*1.6,-y-r*1.6,3.2*r,3.2*r)
    }
    for(const [x,y,z,r] of bank)spot(x,y-.001,r*.001+.005)
    for(const s of [-1,1]){
      spot(center+s*.064,.6845,.047)
      spot(center+s*.096,.759,.014)
      spot(center+s*.031,.76,.018,.47)
    }
    spot(-.548,.667,.026)
    spot(-.322,.716,.051)
    spot(.281,.823,.022)
    spot(.651,.823,.022)
  })
  const p=positionGeometry
  const point=vec2(p.x.sub(center).mul(1120/1728).add(.5),p.y.sub(.94).mul(1120/512).add(1))
  const ao=texture(map,point).rgb
  const skinColour=skin.colorNode
  skin.colorNode=skinColour.mul(ao.mul(.928).add(.072))
  skin.emissiveNode=skin.emissiveNode.mul(ao)
}

export function furniture(a,light,trim){
  const saddle=hide(a,light,0xc88238,.48)
  const upholstery=hide(a,light,0xcf873e,.46,.95)
  const cord=hide(a,light,0x794627,.68)
  // Ultra-matte velvety black suede/Alcantara crash pad (low ior + dark specularColor kills grazing Fresnel glare!)
  const pad=new T.MeshPhysicalNodeMaterial({
    roughness:.985,metalness:0,ior:1.03,specularIntensity:.004,specularColor:new T.Color(0x060606),envMapIntensity:.02
  })
  const padTex=texture(a.hide,positionGeometry.xz.add(positionGeometry.xy.mul(.35)).mul(5.2)).r.sub(.5)
  pad.colorNode=vec3(.0042,.0042,.0046).mul(padTex.mul(.45).add(1))
  pad.roughnessNode=padTex.mul(-.04).add(.97).clamp(.93,.995)
  pad.emissiveNode=vec3(0)
  const black=new T.MeshStandardMaterial({color:0x080808,roughness:.94})
  const seam=new T.MeshStandardMaterial({color:0xead2a8,roughness:.72})
  const broad=light.bounce.dot(vec3(.314,.579,.107))
  // Bright machined brushed-silver aluminum spokes (matched to spyder/28.jpg, zero gunmetal cast!)
  const brushed=texture(a.hide,positionGeometry.xy.mul(vec2(.22,18.5)))
  function makeAlloy(withHubShadow){
    const m=bright(light,0xeae8e2,.26,.28)
    m.metalness=.58
    const baseEm=m.emissiveNode.mul(1.18).add(broad.mul(vec3(.34,.335,.33)))
    const col=vec3(new T.Color(0xeeece6)).mul(brushed.g.sub(.5).mul(.65).add(1))
    if(withHubShadow){
      const centre=positionGeometry.xy.length().smoothstep(.037,.064).mul(.18).add(.82)
      m.colorNode=col.mul(centre)
      m.emissiveNode=baseEm.mul(centre)
    }else{
      m.colorNode=col
      m.emissiveNode=baseEm
    }
    m.roughnessNode=brushed.g.sub(.5).mul(.16).add(.26).clamp(.20,.36)
    return m
  }
  const alloy=makeAlloy(true)
  const ashtrayAlloy=makeAlloy(false)
  recess(saddle)
  const lean=new T.Vector2()
  return {...trim,metal:plated(light,lean),saddle,upholstery,cord,pad,black,seam,alloy,ashtrayAlloy,lean}
}

// One mesh per stitched run. The thread drops into the skin between
// stitches, producing little shadows at each puncture. Consolidated by
// material with the fixed fittings, including both sides of the tunnel.
export function threadLine(parent,material,a,b,pitch=.0051,r=.00029,normal=[0,0,1]){
  const from=new T.Vector3(...a),to=new T.Vector3(...b)
  const distance=from.distanceTo(to),count=Math.ceil(distance/pitch)
  const tangent=to.sub(from).normalize()
  const up=new T.Vector3(...normal),cross=tangent.clone().cross(up)
  const pos=[],uv=[],index=[]
  const p=from.clone()
  for(let i=0;i<count;i++){
    const j=8*i
    for(const [s,h] of [[.02,-.6],[.194,.69],[.732,.69],[.916,-.6]]){
      for(const side of [-1,1]){
        p.copy(from).addScaledVector(tangent,distance*(i+s)/count)
          .addScaledVector(up,h*r).addScaledVector(cross,r*side)
        pos.push(p.x,p.y,p.z)
        uv.push(.5*side+.5,s)
      }
    }
    for(let k=j;k<j+6;k+=2)index.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index)
  g.computeVertexNormals()
  piece(parent,g,material,0,0,0)
}

function crashPad(dash,{pad,black,bakelite}){
  // The outboard ends of the dash roll into the curved windscreen.
  // The stitching follows the turn of the crash pad over the dials.
  // Lift crash pad +7 mm above valdora.glb shell_leather (y_body 0.8351) so matte suede covers even outboard right edge!
  const top=block(dash,pad,center,.921,-.456,1.472,.067,.338,.029)
  const p=top.geometry.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)/.736,t=p.getZ(i)
    const front=Math.max(0,(.169-t)/.338)
    const wrap=.163*x*x+.141*x**6
    p.setZ(i,t+front*wrap)
    p.setY(i,p.getY(i)-.008*x**4+.006*(1.-front)*Math.exp(-((x+.491)**2)/.13))
  }
  top.geometry.computeVertexNormals()
  block(dash,black,center,.883,-.329,1.429,.013,.068,.006)
  const hem=new T.MeshStandardMaterial({roughness:.92,color:0x5a534a})
  for(const y of [.899,.905]){
    sweep(dash,pad,[[-.666,y-.011,-.289],[-.517,y-.001,-.287],[-.334,y+.003,-.287],
      [-.076,y,-.287],[.569,y-.003,-.287],[.721,y-.013,-.29]],.00112,48)
    threadLine(dash,hem,[-.539,y-.0002,-.2858],[.626,y-.0002,-.2858],.00468,.000264)
  }
  for(const x of [-.416,.039,.494]){
    const cup=new T.Group()
    cup.position.set(x,x<0?.956:x===center?.954:.952,-.408)
    cup.rotation.x=-PI*.5
    cup.rotation.z=(x-center)*-.188
    cup.scale.y=.758
    dash.add(cup)
    turned(cup,bakelite,0,0,0,[[0,-7],[45,-4],[45,0],[42,1.8],[36,2.51],[34,1.8],[34,.74],[0,.74]],60)
    turned(cup,black,0,0,0,[[0,0],[34,0],[34,.972],[0,.972]])
    for(let i=-5;i<=5;i++){
      const r=Math.sqrt(.033**2-(i*.0058)**2)
      block(cup,bakelite,0,i*.0058,.00169,2*r,.00134,.00197,.00052).rotation.x=.41
    }
    turned(cup,bakelite,0,0,0,[[0,0],[6,0],[5,7],[4,7.5],[0,7.5]],24)
  }
}

// The glovebox has its own folded lip, bright fillet and spring release.
// Keep the grab handle clear of the last auxiliary instrument.
function glovebox(dash,{saddle,upholstery,cord,metal,bakelite,black,seam}){
  block(dash,black,.462,.718,-.329,.453,.115,.018,.009)
  block(dash,upholstery,.462,.718,-.322,.449,.112,.014,.007)
  block(dash,cord,.462,.682,-.316,.449,.032,.007,.003)
  block(dash,upholstery,.462,.68,-.312,.451,.039,.023,.011)
  threadLine(dash,seam,[.245,.675,-.3008],[.68,.675,-.3008])
  sweep(dash,metal,[[.234,.705,-.309],[.261,.705,-.307],[.64,.705,-.307],[.69,.705,-.312]],.00219,26)
  turned(dash,black,.461,.776,-.318,[[0,-7],[13,-6],[13,1],[0,1]],28)
  turned(dash,metal,.461,.774,-.317,[[11,0],[11,3],[9,5],[0,5]])
  block(dash,bakelite,.461,.774,-.311,.012,.00145,.0012)
  const rail=[[.278,.829,-.328],[.279,.829,-.274],[.286,.829,-.249],[.311,.829,-.237],
    [.582,.829,-.237],[.636,.829,-.243],[.653,.829,-.261],[.655,.829,-.334]]
  sweep(dash,upholstery,rail,.0177,62)
  sweep(dash,cord,rail.map(([x,y,z])=>[x,y-.0163,z+.006]),.00091,49)
  for(const x of [.278,.655]){
    turned(dash,cord,x,.829,-.324,[[0,-6],[20,-4],[20,1],[18,4],[16,3]],32)
    turned(dash,saddle,x,.829,-.302,[[16,-4],[17,-3],[18,-2],[17,1],[16,1]],32)
  }
}

function keys(dash,{metal,bakelite,black,diamond,pad}){
  // Twin air sliders, toggles and pressed pilot lamps to the left of
  // the tachometer. Their ferrules sit in the recessed face.
  for(const y of [.796,.832]){
    block(dash,metal,-.56,y,-.326,.095,.015,.013,.0041)
    block(dash,black,-.56,y,-.3187,.087,.009,.0026,.0013)
    const x=y>.81?-.529:-.567
    block(dash,metal,x,y,-.309,.004,.005,.023,.0012)
    block(dash,bakelite,x,y,-.296,.014,.009,.012,.0032)
  }
  for(let i=0;i<3;i++){
    const x=-.606+i*.027
    turned(dash,metal,x,.749,-.327,[[0,-7],[6,-4],[6,1],[4,2],[0,2]],18)
    turned(dash,i===1?pad:diamond,x,.749,-.325,[[0,0],[3.9,0],[3.9,1],[2.9,1.7],[0,2.1]],16)
  }
  for(const [x,y] of [[-.504,.75],[-.633,.752],[-.143,.864]]){
    turned(dash,metal,x,y,-.326,[[0,-5],[10,-4],[10,2],[7,6],[5,6],[0,6]],20)
    turned(dash,bakelite,x,y,-.321,[[3,1],[3,14],[5,16],[6,24],[4,27],[0,28]],16).rotation.x=.316
  }
  for(const [i,x] of [-.115,-.052,.018,.084,.145,.198].entries()){
    const y=.873,z=-.315
    turned(dash,metal,x,y,z,[[9,-17],[9,-6],[6,-5],[5,1],[0,1]],24)
    turned(dash,bakelite,x,y,z,[[0,-1],[7.4,-1],[7.6,8],[6.7,10.7],[0,11]],24)
    turned(dash,metal,x,y,z,[[2.9,11],[3,11.1],[3.5,11.1],[3.6,10.9]],16)
    block(dash,metal,x,y,z+.0112,.00065,.006,.00027,0).rotation.z=.39*i
  }
}

export function dashboard(dash,trim){
  const {saddle,metal,cord,upholstery,seam,bakelite}=trim
  block(dash,saddle,center,.801,-.411,1.438,.202,.167,.024)
  block(dash,saddle,center,.765,-.33,.337,.072,.044,.017)
  block(dash,saddle,-.391,.686,-.36,.551,.059,.118,.026)
  block(dash,saddle,-.556,.679,-.323,.173,.128,.095,.023)
  block(dash,saddle,.461,.693,-.383,.493,.082,.099,.024)
  for(const side of [-1,1]){
    const x=center+.134*side
    const edge=side<0?-.645:.725
    const lower=[[edge,.706,-.317],[x+.102*side,.706,-.308],[x+.042*side,.705,-.307],
      [x+.017*side,.691,-.298],[x,.659,-.28],[x,.601,-.252],[x,.565,-.239]]
    sweep(dash,metal,lower,.00261,53)
    sweep(dash,cord,lower.map(([x,y,z])=>[x,y-.006,z-.004]),.0037,48)
  }
  // Recessed end of the column. Trim to the real diameter of its boot.
  turned(dash,bakelite,-.322,.711,-.309,[[0,-18],[48,-9],[49,4],[47,6],[0,7]])
  turned(dash,metal,-.322,.711,-.308,[[46,1],[49,4],[48.5,6],[46.5,6.6],[45.6,5]])
  block(dash,upholstery,-.423,.681,-.3,.461,.038,.037,.014)
  threadLine(dash,seam,[-.622,.675,-.2814],[-.219,.675,-.2814],.0042)
  crashPad(dash,trim)
  keys(dash,trim)
  glovebox(dash,trim)
}
