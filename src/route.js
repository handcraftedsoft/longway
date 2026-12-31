import {lastMatch} from './platform.js'
import {capes,strand,inlet} from './littoral.js'
import {smooth,clamp,mod,band,mix,noise,hash} from './math.js'
export * from './math.js'
import {layers} from './strata.js'
/** Coordinates are metres. Route station increases towards -Z. */
export const LENGTH = 32400, CRUISE = 18, TILE = 180, LANE = 1.63
// Influence of the maritime climate on the forest, shingle and tideline.
export const coastDrop=d=>band(18420,21180,29030,31900,d)
// These profiles also run in the vertex shader so exposed bedrock and
// the ground underneath it use the same snow line on every lap.
export const snowCover=(d,envelope=band)=>envelope(10390,11890,14430,16090,d)
export const waterfallMist=(d,envelope=band,maximum=Math.max)=>maximum(
  envelope(6760,6900,7080,7280,d),envelope(12840,12980,13160,13370,d),
  envelope(18160,18300,18480,18680,d))
export const coastal=(d,envelope=band)=>envelope(19600,22200,29800,32350,d)
export const forestCover=(d,envelope=band)=>envelope(14300,16900,19800,22700,d)
export const lakeside=(d,envelope=band)=>envelope(3650,5150,9370,10870,d)
// Stations of the abutments, channel waterline and flow direction. The
// vertical curves are surveyed independently of the river's wet width.
// grade = deck datum, approach lengths and the two terrace heights.
export const crossings = [
  {from:2744,to:2872,water:2.2,span:480,flow:1,outwash:true,braided:true,grade:[5.67,270,202,5.25,1.59]},
  {from:8176,to:8304,water:4.1,span:380,flow:1,braided:true,grade:[7.68,214,286,2.9,5.65]},
  {from:17684,to:17828,water:87,span:428,flow:-1,gorge:true,grade:[97.6,262,224,0,3.1]},
  {from:25208,to:25368,water:-.6,span:435,flow:-1,estuary:true,grade:[8.6,400,410,0,0]},
  {from:2072,to:2144,water:3.1,span:346,flow:1,arches:[20,32,20],pier:1.19,grade:[10.9,223,165,4,2.2]},
  {from:11560,to:11664,water:57,span:316,flow:-1,arches:[24,28,28,24],pier:1.38,walk:true,grade:[69.9,224,376,4.3,0]},
  {from:16840,to:17056,water:99,span:398,flow:-1,gorge:true,arches:[24,32,32,40,32,32,24],pier:1.87,grade:[118.7,415,230,0,5.2]}
]

