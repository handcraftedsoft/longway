// Crushed firn on the path to each door. Let the edges and a few
// patches in the centre dip back through the actual terrain triangles.
import {footing} from '../footing.js'
import {route,TILE} from '../route.js'
import {band,noise,smooth,mix} from '../math.js'
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

const {sin,cos,abs,ceil,PI}=Math
export function forecourt(m,tile,rnd,line){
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

  // A delivery vehicle turned through the apron before the most
  // recent dusting. Both ruts are normal offsets from one curved path.
  // Coordinates here start at the centre of the lay-by, facing uphill.
  m.origin(line.at(1348))
  const loop=t=>[7.98+7.52*sin(PI*t)+1.316*sin(PI*2*t),17.17-23.39*t]
  const n=164,profile=[-.264,-.187,-.108,-.075,.075,.121,.202,.293]
  for(const side of [-1,1]){
    m.grid(n,7,P.firn,(i,j)=>{
      const t=i/n,[x,z]=loop(t)
      const dx=PI*(7.52*cos(PI*t)+2.632*cos(PI*2*t))
      const dz=-23.39,r=Math.hypot(dx,dz)
      const scatter=noise(i*.131,j*.46)
      const worn=noise(t*13.65,1.781*side+j*.072)
      const a=profile[j]
      const k=side*.828+a+.036*(scatter-.54)
      const margin=smooth(.086,.181,abs(a))
      const lift=.009+.018*scatter+.031*margin-.115*smooth(.182,.263,abs(a))
      const buried=smooth(.548,.214,worn)*.058+.13*(1-band(0,.048,.963,1,t))
      const tone=mix(.887,1.093,margin)-.157*(1-smooth(8.12,13.68,x))
      const col=dim(0xfbf7ef,tone*(.753+.288*scatter+.294*noise(i*.76,j*.48)))
      return [snow(x-dz*k/r,z+dx*k/r,lift-buried),t*23.65,a*1.294,col]
    })
  }

  // The snowplough empties its blade at the ends of the cut. Break
  // the leading edge with grey slush, broken crust and thrown gravel.
  for(const [x,z,width,depth,height] of [[11.4,22.61,7.11,4.831,1.17],
    [14.84,24.13,7.72,5.213,.886],[9.47,-53.34,4.115,8.911,.869],
    [-6.176,14.72,3.745,8.953,.531],[-6.174,-44.1,4.353,5.466,.872]]){
    m.grid(23,14,P.firn,(i,j)=>{
      const a=(j-7)/7,b=1-i/11.5
      const u=x+width*(a*.5+.046*(rnd()-.5))+.433*b
      const v=z+depth*(b*.5+.042*(rnd()-.5))
      const coarse=noise(u*.438,v*.769)
      const chip=noise(u*1.784,v*1.579)
      const lip=Math.max(0,1.-a*a-b*b)
      const edge=lip**.633
      const h=height*edge*(.437+.736*coarse+.319*chip)+.16*(rnd()-.5)-.187*(1-lip)
      const tint=dim(0xf2f7ff,.687+.26*edge+.167*chip+.196*(coarse-.52))
      return [snow(u,v,h),u*.842,v*.921,tint]
    })
  }
  for(let i=0;i<346;i++){
    const x=8.011+3.48*rnd()**2,z=20-rnd()*68
    const r=.019+.091*rnd()**3.74
    const chip=(u,v)=>snow(x+u*r,z+v*r,.009+.027*rnd())
    m.poly(chip(-1.2,.13),chip(.778,.5),chip(.19,-1.),null,
      dim(0x8d8a7f,.527+.719*rnd()),P.schist,.053,.079)
  }
}
