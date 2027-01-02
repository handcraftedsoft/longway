import {Vector3} from 'three/webgpu'
import {tread} from './stance.js'
import {smooth,hash} from './math.js'
import {gravelBay,route} from './route.js'
import {path} from './turnoffs.js'
import {sealHeight,crossfall} from './road-profile.js'

// The only persistent locations are contacts in world coordinates.
// World origin shifts, a rear-facing drone and a bend back towards
// the same highway station must all show the same pair of tracks.
export const skidLife=14
export function spinPower(v){
  return smooth(.48,6.7,v.wheelspin||0)*(1-(v.handbrake||0))
}
export function skidPower(v){
  const slowing=v.longitudinal<0?v.accel:-v.accel
  const brake=smooth(.69,.972,v.brake)*smooth(2.7,5.2,slowing)
  const slide=smooth(.14,.31,Math.abs(v.rearSlip||0))
  return Math.max(spinPower(v),Math.max(brake,v.handbrake||0,slide)*smooth(.31,1.84,v.speed))
}
const {sin,cos,sqrt,hypot,abs,max,min}=Math
const corner=()=>({x:0,y:0,z:0,a:0,u:0,d:0,soil:0,nx:1,nz:0,da:0,du:0,bank:0})
const contact=()=>({left:corner(),right:corner(),t:0,strength:0})
const plume=()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,age:0,seed:0,life:0,size:0,stone:false,smoke:false,grade:0})
const point=new Vector3()
function footprint(v,r,auto,wheel,p){
  const {steering}=auto.wheels[wheel]
  point.copy(steering.position)
  point.y-=(v.chassis?.tread??tread)-.008
  point.applyQuaternion(auto.car.quaternion)
  p.x=point.x+auto.car.position.x
  p.z=point.z+auto.car.position.z-v.origin
  // Project onto the same ruled surface as the road. On a hairpin
  // station can reverse, and even a short turn can cross 90 degrees.
  // Solve in local road distance, including the longer outside lane.
  let road
  if(r.branch){
    const behind=point.x*sin(r.yaw)+point.z*cos(r.yaw)
    road=path(r.branch,r.s).at(r.u-behind/(1+v.offset*r.k))
    p.a=(p.x-road.x)*cos(road.yaw)-(p.z+road.s)*sin(road.yaw)
    p.u=road.u
  }else{
    road=route(-p.z)
    p.a=p.x-road.x
    p.u=-p.z
  }
  const yaw=auto.car.rotation.y
  p.nx=cos(yaw)
  p.nz=-sin(yaw)
  p.da=r.branch?cos(yaw-r.yaw):p.nx-p.nz*Math.tan(r.yaw)
  p.du=r.branch?sin(yaw-r.yaw)/(1+p.a*r.k):-p.nz
  p.bank=Math.tan(r.pitch)*p.du/(r.branch?1:cos(r.yaw))-crossfall*Math.sign(p.a)*p.da
  // Off the seal, use the fitted wheel rather than extrapolating road
  // height across a gravel turnout, an embankment or the valley floor.
  p.soil=v.assistance?smooth(3.456,3.89,abs(p.a)):v.tyres?.[wheel]?.soil??smooth(3.456,3.89,abs(p.a))
  p.y=p.soil>0?auto.car.position.y+point.y:road.h+sealHeight(p.a)+.005
  return p
}
function stamp(p,now,last,join){
  Object.assign(p,now)
  p.d=join?last.d+hypot(p.x-last.x,p.z-last.z):0
  // A continuous UV chart spanning a possible 2880 m seal wrap.
  p.u-=2880*Math.round((p.u-(join?last.u:0))/2880)
}
export class Tracks {
  constructor({marks,particles}){
    this.contacts=Array.from({length:marks},contact)
    // The highest tiers also project a low, translucent shadow per
    // plume. Pay for it from the same fixed pool as the grit.
    this.shadows=particles>=80
    this.puffs=Array.from({length:Math.floor(particles/(this.shadows?4:3))*3},plume)
    this.now=[corner(),corner()]
    this.reset()
  }
  reset(){
    this.n=this.next=this.current=this.fraction=0
    this.smoke=[0,0]
    this.marking=false
    this.seed=9279
    for(const q of this.puffs)q.life=0
  }
  record(t,strength,join){
    const records=this.contacts
    const prev=records[(this.next+records.length-1)%records.length]
    const q=records[this.next++]
    if(this.next===records.length)this.next=0
    this.n=min(records.length,this.n+1)
    q.t=t
    q.strength=strength
    q.join=join
    // Keep one tangent, pressure and distance at each shared edge.
    // The two rear tyres follow different radii through a bend.
    stamp(q.left,this.now[0],prev.left,join)
    stamp(q.right,this.now[1],prev.right,join)
    this.marking=true
  }
  // A little cool aerosol rising from the two rear contacts. It shares
  // the grit pool. No extra shadow cards, geometry or passes.
  vapour(p,angle,k,dt,load){
    const rate=load*(this.shadows?16:10)
    this.smoke[k]+=rate*dt
    const x=sin(angle),z=cos(angle)
    while(this.smoke[k]>=1){
      const q=this.puffs[this.current++]
      if(this.current===this.puffs.length)this.current=0
      const seed=hash(this.seed++),kick=hash(this.seed++)
      const across=(k?1:-1)*(.23+kick*.74)
      const along=.32+.86*seed
      this.smoke[k]--
      q.seed=seed
      q.stone=false
      q.smoke=true
      q.x=p.x+x*.19+z*(kick-.51)*.14
      q.z=p.z+z*.19-x*(kick-.51)*.14
      q.y=p.y+.135
      q.grade=0
      q.vx=across*z+along*x+.15
      q.vz=along*z-across*x
      q.vy=.35+.57*kick
      q.life=.67+.61*seed
      q.size=(.32+.29*seed)*sqrt(load)
      q.age=this.smoke[k]/rate-dt
    }
  }
  scatter(p,v,r,angle,dt,spin=0){
    const active=p.soil*max(.63*smooth(1.4,6,v.speed),spin)
    if(!active)return
    const rate=active*min(v.speed+spin*13,23)*(this.shadows?2.21:1.31)
    const x=sin(angle),z=cos(angle),grade=Math.tan(r.pitch)
    this.fraction+=rate*dt
    while(this.fraction>=1){
      this.fraction--
      // Distribute ejection points along the wheel path within this
      // frame. Clustering them at the wheel produces a dotted line.
      const elapsed=this.fraction/rate
      const drag=min(2.2,elapsed*v.speed)
      for(let i=0;i<3;i++){
        const q=this.puffs[this.current++]
        if(this.current===this.puffs.length)this.current=0
        const seed=hash(this.seed++),kick=hash(this.seed++)
        const stone=i>0
        const along=(stone?3.1:.537)*(.61+2.29*seed)
        const across=(stone?2.26:.96)*(kick-.26)
        q.seed=seed
        q.stone=stone
        q.smoke=false
        q.x=p.x+x*drag+z*(kick-.52)*.213
        q.z=p.z+z*drag-x*(kick-.52)*.213
        q.y=p.y-drag*grade+(stone?.023:.128)
        q.grade=grade
        q.vx=across*z+along*x
        q.vz=along*z-across*x
        q.vy=stone?.62+1.896*kick:.245+.486*seed
        q.life=stone?q.vy/4.9:.87+.821*kick
        q.size=(stone?.016:.538)*(.69+.624*seed)*sqrt(active)
        q.age=elapsed-dt
      }
    }
  }
  update(v,r,auto,t,dt,g,sun,skipPuffs=false){
    const count=this.contacts.length
    const power=v.ground?0:skidPower(v),spin=spinPower(v)
    const gravel=v.loose>.12||!r.branch&&v.offset>2.42&&gravelBay(r.d)>.15
    if(power>0||gravel){
      const a=footprint(v,r,auto,1,this.now[0])
      const b=footprint(v,r,auto,3,this.now[1])
      const yaw=auto.car.rotation.y
      if(!skipPuffs){
        for(let i=0;i<2;i++){
          const p=this.now[i]
          if(gravel&&p.soil)this.scatter(p,v,r,yaw,dt,spin)
          if(spin&&!v.ground&&abs(p.a)<3.45)this.vapour(p,yaw,i,dt,spin)
        }
      }
      if(power>0&&(abs(a.a)<3.45||abs(b.a)<3.45)){
        const prev=this.contacts[(this.next+count-1)%count]
        const step=hypot(a.x-prev.left.x,a.z-prev.left.z)
        if(!this.marking||step>(spin||v.speed<2.71?.053:.392))this.record(t,power,this.marking&&step<3.95)
      }else this.marking=false
    }
    if(!power)this.marking=false
    let i=(this.next-this.n+count)%count
    while(this.n&&t-this.contacts[i].t>=skidLife){
      i=(i+1)%count
      this.n--
    }
    let last=this.contacts[i],a=last.strength*smooth(skidLife,3,t-last.t)
    for(let n=1;n<this.n;n++){
      i=(i+1)%count
      const q=this.contacts[i]
      const b=q.strength*smooth(skidLife,3,t-q.t)
      if(q.join){
        const width=v.chassis?.098:.087
        if(abs(q.left.a)<3.45&&abs(last.left.a)<3.45)g.ribbon(last.left,q.left,width,a,b,.141)
        if(abs(q.right.a)<3.45&&abs(last.right.a)<3.45)g.ribbon(last.right,q.right,width,a,b,.723)
      }
      last=q
      a=b
    }
    for(const q of this.puffs){
      if(!q.life)continue
      q.age+=dt
      const a=q.age
      if(a>q.life){q.life=0;continue}
      const u=a/q.life
      const drag=q.stone?a:a/(1+a*1.41)
      const size=q.stone?q.size:q.size*(.414+u*2.64)
      const x=q.x+q.vx*drag,z=q.z+q.vz*drag,y=q.y+q.vy*a-(q.stone?4.9*a*a:0)
      const alpha=q.stone?.91*(1-u*u):q.smoke?.128*(1-u)**1.63:.299*(1-u)**1.74
      if(this.shadows&&!q.stone&&!q.smoke&&sun&&u<.77){
        const run=(y-q.y+.128)/max(.286,sun.y)
        const dz=z-q.z-sun.z*run
        g.shadow(x-sun.x*run,q.y-.114-dz*q.grade,z-sun.z*run,size,q.grade,alpha*(.61-.74*u))
      }
      // For dust and smoke, send height above the shoulder instead of
      // aspect ratio. The bottom edge can then dissolve at contact.
      const h=q.stone?size*.766:y-q.y+.128+(z-q.z)*q.grade
      g.facing(x,y,z,size,h,(q.stone?2:q.smoke?6:1)+.96*q.seed,alpha)
    }
  }
}
