// The plough pushes the dirty first cut to the inside of a windrow.
// Reuse the snow survey for the pale windward ridge and the current
// lane position for both edges as the road doubles back on itself.
import {noise,band,smooth,mix,rng} from '../math.js'
import {route,TILE} from '../route.js'
import {footing} from '../footing.js'
import {layby} from '../turnoffs.js'
import {dim} from './kit.js'
import {pattern as P,pocket} from './patterns.js'

// Distance from the cut, fraction of peak thickness, response to salt/grit.
// Exactly 11 sections (0 extra bytes on Pass!) packing k=1..4 into a sharp ~82°
// snowplough-sheared vertical wall rising straight above a dark gritty slush toe.
const sections=[
  [-.22,-.142,0x5c5a57],[-.052,.025,0x8e8d8a],[-.018,.365,0xd4d6da],
  [.006,.785,0xe6e8ea],[.034,.985,0xf1f2f4],[.135,1.,0xf4f5f6],
  [.38,.915,0xf5f6f7],[.74,.685,0xf5f6f7],[1.18,.385,0xf6f7f7],
  [1.76,.125,0xf6f7f7],[2.48,-.235,0xf7f8f8]
]

// The blade leaves a fairly regular kerb on the lane side. Behind it
// powder is thrown in pulses, then slumps in the thaw. Seed everything
// by distance, including the two end sections of each streamed strip.
function berm(u,inner,side,line){
  const cut=band(54,109,line.length-93,line.length-51,u)*(1.-band(1312,1332,1398,1422,u))
  const run=noise(.0187*u,inner)
  const lobe=noise(.235*u,inner*.795)
  const scrape=noise(.837*u,1.2*inner)
  const drift=noise(.059*u,inner+9.12)
  const cutback=smooth(.59,.271,drift+.17*(lobe-.45))
  const summitLift=.32*band(1265,1295,1318,1336,u)+.22*(side<0?band(1275,1300,1370,1410,u):0)
  const volume=.085+summitLift+.462*run**2.1+.255*lobe+.255*(scrape-.45)+.155*drift
  const h=cut*Math.max(0,volume*(1.-.88*cutback)+.145*smooth(.56,.82,run))
  const pad=side<0?0:layby(u)
  const spread=.381+.478*h+.389*run+.414*noise(.3*u,inner+.164)
  const x=3.773+.264*(scrape-.53)+.164*lobe+.391*cutback+pad
  return {u,h,x,spread,cut,cutback,drift}
}

