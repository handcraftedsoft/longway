// Executed in the terrain worker for the two junctions only. The highway
// lives on a grid of constant Z. The spurs are strips of road distance
// which can cross a row of that grid three times in opposite directions.
import {TILE,LENGTH,route,smooth,band,noise,mix,clamp} from '../route.js'
import {turnForTile,path,lanePosition,layby,forkSeam,mouth as atFork} from '../turnoffs.js'
import {treeLine} from './tree-line.js'
import {apronWidth} from './turnoff.js'
import {scree} from './scree.js'
import {sealHeight} from '../road-profile.js'
import {normals} from '../normals.js'
import {extent} from '../extent.js'
import {surveyField} from '../road-survey.js'
export {surveyField}
const {abs,min,max,ceil}=Math

function shore(main,off,bank,q){
  // Broad shoulders at the hotel end, tapering away into the shingle
  // on the two approaches. The actual lake plane continues under the quay.
  const width=max(1,bank.x-main.x)
  const side=(off-width)*bank.nx
  const approach=band(0,77,902,980,main.d-5460)
  const waterfront=band(318,394,715,788,bank.u)
  const grade=smooth(max(8,width-Math.min(32,(width-6)*.45)),6,off)
  const regular=mix(bank.h-.31,main.h-.29,grade)
  const rock=(noise(main.d*.041,off*.053)-.56)*5.3+(noise(main.d*.217,off*.13)-.49)*1.69
  const raw=regular+rock*band(4,34,width-21,width+4,off)
  // Steep Varenna residential slope climbing ~46 m directly behind the quay,
  // backed by an immediate forested brow before tapering to the highway, and
  // a soaring Monte di Vezio wooded mountain wall rising 270-390 m west of
  // the highway (off < -14 m) with zero impact on the through road.
  const terrace=5.94+7.5*smooth(11,17,-side)+9.0*smooth(21,28,-side)+
    10.6*smooth(32,39,-side)+12.2*smooth(44,52,-side)+13.2*smooth(56,65,-side)+
    14.0*smooth(68,81,-side)+rock*.32
  // Gentle wooded crest behind the stacked 3-6 storey roofs, kept low enough
  // that Monte di Vezio sweeps up continuously behind it with no dark trench step.
  const grove=(11.5+7.2*noise(main.d*.029,off*.026)+3.4*Math.sin(main.d*.071))*
    band(26,64,92,130,-side)*band(220,340,780,900,bank.u)*smooth(9,28,off)
  const comb=14.5+5.0*Math.sin(bank.u*.038+1.42)+8.2*noise(main.d*.015,off*.034)
  const spur=comb*band(52,88,108,142,-side)*band(240,365,765,885,bank.u)*smooth(14,44,off)
  // Projecting wooded rocky headlands: compact Villa Cipressi promontory at the
  // northern point (u=742..796, clearing Lake Como vista past u=796) + cypress bluff
  // at the southern point (u=320..386), kept snug beneath their tree crowns.
  const northPoint=band(742,756,774,786,bank.u)*smooth(5.8,11.5,side)*smooth(26,17,side)
  const southPoint=band(320,342,368,386,bank.u)*smooth(5.5,10.5,side)*smooth(19,13,side)
  const headlandCover=max(northPoint,southPoint)
  const vistaDrop=band(778,796,905,945,bank.u)*smooth(4.0,9.5,side)
  q.grove=max(band(18,38,132,172,-side)*band(180,305,800,925,bank.u)*smooth(8,22,off),headlandCover*.90)
  const fill=mix(max(raw,bank.h-.56),terrace,waterfront*smooth(-88,-64,side))+grove+spur
  const outer=5+waterfront*3.15+northPoint*16.0+southPoint*8.5
  const bed=mix(bank.h-.37,-5,smooth(outer,outer+max(8,(bank.h-4.1)*1.68),side))
  const headlandH=bank.h+1.15+northPoint*(4.8+1.8*noise(main.d*.055,off*.055))+southPoint*(1.6+1.0*noise(main.d*.08,off*.08))
  const baseH=max(mix(fill,bed,smooth(-5,4,side)),mix(-5,headlandH,headlandCover))
  const h=mix(baseH,-5,vistaDrop)
  const wet=smooth(5.47,2.5,h)
  q.wet=mix(q.wet,wet,approach)
  q.rock=mix(q.rock,.18,headlandCover*.85)
  return mix(q.y,h,approach*smooth(66,24,side))
}

