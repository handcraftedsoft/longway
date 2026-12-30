import * as T from 'three/webgpu'
import {texture,positionGeometry,normalGeometry,vec2,vec3} from 'three/tsl'
import {piece,block,sweep} from './automobile.js'
import {layout} from './instruments.js'
import {emboss,vinyl} from './trim.js'

const half=Math.PI/2
function rounded(x,y,w,h,r){
  const s=new T.Shape()
  const l=x-w*.5,b=y-h*.5,u=x+w*.5,v=y+h*.5
  s.moveTo(l+r,b)
  s.absarc(u-r,b+r,r,-half,0)
  s.absarc(u-r,v-r,r,0,half)
  s.absarc(l+r,v-r,r,half,2*half)
  s.absarc(l+r,b+r,r,2*half,3*half)
  return s
}

// The padded top, radio speaker and the demister outlets all meet
// on the same leather skin. Dimensions in metres, including the inset.
export function dashTop(dash,a,bakelite,light){
  const pad=new T.MeshPhysicalNodeMaterial({roughness:.62,specularIntensity:.21})
  // Tri-planar dashboard-space pebble grain via screen-space emboss() —
  // completely independent of merged Box/Shape/Extrude mesh UVs (eliminates TBN mismatch & plastic glare!).
  const p=positionGeometry
  const a1=normalGeometry.abs()
  const a2=a1.mul(a1)
  const an=a2.mul(a2)
  const w=an.div(an.x.add(an.y).add(an.z).max(.001))
  const pebble=texture(a.hide,p.yz.mul(3.4)).rgb.mul(w.x)
    .add(texture(a.hide,p.xz.mul(3.4)).rgb.mul(w.y))
    .add(texture(a.hide,p.xy.mul(3.4)).rgb.mul(w.z)).toVar()
  const fleck=pebble.r.add(pebble.g).sub(1)
  pad.colorNode=vec3(new T.Color(0x161a1f)).mul(fleck.mul(.78).add(1))
  pad.normalNode=emboss(fleck.mul(.00032))
  pad.roughnessNode=fleck.mul(-.24).add(.58).clamp(.34,.84)
  pad.emissiveNode=light.polish(5.2,.0065,.028).mul(fleck.mul(.5).add(1))
  const body=block(dash,pad,0,.828,-.508,1.312,.172,.36,.04)
  // Retain the compound radius and the underside of the pad. Replace
  // just the two central top triangles with the cut leather pattern.
  const shell=body.geometry,index=shell.index.array,pos=shell.attributes.position
  const keep=[]
  for(let i=0;i<index.length;i+=3){
    const t=index.subarray(i,i+3)
    if(!t.every(j=>pos.getY(j)>.08599))keep.push(...t)
  }
  shell.setIndex(keep)
  const skin=new T.Shape()
  skin.moveTo(-.616,-.161)
  skin.lineTo(.616,-.161)
  skin.lineTo(.616,.119)
  skin.lineTo(-.616,.119)
  skin.closePath()

  const x=.099
  const speaker=rounded(x,0,.271,.184,.036)
  skin.holes.push(speaker)
  const cloth=new T.MeshBasicMaterial({color:0x090909})
  function surface(s,m,y,n=7){
    const g=new T.ShapeGeometry(s,n)
    piece(dash,g,m,0,y,-.529).rotation.x=-half
  }
  surface(speaker,cloth,.905)
  const lip=rounded(x,0,.27,.183,.0355)
  lip.holes.push(rounded(x,0,.264,.177,.0325))
  const bevel=new T.ExtrudeGeometry(lip,{depth:.0032,bevelThickness:.0011,bevelSize:.00074,
    bevelSegments:3,curveSegments:9})
  piece(dash,bevel,pad,0,.9101,-.529).rotation.x=-half
  const plate=rounded(x,0,.257,.17,.029)
  // A punched oval of round holes. Their open centres see the actual
  // black backing, also at the oblique angle from the passenger side.
  for(let i=-9;i<=9;i++)for(let j=-8;j<=8;j++){
    const dx=i*.0104,dy=j*.0085
    if((dx/.102)**2+(dy/.069)**2>1)continue
    const hole=new T.Path()
    hole.absarc(x+dx,dy,.00267,0,Math.PI*2,true)
    plate.holes.push(hole)
  }
  surface(plate,pad,.9124,5)
  for(const sign of [-1,1]){
    const xc=sign*.409
    const mouth=rounded(xc,.024,.236,.044,.009)
    skin.holes.push(mouth)
    surface(mouth,cloth,.902)
    for(let i=-1;i<=1;i++){
      block(dash,bakelite,xc,.9104,-.553+i*.012,.228,.005,.005,.002).rotation.x=.297
    }
  }
  surface(skin,pad,.914)
}

