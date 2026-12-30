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
// Steeper plough-cut kerb face (k=1..5) with dirty brown-grey salt-slush seam
// right along the asphalt edge and crisp neutral white-grey thrown ridge above.
const sections=[
  [-.32,-.142,0x3c342d],[-.17,.058,0x585047],[-.062,.195,0x857c70],
  [.002,.465,0xa39b91],[.054,.825,0xd6d7d8],[.158,.985,0xe5e6e8],
  [.385,1.,0xf0f1f2],[.72,.735,0xeceded],[1.16,.415,0xebecee],
  [1.72,.145,0xf3f3f3],[2.47,-.235,0xf6f6f5]
]

// The blade leaves a fairly regular kerb on the lane side. Behind it
// powder is thrown in pulses, then slumps in the thaw. Seed everything
// by distance, including the two end sections of each streamed strip.
function berm(u,inner,side,line){
  const cut=band(54,109,line.length-93,line.length-51,u)*(1.-band(1302,1330,1398,1422,u))
  const run=noise(.0187*u,inner)
  const lobe=noise(.235*u,inner*.795)
  const scrape=noise(.837*u,1.2*inner)
  const drift=noise(.059*u,inner+9.12)
  const cutback=smooth(.59,.271,drift+.17*(lobe-.45))
  const volume=.068+.452*run**2.1+.229*lobe+.221*(scrape-.45)+.147*drift
  const h=cut*Math.max(0,volume*(1.-.947*cutback)+.128*smooth(.59,.831,run))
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
      // Break the extruded snowbank tube with irregular plough-shear bites
      // along the vertical cut and uneven chunky crust along the ridge lip.
      const shearBite=k>=2&&k<=6?.14*flake+.09*(chunk-.5):0
      const chaos=.34*(chunk-.46)+.052*seam+shearBite
      const lateral=x+off*spread+chaos*smooth(-.02,.92,off)
      const churn=noise(3.27*u+inner,k*.74)
      const ledge=k>=4?.215*(dirty-.44)+.095*flake:.115*(dirty-.54)
      const dome=v+.42*(chunk-.5)+.31*(dirty-.5)+.13*seam+.12*flake
      const face=mix(v+.068*seam,dome,smooth(-.091,.576,off))
      const salt=-.069-.122*cutback-.096*smooth(.79,2.11,off)-.337*(1.-cut)
      const y=h*face+salt+.095*(churn-.5)+ledge
      const merge=smooth(.541,1.712,off+.184*(chunk-.39)+.172*(dirty-.5))
      const level=merge||!k?base(row,side*lateral,.084*seam):0
      const taper=level-.043+.079*(chunk-.5)+.081*(dirty-.48)-.28*(1-cut)
      const skirt=mix(y,taper,merge)
      const lip=k===0?level-.104:k===sections.length-1?level-.047:Math.min(skirt,1.137)
      const earth=.28+.38*dirty+.40*churn
      const cutFace=mix(earth,.875+.156*chunk+.184*(churn-.5),smooth(.14,.74,v+(.56-dirty)*.34+.12*drift))
      const tint=mix(cutFace,.971+.123*(dirty-.52),smooth(.46,1.43,off))
      // Anchor the grains to actual horizontal run and vertical height.
      // A little cross-slope skew prevents the back of a drift stretching
      // into lines parallel to the road when the pile grows or slumps.
      const cross=lateral+(k<=6?lip:2*h-lip)*.653+.031*dirty
      const a=u+.068*seam
      return [m.coords(side*lateral,lip,.084*seam),a*.864-.314*cross,
        cross*.848+.276*a+.112*churn,dim(dye,tint)]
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
