import {Vector3} from 'three/webgpu'
import {tread} from './stance.js'
import {smooth,clamp,hash} from './math.js'
import {gravelBay} from './route.js'

// The only persistent locations are contacts in world coordinates.
// World origin shifts, a rear-facing drone and a bend back towards
// the same highway station must all show the same pair of tracks.
export const skidLife=14
export function skidPower(v){
  return smooth(.69,.972,v.brake)*smooth(2.15,6.8,v.speed)*smooth(2.7,5.2,-v.accel)
}
const {sin,cos,sqrt,hypot,abs,max,min}=Math
const corner=()=>({x:0,y:0,z:0,a:0})
const contact=()=>({left:corner(),right:corner(),t:0,strength:0})
const plume=()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,age:0,seed:0,life:0,size:0,stone:false})
const point=new Vector3()
function footprint(v,r,auto,wheel,p){
  const {steering}=auto.wheels[wheel]
  point.copy(steering.position)
  point.y-=(v.chassis?.tread??tread)-.008
  point.applyQuaternion(auto.car.quaternion)
  p.a=v.offset+point.x-point.z*Math.tan(r.yaw)
  p.x=point.x+auto.car.position.x
  p.y=point.y+auto.car.position.y+.0065
  p.z=point.z+auto.car.position.z-v.origin
  return p
}
export class Tracks {
  constructor({marks,particles}){
    this.contacts=Array.from({length:marks},contact)
    this.puffs=Array.from({length:particles},plume)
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
    const q=records[this.next++]
    if(this.next===records.length)this.next=0
    this.n=min(records.length,this.n+1)
    q.t=t
    q.strength=strength
    q.join=join
    Object.assign(q.left,this.now[0])
    Object.assign(q.right,this.now[1])
    this.marking=true
  }
  scatter(p,v,angle,dt){
    const active=smooth(3.456,3.89,p.a)*smooth(1.4,6,v.speed)
    if(!active)return
    this.fraction+=active*min(v.speed,23)*dt*1.28
    while(this.fraction>=1){
      this.fraction--
      // Two expanding clouds for every few angular grit flecks. Launch
      // opposite the contact velocity, then let the fine matter linger.
      const count=this.puffs.length>48?4:3
      for(let i=0;i<count;i++){
        const q=this.puffs[this.current++]
        if(this.current===this.puffs.length)this.current=0
        const seed=hash(this.seed++),kick=hash(this.seed++)
        const stone=i>0
        const along=(stone?3.1:.537)*(.61+2.29*seed)
        const across=(stone?2.26:.89)*(kick-.13)
        q.seed=seed
        q.stone=stone
        q.x=p.x+cos(angle)*(kick-.52)*.234
        q.z=p.z-sin(angle)*(kick-.52)*.234
        q.y=p.y+(stone?.011:.084)
        q.vx=across*cos(angle)+along*sin(angle)
        q.vz=along*cos(angle)-across*sin(angle)
        q.vy=stone?.62+1.896*kick:.227+.414*seed
        q.life=stone?q.vy/4.9:.71+.785*kick
        q.size=(stone?.011:.405)*(.6+.753*seed)*sqrt(active)
        q.age=0
      }
    }
  }
  update(v,r,auto,t,dt,g){
    const count=this.contacts.length
    const power=skidPower(v)
    const gravel=!r.branch&&v.offset>2.42&&gravelBay(r.d)>.15
    if(power>0||gravel){
      const a=footprint(v,r,auto,1,this.now[0])
      const b=footprint(v,r,auto,3,this.now[1])
      if(gravel)this.scatter(b,v,auto.car.rotation.y,dt)
      if(power>0){
        const prev=this.contacts[(this.next+count-1)%count]
        const step=hypot(a.x-prev.left.x,a.z-prev.left.z)
        if(!this.marking||step>.393)this.record(t,power,this.marking&&step<3.95)
      }
    }
    if(!power)this.marking=false
    let i=(this.next-this.n+count)%count
    while(this.n&&t-this.contacts[i].t>=skidLife){
      i=(i+1)%count
      this.n--
    }
    let last=this.contacts[i]
    for(let n=1;n<this.n;n++){
      i=(i+1)%count
      const q=this.contacts[i]
      if(q.join){
        const dark=.808*min(q.strength,last.strength)*smooth(skidLife,3,t-q.t)
        const width=v.chassis?.098:.087
        if(abs(q.left.a)<3.45)g.ribbon(last.left,q.left,width,dark)
        if(abs(q.right.a)<3.45)g.ribbon(last.right,q.right,width,dark)
      }
      last=q
    }
    for(const q of this.puffs){
      if(!q.life)continue
      q.age+=dt
      const a=q.age
      if(a>q.life){q.life=0;continue}
      const u=a/q.life
      const drag=q.stone?a:a/(1+a*1.41)
      const size=q.stone?q.size:q.size*(.28+u*1.91)
      const y=q.y+q.vy*a-(q.stone?4.9*a*a:0)
      const alpha=q.stone?.754*(1-u*u):.404*(1-u)**1.49
      g.facing(q.x+q.vx*drag,y,q.z+q.vz*drag,size,size*(q.stone?.766:.824),
        (q.stone?2:1)+.96*q.seed,alpha)
    }
  }
}