// The deck is level. A shallow vertical curve over each shingle terrace
// falls into it with zero slope and joins the previous road tangentially.
function alongRiver(c,d,h){
  const [deck,before,after,inlet,outlet]=c.grade
  const distance=Math.max(c.from-d,d-c.to)
  if(distance<=0)return deck
  const incoming=d<c.from,t=distance/(incoming?before:after)
  if(t>=1)return h
  const hump=4*t*(1-t)
  return mix(deck,h,t*t*(3-2*t))+(incoming?inlet:outlet)*hump*hump
}
export const cataracts=[
  {s:6970,height:85,width:8.34,bend:-1.26},
  {s:13054,height:104,width:6.83,bend:2.63},
  {s:18408,height:66,width:10.4,bend:-2.19}
]
export const tunnels=[[12084,12235],[18882,18986],[28215,28322]]
// Boats, their waterline shadows and the village paving are surveyed
// together in world coordinates. Keep both junctions and the intervening
// bend on that survey, just like the bridges.
export const harbourRange={from:5460,to:6440}
// Reserve tangent run-ins on both sides of each fixed civil structure.
// The road can take a different line between landmarks on every lap.
const fixed=[
  ...tunnels,
  [harbourRange.from,harbourRange.to],
  ...cataracts.map(c=>[c.s-112,c.s+112]),
  ...crossings.map(c=>[c.from-165,c.to+165])
]
function freedom(d) {
  let weight=1
  for(const [a,b] of fixed){
    if(d<a-876||d>b+876)continue
    weight*=smooth(163,864,Math.max(a-d,d-b))
  }
  return weight
}
export const originAt=s=>Math.floor((s+900)/1800)*1800
export const chapters = [
  {name:'Tasman Valley',start:0, altitude:618},
  {name:'Lake Pūkaki',start:5400, altitude:524},
  {name:'Glacier Pass',start:10800, altitude:1370},
  {name:'Silver Forest',start:16200, altitude:775},
  {name:'West Coast',start:21600, altitude:27}
]
export const chapterAt=s=>lastMatch(chapters,c=>mod(s,LENGTH)>=c.start)
export const TAU=2*Math.PI
// Nine kilometres is both a whole number of 1.8 km rebases and
// an integer repeat for all scales specified in cycles per km.
export const UV_SPAN=9000
export const surveyOrigin=origin=>mod(origin+UV_SPAN/2,UV_SPAN)-UV_SPAN/2
export const phaseRate=k=>TAU*Math.round(k*UV_SPAN/TAU)/UV_SPAN
const {sin,cos,abs,floor}=Math
// Long bends and fine steering corrections are different scales. The envelope
// goes to zero at the join, so a new traverse has a continuous tangent.
// A traverse carries its lateral excursion, turning rate and rise.
// Leave the civil works and scanned harbour on their surveyed tangents.
// The first and second derivatives ease to zero at both tie-ins.
const traverses=[
  [432,1910,12.5,.023,2.4], [2225,2630,12,.0223,1.8], [2972,5265,12.3,.0224,2],
  [7194,8040,12,.023,1.15], [8408,11425,4.1,.026,1.85], [12382,12892,12,.0226,1.85],
  [15930,16760,9,.021,1.45], [17182,17585,10,.021,1.6], [19087,20990,4.1,.0241,1.95],
  [22264,25000,13,.024,.75], [25535,28030,10.4,.0221,.95], [28491,32220,12.7,.0219,1.3]
]
const reach=new Array(LENGTH/TILE)
for(const [start,end,width,rate,rise] of traverses){
  const span={start,end,width,rate,rise,phase:width<5?0:TAU*hash(start)}
  for(let id=floor(start/TILE);id<=floor(end/TILE);id++)reach[id]=span
}
export function route(s) {
  const d=mod(s,LENGTH), lap=floor(s/LENGTH), p=d/LENGTH*TAU
  const coast=coastal(d)
  const lake=lakeside(d)
  const alpine=band(8900,11040,14750,16800,d)
  const wood=forestCover(d)
  const v=hash(lap)*8*band(850,3500,29800,32200,d)
  const cape=coast>0?capes(d):null
  const beach=cape?.beach||0
  const turns=.12+.52*lake+alpine+wood*.79+coast*(.62-.28*beach)
  const free=v?freedom(d):0
  const line=angle=>28*sin(36*p-.48+angle)+11*cos(61*p+.33*angle)+2.2*sin(113*p+angle)
  let x=3150*band(4600,13800,15200,23400,d)+6*sin(p*11-.82)+5*cos(p*16)+turns*mix(line(0),line(v),free)+(cape?.x||0)
  // A pair of moraine terraces, then the lower ribbon of alluvial land
  // near the inflow. Keep the abutments and the waterfall at water level.
  const terrace=lake>0?band(4040,5410,5860,6800,d)*26+
    band(7120,7540,7660,8110,d)*11+band(8590,9480,9630,10450,d)*21:0
  const hill=10+terrace+band(8930,14300,15700,20700,d)*144+coast*13+
    (1-lake*.76)*(1.8*sin(p*33)+1.1*cos(p*44)+.27*sin(p*94)+.085*sin(p*142))+
    (alpine+wood+coast)*4.8*mix(cos(p*18),cos(p*18+.33*v),free)
  let h=cape?mix(hill+cape.crest,6.95+.221*(hill-23.),cape.low):hill
  const section=reach[floor(d/TILE)]
  if(section&&d>section.start&&d<section.end){
    const {start,end,width,rate,rise,phase}=section
    const u=d-start,k=Math.min(1,u/180,(end-d)/180)
    const w=k*k*k*(10+k*(-15+k*6)),t=u*rate
    x+=width*w*(sin(t+.39*sin(t*.31+phase)+phase)+.193*cos(t*.614-phase))
    h+=rise*w*(sin(t*.707-1.5+phase)+.23*sin(t*.29-phase))
  }
  let crossing=null,bridge=0
  for(const c of crossings){
    if(d>=c.from-c.grade[1]&&d<=c.to+c.grade[2])h=alongRiver(c,d,h)
    if(d<c.from-228||d>c.to+228)continue
    crossing=c
    bridge=band(c.from,c.from+13,c.to-13,c.to,d)
  }
  let tunnel=0,lamps=0,notch=0
  for(const [a,b] of tunnels){
    if(d<a-150||d>b+140)continue
    notch=band(a-150,a+13,b-11,b+140,d)
    tunnel=band(a,a+7,b-7,b,d)
    lamps=band(a-65,a-16,b+7,b+58,d)
  }
  const falls=waterfallMist(d)
  const snow=snowCover(d)
  // Alternate tightly cut notches and the open floors of hanging valleys.
  // The same exposure controls earthworks, bare rock and the scree fans.
  const opening=alpine===0?0:Math.max(
    band(10510,10955,11227,11630,d),
    band(12224,12432,12685,12970,d),
    band(13160,13480,14992,15387,d))
  const escarpment=alpine*(1-opening)
  const outcrop=alpine*Math.max(.045,1.-.964*opening)
  const pasture=lake>0?Math.max(band(3700,4190,4720,5060,d),
    band(5140,5510,6250,6740,d),band(7250,7420,7450,7520,d)*.26,
    band(7560,7880,8510,8850,d),band(8720,9120,9580,10150,d)):0
  const bluff=lake*(1.-pasture*.93)
  const fans=lake>0?Math.max(band(3800,4190,4550,5010,d)*166,
    band(5170,5720,5940,6320,d)*81,band(5970,6270,6410,6800,d)*52,
    band(7070,7420,7540,7700,d)*5,band(7640,7920,7950,8130,d)*54,
    band(8304,8490,8640,8950,d)*113,band(8920,9370,9790,10340,d)*117):0
  const shore=(cape?.shore||0)+fans*(.723+.534*noise(d*.0067,68.2)+.103*sin(d*.033))
  const left=Math.max(.84*outcrop,bluff*.61,falls,(.87-coast*.59)*notch,wood*.16)
  const estuary=band(24880,25127,25450,25705,d)
  const right=(1.-.831*estuary)*Math.max(alpine*(.098+.17*opening+.32*band(14451,14680,14807,15111,d)),.85*notch,wood*.16,coast*(.79-.695*beach)*(.713+.367*noise(.0034*d,13.52)))
  const cataract=falls>0?cataracts.find(c=>abs(c.s-d)<94):null
  return {s,x,h,coast,lake,alpine,wood,snow,d,bridge,crossing,tunnel,lamps,falls,cataract,v,opening,escarpment,left,right,notch,pasture,bluff,shore,beach}
}
export function frame(s) {
  const a=route(s-.5), b=route(s+.5)
  return {...route(s),yaw:-Math.atan(b.x-a.x),pitch:Math.atan2(b.h-a.h,Math.hypot(b.x-a.x,1))}
}
export function bend(distance,seed) {
  const original=.242*distance+Math.sin(distance*.019+seed)*smooth(0,142,abs(distance))*36+
    6.22*sin(distance*.083)+2.09*sin(distance*.131)
  // The broad fans wander on a gentler gradient than the bedrock
  // channels. Turn their distributaries through several deck lengths.
  if(seed===crossings[0].from||seed===crossings[1].from){
    const side=seed===crossings[0].from?1:-1
    const x=distance
    return .205*x+side*(7.3*sin(.018*x)+2.11*sin(.047*x))+
      smooth(54,280,abs(x))*24*sin(.0127*x+seed)
  }
  // Below the forest bridge the reach turns back on itself behind a
  // granite spur. Water, standing waves and both banks follow this bend.
  if(seed===crossings[3].from&&distance<0){
    // The feeder disappears behind its inner point, well before the
    // river mesh meets the valley wall.
    const a=-distance
    const inlet=132*smooth(39,216,a)-267*smooth(210,422,a)-11*sin(.057*a)
    return mix(original,inlet,smooth(47,163,a))
  }
  if(seed!==crossings[2].from)return original
  const a=abs(distance)
  const bend=89*smooth(86,218,a)-188*smooth(206,334,a)+12*sin(.067*a)
  return mix(original,Math.sign(distance)*bend,smooth(111,209,a))
}
// Gravel shoulders broaden at informal pull-offs on old terraces.
// Fade to the kerb at abutments. One survey determines the grading,
// aggregate margin, post positions and the limit of new plant growth.
export function rightTurnout(d){
  if(d<941||d>31344)return 0
  if(d<16100)return Math.max(band(941,992,1067,1104,d),band(3610,3660,3736,3811,d),
    band(5476,5542,5685,5764,d),band(7876,7922,7978,8041,d))
  return Math.max(band(17124,17195,17321,17394,d),band(24360,24412,24540,24617,d),
    band(31084,31140,31268,31344,d))
}
// The right-hand bays on the open road have enough graded gravel to
// take two tyres. The lake tongues share space with a junction and the
// flared ends of the barrier. Leave their steering limits untouched.
export const gravelBay=d=>d>5200&&d<8100?0:.962*rightTurnout(d)
export function verge(r,side){
  const d=r.d
  if(r.bridge||r.lamps>.89)return 3.86
  const coast=(side<0&&r.coast>.21&&r.beach<.55)||(side>0&&r.lake>.52&&r.shore<45)
  const wide=(1.-r.snow)*(1.-r.notch)*smooth(0,78,r.crossing?Math.max(r.crossing.from-d,d-r.crossing.to):90)
  const limit=coast?.063:(1.-(side<0?r.left:r.right))*.84
  const lane=noise(r.s*.0046,side*31.76)
  const area=side<0?Math.max(band(198,253,334,389,d),band(2320,2367,2450,2505,d),band(5223,5286,5389,5499,d),
    band(16772,16839,16901,16958,d),
    band(23100,23183,23218,23296,d),band(27168,27216,27326,27403,d),
    band(28878,28945,29001,29065,d)):
    rightTurnout(d)
  const turnoff=area*(3.09+lane*.84)
  return 4.14+wide*(.136+limit*(turnoff+lane*.879+.207*noise(r.s*.152,side*3.4)))
}
// Two saddles break the short granite shoulder above the forest road.
// Both stem placement and the exposed rock use the same longitudinal
// profile so a trunk cannot stand on the vertical face of the cut.
export function graniteCut(d){
  if(d<=19565||d>=19901)return 0
  const gap=.72*band(19686,19713,19719,19739,d)+.52*band(19791,19801,19807,19822,d)
  return band(19565,19674,19831,19901,d)*(1.-gap)
}
export function graniteFoot(s){
  return 6.47+1.74*noise(.037*s,3.62)+.4*noise(.119*s,1.)
}
// Water surface and land are cut from the very same cross-section.
export const benchEnd=19
export function section(r,off,graded=true){
  const a=abs(off), s=r.s
  const rim=smooth(3.58,5.28,a)
  const x=off+r.x
  const fresh=off>0&&r.lake>0
  const fan=fresh?r.shore:0
  const wet=fresh?r.lake*smooth(fan*.41,fan*.942+4.,a):
    r.coast*(off<0)*(1-r.notch*smooth(126,44,a))
  const rock=off<0?r.left:r.right
  const n0=noise(x*.0028,s*.0027)
  const n1=noise(x*.019,s*.013)
  const n2=noise(x*.084,s*.092)
  const n3=noise(x*.46,s*.54)
  const sweep=r.snow?noise(.16*(a-.076*s)+n1*.17,s*.032):.5
  const plough=smooth(3.69,4.6+.65*n2,a)*smooth(9+2*n1,4.6,a)
  const snowdrift=r.snow*(1.-r.lamps)*(.81*plough*(.22+.93*n2+.225*n3)
    +smooth(4.65,9.3,a)*smooth(38,8.9,a)*(.83*sweep+.515*n2+.052*n3))
  const pull=(a<16||fresh&&fan>0)&&a>3.55?Math.max(0,verge(r,Math.sign(off))-4.41):0
  const shoulder= -.052*rim-.183*smooth(4.7+pull,7.6+pull,a)+.175*smooth(7+pull,14+pull*.48,a)+snowdrift
  const variation=(n3-.47)*(.046+.152*smooth(4.47+pull,6.56+pull,a))*rim*smooth(46,19,a)+
    (n2-.48)*.98*smooth(4.8+pull,14,a)*smooth(141,48,a)+
    (n1-.49)*4.4*smooth(6,70,a)*smooth(458,175,a)+(n0-.53)*45*smooth(10,380,a)
  // Broad ribs are continuous along strike. Reduce the bandwidth in
  // proportion to the ground grid pitch. Short waves on coarse, distant
  // terrain otherwise turn each sample into an implausible vertical fin.
  const worn=smooth(26,89,a)
  const folded=noise(.0061*s+.0034*x,.0053*x-.002*s)
  const plate=mix(n1,.5*folded+.27*n1+.23*n0,worn)
  const breakage=mix(n2,.47+.135*(n1-.47),worn)
  const wall=smooth(9+6*n0,80+n1*10,a)*rock
  const knoll=(.137+.78*plate+.33*folded+.145*breakage)*wall*66+
    (15+73*n0+15*folded)*rock*smooth(51,432,a)
  // Glacial wall eroded along dipping hard strata. Bias towards the cliff
  // on the inland side. Vary its setback over tens of metres.
  const ledge=rock*(.28+.92*noise(s*.012,.061*off/(1.+a*.017)))
  const ramp=6.27+n1*5.43+n2*1.12
  const grain=mix(n3,.51,smooth(14,30,a))
  const stone=rock*smooth(5.9+n1*1.7,16.5+5*n0,a)*(3+7*plate+1.8*grain)
    +ledge*(11+plate*11+4.2*breakage)*smooth(ramp,ramp+5.7+6*n0,a)
  const ridge=rock*(.58-abs(breakage-.58)*2.1)*smooth(6.5,34,a)*(7+grain*9)
  const aspect=off<0?1:-1
  const moraine=r.opening*smooth(5,109,a)*(smooth(17,229,a)*
    (67*n0+38*folded+9*plate-31)-5.5*aspect-1.5)
  const swale=r.opening*smooth(6,42,a)*smooth(389,39,a)*(7.5*plate+3.8*folded-4.)
  const outwash=r.opening>0?noise(.019*x+.012*s,.039*s-.008*x):.5
  const shelf=r.opening*smooth(8,58,a)*smooth(430,145,a)*(
    6.37*smooth(.41,.693,.68*n1+.32*outwash)-3.25+3.54*(n1-.52)+1.62*(breakage-.52))
  const bottom=(off>0?4.1:-.6)-r.h-1.25-n1*3.3-smooth(23+fan,147+fan,a)*19
  // Debris comes to rest in the sheltered angle under the cutting.
  // The lip varies along the road and dies away as the face steepens.
  let talus=0
  if(rock>.14&&a>4.77&&a<24){
    const basin=noise(.023*s+.012*a,4.376)
    const toe=5.04+2.41*basin+.49*n2+.145*n3
    const angle=.278+.429*basin+.108*n2
    const scatter=.141*(n3-.51)+.194*(n2-.55)
    const wedge=Math.max(0,angle*(a-toe)+scatter)
    const debris=wedge-smooth(5.41,10.41,a)*.57*Math.max(0,stone)
    talus=smooth(.14,.63,rock)*smooth(19,10.,a)*Math.max(0,debris)
  }
  let land=shoulder+variation+stone+knoll+ridge+moraine+swale+shelf+talus
  // The grade above the cutting used to inherit one horizon from the
  // road cross section. Break it into spurs and hollows across the hill.
  // Work on the high ground before the river and estuary cut their beds.
  if(off>36&&off<734&&(r.coast||r.wood)){
    const exposed=Math.max(r.coast,r.wood*.81)*smooth(36,108,off)*smooth(734,428,off)*smooth(6,37,land)
    const dip=x+.27*s+36*folded
    const spur=noise(.0091*dip,.0043*s-.0016*x)
    const gully=noise(.0183*x-.0036*s,.0078*s+.27*spur)
    const hollow=smooth(.189,.018,abs(spur-.45))
    land+=exposed*(25*(spur-.51)+15*(gully-.49)+8*(n1-.47)-15*hollow)
  }
  // Seen from above, the outer columns can form a second, level
  // skyline. Use broad folds here where columns are 100–290 m apart.
  if(off>370&&off<1480&&r.coast){
    const inland=r.coast*band(370,578,950,1480,off)*smooth(9,47,land)
    const range=noise(.0027*x+.0007*s,.0038*s-.0009*x)
    const saddle=noise(.0017*x-.0021*s,.0054*s+.0019*x)
    const spur=noise(.0037*x+.0015*s+.4*range+9,.0075*s-.0015*x+.61*saddle)
    land+=inland*(56*(range-.47)+39*(saddle-.52)+48*(spur-.52))
  }
  // Walls of the hanging valleys. Radial drainage flares into aprons
  // near the foot of the slope and exposes bedrock above them. Keep
  // the smallest gullies on the more closely sampled part of the grid.
  let crags=0
  if(r.alpine>0&&a>24&&a<790){
    const exposed=r.alpine*smooth(24,178,a)*smooth(790,389,a)
    const dip=s+.312*x+39.*(folded-.5)+15.*(n0-.5)
    const shoulder=noise(.0117*dip,.006*x+.0027*s)
    const joint=noise(.0203*dip-.0037*x,.0091*x-.0012*dip)
    const fine=smooth(402,144,a)
    const channel=abs(joint-.453)
    const chute=1.-smooth(.029,.238,channel)
    const crown=smooth(.32,.74,.64*shoulder+.64*channel+.15*plate)
    const flow=noise(.029*s+.0083*x+.631*joint,.014*x+.025*dip)
    const ribs=22*(shoulder-.47)+17*(crown-.36)+12*(plate-.451)
    const gouge=(8.7+8.6*folded)*chute*(.46+.54*smooth(71,349,a))
    const fluting=fine*(9.72*(flow-.516)-5.73*smooth(.216,.023,abs(flow-.714)))
    const limit=band(9908,10453,15741,16530,r.d)
    const weight=limit*exposed*(.493+.434*r.opening+.233*rock)
    land+=weight*(ribs+fluting-gouge)
    crags=weight*(.09+.46*crown+.37*chute)
  }
  if(a>105&&(r.d<5260||r.d>31500)){
    const foreland=smooth(105,367,a)*smooth(904,526,a)*
      (smooth(5260,3610,r.d)+smooth(31500,32380,r.d))
    const scar=noise(.0084*s-.00181*x,.0041*x+.00164*s)
    const ridge=1-2*abs(noise(.013*s-.0034*x,n0*.72+.00487*x)-.44)
    land+=foreland*(15.75*(scar-.53)+7.71*(ridge-.57)+3.14*(n1-.52)-2.21)
  }
  // Forested granite shoulders above the river. Keep the relief
  // continuous across the two tiles outside the limits of the channel.
  if(r.d>16900&&r.d<18273&&a>34&&a<878){
    const t=smooth(34,231,a)*smooth(878,540,a)*band(16900,17507,17928,18273,r.d)
    const block=noise(x*.0086+s*.0023,s*.00791)
    const crest=1.-2.*abs(noise(s*.0059,x*.0046+.286*folded)-.5)
    const ridge=38*(plate-.44)+28*(block-.54)+11*(n1-.48)
    const spur=smooth(.193,.861,crest)*(39.+52.*folded)
    const grade=off<0?.18+.545*smooth(197,467,a):.058+.261*smooth(334,520,a)
    land+=t*grade*Math.max(-2.,spur+ridge+7.)
  }
  if(fresh&&fan>0){
    // A gravel parking strip has the same camber as the road, including
    // its full widened shoulder. The drop to the water starts behind it.
    const lip=4.84+pull+.94*n1
    const u=Math.max(0,a-lip)
    const slope=u/(21.+fan*.94)
    const lead=1.-Math.exp(-slope*2.39)
    const drop=(4.1-r.h)*lead*.954
    // Successive high stands of the lake leave shingle steps, cut
    // by small streams. Let projecting prows alternate with inlets.
    const toe=r.h+drop-4.1
    const bars=noise(.036*s+.009*x,.066*x-.023*s)
    const bow=noise(.0087*s,.031*x+.008*s)
    const channel=1.-smooth(.059,.231,Math.abs(bars+.17*n1-.526))
    const bench=1.687*smooth(.52,1.87,toe)*smooth(7.4,2.,toe)
    const wash=1.91*(n2-.45)+4.93*(n1-.44)+4.5*(folded-.42)
    const ledges=2.8*noise(s*.016+a*.022,22.65)
    const beach=smooth(9.1,.0,toe)
    const debris=(wash+ledges-2.97)*(1.-.38*beach)+
      3.21*(bars-.413)+3.41*(bow-.537)+.64*(n3-.473)-.881*channel+.66*bench
    const bank=drop+debris*smooth(1.63,23,u)
    land=mix(land,bank,smooth(.0,6.26,u)*smooth(5,28,fan))
  }
  let hillside=0
  if(off<0&&r.lake>0&&a>5.18){
    // Only the strip near the water follows the road engineer's grade.
    // The uncut slopes are older, fluted moraine and slumped material
    // under steep outcrops. Shallow gullies link up on the way downhill.
    const t=r.lake*smooth(5.18,43,a)*smooth(778,254,a)
    const dip=s+.31*off+77*folded+28*n1
    const face=noise(.0064*dip,.0061*x)
    const buttress=noise(.0107*dip-.0037*x,.0042*x+.0039*s)
    const ridge=1.-2.*abs(noise(.0227*dip,.0087*x)-.5)
    const runnel=abs(noise(.041*s-.0157*a+1.47*n1,.0152*x)-.53)
    const swale=smooth(.179,.013,runnel)
    const spur=(ridge-.5)*9.92+(face-.51)*29+(buttress-.47)*21+8.7*(n1-.49)
    const foldedSlope=.181+.204*folded+.048*buttress
    const bed=Math.min(a,273)*foldedSlope+spur*(.46+.777*smooth(24,172,a))+
      (n0-.33)*48+13.84*(plate-.58)-.532*swale*Math.min(a*.135,13)
    const rib=9.*(n1-.46)+1.984*(n2-.43)-(2.46+2.72*ridge)*swale
    const dry=t*r.pasture
    land+=dry*(foldedSlope*Math.min(166,a)+.263*spur+rib)
    const above=r.lake*smooth(39,193,a)
    const deep=bed+(.39+buttress)*(24.*smooth(.266,.76,face)+14.*n1)*smooth(45.,175.,a)
    const foot=6.+Math.max(.0,deep-6.)*smooth(1130,498,a)
    land=mix(land,foot,above)
    // Tuck the underside of the roadside slope into the surveyed
    // spur. Contact with the verge stays on the fine local geometry.
    const survey=band(4102,4570,5108,5551,r.d)*smooth(83,273,a)
    land*=1.-.563*survey
    const bench=band(3800,4570,8220,9110,r.d)*smooth(81,251,a)*smooth(734,473,a)
    // Furrows no narrower than a few samples of the distant ground
    // mesh keep their silhouette when the closest tile changes.
    if(bench>0){
      const groove=noise(.031*off+.018*dip,.034*s+.009*off)
      land+=bench*(14.3*(n1-.46)+10.7*(groove-.491)+7.17*(ridge-.57))
    }
    hillside=t*(.234+.48*swale+.21*face+.357*(1.-r.pasture))
  }
  const margin=5.28+.384*fan+pull
  const foot=18+19*n0+4*n2+fan*1.14+(fresh?.858*Math.max(0,r.h-11):0)
  const shelfBreak=fresh?smooth(7.,48.,fan)*(7.1*(n1-.51)+18.3*(folded-.46)+4.13*(n2-.5)):0
  let bank=mix(land,bottom,smooth(margin,foot+shelfBreak,a)*wet)
  if(fresh&&a>7.1&&a<92&&r.d>6040&&r.d<8070){
    // On the narrow stretches the road follows the crest of a lateral
    // moraine. Washouts cut oblique gullies in the face. At the toe
    // the dislodged gravel projects a little way into the water.
    const crest=band(6040,6560,7580,8070,r.d)*smooth(28.,4.2,fan)
    const mask=crest*smooth(7.1+pull,15.1+pull,a)*smooth(92.,45.,a)
    const channel=noise(.043*s+.022*a+.44*n1,.019*a-.007*s)
    const wash=smooth(.168,.008,abs(channel-.448+.097*(n2-.5)))
    const ridge=noise(.016*s-.0048*a,.039*a+.011*s)
    const toe=4.1-r.h-bank
    const outwash=smooth(-4.6,.75,toe)*smooth(3.4,.41,toe)
    const bed=4.33*(ridge-.484)+1.68*(n2-.456)+.282*(n3-.38)
    const scour=wash*(1.26+.68*ridge)
    bank+=mask*(bed-scour+outwash*(.71*wash+1.84*ridge))
    hillside=mask*(.284+.575*wash+.174*(n2-.5))
  }
  if(off>18&&r.d>9560&&r.d<11105){
    // Across the upper delta the coarse roadside grid folds under
    // the surveyed moraine. Keep the outwash level with the lake
    // and vary the coast by channel. Hide the join below the bars.
    const w=band(9560,9910,10555,11105,r.d)
    const rib=noise(.00411*s+.012*x,.0023*x-.007*s)
    const flood=noise(s*.048+.013*x,.021*x-.012*s)
    const bend=28.*(rib-.48)+97.*(n0-.545)+13.3*(n1-.491)
    const u=a-92.-bend-23.*(flood-.571)+(r.d-10033.)*.184
    const shelf=4.1-r.h+2.46*(n1-.54)+2.91*(rib-.49)+3.71*(folded-.515)+.866*(flood-.513)
    const beach=shelf+12.*smooth(11.,-56.,u)+3.26*smooth(-38.,-49.,u)-5.27*smooth(26.,121.,u)
    const lobe=beach+smooth(9971,10433,r.d-bend)*(12.+17.5*folded+4.3*(n1-.418))
    const bar=4.1-r.h-11.+8.*(folded-.5)
    const gravel=mix(lobe,bar,smooth(148,314,a+.63*bend))
    hillside=smooth(4.,41.,a)*w*(.134+.731*smooth(.346,.71,flood*.31+folded*.67+.29*n1))
    bank=mix(bank,gravel,w*smooth(18.,99.,a))
  }
  if(off<0&&r.coast>0&&a>4.85){
    const tide=smooth(.344,1.,wet)
    if(tide>0)bank=mix(bank,strand(r,a,x,4.85+pull,land,n1,n2,n3),tide)
  }
  if(off>4.15&&off<615&&r.d>24741&&r.d<25834){
    const tidal=crossings[3]
    const axis=(tidal.from+tidal.to)*.5+bend(-a,tidal.from)
    if(abs(r.d-axis)<359.)bank=inlet(r,a,axis,bank,n1,n2)
  }
  // A medial moraine closes the head of the tributary. Without it the
  // regional valley floor drops below the stream outside the catchment.
  if(a>90&&(r.crossing?.arches||r.crossing?.outwash)){
    const c=r.crossing
    const crest=c.water-r.h+2.6+2.3*plate+2.1*n1+2*n3
    const ridge=band(90,185,c.span+18,c.span+166,a)*
      band(c.from-208,c.from-148,c.to+148,c.to+208,r.d)
    bank+=Math.max(0,crest-bank)*ridge
  }
  let lower=bank, gravel=0, river=0,bankRock=0
  if(r.crossing&&a<r.crossing.span) {
    const c=r.crossing,reach=(c.to-c.from)*.5
    const course=off*c.flow
    const meander=noise(course*.0067,c.from)*.38-.19
    const centre=c.from+reach+bend(course,c.from)
    const gorge=c.gorge?smooth(29.,102.,a):c.estuary&&off>0?.811*smooth(13,49,a):0
    const radius=reach*(.65+.042*sin(.119*course)+meander)*(1.-.185*gorge)
    const u=(r.d-centre)/radius
    const erode=noise(course*.141,s*.188)
    const edge=abs(u)+.173*(n1-.5)+.103*(n2-.45)
      +.068*(erode-.481)+.031*(n3-.5)
    const taper=smooth(c.span,c.span*(c.gorge?.774:.67),a)
    const cut=gorge>0?gorgeRelief(s,x,a,n1,n2):.5
    const ledge=gorge*(cut-.5)
    const edgeRock=edge+.397*ledge
    river=smooth(1.66+.636*gorge,.788,edgeRock)*taper*mix(r.bridge,1,smooth(5,28,a))
    // Braided shallows and shoals. The main channel threads through bars
    // left at different heights. Broken water occupies only the shoal crests.
    const bar=a>0?.89*noise(course*.022,s*.061):.5
    const braid=.36*sin(course*.083+c.from)+.12*cos(course*.182)
    const pool=1.92*smooth(.53,.23,abs(u-braid-.23))+.99*smooth(.41,.16,abs(u+.23+braid))
    const shelf=.387*noise(x*.087,s*.117)+.613*noise(x*.203,s*.139)
    const riverWall=(.42+.85*erode)*smooth(.682,1.12,edge)*smooth(1.68,1.1,edge)
    const tumble=riverWall*((shelf-.44)*10.17+(n3-.508)*2.67+1.1*(n1-.47))
    const bed=c.water-r.h-.32-pool+1.08*Math.pow(edge,3)+.89*(n3-.47)+1.27*(n2-.5)+.93*(bar-.45)+tumble
    bankRock=(.97*riverWall+.54*smooth(.79,1.12,edge)*smooth(1.88,1.26,edge))*taper*
      smooth(5.9,21,a)*smooth(4.3,21,bank+r.h-c.water)
    // The estuary loses its banks outside the bar. Keep the tidal
    // channel through the shingle, then merge back into the ocean bed.
    const salt=c.estuary?smooth(65,206,course):0
    lower=mix(bank,bed,river*(1.-salt))
    if(gorge>0){
      const outcrop=smooth(.68,1.22,edgeRock)*smooth(2.6,1.49,edgeRock)
      const layer=9.3*smooth(.39,.63,cut)+6.1*(n2-.54)+7.2*(n1-.42)-5.7
      const stratum=smooth(.225,.716,noise(x*.038,(lower+s*.221)*.13))
      lower+=taper*gorge*outcrop*(layer+3.68*stratum)
      bankRock=Math.max(bankRock,taper*gorge*outcrop*(.49+.47*stratum))
      // On the inside of a meander the river leaves an old terrace.
      // Low benches support pines. The opposite, cut bank stays steep.
      const slip=smooth(.16,.64,plate+.16*cut)*smooth(27,66,a)
      const terrace=taper*gorge*smooth(.57,1.02,edge)*smooth(2.55,1.25,edge)
      const bankSide=smooth(.341,-.43,u*Math.sign(course))
      const lee=smooth(197,245,a)*smooth(339,275,a)
      const inner=mix(bankSide,1.,lee*.71)
      const shelfHeight=c.water-r.h+2.31+9.7*Math.max(0,edge-1.04)
        +6.2*(cut-.48)+.89*(n2-.49)+.62*(n3-.51)
      const bench=terrace*slip*(.28+.713*inner)
      lower=mix(lower,shelfHeight,bench)
      const exposed=taper*gorge*smooth(1.1,1.5,edge)*smooth(3.07,1.93,edge)*(1.-bench)
      const shear=s+.427*x+.148*lower
      const joint=noise(.044*shear,.025*x-.039*lower)
      const dip=noise(.032*s+.21*joint,.062*lower+.009*x)
      const scar=smooth(.319,.683,dip+.379*(cut-.5))
      const crease=1.-smooth(.027,.246,abs(joint-.436))
      const prism=24.6*(joint-.394)+14*(cut-.48)+11*(scar-.54)-6.3*crease
      lower+=prism*exposed
      bankRock=Math.max(bankRock,exposed*(.481+.36*joint+.166*scar))
      bankRock*=1.-.746*bench
      const run=Math.max(0,(edge-.79)*radius)
      const pitch=.338+.24*folded+.101*joint
      const floor=run*pitch*(.848+.0033*run)
      const patch=smooth(-.053,.569,inner)*taper*gorge*smooth(.641,.92,edge)
        *smooth(126.,61.,run)*(.89+.109*noise(x*.022,s*.026))
      const field=smooth(.181,.621,noise(.011*x,.021*s+.031*(3.9*cut+2.42*joint)))
      const channel=c.water-r.h+floor+(.326+.674*smooth(4.,24.,run))*(
        .367*prism+9.83*(field-.572)+5.7*(cut-.42)-2.92*crease)
      lower=mix(lower,Math.min(lower+4.31,channel),patch)
      bankRock=mix(bankRock,Math.max(.036,.52*(1.-field)+.23*crease),patch)
    }
    if(c.arches){
      // Preserve a continuous thalweg between the exposed shingle bars.
      // The bed can still emerge on both sides of the main thread.
      const line=.127*sin(.042*course)+.035*cos(.119*course)
      const depth=.45+1.12*shelf+.26*bar
      const weight=taper*smooth(.38,.113,abs(u-line))*river
      lower-=Math.max(0,lower+r.h-c.water+depth)*weight
      // Leave a dry, sloping gravel shelf under the outlying bays. The
      // barrel should span the floodplain, not disappear into the bank.
      const edgeDistance=Math.min(r.d-c.from,c.to-r.d)
      const portal=smooth(34,11,a)*smooth(1.5,c.gorge?17:12,edgeDistance)
      const shelfLevel=1.17+1.53*shelf+.66*n3
      lower-=Math.max(0,lower+r.h-c.water-shelfLevel)*portal
      river=Math.max(river,portal*.665)
    }
    // Long, low shingle eyots divide a deeper run from two smaller
    // threads. The side channels wander back into the main one. Their
    // banks are actual ground shared by water depth, the tyres and the
    // scatterer, so a bar can be driven on or submerged by the swell.
    const across=(r.d-centre)/reach
    // Lay down the gravel fan BEFORE cutting the braids. Two separate
    // fades left a sliver of the old hillside between them (and a deep
    // slot on the lake side). The apron continues under all three runs.
    if(c.braided){
      const radial=abs(across)
      const mouth=c.outwash?0:smooth(18,115,course)
      const fold=noise(.016*course+.7*bar,.036*(r.d-centre)+n1)
      const edge=radial+.235*(n1-.5)+.19*(fold-.5)
      const width=smooth(2.32+.29*n2,1.23,edge)
      const fan=taper*smooth(5.7,31,a)*smooth(.42,.658,radial)*width
      const terrace=smooth(.94,1.58,edge)
      // Low terraces of rounded gravel recede below the lake offshore.
      // Keep the abutments embedded in the raised approach causeway.
      const toe=smooth(49,223,course+42*(n1-.5)-17*across)
      const rim=.47+.76*(fold-.5)+.22*(bar-.49)+.16*(n3-.5)
      const rise=terrace*(.94+.74*shelf)+.81*smooth(.69,1.31,edge)
      const apron=rim+rise*(1.-mouth)-mouth*toe*(1.68+.7*radial)
      lower=mix(lower,c.water-r.h+apron,fan)
      river=Math.max(river,fan)
      bankRock*=1.-.86*fan
    }
    const plain=taper*(1-salt)*smooth(.928,.674,abs(across))*mix(r.bridge,1,smooth(5,28,a))
    if(plain>0){
      let v=across+.036*(n1-.5)+.041*(n2-.5)+.019*(shelf-.5)
      const wide=c.braided
      const split=.5+.5*sin(.019*course+c.from*.031)
      const scale=wide?.54:1
      const w=course*scale
      let line=.105*sin(.042*w)+.045*cos(.119*w)+.118*(split-.5)
      let l=.44+.17*sin(.019*w+.0003*c.from)+.098*cos(.045*w)
      let t=.49+.183*cos(.029*w-.0005*c.from)+.115*sin(.051*w)
      let core=wide?.174+.052*split:.3
      const shingle=wide?.68:1
      let left=.166*shingle,right=.186*shingle
      let barTop=(wide?.331:.236)+.37*bar+.245*(shelf-.45)+.091*(n3-.48)
      if(wide){
        // At a confluence the trunk sweeps outwards across the bar.
        // Streams divide at different stations on opposite banks.
        const d=course+(c.outwash?8:-31)
        const front=.5+.5*sin(d*.043+.77)
        const back=.5+.5*sin(d*.037-1.27)
        const spread=smooth(153,73,a)
        const seam=noise(.013*course,(r.d-centre)*.13+.21*bar)
        const grain=bar+.39*seam+.17*(n3-.5)-.63
        v+=spread*(.028*(n1-.5)+.016*(n2-.5)+.029*(shelf-.5)+.039*(seam-.5))
        line+=spread*(.117*sin(d*.038-.62)+.037*sin(d*.073+1.24))
        l+=spread*(.08*back-.223*smooth(.56,.96,front))
        t+=spread*(.094*front-.267*smooth(.42,1,back))
        core+=spread*(.031*split+.074*grain-.035)
        left+=spread*(.039*front+.043*grain-.021)
        right+=spread*(.057*back+.054*grain-.028)
        if(!c.outwash){
          // At the inlet the trunk emerges from a single notch. Split
          // one thread just below the headwall, the other on the fan.
          l=mix(l,.06-line,smooth(-194,-272,course))
          t-=.21*smooth(.31,.72,t)*smooth(-88,-168,course)
          // Carry both side arms around the upstream gravel bars.
          // The faster oscillations used near the piers would make
          // the right branch turn squarely back into the main run.
          t=mix(t,.226+.357*smooth(-61,-119,course),band(-175,-110,-74,-47,course))
          l=mix(l,.446+.222*smooth(-104,-61,course),band(-134,-97,-62,-38,course))
        }
        const fork=.5+.5*sin(.028*course+.0014*c.from+spread*(.009*course+.33*split))
        const tail=mix(line,t,smooth(.01,.96,fork))
        // As a secondary channel reaches the bridge, aim it
        // towards the open transport channel beside the bar.
        const toe=smooth(86,8,a)
        const spur=mix(-l,line,smooth(.03,.99,split)*(1.-toe))
        const rill=Math.max(smooth(.089,.024,abs(v-tail)),smooth(.071,.021,abs(v-spur)))
        barTop+=.55*(seam-.5)+.157*(erode-.5)-rill*(.528+.54*bar)
      }else{
        // The smaller arms lose and regain discharge at different
        // bends. Stagger the heads of the islands with the high-water
        // strand, leaving the deeper trunk continuous beneath the span.
        const branch=.5+.5*sin(.051*course+.007*c.from)
        const head=.5+.5*sin(.036*course-.021*c.from)
        left*=.67+.39*branch+.17*bar
        right*=.59+.54*head+.13*shelf
        l-=.175*head*(1.-branch)
        t-=.19*branch*(1.-head)
        barTop+=.192*(erode-.5)+.186*(head-.5)*(branch-.5)
      }
      const run=smooth(core,wide?.079:.129,abs(v-line))
      const chutes=Math.max(smooth(left,.065*shingle,abs(v+l)),smooth(right,.070*shingle,abs(v-t)))
      const height=barTop-run*(2.14+.81*shelf)-chutes*(1.13+.85*bar)
      lower=mix(lower,c.water-r.h+(wide?height:Math.min(height,Math.max(.361,lower+r.h-c.water))),plain*.978)
      river=Math.max(river,plain*.91)
    }
    // Outwash leaves a broad, nearly level bench under the low deck.
    // Ease it back into the bank beyond the rail and a car's length.
    const bench=graded&&c.braided?smooth(benchEnd,7.7,a):smooth(11,4.35,a)
    const under=bench*smooth(0,5,Math.min(r.d-c.from,c.to-r.d))
    lower=Math.min(lower,mix(lower,-1.93,under))
    gravel=river*smooth(3.28,.6,lower+r.h-c.water)
  }
  let chute=0
  if(r.cataract&&off<0){
    const c=r.cataract,z=abs(r.d-c.s)
    // Keep the plunge pool, jet and wind-blown spray in the original
    // gorge. Round the projecting lip outside the 6.5 m jet corridor
    // into the wooded shoulder seen across the bay.
    const larioFall=c.s<7100
    chute=smooth(49+n1*40,8+n2*12,z)*smooth(114,23,a)
    const channel=smooth(c.width*.55,c.width+5,z)
    const stream=c.height*(.29*smooth(8.24,11.72,a)+.034*smooth(11.,14.,a)+.652*smooth(15.43,20.49,a)+.033*smooth(20,24,a))
    const gutter=smooth(4.92,6.26,a)*smooth(8.7,6.2,a)
    const apron=(.48+smooth(4,6.4,z)*.58)*(.31*n3+.34*n2)*smooth(4.6,7.1,a)
    const spikeGate=larioFall?(1.-smooth(6.5,10,z)*smooth(13,19,a))*(1.-smooth(21,30,a)):1
    const cliff=stream-.81*gutter+apron+smooth(7.,16.,a)*channel*(21*n2+7*n3-6)*spikeGate
    lower=mix(lower,cliff,chute)
  }
  // Continue the upper catchment behind the Lario lip on both sides of
  // the wet tile. The line of cliffs recedes inland along the two folds.
  // At water level the channel, pool and road shoulder are unchanged.
  if(off< -14 && a<235 && r.d>6710 && r.d<7230){
    const z=abs(r.d-cataracts[0].s)
    const back=smooth(26,121,a)
    const fold=z+23*(n1-.5)-back*36
    const foot=14+smooth(17,130,fold)*18+smooth(16,6.5,z)*9
    const brow=74+23*back+12*(n1-.5)+6*(n2-.5)+2*n3
    const rise=smooth(foot,foot+19+7*n1,a)*smooth(235,144,a)
    const strength=smooth(206,23,fold)*rise
    lower=mix(lower,Math.max(lower,brow),strength)
  }
  let rockCover=Math.max(crags,.754*hillside,rock*(1.-river*river))+.87*bankRock
  if(off>6.3&&off<37&&r.d>19565&&r.d<19901){
    const crop=graniteCut(r.d)
    const spine=noise(.037*s,3.62),joint=noise(.119*s,.123*a)
    const seam=noise(.653*s,.587*a)
    const reach=a-graniteFoot(s)
    // A lower bench and a taller sheet with a recess between them.
    const rise=.39*smooth(0,1.81+.861*spine,reach)+.61*smooth(1.63,4.34+1.41*spine,reach)
    const thick=5.82+3.46*spine+1.04*(joint-.5)
    const splits=(.521*(seam-.5)+.54*(joint-.5))*smooth(-.12,1.74,reach)*smooth(22,14,a)
    lower+=crop*(thick*rise*smooth(37,13,a)+splits)
    rockCover=Math.max(rockCover,crop*smooth(-.37,.61,reach)*smooth(18,12.3,a)*(.76+.134*spine))
  }
  const y=r.h+lower-smooth(770,1900,a)*(120+r.h+knoll)
  return {y,rock:Math.min(1,rockCover),wet,gravel,river,chute}
}

