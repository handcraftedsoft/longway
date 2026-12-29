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
export function skidPower(v){
  return smooth(.69,.972,v.brake)*smooth(.31,1.84,v.speed)*smooth(2.7,5.2,-v.accel)
}
const {sin,cos,sqrt,hypot,abs,max,min}=Math
const corner=()=>({x:0,y:0,z:0,a:0,u:0,d:0,nx:1,nz:0,da:0,du:0,bank:0})
const contact=()=>({left:corner(),right:corner(),t:0,strength:0})
const plume=()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,age:0,seed:0,life:0,size:0,stone:false,grade:0})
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
  p.y=road.h+sealHeight(p.a)+.005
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
  scatter(p,v,r,angle,dt){
    const active=smooth(3.456,3.89,p.a)*smooth(1.4,6,v.speed)
    if(!active)return
    const rate=active*min(v.speed,23)*(this.shadows?2.21:1.31)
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
  update(v,r,auto,t,dt,g,sun){
    const count=this.contacts.length
    const power=skidPower(v)
    const gravel=!r.branch&&v.offset>2.42&&gravelBay(r.d)>.15
    if(power>0||gravel){
      const a=footprint(v,r,auto,1,this.now[0])
      const b=footprint(v,r,auto,3,this.now[1])
      if(gravel)this.scatter(b,v,r,auto.car.rotation.y,dt)
      if(power>0){
        const prev=this.contacts[(this.next+count-1)%count]
        const step=hypot(a.x-prev.left.x,a.z-prev.left.z)
        if(!this.marking||step>(v.speed<2.71?.053:.392))this.record(t,power,this.marking&&step<3.95)
      }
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
        if(abs(q.left.a)<3.45)g.ribbon(last.left,q.left,width,a,b,.141)
        if(abs(q.right.a)<3.45)g.ribbon(last.right,q.right,width,a,b,.723)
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
      const alpha=q.stone?.91*(1-u*u):.299*(1-u)**1.74
      if(this.shadows&&!q.stone&&sun&&u<.77){
        const run=(y-q.y+.128)/max(.286,sun.y)
        const dz=z-q.z-sun.z*run
        g.shadow(x-sun.x*run,q.y-.114-dz*q.grade,z-sun.z*run,size,q.grade,alpha*(.61-.74*u))
      }
      // For dust only, send height above the shoulder instead of
      // aspect ratio. The bottom edge can then dissolve at contact.
      const h=q.stone?size*.766:y-q.y+.128+(z-q.z)*q.grade
      g.facing(x,y,z,size,h,(q.stone?2:1)+.96*q.seed,alpha)
    }
  }
}
