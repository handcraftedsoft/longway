import {Vector3} from 'three/webgpu'
import {Sculpt} from './sculpt.js'
import {tint} from '../encounters/shape.js'
import {TAU,rng,smooth,mix} from '../route.js'

const {PI,sin,cos,abs,max,sqrt}=Math

// Transport a fluted, slightly flat lock around a curl. The highlight
// splits into finer strands inside the material, following the same UV.
export function lock(shape,hue,n,path,sides=8){
  const points=Array.from({length:n+1},(_,j)=>path(j/n))
  const dir=new Vector3(),u=new Vector3(),v=new Vector3()
  const frames=points.map((p,i)=>{
    const a=points[max(i-1,0)],b=points[Math.min(i+1,n)]
    dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
    if(!i)u.set(abs(dir.y)>.9?1:0,abs(dir.y)>.9?0:1,0)
    v.crossVectors(dir,u).normalize()
    u.crossVectors(v,dir).normalize()
    return [p,u.clone(),v.clone()]
  })
  shape.patch(sides,n,true,(a,t)=>{
    const [[x,y,z,r],u,v]=frames[Math.round(t*n)]
    const angle=TAU*a+.93*t
    const d=cos(angle)*r,h=sin(angle)*r*.71
    const shine=.89+.096*cos(TAU*a*3)+.14*t-.35*smooth(.34,0,t)
    return [x+d*u.x+h*v.x,y+d*u.y+h*v.y,z+d*u.z+h*v.z,hue,shine,[a,t]]
  })
}

function clip(s){
  const leaf=0xd62a67,fold=0xb21e56
  // Two pinched loops of raspberry grosgrain and a little ivory daisy.
  for(const sign of [-1,1]){
    s.loft('x',[[0,0,0,.003,.004],[.006*sign,.002,.001,.006,.006],
      [.015*sign,.004,.004,.012,.007],[.023*sign,.005,.003,.011,.004],
      [.025*sign,.005,.002,.006,.001]],leaf,14,3,(p,u,t)=>{
      p[4]=.75+.23*sin(9*TAU*u+.61*t)+.23*t
      p[1]+=.0013*cos(4*TAU*u)
    })
    s.tube([[.003*sign,0,-.004,.00041],[.014*sign,.004,-.004,.00062],
      [.021*sign,.005,0,.00014]],fold,5)
  }
  for(let i=0;i<7;i++){
    const a=TAU*i/7
    s.oval([.005*sin(a),.005*cos(a),-.0075],[.0024,.004,.002],0xfff3cf,[0,0,-a],8,5)
  }
  s.oval([0,0,-.009],[.004,.004,.0033],0xf4b535)
}

export function ringlets(){
  const s=new Sculpt(),random=rng(1709)
  // Higher part at the brow. The back falls almost to the collar.
  const edge=a=>1.25+1.48*smooth(.75,-.36,cos(a))
  s.patch(60,24,true,(u,t)=>{
    const a=u*TAU,w=.0001+edge(a)*t,c=sin(w)
    const k=1+.022*cos(18*a+5*w)+.019*sin(26*a-7*w)
    const volume=c+.44*smooth(1.74,2.65,w)
    return [.09*sin(a)*volume*k,.023+.098*cos(w),.01-.107*cos(a)*volume*k,
      tint(0x8b4b20,0xe7b05c,.39+.37*cos(w)),.74+.13*cos(27*a+sin(w*5)),[u*11,t]]
  })
  // Each lock grows out of the cap, turns outwards over the ear and
  // loops back under. Alternate handedness and stagger the three layers.
  for(let layer=0;layer<3;layer++){
    const count=[21,28,27][layer]
    for(let j=0;j<count;j++){
      const a=(j+.43*layer+random()*.53)*TAU/count
      const forward=cos(a)
      const brow=smooth(.43,.84,forward)
      if(layer===2&&brow>.7)continue
      const start=[.01,.46,1.07][layer]+.21*random()
      const fall=edge(a)+.18*random()-.17+.21*brow
      const limit=mix([1.68,2.68,3.01][layer],fall,brow)+.5*(random()-.5)
      const phase=random()*TAU,turn=(1.03+random()*.79)*(random()>.48?1:-1)
      const r=.008+random()*.007
      const hue=tint(0xb4712d,0xffdf90,.16+.79*random())
      const wave=t=>{
        const arc=mix(start,limit,t),w=phase+turn*t*TAU
        const sag=smooth(1.56,2.98,arc)
        const curl=.006+.009*smooth(.09,.8,t)
        const theta=a+.184*sin(.61*arc+1.5)+.162*sin(arc*2.1+a*3)+.28*brow*t
        const q=sin(Math.min(1.74,arc))
        const radius=q+.041*sag-.12*smooth(.27,0,t)
        const x=(.088*radius+curl*cos(w))*sin(theta)+curl*sin(w)*cos(theta)
        const y=.02+.098*cos(arc)-(.008+.014*sin(a*7+j))*sag+.0055*sin(w)
        const z=.009-(.103*radius+curl*cos(w))*cos(theta)+curl*sin(w)*sin(theta)+sag*.006
        return [x,y,z,r*(.01+.99*smooth(0,.24,t))*(1-.99*smooth(.55,1,t))]
      }
      lock(s,hue,29,wave,8)
      lock(s,tint(hue,0xffe599,.42),23,t=>{
        const [x,y,z,width]=wave(t)
        const d=width*.86+.005*sin(8*t+a)
        return [x+d*sin(a),y+.004,z-d*cos(a),width*.21]
      },5)
      const lift=.013+.003*random(),angle=random()*TAU
      lock(s,0xffda88,22,t=>{
        const [x,y,z]=wave(t)
        const f=lift*sin(PI*t),c=.005*cos(13*t+angle)
        return [x+f*sin(a)+c,y+.003+.004*sin(angle+13*t),z-f*cos(a),.0001+.00056*sin(t*PI)]
      },4)
    }
  }
  // Loose spiral ends just in front of each ear, then a swept fringe.
  for(const sign of [-1,1])for(let j=0;j<3;j++){
    const a=1.08+j*.24
    lock(s,j===1?0xfbd483:0xe5a74e,42,t=>{
      const w=16*t+3*j
      return [sign*(.088*sin(a)+.011*sin(w)),.073-(.133+j*.011)*t+.003*sin(w),
        -.107*cos(a)+.014*cos(w),(.007+.001*j)*(.01+.99*smooth(0,.22,t))*(1-.99*t**3)]
    })
  }
  for(let j=0;j<7;j++)lock(s,tint(0xdc9646,0xffdf8c,random()),24,t=>{
    const x=-.039+.102*t-.004*j
    const y=.085-.052*sin(1.76*t)-.004*j*cos(t*5)+.012*sin(6*t)
    const z=.009-.11*sqrt(max(.08,1-(x/.102)**2-((y-.018)/.115)**2))-.005*sin(9*t+j)
    return [x,y,z,(.009+.002*cos(j))*(1-.996*t**3)*(.02+.98*smooth(0,.17,t))]
  })
  const bow=new Sculpt()
  clip(bow)
  return {curls:s.pack(),bow:bow.pack()}
}
