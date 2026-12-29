// Crushed firn on the path to each door. Let the edges and a few
// patches in the centre dip back through the actual terrain triangles.
import {footing} from '../footing.js'
import {route,TILE} from '../route.js'
import {band,noise,smooth,mix} from '../math.js'
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

const {sin,cos,abs,ceil,PI}=Math
export function forecourt(m,tile,rnd){
  const contact=footing(tile.ground,tile.id)
  const start=TILE*tile.id
  function snow(x,z,h){
    const p=m.coords(x,0,z),s=start-p[2]
    p[1]=contact(s,p[0]-route(s).x).y+h
    return p
  }
  // The run from the car park curves round the rack of skis.
  const radius=3.46,arc=PI*radius*.5
  function path(d,u){
    if(d<3.66)return [u,13.36+d]
    const t=d-3.66
    if(t>=arc)return [-radius-t+arc,17.02+radius+u]
    const a=t/radius
    return [(radius+u)*cos(a)-radius,17.02+(radius+u)*sin(a)]
  }
  const side=(d,u)=>[-11.372-d,u]
  function trail(curve,length){
    const n=ceil(length/.155)
    m.grid(n,18,P.firn,(i,j)=>{
      const d=length*i/n
      const u=(j-9)*.167
      const [x,z]=curve(d,u+.114*noise(2.743*d,u*.719))
      const slush=noise(x*3.7,z*4.8)
      const grit=noise(x*17.12,z*12.438)
      const rim=smooth(.66,1.58,abs(u)+.24*slush)
      const fade=band(0,.45,length-.46,length,d)
      const y=.009+.026*grit+.032*rim*slush-.076*rim**2-.043*(1-fade)
      const packed=dim(0xccc6b8,.751+.294*grit+.249*slush)
      const ink=rim>.3?dim(0xe1e6e6,.85+.21*slush):packed
      return [snow(x,z,y),x*1.28,z*.941,ink]
    })
    for(let j=0;j<6;j++){
      const reverse=j%2===1?-1:1
      for(let d=.41+rnd()*.32,k=1;d<length-.44;d+=.48+.32*rnd(),k=-k){
        if(rnd()<.294)continue
        const u=.321*(j-2.5)+k*.113+.196*sin(d*.88+3.56*j)+.304*(rnd()-.5)
        const skew=(rnd()-.5)*.606+k*.134
        const footprint=(a,b)=>{
          const [x,z]=curve(d+reverse*b,u+a+b*skew)
          return snow(x,z,.014+.0032*j+.009*rnd())
        }
        // A split heel with gaps at the instep. Faint and broken
        // where fresh snow has covered a previously compacted step.
        for(const [b,len] of [[-.148,.084],[-.037,.179]]){
          const r=.046+.018*rnd()
          const pigment=dim(0xb5b2ac,.839+.312*rnd())
          for(let k=0;k<2;k++){
            const q=b+len*.53*k
            const end=q+.44*len
            m.poly(footprint(-.9*r,q),footprint(.81*r,q),footprint(.74*r,end),footprint(-.62*r,end),pigment,P.firn,.095,.147)
          }
        }
      }
    }
  }
  m.layer='detail'
  trail(path,16.86)
  trail(side,2.364)
  // Churn marks and small pebbles where skiers take their bindings off.
  for(let j=0;j<114;j++){
    const x=mix(-7.81,-1.89,rnd()),z=17.371+rnd()*1.684
    const w=.021+rnd()*.095
    const point=(a,b)=>snow(x+w*a,z+w*b,.002+.019*rnd())
    m.poly(point(-1,0),point(.39,.74),point(.46,-1),null,
      dim(0x9f9788,.643+.632*rnd()),P.schist,.047,.062)
  }
}
