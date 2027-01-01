// The plough pushes the dirty first cut to the inside of a windrow.
// Reuse the snow survey for the pale windward ridge and the current
// lane position for both edges as the road doubles back on itself.
import {clamp,noise,smooth,mix,rng} from '../math.js'
import {route,snowCover,TILE} from '../route.js'
import {footing} from '../footing.js'
import {layby,windrow} from '../turnoffs.js'
import {dim} from './kit.js'
import {pattern as P,pocket} from './patterns.js'

// Distance from the cut, fraction of peak thickness, response to salt/grit.
// The wheel-side edge is cut steeply, then crumbles in two steps
// before rolling over into the old snow. Keep the toes buried.
const sections=[
  [-.22,-.142,0x5c5a57],[-.093,.046,0x777471],[-.032,.346,0xb5bcc2],
  [.013,.689,0xd8dfe6],[.081,.894,0xe9ebed],[.193,1.,0xf0f2f5],
  [.414,.924,0xf3f5f7],[.74,.685,0xf5f6f7],[1.18,.385,0xf6f7f7],
  [1.76,.125,0xf6f7f7],[2.48,-.235,0xf7f8f8]
]

// Stake both shoulders on common survey rows, including on compact.
// Take the bend reading halfway to the next pair. Tight turns need
// shorter sight lines than open straights (31.68 m vs 43.56 m).
const stroke=.495,spacing=4*stroke
export function guideRows(line,compact){
  const guides=new Set()
  if(line.turn.id!=='pass')return guides
  for(let i=46;i*spacing<line.length-84;){
    const p=line.at(i*spacing)
    if(snowCover(p.d)>.5)guides.add(compact?i:i*4)
    const bend=Math.abs(line.at((i+9)*spacing).k)
    i+=22-Math.round(6*smooth(.001,.011,bend))
  }
  return guides
}