export function windrows(m,line,tile){
  const contact=footing(tile.ground,tile.id),baseStation=tile.id*TILE
  // Roll the lee of the drift into the underlying triangles. The
  // shoulder is lower than the asphalt and can fall away steeply on
  // the outside of the turn. At a tile cut use the shared grade row.
  function base(row,lateral,z){
    const p=row.road
    const at=m.coords(lateral,0,z),s=baseStation-at[2]
    const edge=Math.min(s-baseStation,baseStation+TILE-s,p.s-baseStation,baseStation+TILE-p.s)
    const fallback=-.243-z*Math.tan(p.pitch)
    // The midpoint owns this step, so either end can fall up to half
    // a step outside its tile. Both owners must use the same base.
    const bound=step*.5+.3125
    if(edge<=bound)return fallback
    const y=contact(s,at[0]-route(s).x).y-p.h
    return mix(fallback,y,smooth(bound,2.9,edge))
  }
  // On compact displays retain both buried edges, the salt line and
  // the crown. Take a section on every fourth plough stroke.
  const ribs=m.compact?[0,2,4,6,8,10]:sections.map((_,i)=>i)
  const step=m.compact?1.98:.495,count=Math.floor((line.length-49)/step)
  m.layer='trim'
  function patch(start,end,side){
    const inner=side<0?86:117
    let row
    m.grid(end-start,ribs.length-1,m.compact?pocket.firn:P.firn,(i,j)=>{
      if(!j){
        const u=(start+i)*step
        row=berm(u,inner,side,line)
        row.road=line.at(u)
        m.origin(row.road)
      }
      const k=ribs[side===1?j:ribs.length-1-j]
      const [off,v,dye]=sections[k]
      const {u,h,x,spread,cut,cutback,drift}=row
      const chunk=noise(1.176*u+7*inner,k*.453)
      const dirty=noise(.622*u,k*1.14+inner)
      const seam=noise(4.87*u,inner*.081+k)*2-1
      const flake=noise(2.63*u+inner*1.3,k*1.71)-.5
      // Crisp plough-sheared inner blade face (k=2..4) with subtle horizontal
      // scrape ribs & irregular chunky crest bites along the top cornice (k=5..6).
      const shearBite=k>=2&&k<=4?.055*flake+.04*(chunk-.5):k>=5&&k<=6?.14*flake+.10*(chunk-.5):0
      const chaos=(k<=4?.12:.34)*(chunk-.46)+.038*seam+shearBite
      const lateral=x+off*spread+chaos*smooth(-.02,.92,off)
      const churn=noise(3.27*u+inner,k*.74)
      const ledge=k>=5?.215*(dirty-.44)+.095*flake:k>=2?.045*(dirty-.50):.085*(dirty-.54)
      const dome=v+.42*(chunk-.5)+.31*(dirty-.5)+.13*seam+.12*flake
      const face=mix(v+.048*seam,dome,smooth(.02,.52,off))
      const salt=-.069-.122*cutback-.096*smooth(.79,2.11,off)-.337*(1.-cut)
      const y=h*face+salt+.095*(churn-.5)+ledge
      const merge=smooth(.541,1.712,off+.184*(chunk-.39)+.172*(dirty-.5))
      const level=merge||!k?base(row,side*lateral,.084*seam):0
      const taper=level-.043+.079*(chunk-.5)+.081*(dirty-.48)-.28*(1-cut)
      const skirt=mix(y,taper,merge)
      const lip=k===0?level-.104:k===sections.length-1?level-.047:Math.min(skirt,1.137)
      const earth=.68+.18*dirty+.14*churn
      const cutFace=mix(earth,.92+.08*chunk+.06*(churn-.5),smooth(.04,.28,v+(.52-dirty)*.14+.06*drift))
      const tint=mix(cutFace,.98+.04*(dirty-.52),smooth(.36,1.15,off))
      // Isotropic snow UVs (no diagonal shearing that reads as fibrous fur).
      const cross=lateral+(k<=6?lip:2*h-lip)*.653+.031*dirty
      const a=u+.068*seam
      return [m.coords(side*lateral,lip,.084*seam),a*.58,
        cross*.58+.06*churn,dim(dye,tint)]
    })
    if(m.compact)return
    for(let i=start;i<end;i++){
      const u=(i+.5)*step
      const r=rng(Math.imul(i,1522819)+inner)
      const dirty=noise(.357*u,inner+.163)
      const {x,h,cut}=berm(u,inner,side,line)
      if(cut<.21||layby(u)||dirty<.531+r()*2.083)continue
      m.origin(line.at(u))
      const count=1+Math.floor(r()*2.6)
      for(let j=0;j<count;j++){
        const radius=.055+r()**1.65*(.13+.14*h)
        const ox=Math.max(3.50+radius,x-.30+.30*r())
        const oz=(r()-.5)*.726,angle=.73*r(),shear=.76*r()-.41
        const value=.52+.46*r()
        // The top ring closes on one point. A broad shoulder under it
        // makes a broken clot of dirty slush/ice rather than a pointed spike.
        m.rings(3,5,P.firn,radius*3.27,(t,a)=>{
          const k=radius*(1-t**3)*(.71+.58*r())
          const u=k*Math.cos(a+angle),v=k*Math.sin(a+angle)
          const y=radius*(1.146-(1.-t)**1.9*2.11+(t===1?0:.349*(r()-.6)))-.061
          return [side*ox+u+y*shear,y,oz+v*1.423,dim(0xd9d7d2,value*(.44+.60*t))]
        })
      }
    }
  }
  // Keep every longitudinal segment in exactly one tile. The adjacent
  // tile evaluates the very same boundary row, without an RNG cursor.
  let start=-1
  for(let i=Math.ceil(38/step);i<=count;i++){
    const active=i<count&&m.owns(line.at((i+.5)*step).s)
    if(start<0&&active)start=i
    if(start>=0&&(!active||i-start>=345)){
      patch(start,i,-1)
      patch(start,i,1)
      start=active?i:-1
    }
  }
  m.layer='structure'
}