// Broad horizontally bedded Como limestone cliff complexes breaking through
// Monte di Vezio, cut by narrow horizontal vegetated shelves so craggy pale-grey
// strata read clearly across the wooded slope (matching Varenna_view_from_Lake_Como.jpg).
const vezioScars=[
  // Rugged mid-right vertical limestone escarpment right of campanile
  [6035,-122,38,24,.04],
  // Lower-right broken Como dolomite crag ledges sweeping above right Varenna
  [6085,-92,34,18,-.08],
  // Upper-right stepped cliff strata on right shoulder
  [6170,-174,40,21,-.05],
  // Mid-left fractured limestone drop-off below Castello knoll
  [5780,-124,34,22,.03],
  // Upper Castello di Vezio knoll rocky crest face
  [5850,-210,36,19,-.03],
  // Mid-center narrow rock ribs above upper villas
  [5935,-150,32,17,.02],
  // Far-right steep fractured rock drop-off
  [6255,-122,30,19,-.04],
  // Lower-left rock step above terraced villas
  [5695,-90,28,15,.04]
]
export function vezioCrag(s,off){
  if(off>-42||off<-350||s<5560||s>6320)return 0
  let peak=0
  for(const [cs,co,rs,ro,tilt] of vezioScars){
    const ds=(s-cs)/rs,doff=(off-co+(s-cs)*tilt)/ro
    const d2=ds*ds+doff*doff
    if(d2>=2.4)continue
    const dist=Math.sqrt(d2)
    // Jagged vertical limestone drop-offs sliced by green tree/shrub chutes &
    // stepped horizontal bedding ledges (breaks up oval blisters while preserving
    // rock crest anchors at (6035,-122), (5850,-210), and (5780,-124)).
    const jag=((noise(s*.038,off*.042)-.5)*.78+(noise(s*.064,off*.052)-.5)*.32)*smooth(.10,.40,dist)
    const face=smooth(1.04,.16,dist+jag)
    if(face<=0)continue
    const benchPhase=Math.sin((off+122)*.26+noise(s*.028,off*.032)*3.0)
    const ledgeCut=smooth(.40,.86,benchPhase)*smooth(.14,.46,dist)
    const chute=smooth(.34,.78,Math.sin(s*.115+off*.03)*.55+noise(s*.058,off*.042)*.75)*smooth(.10,.36,dist)
    const v=face*(1-.50*ledgeCut)*(1-.68*chute)
    if(v>peak)peak=v
  }
  return peak
}
function saddle(main,off,q,profile){
  // Regrade the cirque into a sloping amphitheatre. Eroded spurs and
  // diagonally running chutes survive in the islands between switchbacks.
  const s=main.s,x=main.x+off
  const weight=band(13261,13482,14340,14588,main.d)*smooth(3690,3431,x)
  const fan=(noise(s*.004,off*.019)-.46)*27+(noise((s+x*.44)*.021,x*.009)-.41)*14
  const relief=(noise(s*.065,x*.058)-.5)*5+(noise(s*.2,x*.13)-.51)*1.8
  const cut=profile(off)-2.1+(fan*.686+relief)*smooth(0,51,off)
  return mix(q.y,cut,weight)
}

// Behind the north hairpin the old side wall rises faster than the
// LiDAR apron. Continue the talus slope through that join. The shallow
// channels fan down from the foot of the eastern buttress, taking some
// snow and fresh chips with them. Fade out before the survey seam.
function apronHeight(r,off,q){
  const d=r.d,x=r.x+off
  const fall=band(14441,14487,14540,14579,d)*band(3299,3353,3421,3472,x)
  if(!fall)return 0
  const axis=x-.463*(d-14521)
  const rib=(noise(axis*.063,d*.016)-.5)*7.7+(noise(axis*.123,d*.084)-.539)*2.5
  const track=(d-14445)*.254+(x-3380)*.109
  const y=216.81+track+rib+1.461*(noise(x*.314,d*.192)-.5)
  q.y-=fall*max(0,q.y-y)
  return fall
}

