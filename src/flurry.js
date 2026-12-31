import {Vector3} from 'three/webgpu'
import {hash,clamp,mod,mix,smooth} from './math.js'
import {route} from './route.js'
import {path,layby} from './turnoffs.js'
import {sealHeight} from './road-profile.js'

const {floor,max,min,abs,sin,cos,tan,sqrt}=Math
const p=new Vector3(),side=new Vector3(),back=new Vector3()
// Bonnet sections, millimetres above the datum at 100 mm intervals,
// -850 through -1750. Keep the centre ridge of the long bonnet and
// avoid the edge of the short car's fresh air intake.
const short=[869,858,846,832,814,790,760,723,676,622]
const tall=[840,837,834,828,821,814,806,785,751,719]
const low=[808,792,781,774,766,759,751,736,717,700]

export function bonnet(spy,x,z){
  const u=clamp((-z-.85)*10,0,8.9999),i=floor(u)
  const panel=spy?(abs(x)<.16?tall:low):short
  const gradient=(panel[i]-panel[i+1])*.01
  const y=mix(panel[i],panel[i+1],u-i)*.001
  return {h:y-(spy?.016:.082)*x*x,gradient}
}

function hood(auto,v,t,amount,g){
  const spy=!!v.chassis
  const car=auto.car,body=auto.body
  const n=g.limits.hood
  for(let i=0;i<n;i++){
    const turn=(t+hash(i*37)*2.28)/2.28
    const age=mod(turn,1)*2.28-.124
    if(age>.934)continue
    const id=1229+i*557+floor(turn)
    const seed=hash(id)
    const x=(seed<.5?-1:1)*(spy&&i%3?.249+hash(id+1)*.172:hash(id+1)*(spy?.122:.198))
    const z=-.887-hash(id+2)*.717
    const {h,gradient}=bonnet(spy,x,z)
    const size=.0077+.013*hash(id+3)
    // Trajectory in the moving car's frame. Once in contact, the
    // fleck stays pinned to the sprung body and contracts to a bead.
    const flight=max(0,-age)
    p.set(x+.081*flight,h+.0042+1.53*flight,z-v.speed*flight)
      .applyQuaternion(body.quaternion).add(body.position)
      .applyQuaternion(car.quaternion).add(car.position)
    const alpha=amount*smooth(-.124,-.056,age)*smooth(.934,.376,age)
    if(age<0){
      g.facing(p.x,p.y,p.z-v.origin,size,size*1.18,3+seed*.97,alpha)
    }else{
      const r=size*mix(1.1,.56,smooth(.04,.72,age))
      side.set(r,-.128*x*r,0).applyQuaternion(body.quaternion).applyQuaternion(car.quaternion)
      back.set(0,gradient*r,r).applyQuaternion(body.quaternion).applyQuaternion(car.quaternion)
      g.flat(p.x,p.y,p.z-v.origin,side,back,4+smooth(.018,.57,age)*.991,alpha)
    }
  }
}

// A moving window on a stationary, hashed volume. Modulo is vertical
// only. Changing tiles or folding back through a hairpin never moves a
// flake sideways. The chart wraps well above and below the field of view.
export function flurryField(v,r,auto,t,amount,g){
  if(amount<.001)return
  const {flakes,span}=g.limits
  const car=auto.car.position
  const cx=car.x,cs=v.origin-car.z
  const ax=floor(cx/span),as=floor(cs/span),rad=span*1.95
  const line=v.branch&&path(v.branch,v.s)
  const c=cos(r.yaw),s=sin(r.yaw),incline=tan(r.pitch)
  const width=line&&v.branch==='pass'?layby(r.u):0
  const cp=cos(auto.car.rotation.y),sn=sin(auto.car.rotation.y)
  const top=6.24
  for(let i=ax-2;i<=ax+2;i++)for(let j=as-2;j<=as+2;j++){
    const patch=(i*8179+j*10789)|0
    for(let k=0;k<flakes;k++){
      const id=patch+k*457
      const seed=hash(id+2)
      if(seed>amount)continue
      const a=hash(id+5)
      const f=.647+1.089*hash(id+4)
      const phase=t*(.686+a*.827)+a*55
      const x=(i+hash(id))*span+.728*sin(phase*.541)+.227*cos(phase*1.358)
      const station=(j+hash(id+1))*span+.368*sin(phase)
      const dx=x-cx,dz=cs-station,d2=dx*dx+dz*dz
      if(d2>rad*rad)continue
      const y=mod(hash(id+3)*top-t*f-(r.h-1.46),top)+r.h-1.46
      const X=x-r.x,S=station-r.s
      let along=line?S*c-X*s:S/c
      let off=line?X*c+S*s:X+S*tan(r.yaw)
      let height=r.h+along*incline
      if(y<height-1.66)continue
      const d=sqrt(d2)
      const alpha=smooth(rad,rad*.63,d)*smooth(0,.16,amount-seed)*smooth(4.63,3.37,y-r.h)
      if(alpha<=.003)continue
      // Never pass through the cabin. The windscreen shader handles
      // the brief white crystal and its water film at the contact.
      if(y<car.y+1.445&&abs(dx*cp-dz*sn)<1.02&&abs(dx*sn+dz*cp)<2.58)continue
      if(abs(y-height)<1.9&&abs(off)<7+width){
        if(line){
          const q=line.at(clamp(r.u+along,0,line.length))
          off=(x-q.x)*cos(q.yaw)+(station-q.s)*sin(q.yaw)
          height=q.h
        }else{
          const q=route(station)
          off=x-q.x
          height=q.h
        }
      }
      const onSeal=off>=-3.45&&off<=3.45+width
      const distance=y-height-(onSeal?sealHeight(off):0)
      const size=(.007+.017*a*a)*(.83+.165*sin(phase*3.145))
      if(distance<=.006){
        if(!onSeal)continue
        const age=-distance/f
        if(age>.73)continue
        const radius=(size+.021)*smooth(.91,.31,age)
        side.set(radius,-.012*radius,0)
        back.set(0,-incline*radius,radius)
        g.flat(x,height+sealHeight(off)+.0065,-station,side,back,4+.993*smooth(.026,.482,age),alpha)
      }else{
        const tilt=.98+.56*(.5+.5*cos(phase*2.67))
        g.facing(x,y,-station,size,size*tilt,3+a*.981,alpha*.679*smooth(.056,.461,d))
      }
    }
  }
  hood(auto,v,t,amount,g)
}
