// Positions in the right palm frame (mm). Keep the last two fingers
// loosely curled while extending the index. The tuner pose presses the
// sprung centre of the left knob, leaving clearance above the gear lever.
import {Vector3,Matrix4} from 'three'
import {radius} from '../../src/selector.js'

const little={
  pinky:[[97,-34,-23],[92,-31,-37],[81,-29,-37]],
  ring:[[112,-19,-27],[107,-18,-44],[92,-17,-46]]
}
const point={
  ...little,
  index:[[125,20,3],[148,22,2],[161,22,0]],
  middle:[[122,1,-25],[115,1,-46],[95,2,-50]],
  thumb:[[39,32,-39],[72,28,-51],[85,16,-55]]
}
const tune={
  index:[[121,21,3],[140,22,2],[152,21,-4]],
  middle:[[122,2,-22],[123,3,-45],[109,3,-52]],
  ring:[[111,-18,-29],[107,-15,-45],[92,-15,-49]],
  pinky:[[96,-35,-23],[95,-33,-41],[84,-31,-43]],
  thumb:[[43,28,-34],[70,38,-48],[83,36,-45]]
}
// Wrap the fingers at different levels around a 55 mm sphere, compressing
// only the contacting pads. The thumb opposes the first and second fingers.
const change={
  index:[[115,23,-19],[116,22,-39],[102,20,-50]],
  middle:[[124,3,-12],[124,3,-37],[109,3,-53]],
  ring:[[115,-16,-18],[112,-15,-41],[94,-15,-50]],
  pinky:[[94,-32,-24],[90,-31,-38],[79,-29,-42]],
  thumb:[[38,32,-34],[65,32,-47],[83,35,-43]]
}
export function rightHand(targets,wrist,basis,fingers,centre){
  for(const [index,source] of [point,tune,change].entries()){
    const target=targets[index]
    const pose=fingers(name=>source[name].map(xyz=>new Vector3(...xyz).multiplyScalar(.001)
      .applyQuaternion(basis).add(wrist)))
    Object.assign(target.pose,pose)
    if(source===change)target.contact=p=>{
      const v=p.sub(centre),d=v.length()
      if(d<radius+.0019){
        const soft=Math.max(0,.0023-Math.abs(d-radius))**2/.0092
        v.setLength(Math.max(d,radius-.00031)+soft)
      }
      return v.add(centre)
    }
  }
}

// Pattern the fingerless driving gloves on the scan before closing the
// hand. Each finger has its own cut line and nail bed. Three signed scalars
// travel in the spare w components of the existing position-delta streams.
export function tailor(joints,skin,pts,k){
  const bind=new Matrix4().fromArray(joints[0].getWorldMatrix())
    .multiply(new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(0,[])))
  const forms=joints.map(j=>{
    const match=/^(index|middle|ring|pinky|thumb)_0\d_([LR])$/.exec(j.getName())
    if(!match)return null
    const [,name,side]=match
    const at=(name,i)=>pts[name+'_0'+i+'_'+side]
    const start=at(name,1),middle=at(name,2),last=at(name,3)
    const thumb=name==='thumb'
    const x=last.clone().sub(middle).normalize()
    const y=at('index',1).clone().sub(at('pinky',1)).normalize()
    const forward=at('middle',1).clone().sub(pts['hand_'+side]).normalize()
    const dorsal=forward.cross(y).normalize().multiplyScalar(side==='L'?-1:1)
    if(thumb)dorsal.lerp(y,.83)
    const across=dorsal.clone().cross(x).normalize()
    const normal=x.clone().cross(across).normalize()
    const axis=middle.clone().sub(start).normalize()
    return {start,axis,last,x,across,normal,cut:thumb?38:name==='pinky'?11:14,
      length:({index:12,middle:17,ring:12,pinky:11,thumb:15})[name],width:thumb?7:name==='pinky'?4.6:5.55}
  })
  const raw=new Vector3(),local=new Vector3()
  return (p,id,w)=>{
    let i=0
    for(let j=1;j<4;j++)if(w[j]>w[i])i=j
    const f=forms[id[i]]
    if(!f)return [-1,1,-1]
    raw.copy(p).applyMatrix4(bind)
    const d=local.copy(raw).sub(f.start).dot(f.axis)*k*1000-f.cut
    local.copy(raw).sub(f.last).multiplyScalar(k*1000)
    const width=(Math.abs(local.dot(f.across))+Math.max(0,2.4-local.dot(f.normal))*2)/f.width
    const u=(local.dot(f.x)-f.length*.39)/(f.length*.44)
    return [d/32,width/4,u/4].map(v=>Math.max(-1,Math.min(1,v)))
  }
}