// Snow creeps back over the bench behind the plough. Integrate the
// change of grade across a rounded toe instead of meeting the flat
// shoulder at a crease. Use distance along the spur for repeat laps.
export function snowToe(e,u,side){
  const wind=noise(u*.036,73.4+side)
  const runnel=noise(u*.129,127.1+side)
  const centre=7.72-(wind-.5)*2.64-(runnel-.5)*1.05
  const rise=e-centre,arc=Math.min(1.29+.63*wind,centre-4.58)
  if(rise<=-arc)return 0
  if(rise>=arc)return rise
  return (rise+arc)*(rise+arc)/(4*arc)
}

// A plough bank rounds into both the snowfield above the road and
// the apron below. Join the two gradients with a quadratic tangent
// instead of folding the surface at the first uncut survey sample.
export function snowCut(delta,face){
  const span=min(1.55,.96*face)
  if(!span)return 0
  const near=max(0,span-abs(abs(delta)-face))
  return clamp(delta,-face,face)-Math.sign(delta)*near*near/(4*span)
}

// The last ridge above the switchbacks runs out beside the road
// before the car park. Keep an open shoulder for the plough, then
// round up to an uneven cornice and back into the surveyed valley.
export function snowSpur(y,pad,u,e){
  const section=band(1177,1228,1264,1317,u)
  if(!section||e<=8.7||e>=41)return y
  const roll=noise(.064*u,.174*e)-.5
  const head=21.3+2.28*roll+2.1*(noise(.02*u,4)-.5)
  const distance=smooth(8.7,head,e)
  const lip=band(8.7,15,head+2.3,41,e)
  const crest=2.92+.61*roll+1.38*(noise(.037*u,.014*e)-.5)
  const bank=pad+crest*distance-.048*max(0,e-head)**1.93
  return mix(y,max(y,bank),section*lip)
}