// Sections through the rolled edge above the VDO cups. Sweep them along
// the curved instrument panel in its own plane. Keeping the section axes
// in XY and Z avoids corkscrewing the ends of the return into the doors.
export function instrumentHood(pod,a,light,bakelite){
  const curve=new T.CatmullRomCurve3([
    [-.293,-.101,-.009],[-.297,-.044,-.006],[-.289,.009,-.003],
    [-.268,.036,.002],[-.221,.055,.007],[-.119,.069,.009],[0,.081,.011],
    [.119,.069,.009],[.221,.055,.007],[.268,.036,.002],
    [.291,.01,-.003],[.299,-.043,-.006],[.294,-.101,-.009]
  ].map(p=>new T.Vector3(...p)))
  const profile=[[-20,-32],[-19,-7],[-17,7],[-14,14],[-11,16.5],[-6,18.4],
    [1,19],[6.8,18.7],[8,18.1],[9,18.1],[10.5,18.3],[14,17],[17.9,14],
    [20.6,9],[22.6,2],[24,-8],[25,-27],[26,-49],[28,-83],[26,-114]]
  const count=108
  const skin=vinyl(a,light,0x1d1c1a,.48,6.4)
  const face=new T.Shape(),rows=[],welt=[],st=[],idx=[]
  for(let j=0;j<=count;j++){
    const u=j/count
    const centre=curve.getPointAt(u),tangent=curve.getTangentAt(u)
    const outward=new T.Vector3(-tangent.y,tangent.x,0).normalize()
    if(j===0)face.moveTo(centre.x,centre.y)
    else face.lineTo(centre.x,centre.y)
    for(const [k,[offset,z]] of profile.entries()){
      const point=centre.clone().addScaledVector(outward,.001*offset)
      point.z+=z*.001
      if(k===9)welt.push(point.toArray())
      const i=rows.length/3,n=profile.length
      rows.push(...point)
      st.push(u,k/n)
      if(j&&k)idx.push(i-n-1,i-1,i,i-n-1,i,i-n)
    }
  }
  const body=new T.BufferGeometry()
  body.setAttribute('position',new T.Float32BufferAttribute(rows,3))
  body.setAttribute('uv',new T.Float32BufferAttribute(st,2))
  body.setIndex(idx)
  body.computeVertexNormals()
  piece(pod,body,skin,0,0,0)
  sweep(pod,bakelite,welt,.00055,117)
  face.closePath()
  const backing=new T.ExtrudeGeometry(face,{depth:.06,bevelSize:.004,bevelThickness:.002,bevelSegments:3})
  const recessed=vinyl(a,light,0x151616,.622,4.7)
  const p=positionGeometry
  let shade=p.y.negate().smoothstep(-.057,-.014).mul(.61).add(.39)
  for(const [x,r] of layout){
    const d=p.xy.sub(vec2(x,-.002-Math.abs(x)*.048)).length().sub(r)
    shade=shade.mul(d.smoothstep(.0048,.017).mul(.624).add(.376))
  }
  recessed.aoNode=shade
  recessed.emissiveNode=recessed.emissiveNode.mul(shade)
  backing.translate(0,0,-.064)
  piece(pod,backing,recessed,0,0,0)
}
