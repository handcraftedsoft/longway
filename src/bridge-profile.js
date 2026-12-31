// Road, abutments, steering contacts and water obstacles share these
// bearings. Stations are measured on the survey, before lap translation.
import {crossings,route,section} from './route.js'
import {clamp,mix,smooth} from './math.js'
// The through lane survives. The opposing lane folds into it before
// the nose of either barrier. All widths below are half widths in the
// same transverse sections as the asphalt, in metres.
export const bridgeCentre=1.36
export const parapet=1.96
export const bridgeKerb=1.735
export const bridgeLine=1.478
export const deckEdge=2.335
export const kerbTop=.177
export const footwayTop=.216
export const throatLength=52
export const wingLength=44
export const giveWay=39

export function narrowing(c,d){
  if(!c)return 0
  const distance=Math.max(c.from-d,d-c.to)
  if(distance>throatLength)return 0
  // Hold a full-width single lane through the first two metres of
  // structural kerb rather than stretching the end of the seal.
  return smooth(throatLength,2,distance)
}
export function throat(c,d){
  const t=narrowing(c,d)
  // The paint merges early. Leave a paved waiting apron outside it
  // until the last four chords, where the pavement meets the deck.
  const inset=smooth(8,0,Math.max(c.from-d,d-c.to))
  return {t,centre:inset*bridgeCentre,edge:mix(3.627,bridgeKerb+.025,inset),
    median:t*bridgeCentre,line:mix(3.281,bridgeLine,t)}
}
export function guide(c,d,side){
  const dist=Math.max(c.from-d,d-c.to)
  const k=clamp(dist/wingLength)
  // Flaring out at a fixed road station gives vehicle and rail the
  // same normal even when the entire assembly is on a bend.
  const back=smooth(0,1,k)
  return mix(bridgeCentre+side*parapet,side*3.79,back)
}

export function channelEdge(c,side){
  // A pedestrian causeway occupies the old climbing-side shoulder on
  // the high pass. A raised divider separates it from the traffic lane.
  return c.walk?(side<0?-5.39:2.63):side*deckEdge
}

// The wearing course is laid on two-metre chords. The soffit,
// collision survey and rendered pier seats must agree at fractional
// stations on curved spans and on either side of a lap boundary.
export function deckStation(s){
  const start=2*Math.floor(s*.5),t=(s-start)*.5
  const a=route(start),b=route(start+2)
  return {x:mix(a.x,b.x,t),h:mix(a.h,b.h,t)}
}

export const girder={axis:1.229,flange:.366,bottom:-1.197,slab:-.434,cap:-1.786}

function vault(c,from,to){
  const a=from+c.pier,b=to-c.pier
  const mid=(a+b)*.5,half=(b-a)*.5
  const scale=Math.hypot(1,(deckStation(b).x-deckStation(a).x)/(b-a))
  const run=half*scale,cap=-1.32
  const rise=Math.min(run*.846,(c.grade[0]-c.water+cap)*.805)
  const radius=(run*run+rise*rise)/(2*rise)
  const sweep=Math.asin(run/radius)
  return {a,b,mid,scale,run,cap,rise,radius,sweep}
}

// Invert the circular intrados at a given clearance. Return the free
// half-span measured along the station axis, including bridge skew.
export function opening(v,y){
  if(y>=v.cap)return 0
  if(y<=v.cap-v.rise)return (v.b-v.a)*.5
  const depth=v.cap-y
  return Math.sqrt(depth*(2*v.radius-depth))/v.scale
}

const plans=new Map(crossings.map(c=>{
  const bearings=[c.from]
  if(c.arches){
    for(const span of c.arches)bearings.push(bearings.at(-1)+span)
  }else{
    for(let s=c.from+8;s<c.to;s+=24)bearings.push(s)
    bearings.push(c.to)
  }
  // Expansion seals between deck units, including both abutments.
  const joints=bearings.filter((s,i)=>!i||s===c.to||i%2===0&&c.to-s>=12)
  const arches=c.arches?bearings.slice(1).map((b,i)=>vault(c,bearings[i],b)):[]
  // Bring the cutwater back flush before the lower of the two
  // adjacent arches springs out over it. Keep the buried footing.
  const tips=arches.length?bearings.map((s,i)=>{
    const free=arch=>arch?c.grade[0]-c.water+arch.cap-arch.rise:Infinity
    return Math.min(2.93,free(arches[i-1])-.083,free(arches[i])-.083)
  }):[]
  return [c,{bearings,joints,arches,tips}]
}))
export const bridgePlan=c=>plans.get(c)
// One recessed elastomer strip between two short steel lips. Heights
// above the asphalt crown, from the middle to the outside of the seal.
export const jointProfile=[[0,.003],[.026,.003],[.033,.013],[.075,.013],[.124,0]]
export function jointHeight(c,d){
  if(!c||d<c.from-.124||d>c.to+.124)return 0
  for(const station of bridgePlan(c).joints){
    const x=Math.abs(d-station)
    if(x>=.124)continue
    for(let i=1;i<jointProfile.length;i++){
      const [b,h]=jointProfile[i]
      if(x<=b){
        const [a,y]=jointProfile[i-1]
        return mix(y,h,(x-a)/(b-a))
      }
    }
  }
  return 0
}

// Hydraulic obstruction in cross-channel coordinates. Positive course
// always points downstream, including the two lake and estuary inlets.
export function pierPressure(c,d,course,approach=false){
  const offset=course*c.flow-bridgeCentre
  const x=Math.abs(offset)
  if(x>8||d<c.from||d>c.to)return 0
  const {bearings}=bridgePlan(c)
  const pier=c.pier
  const edge=Math.abs(channelEdge(c,offset<0?-1:1))
  const reach=pier?edge+pier*(offset*c.flow<0?1.26:.71):edge-.18
  if(x>reach+2.55)return 0
  let nearest=Infinity
  for(let i=1;i<bearings.length-1;i++)nearest=Math.min(nearest,Math.abs(d-bearings[i]))
  const breadth=pier?pier*(1-.76*smooth(edge,reach,x))+.15:.67
  const core=pier?1:smooth(.46,1.07,x)
  // The stagnation point slows and turns the water before it reaches
  // the stone. Its broad pressure field narrows around the cutwater.
  if(approach)return pier&&offset*c.flow<0?
    .42*smooth(reach+2.55,reach-.62,x)*smooth(2.15+pier,.41*pier,nearest):0
  return core*smooth(reach+.48,reach-.38,x)*smooth(breadth+.76,breadth*.64,nearest)
}

export const columnOffset=1.18
export const columnRadius=.616
// The two shafts can emerge at quite different levels on a steep bank.
// Cast a square collar into dry rock, stepped below the underside beam.
export const padAcross=.85,padAlong=.87
export function columnSeat(c,s,sign){
  const r=route(s)
  const y=section(r,bridgeCentre+sign*columnOffset).y
  return y>c.water+1.4&&y<r.h-2.5?y+.46:null
}
// Deck-relative X and station for a horizontal cut through the
// cutwater. A downstream point is shorter than the upstream one.
export function pierOutline(c,s,d,f){
  const end=s===c.from||s===c.to
  const nose=end?0:1.26*c.pier,lip=end?0:.37
  const x=channelEdge(c,1)+d,l=channelEdge(c,-1)-d,r=c.pier+d
  return [[l,-r],[x,-r],[x+f*Math.max(lip,nose*(c.flow>0?.56:1)),0],
    [x,r],[l,r],[l-f*Math.max(lip,nose*(c.flow<0?.56:1)),0]]
}