export function earthworks(id,compact=false){
  const turn=turnForTile(id)
  if(!turn)return
  const start=id*TILE,line=path(turn.id,start),pass=turn.id==='pass'
  const {closest,section,contour}=surveyField(line)
  const reach=pass?465:231
  let last,bank,profile
  function grade(r,off,q,dx){
    if(!pass&&off<-14){
      // Foreground Monte di Vezio wooded cone (~195-215 m total height, ~15° from
      // Lake Como ferry) peaking at Castello di Vezio knoll, dropping cleanly into
      // a deep mid-valley saddle before rising to a much taller, broad, hazy
      // pre-Alpine outer ridge (~540-630 m total height, ~25-28° from ferry).
      const baySpan=band(line.from-96,line.from+90,line.to-90,line.to+96,r.s)
      if(baySpan>0){
        const westSlope=smooth(-14,-44,off)
        const hillNoise=noise(r.s*.0065,off*.0072)*22+noise(r.s*.018,off*.019)*10+
          Math.sin(r.s*.0074+1.18)*9
        // Sculpted Varenna foreground & mid-valley profile (leaving the towering
        // horizon-wide hazy pre-Alpine range to public/terrain/massif.bin so
        // ZERO steep sugarloaf cone forms inside Tiles 30..35):
        // 1. Continuous organic foreground Monte di Vezio wooded ridge peaking
        //    gently at the Castello di Vezio knoll (~200 m / 14.5° at s=5845,-215)
        //    and flowing seamlessly into the right wooded shoulder (no notch!).
        const dome=band(5580,5775,5975,6180,r.s)*38
        const rightShoulder=band(5980,6180,6400,6520,r.s)*36
        const primaryRidge=(84+Math.max(dome,rightShoulder)+hillNoise*.72)*smooth(-14,-155,off)*smooth(-335,-230,off)
        const knoll=band(5790,5835,5865,5915,r.s)*band(-255,-225,-195,-165,off)*32
        // 2. Smooth mid-valley forested foothill fold (~330-355 m / ~14.5-15.5°)
        //    tucked naturally into the valley behind foreground Vezio so ZERO
        //    detached grey hump protrudes in front of the broad 18-24.4° massif.bin
        //    pre-Alpine range spanning the full lake-vista horizon.
        const midFoothill=band(5320,5780,6160,6540,r.s)
        const gentlePeak=band(5840,6060,6200,6460,r.s)*38
        const softWave=14*Math.sin(r.s*.0038+.65)+12*noise(r.s*.004,off*.005)
        const outerRidge=midFoothill*(282+gentlePeak+softWave+hillNoise*.55)*
          smooth(-430,-720,off)*smooth(-1580,-1040,off)
        const scar=vezioCrag(r.s,off)
        // Asymmetric stepped cliff escarpment (lifts upper brow, drops lower toe so
        // limestone faces tilt steeply lakeward instead of puffing out like convex blisters).
        const stepBias=smooth(-128,-178,off)-.55*smooth(-108,-68,off)
        const cragRib=scar*(2.8+2.2*(noise(r.s*.026,off*.030)-.35))*stepBias
        const sculpted=r.h+primaryRidge+knoll+outerRidge+cragRib
        q.y=mix(q.y,sculpted,baySpan*westSlope)
        const cover=baySpan*smooth(-14,-42,off)*smooth(-1480,-880,off)
        // Keep the forested mountain floor dark mossy woodland humus (low rock),
        // exposing stratified weathered limestone clearly on bedded cliff faces.
        const scarMask=smooth(.20,.46,scar)
        q.grove=max(q.grove||0,cover*(1-scarMask))
        q.rock=mix(q.rock,mix(.08,.98,scarMask),cover)
      }
      return dx
    }
    if(off<3.45||off>reach)return dx
    const influence=band(line.from-94,line.from-5,line.to+5,line.to+94,r.s)*smooth(3.43,3.634,off)
    if(!influence)return pass?dx*(1-apronHeight(r,off,q)):dx
    if(r.s!==last){
      if(pass)profile=contour(r)
      else bank=section(r.s)
      last=r.s
    }
    let y=pass?saddle(r,off,q,profile):shore(r,off,bank,q)
    const near=closest(r.x+off,r.s)
    if(near){
      const e=near.dist-(near.side>0?(pass?layby(near.u):apronWidth(near.u)):0)
      const t=smooth(pass?44:21,compact?10.5:8.4,e)
      // The shore and street furniture share the fixed village survey.
      // Its soil cannot drift with the unwrapped highway odometer.
      const pad=near.h-.236+(noise(off*.48,(pass?r.s:r.d)*.48)-.61)*.116
      const rise=pass&&!compact?snowToe(e,near.u,near.side):max(0,e-(compact?9.5:7.5))
      // Break up the top of a road cut. A constant 45 degree batter
      // would leave a perfectly straight join with the windblown snow.
      const rib=pass?.69*(noise(r.s*.163,(off-r.s*.279)*.167)-.5)+
        .472*(noise(r.s*.384,off*.371)-.5):0
      const face=rise*(1+rib*smooth(0,8,rise))
      const wall=pad+(pass&&!compact?snowCut(y-pad,face):clamp(y-pad,-face,face))
      y=mix(y,wall,t)
      if(!pass&&near.side>0){
        // The turf abuts the outside of the gravel lip. Keep the
        // existing grade under both lanes so neither seal can flicker.
        const lip=max(band(1,14,77,117,near.u),band(1,11,71,99,line.length-near.u))
        const verge=lip*band(2.9,4.01,7.2,10,e)
        const tuft=noise(r.d*1.4,off*.71)-.5
        y+=verge*(.153+.084*tuft)
        // The sign sits on compacted dirt almost flush with the
        // outside shoulder. Avoid a trench across the two post shadows.
        const path=band(8,15,42,54,near.u)*band(2.63,3.26,3.96,4.86,e)
        if(off>4.3)y=mix(y,near.h-.077+.047*tuft,path)
        const port=band(370,398,900,935,near.u)
        y=mix(y,min(y,near.h-.32-smooth(5.8,10.43,e)*5.31),port)
        q.wet=max(q.wet,smooth(5.53,3.7,y)*port)
      }
      if(pass){
        if(near.side<0)y=snowSpur(y,pad,near.u,e)
        const view=band(1287,1331,1413,1457,near.u)
        const apron=smooth(near.side<0?19:39,near.side<0?13:24,e)
        y=mix(y,pad+max(0,e-6)*.012,view*apron)
        if(near.side>0&&view){
          // Above the car park the snow line is cut by short flutes.
          // Use an asymmetric edge so the hut sits below a natural
          // shoulder rather than a single continuous vertical wall.
          const flutes=2.1*(noise(e*.078,r.s*.099)-.42)+
            1.13*(noise(e*.249+r.s*.185,r.s*.309)-.49)
          y+=view*band(23,29,48,58,e)*flutes*1.67
        }
      }
      q.rock=mix(q.rock,pass?.51:.28,t)
      q.wet*=1-t
      q.cleared=e<7.15
    }
    // Keep a compacted slope under the verge. At the first pass
    // split the wider cut would otherwise leave a vertical slot between
    // two adjacent strips of asphalt.
    if(pass&&off<11)y=max(y,r.h-.16-.49*max(0,off-3.46))
    const strength=influence*smooth(reach,reach-54,off)
    q.y=mix(q.y,y,strength)
    // Retire overhang displacements together with their old height.
    return dx*(1-strength)*(pass?1-apronHeight(r,off,q):1)
  }
  function clear(x,s,margin=0,apron=32){
    const p=closest(x,s)
    if(!p)return false
    if(!pass&&p.u>365&&p.u<798&&p.dist<(p.side<0?81:18)+margin)return true
    if(pass&&p.u>1310&&p.u<1415&&p.dist<(p.side>0?apron:14)+margin)return true
    return p.dist<5.85+margin+(pass&&p.side>0?layby(p.u):0)
  }
  function mouth(s){
    return atFork(line.turn,s-line.lap*LENGTH)
  }
  // Concentrate the extra columns on the upper switchback. With a
  // 16-bit ground mesh, extending them into the other tiles would
  // resample the contact surface under the main road and its rocks.
  const extra=[],lip=[]
  const upperStart=pass&&!compact?Math.floor(line.at(1100).s/TILE):Infinity
  const upperEnd=pass&&!compact?Math.floor(line.at(1320).s/TILE):-Infinity
  const upper=tile=>tile>=upperStart&&tile<=upperEnd
  function offsets(original){
    const out=[]
    // Preserve all common vertices. A regular grid lets the existing
    // terrain, sun and visibility passes see the same cut surface.
    for(let i=0;i<original.length;i++){
      const x=original[i],y=original[i+1]
      out.push(x)
      if(x<23||x>=reach||y==null)continue
      // The upper snow cut crosses the 213..252 m terrace. Keep
      // every existing cross-section knot and split each 3.25 m
      // interval in three so the banks resolve in both axes.
      const fine=upper(id)&&x>=213&&y<=252
      const n=ceil((y-x)/(compact?5.48:3.72))*(fine?3:1)
      for(let k=1;k<n;k++){
        if(fine&&k%3){
          const l=out.length-k%3
          lip.push([out.length,l,l+3,(k%3)/3])
        }
        extra.push([out.length,out.length-k,out.length-k+n,k/n])
        out.push(mix(x,y,k/n))
      }
    }
    return out
  }
  function seam(ground,cols,rows){
    // Keep the surveyed cornice intact in both shadow cascades. On
    // either side the terrain can still use the regular coarse pitch.
    if(upper(id)){
      const from=max(0,Math.floor((line.at(1177).s-start-7)*rows/TILE))
      const to=min(rows,Math.ceil((line.at(1317).s-start+7)*rows/TILE))
      if(from<to)ground.snowRows=new Uint16Array([from,to])
    }
    for(const end of [0,1]){
      const next=id+2*end-1
      const edge=!turnForTile(next)?extra:!upper(next)?lip:null
      if(!edge?.length)continue
      const base=cols*rows*end
      for(const [n,i,j,k] of edge)for(let dim=0;dim<2;dim++){
        const p=ground.p
        p[3*(base+n)+dim]=mix(p[3*(base+i)+dim],p[3*(base+j)+dim],k)
      }
    }
  }
  const talus=pass?(contact,marks,debris)=>scree(start,contact,clear,marks,debris,compact):null
  const trees=pass?(base,ground,plant,shrubs,marks)=>treeLine(start,base,ground,plant,clear,shrubs,marks,compact):null
  return {line,start,pass,grade,clear,mouth,offsets,seam,talus,trees}
}

