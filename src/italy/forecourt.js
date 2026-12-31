import {skier} from './skiers.js'
// Crushed firn on the path to each door. Let the edges and a few
// patches in the centre dip back through the actual terrain triangles.
import {parkedCar} from './berlina.js'
import {winterLot,ploughedEdge} from './winter-lot.js'
import {footing} from '../footing.js'
import {route,TILE} from '../route.js'
import {band,noise,smooth,mix} from '../math.js'
import {besideLane,dim} from './kit.js'
import {pattern as P} from './patterns.js'

const {sin,cos,abs,ceil,PI}=Math
export function forecourt(m,tile,rnd,line){
  const contact=footing(tile.ground,tile.id)
  const start=TILE*tile.id
  const lot=winterLot(m,line,contact)
  function snow(x,z,h){
    const p=m.coords(x,0,z)
    p[1]=lot.height(p[0],p[2])+h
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
  const n=82,profile=[-.264,-.187,-.108,-.075,.075,.121,.202,.293]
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

  // The snowplough empties its blade at the ends of the cut. Sculpt low,
  // broken, angular salt-gritted snow berms tucked clear of the front porch
  // (eliminating giant smooth white marshmallow domes in summit-refuge).
  for(const [x,z,width,depth,height] of [[14.4,24.4,5.4,3.8,.62],
    [17.6,25.6,5.8,4.1,.54],[9.8,-53.4,4.0,8.2,.68],
    [-6.2,14.7,3.5,8.4,.44],[-6.2,-44.1,4.1,5.2,.68]]){
    m.grid(14,10,P.firn,(i,j)=>{
      const a=(j-5)/5,b=1-i/7
      const u=x+width*(a*.5+.05*(rnd()-.5))+.38*b
      const v=z+depth*(b*.5+.048*(rnd()-.5))
      const coarse=noise(u*.58,v*.84)
      const chip=noise(u*2.15,v*1.92)
      const ridge=1-Math.abs(a*.88+0.15*(coarse-.5))
      const lip=Math.max(0,1.-a*a-b*b)
      const edge=lip**.48*Math.max(0,ridge)
      const h=height*edge*(.42+.68*coarse+.36*chip)+.14*(rnd()-.5)-.19*(1-lip)
      const baseCol=edge<.38?0x9d988f:0xedeeef
      const tint=dim(baseCol,.64+.32*edge+.18*chip+.16*(coarse-.52))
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

  // Lived-in alpine refuge forecourt (strictly desktop !m.compact on m.layer='detail'):
  // smooth-shaded curved vintage winter cars, varied posed hikers/skiers,
  // prominent chunky ploughed snow mounds, ski rack, snow fence & piste poles.
  const placeAt=(u,off,yawOff=0)=>{
    const at=besideLane(line.at(u),off,0,yawOff)
    at.h=contact(at.s,at.x-route(at.s).x).y
    m.origin(at)
  }
  // Elongated, irregular, craggy ploughed snowbanks tucked along the car-park
  // perimeter, chalet corner, and left overlook fence (LOW multi-ridged drifts
  // with scattered chunky icy clods — ZERO tall smooth round igloo domes!).
  function snowBank(length,width,height,seed){
    m.grid(14,8,P.firn,(i,j)=>{
      const a=j/4-1,b=i/7-1
      const u=a*width*.5,v=b*length*.5
      const n1=noise(u*.85+seed,v*.52-seed)
      const n2=noise(u*2.4-seed,v*2.1+seed)
      const n3=noise(u*4.2+seed*2,v*3.8-seed)
      const endFade=Math.max(0,1-b*b)**.55
      const crossFade=Math.max(0,1-a*a)**.68
      // Asymmetric sharp plough-blade spine with chopped hollows & shelf ridges
      const spine=Math.max(0,1-Math.abs(a+.28*(n1-.5))*1.18)**.85
      const y=height*endFade*crossFade*(.28+.85*spine)*(.58+.52*n1+.28*n2+.16*(n3-.5))-.14*(1-crossFade*endFade)
      const gritty=a<-.55||crossFade<.25
      const col=dim(gritty?0xbdbab2:0xf1f4f6,.76+.24*crossFade+.14*(n2-.5))
      return [snow(u,v,y),u*.85,v*.85,col]
    })
  }
  for(const [u,off,yawOff,len,w,h,seed] of [
    [1342,24.2,.08,15.5,3.0,.90,17],
    [1357,12.8,-.22,6.2,3.0,.72,43],
    [1339,-9.7,.06,9.5,2.8,.62,61]
  ]){
    placeAt(u,off,yawOff)
    snowBank(len,w,h,seed)
  }
  // Irregular rotary-ploughed foreground snow berm framing the right approach
  // and tucking in front of the parked cars' lower tyres & bumpers (u=1314..1329.6,
  // 0.45-0.60 m on the inner car-park lip rising to 1.05-1.45 m on the right edge)
  // while keeping all 7 car hulls & roofs cleanly visible (exact 18x10 grid = 0 B!).
  if(!m.compact){
    const bankRows=18,bankCols=10
    m.origin(line.at(1324))
    m.grid(bankRows,bankCols,P.firn,(i,j)=>{
      const t=i/bankRows // 0 at u=1314 -> 1 at u=1329.6
      const sOff=j/bankCols // 0 at road-side toe -> 1 at outer slope
      const u=mix(1314.0,1329.6,t)
      const toeOff=mix(8.8,10.8,t)+.35*sin(t*PI*2.5)
      const width=mix(10.8,9.2,t)
      const off=toeOff+sOff*width
      const p=besideLane(line.at(u),off)
      const gY=contact(p.s,p.x-route(p.s).x).y
      const endFade=band(0,.14,.84,1,t)
      // Inner car-tucking berm (0.48-0.60 m at sOff=0.14..0.44) rising to a
      // craggy 1.05-1.45 m rotary-ploughed ridge along the outer right flank.
      const innerLip=smooth(0,.16,sOff)*smooth(1,.82,sOff)
      const outerRise=smooth(.36,.78,sOff)*smooth(1,.84,sOff)
      const crestH=mix(.54,.62,sin(t*PI)**.7)*innerLip+mix(.45,.86,sin(t*PI)**.85)*outerRise
      const n1=noise(u*.24,off*.26),n2=noise(u*.42,off*.44),n3=noise(u*.72,off*.72)
      const shelf=.12*sin(u*.42+n1*3.2)
      const y=gY+crestH*endFade*(.66+.42*n1+.24*n2+.14*(n3-.5)+shelf)-.16*(1-endFade*Math.min(1,innerLip*3.5))
      const gritty=sOff<.10
      const col=dim(gritty?0xbcbbb4:0xf5f7fa,.80+.18*innerLip+.12*(n2-.5))
      return [[p.x,y,start-p.s],t*18.5,sOff*9.6,col]
    })
  }
  function forecourtRack(rx,rz){
    const wood=0x6e432a,skiCols=[0xc43b22,0x2c5674,0xd49c2b,0x2f5e42,0x8d2b2b,0xd8cbb2]
    for(const sx of [-1.45,1.45])m.box(rx+sx,.52,rz,.11,1.15,.11,wood,P.timber,1.4,.75,'u')
    m.box(rx,.92,rz,3.1,.13,.10,0xa87447,P.timber,1.5,.80,'u')
    for(let j=0;j<6;j++){
      const ax=rx+(j-2.5)*.46
      for(const s of [-.05,.05]){
        m.beam([ax+s,0,rz+.26],[ax+s+(j%2-.5)*.08,1.72,rz-.06],.072,skiCols[j],0,.022)
      }
      m.beam([ax+.12,0,rz+.24],[ax-.06,1.22,rz-.02],.012,0x9fa2a0)
    }
  }
  // 7 smoothly curved period winter cars in varied glossy alpine paints
  // (glacier white, metallic silver, warm ochre, burgundy, slate blue, pine green,
  // pale ivory — cleanly separated across the forecourt & snug to Rifugio le Torri).
  for(const [u,off,yawOff,col,style,skis] of [
    [1331.5,10.4,.54,0xc7baab,4,false],
    [1336.5,12.6,.50,0x56604d,0,false],
    [1341.8,14.8,.46,0x621f1c,3,true],
    [1347.2,17.0,.42,0x34404e,2,false],
    [1334.5,16.8,.48,0xc99c4a,0,true],
    [1340.5,19.0,.44,0x4c6252,1,true],
    [1347.0,21.2,.40,0xdfd6c3,2,true]
  ]){
    parkedCar(m,lot,besideLane(line.at(u),off,0,yawOff),col,style,skis,off<16?24:16)
  }
  lot.cover()
  ploughedEdge(m,line,lot)
  // Varied posed skiers & hikers grouped naturally around the chalet entry & parked cars
  for(const [u,off,yawOff,jacket,hat,pose,scale] of [
    [1335,14.8,.8,0xa8362a,0x25303d,1,1.02],
    [1337,15.6,-2.2,0x2d587c,0xd09832,3,.94],
    [1341,17.2,.5,0xc69234,0x2e4638,0,1.04],
    [1345,18.4,-1.9,0x315f44,0x9e3226,2,.96],
    [1350,19.8,.4,0xa2342c,0xe4ded0,1,1.00],
    [1352,16.4,-1.1,0x384654,0xc99630,3,.92],
    [1354,17.8,.2,0x8f3028,0x25303d,0,1.05],
    [1354,21.2,-1.6,0x2a5678,0xe6dfd2,1,.98],
    [1355,22.4,.9,0xb8462c,0x2c4a38,3,.95],
    [1335,-7.6,-1.2,0xa63a2a,0x25313e,2,1.01],
    [1340,-8.1,-1.6,0x2f5a44,0xd0962a,1,.95]
  ]){
    const p=besideLane(line.at(u),off,0,yawOff)
    p.h=lot.height(p.x,start-p.s)-.025
    m.origin(p)
    skier(m,jacket,hat,pose,scale)
  }
  // Prominent roadside alpine ski rack right at the chalet forecourt walkway
  placeAt(1351,13.4,-.15)
  forecourtRack(0,0)
  // Weathered wooden snow-fence along the outer snowbank behind the car park
  for(let i=0;i<6;i++){
    const u=1322+i*5.2,off=21.8+i*.42
    placeAt(u,off,0)
    m.box(0,.58,0,.09,1.25,.09,0x6e452b,P.timber,1.2,.76,'u')
    if(i<5){
      m.box(.16,.88,-2.6,.05,.09,5.2,0x8f5f3c,P.timber,2,.78,'u')
      m.box(.16,.44,-2.6,.05,.09,5.2,0x8f5f3c,P.timber,2,.76,'u')
    }
  }
  for(const [u,off] of [[1324,8.2],[1332,14.2],[1341,19.8],[1374,14.8],[1331,-7.0],[1345,-8.4]]){
    placeAt(u,off,0)
    m.box(0,1.05,0,.045,2.2,.045,0xd88e2c)
    m.box(0,1.98,0,.052,.36,.052,0xc42d22)
  }
}