// Erosion is jointly controlled by cross joints and persistent long
// fractures. At a distance avoid cutting short waves into the sparse grid.
function gorgeRelief(s,x,a,fine,chips){
  const line=.029*s+.041*x
  const split=noise(.0081*x-.022*s,line+.259*fine)
  const flank=noise(.0375*x+.01*s,.027*s-.021*x+.72*split)
  return .417*split+.426*flank+.157*mix(chips,fine,smooth(56,211,a))
}

// Move the face of a road cut along strike, working in (distance, altitude)
// rather than projecting onto the roadbed. Split ledges at intersections
// between bedding planes, cross joints and the larger erosion channels.
export function bedrock(s,y,off,weight) {
  const a=abs(off)
  if(weight<.01||a<6.4||a>215)return 0
  const u=s+y*.38, v=y-.186*s
  const band0=noise(u*.043,v*.097)
  const shear=noise(u*.157,v*.41)
  const bed=noise(u*.12,v*.83+.47*band0)
  const chisel=noise(u*.795,v*1.43+shear*.58)
  const relief=5.82*(band0-.39)+2.6*(shear-.46)+1.33*(bed-.47)+.62*(chisel-.51)
    +1.6*(.28-abs(noise(u*.061,v*.031)-.56))
    -1.52*smooth(.38,.64,bed)-.94*smooth(.085,0,abs(shear-.39))
  // Dipping faces exposed in a cutting. Recess a slice of the wall
  // wherever a transverse joint meets the bedding, with a short overhang.
  const fracture=noise((u+v*.37)*.061,(v-.23*u)*.147)
  const step=noise((s-y*.37)*.089,Math.floor((y+.18*s+11*band0)*.182))
  const edge=.791*Math.abs(fracture-.5)
  const ledge=3.62*smooth(.116,.447,fracture)-1.41-2.81*smooth(.20,.03,edge)
  const ridge=(step-.475)*2.43+ledge+1.63*(noise((s-.324*y)*.091,1.71)-.45)
  const strata=layers(s,y)
  const escarpment=.827*relief+.756*ridge-1.887*strata
  const move=weight*smooth(6.42,10.8,a)*smooth(126,23,a)*escarpment
  const local=off>0&&a<26?band(19545,19624,19867,19921,mod(s,LENGTH)):0
  const setback=1.-.961*local*smooth(6.4,8.6,a)*smooth(26,16,a)
  return Math.sign(off)*Math.max(5.96-a,move)*setback

}
export function landY(s,off){return section(route(s),off).y}
export function tunnelShade(s) {
  const r=route(s)
  return r.tunnel
}