const lanes=[-6.15,-4.21,-3.65,-3.47,-3.25,-1.63,0,1.63,3.12,3.25,3.47,3.65,4.21,6.15]
function height(off){
  const d=abs(off)
  if(d<3.64)return sealHeight(off)
  return d<4.5?-.041-.093*(d-3.65):-1.14
}
function row(p,line,buffer,base){
  const end=min(p.u,line.length-p.u)
  const taper=end<105
  const main=taper?route(p.s):null
  const separation=taper?p.x-main.x:100
  // Clip to the existing main strip. The inner edge of this slip
  // meets the outer white line with no coplanar overlapping pavement.
  let boundary=-99
  if(separation<12){
    boundary=(forkSeam-separation)/p.nx
    for(let n=0;n<3;n++){
      const at=lanePosition(p,boundary)
      boundary+=(route(at.s).x+forkSeam-at.x)/p.nx
    }
  }
  const start=buffer.p.length/3
  const pass=line.turn.id==='pass',bay=pass?layby(p.u):apronWidth(p.u)
  const thaw=pass?smooth(37,98,end):0
  const runoff=.16+.65*noise(p.u*.036,5.72)+.25*noise(p.u*.236,4.52)
  const village=pass?0:band(350,378,773,808,p.u)
  // The finer village surface ends at the last garden. Centre paint
  // resumes a little later, beyond the narrow tree-lined pier.
  const pier=pass?0:band(773,786,824,854,p.u)
  // Fold the last gravel chord under the inner edge as the two roads
  // meet. A broad submerged skirt here used to surface as a triangular
  // tooth whenever a row was clipped to the through carriageway.
  const fold=pass?0:smooth(113,78,end)
  for(const off of lanes){
    const lip=off< -3.65?mix(off,off< -5?-3.92:-3.76,fold):off
    const x=max(lip,boundary),extra=off>=3.25?bay:0,at=lanePosition(p,x+extra)
    let y=p.h+(pass&&extra&&x<=3.65?sealHeight(x+extra):height(x)-min(.09,extra*(pass?.021:.012)))
    // Blend the gravel lip into the grass outside the Porto Lario Y.
    // Leave the running surface and its seam with the main road fixed.
    if(!pass&&end<103&&x>3.65){
      const grain=noise(p.u*.92,.1)
      const drop=mix(.188+.176*grain,.052+.056*grain,band(8,15,42,54,p.u))
      y-=drop*band(0,12,75,103,end)*smooth(3.65,4.21,x)
    }
    if(off< -5&&fold&&x< -3.76)y=p.h+mix(-1.14,height(x),smooth(lip,-3.76,x))
    if(separation<14){
      const r=route(at.s)
      const d=at.x-r.x
      y=mix(r.h+sealHeight(forkSeam)+.007,y,smooth(3.43,6.93,d))
      // Bury the beginning of the loose gravel behind the main lip.
      // Applying this after the level blend avoids a rectangular shelf
      // at u=0. The shared running surface keeps its original height.
      if(!pass&&p.u<17&&off>3.47){
        const skirt=smooth(3.47,4.21,off)
        const drop=.246+.149*noise(p.u*.91,.57)
        y-=skirt*drop*smooth(17,1,p.u)
      }
    }
    buffer.p.push(at.x,y,base-at.s)
    buffer.uv.push(x+extra,p.u)
    // The first unit retires the road markings. The second blends in
    // the finer binder once the kerbs have closed around the road.
    const fork=max(village*2,pier,smooth(x<0?12:6.4,x<0?6:2.2,separation))
    // Ploughed snow melts at the edge and runs downhill in short
    // ribbons across the seal. Preserve an independent, signed width.
    const distance=abs(x)-extra
    const water=thaw*runoff*(.335+.585*smooth(2.49,3.69,distance))
    buffer.state.push(water,(pass?-8:0)-(off>0?bay:0),0,-fork)
  }
  return start
}
export function slip({line,start}){
  const {points}=line,buffer={p:[],uv:[],idx:[],state:[]}
  let previous=-1
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    const station=.5*(a.s+b.s)
    if(station<start||station>=start+TILE){previous=-1;continue}
    const l=previous<0?row(a,line,buffer,start):previous
    const r=previous=row(b,line,buffer,start)
    for(let j=0;j<lanes.length-1;j++){
      const x=l+j,y=r+j
      buffer.idx.push(x,x+1,y,y,x+1,y+1)
    }
  }
  if(!buffer.idx.length)return
  if(buffer.p.length/3>65535)throw Error('Slip exceeds 16-bit terrain indices')
  const {p,uv,idx,state}=buffer
  const out={p:new Float32Array(p),uv:new Float32Array(uv),idx:new Uint16Array(idx),state:new Float32Array(state)}
  out.n=normals(out)
  out.bounds=extent(out.p)
  return out
}