// A 30 mm flexible guide, with one retroreflective collar and a
// push-on rubber cap. Lean about the snow contact, not the road axis.
// These share the shadow-casting trim batch and add no rigid obstacle.
function snowPole(m,{road,x,y,z,side}){
  const r=rng(Math.round(road.u*100)*17+side*7)
  // A deep cut can overhang the toe and hide part of the shank.
  const h=mix(1.85+.11*r(),1.98,smooth(.12,.34,y))
  const roll=side*(r()-.33)*.038,pitch=(r()-.5)*.05
  const orange=0xff3d06,band=0xe4e1cd,cap=0x27221d
  // The phone mesh keeps the full band and tapers the cap to a point.
  const rings=m.compact?[[-.28,0xe43105]]:[[-.28,0x732004],[.104,orange]]
  rings.push([h-.522,orange],[h-.519,band],[h-.453,band],[h-.45,orange],[h-.032,orange])
  if(!m.compact)rings.push([h-.029,cap],[h-.004,cap])
  rings.push([h,cap])
  m.origin(road)
  m.rings(rings.length-1,m.compact?4:6,P.plain,1,(t,a)=>{
    const [d,ink]=rings[Math.round(t*(rings.length-1))]
    const radius=t===1?0:ink===cap?.017:.015
    return [x+roll*d+radius*Math.cos(a),y+d,z+pitch*d+radius*Math.sin(a),ink]
  })
  if(m.compact)return
  // Compacted snow against the buried shank. The outer skirt cuts
  // into the windrow and the shaded inner rim meets the tube.
  m.rings(3,6,P.firn,1,(t,a)=>{
    const radius=(t===1?.012:.097*(1-t*t))*(.87+.26*r())
    const lift=t===0?-.115:t===1?.015:.012+.032*r()
    return [x+radius*Math.cos(a),y+lift,z+radius*Math.sin(a)*1.27,
      t===1?0x5c5550:dim(0xd4d6d7,.74+.22*r())]
  })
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
  const step=m.compact?spacing:stroke,count=Math.floor((line.length-49)/step)
  const guides=guideRows(line,m.compact)
  m.layer='trim'
  function patch(start,end,side){
    const inner=side<0?86:117
    const poles=[]
    let row,marked
    m.grid(end-start,ribs.length-1,m.compact?pocket.firn:P.firn,(i,j)=>{
      if(!j){
        const u=(start+i)*step
        row=windrow(u,side,line.length)
        row.road=line.at(u)
        marked=guides.has(start+i)
        // Only the blade's toe follows the paint. A melting crest can
        // recede well past the beam. Respect the wider refuge lay-by.
        row.bay=side>0?layby(u):0
        row.toe=row.bay+clamp(row.x-row.bay,3.812,3.921)
        m.origin(row.road)
      }
      const k=ribs[side===1?j:ribs.length-1-j]
      const [off,v,dye]=sections[k]
      const {u,h,x,spread,cut,cutback,drift,bay,toe}=row
      // Meltwater cuts into the crest in short runs. Hold the base in
      // place and vary the exposed ridge across successive plough cuts.
      const macro=noise(.16*u+3.1*inner,k*.28)
      const chunk=noise(.28*u+7*inner,k*.41)
      const dirty=noise(.34*u,k*.88+inner)
      const seam=noise(.24*u,inner*.081+k*.55)*2-1
      const flake=noise(.39*u+inner*1.3,k*1.12)-.5
      const bite=k>=3&&k<=5?(.14*(chunk-.48)+.085*flake+.061*seam):
        k>=6&&k<=7?(.16*(chunk-.46)+.085*flake+.07*seam):
        k===2?(.038*(chunk-.48)+.022*flake):0
      const broken=smooth(.24,.83,noise(u*.724,inner*.27+k*.55))
      const thaw=smooth(.07,.44,h)*smooth(.61,.36,off)*smooth(-.09,.014,off)
      // A short overhang fails along the old blade marks. The lower
      // toe stays tied to the plough width while the lip recedes.
      const slump=smooth(.38,.79,noise(.222*u+inner,inner*.713)+.16*(broken-.5))
      const roll=slump*smooth(.31,.84,v)*smooth(.17,.49,h)
      const blade=mix(toe,x,smooth(-.032,.414,off))
      const rawLat=blade+off*spread+bite*smooth(-.08,.093,off)+.069*thaw*(broken-.45)+roll*.249
      const lateral=k>=1&&k<=5?Math.max(3.55,rawLat):rawLat
      const churn=noise(.32*u+inner,k*.64)
      const ledge=k>=4&&k<=6?(.24*(macro-.46)+.16*(chunk-.48)+.12*(dirty-.48)+.07*flake):
        k===3?(.09*(chunk-.48)+.045*flake):
        k===7?(.18*(dirty-.46)+.10*(macro-.5)+.06*flake):
        k===2?.03*(dirty-.5):.05*(dirty-.54)
      const dome=v+.34*(chunk-.5)+.28*(dirty-.5)+.08*seam+.08*flake
      const face=mix(v+.03*seam,dome,smooth(.02,.52,off))
      const salt=-.069-.122*cutback-.096*smooth(.79,2.11,off)-.337*(1.-cut)
      const y=h*face+salt+.055*(churn-.5)+ledge+(.27+.16*h)*thaw*(broken-.61)-roll*(.12+.212*h)
      const merge=smooth(.541,1.712,off+.184*(chunk-.39)+.172*(dirty-.5))
      const level=merge||!k?base(row,side*lateral,.016*seam):0
      const taper=level-.043+.079*(chunk-.5)+.081*(dirty-.48)-.28*(1-cut)
      const skirt=mix(y,taper,merge)
      const lip=k===0?level-.104:k===sections.length-1?level-.047:Math.min(skirt,1.22)
      const foot=marked&&k===2
      // Shade both copies of a seam, but only the outgoing segment
      // owns the pole. Never emit geometry inside the grid callback.
      if(foot&&start+i<end){
        // The cut sinks under the gravel at the thaw and the refuge.
        const shoulder=-.041-.093*(lateral-bay-3.65)-Math.min(.09,bay*.021)
        poles.push({road:row.road,side,x:side*lateral,y:Math.max(lip,shoulder),z:.016*seam})
      }
      const earth=.68+.18*dirty+.14*churn
      const cutFace=mix(earth,.92+.08*chunk+.06*(churn-.5),smooth(.04,.28,v+(.52-dirty)*.14+.06*drift))
      const tint=mix(cutFace,.98+.04*(dirty-.52),smooth(.36,1.15,off))*(1.-.142*thaw*(1.-broken))
      // Isotropic arc-length UVs along both road & steep wall height (no vertical shear).
      const cross=lateral+(k<=6?lip:2*h-lip)*1.04+.031*dirty
      const a=u+.02*seam
      return [m.coords(side*lateral,lip,.016*seam),a*.58,
        cross*.58,dim(dye,foot?tint*(m.compact?.91:.74):tint)]
    })
    for(const pole of poles)snowPole(m,pole)
    if(m.compact)return
    for(let i=start;i<end;i++){
      const u=(i+.5)*step
      const r=rng(Math.imul(i,1522819)+inner)
      const fall=smooth(.38,.79,noise(.222*u+inner,inner*.713))
      const dirty=.74*fall+.26*noise(.357*u,inner+.163)
      const {x,h,cut}=windrow(u,side,line.length)
      const hiZone=u>1080&&u<1340
      const thresh=hiZone?(.52+r()*1.22):(.62+r()*2.63)
      if(cut<.21||(side>0&&layby(u)>(hiZone?1.5:.01))||dirty<thresh)continue
      m.origin(line.at(u))
      const count=1+Math.floor(r()*2.6)
      for(let j=0;j<count;j++){
        const radius=.055+r()**1.6*(.113+.136*h)
        const ox=Math.max(3.51+radius,x-.224+.31*r())
        const oz=(r()-.5)*.726,angle=.73*r(),shear=.76*r()-.41
        const value=.72+.27*r()
        // Angular chiseled slumped snow clods along cut toe (rings(2,5) = 13v/506 B,
        // 33% lighter than rings(3,5) so dense foreground toes save -57 KiB on Pass!).
        m.rings(2,5,P.firn,radius*3.27,(t,a)=>{
          const k=radius*(1-t**2.6)*(.72+.54*r())
          const u=k*Math.cos(a+angle),v=k*Math.sin(a+angle)
          const y=radius*(.978-(1.-t)**1.85*2.05+(t===1?0:.31*(r()-.6)))-.076
          return [side*ox+u+y*shear,y,oz+v*1.423,dim(0xd9d7d2,value*(.48+.56*t))]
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
