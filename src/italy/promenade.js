import {pavement} from './berths.js'
import {riva,supported} from './riva.js'
import {lampione,panchina} from './lungolago.js'
import {gutter} from './gutter.js'
import {mercato,sagrato} from './mercato.js'
import {terrace} from './terrace.js'
import {menu} from './botteghe.js'
import {puff,spray} from './boughs.js'
import {band,rng} from '../route.js'
import {pattern as P,pocket as Q} from './patterns.js'
import {besideLane,dim} from './kit.js'

const stone=0xcfc5b6,marble=0xeee2ce,iron=0x28302d,oxide=0xa62f26
export const quayWidth=u=>5.2+(6.81+1.37*Math.sin(.036*u))*band(364,409,742,785,u)
const front=(m,p,off,y)=>{
  m.origin(p)
  return m.coords(off,y,0)
}
// The kerb, promenade, parapet and its iron rail all use the same
// sections. V always starts at the previous boundary, including after
// a road tile changes its origin.
function waterside(m,line){
  const {from:start,to:end,pitch}=pavement,step=3
  for(let u=start;u<end;u+=step){
    const a=line.at(u),b=line.at(u+step),middle=(a.s+b.s)*.5
    if(!m.owns(middle))continue
    const taper=band(start,start+12,end-13,end,u)
    const next=band(start,start+12,end-13,end,u+step)
    const top=taper*.156-.012,after=next*.156-.012
    function ribbon(x,y,r,t,c,k,span=.54,y1=y,x1=x,t1=t,r1=r,shade=1){
      m.poly(front(m,a,x,y),front(m,b,x1,y1),front(m,b,r1,t1),front(m,a,r,t),c,k,
        step/span,Math.hypot(x-r,y-t)/span,shade,0,u/span)
    }
    for(const side of [-1,1]){
      const edge=3.527*side,cap=edge+.245*side
      const verge=side>0?quayWidth(u):-6.21-5.1*band(380,412,739,771,u)
      const far=side>0?quayWidth(u+step):-6.21-5.1*band(380,412,739,771,u+step)
      ribbon(edge,-.451,edge,top,stone,P.wall,2.417,-.451,edge,after,edge,.59)
      ribbon(edge,top,cap,top,marble,P.plaster,1.68,after,edge,after,cap)
      const rock=side>0?0xc9beb0:0xd8cbbd
      if(m.compact){
        ribbon(cap,top,verge,top-.025,rock,side>0?P.paving:P.setts,pitch,after,cap,after-.025,far)
      }else{
        // The second UV is perpendicular distance from the kerb.
        // Carry it through both triangles even where the quay narrows.
        m.grid(1,1,side>0?P.lido:P.corte,(i,j)=>{
          const off=i?(j?far:verge):cap
          return [front(m,j?b:a,off,(j?after:top)-.025*i),
            (u+j*step)/pitch,Math.abs(off-cap)/pitch,rock]
        })
      }
      if(!m.compact){
        const edgeWidth=.116*side
        // Course of contrasting setts and a warm granite arris.
        ribbon(cap,top+.003,cap+edgeWidth,top+.003,0x978678,P.setts,1.166,
          after+.003,cap,after+.003,cap+edgeWidth,.75)
        const slab=side*3.546
        ribbon(edge,top,slab,top+.012,stone,P.plaster,1.41,after,edge,after+.012,slab,.766)
        if(taper*next>.998){
          m.origin(a)
          const y=top+.006
          m.face([edge,y,-.007],[cap,y,-.007],[cap,y,.007],[edge,y,.007],0x695746)
        }
      }
      if(side<0){
        ribbon(verge,top-.025,verge,-1.21,stone,P.wall,2.914,after-.025,far,-1.21,far)
        continue
      }
      // Upper coping, a run of split granite, tide stain and toe.
      // Give the wall a slight batter and a projecting drip edge.
      ribbon(verge+.041,top+.009,verge+.041,top-.176,stone,P.plaster,1.755,
        after+.009,far+.041,after-.176,far+.041,.91)
      ribbon(verge+.041,top-.176,verge-.044,top-.201,0x504739,P.wall,1.5,
        after-.176,far+.041,after-.201,far-.044)
      ribbon(verge-.044,top-.201,verge+.038,-1.69,0xb3a896,P.wall,2.005,
        after-.201,far-.044,-1.69,far+.038,.84)
      ribbon(verge+.038,-1.69,verge+.18,-3.428,0x61604a,P.tidal,2.005,
        -1.69,far+.038,-3.428,far+.18,.72)
      ribbon(verge-.436,top+.011,verge+.041,top+.011,marble,P.plaster,2.381,after+.011,far-.436,after+.011,far+.041)
      if(u<380||u>=767||u>=500&&u<520||u>=569&&u<583||u>=658&&u<674)continue
      if(!m.compact&&(u>=490&&u<502||u>=519&&u<535||u>=586&&u<606||u>=677&&u<693))continue
      if(!m.compact&&(supported(u)||[433,476,552,643,732].some(j=>u>=j-3&&u<j+3)))continue
      // Oxide-red balustrade modelled after a lakeside passerella.
      m.layer='trim'
      const x=verge-.237,r=far-.237
      for(const h of m.compact?[.35,1.121]:[.332,.791,1.112]){
        ribbon(x,h,x,h+.065,oxide,P.plain,1,h,r,h+.065,r)
        ribbon(x,h+.065,x-.079,h+.065,oxide,P.plain,1,h+.065,r,h+.065,r-.079)
      }
      m.origin(a)
      if(m.compact){
        m.face([x,.135,-.05],[x,.135,.05],[x,1.186,.05],[x,1.186,-.05],oxide,0,1,1,.638)
        m.front(x,.659,0,.103,1.053,oxide,0,1,1,.494)
        // Slender intermediate balusters silhouetted against the water.
        for(let j=1;j<4;j++){
          const t=u+step*j/4
          m.origin(line.at(t))
          const d=quayWidth(t)-.236
          m.face([d,.348,-.019],[d,.348,.019],[d,1.136,.019],[d,1.136,-.019],oxide)
        }
      }else m.box(x,.659,0,.099,1.053,.093,oxide,0,0,.62,'u')
      if(!m.compact){
        m.layer='detail'
        for(let j=1;j<8;j++){
          const t=u+step*j/8
          m.origin(line.at(t))
          const d=quayWidth(t)-.239
          m.face([d,.349,-.017],[d,.349,.014],[d,1.134,.014],[d,1.134,-.017],oxide)
          m.face([d-.027,.349,.012],[d+.007,.349,.012],[d+.007,1.133,.012],[d-.027,1.133,.012],dim(oxide,.746))
        }
      }
      m.layer='structure'
    }
  }
  for(const edge of [start,end]){
    const p=line.at(edge)
    if(!m.owns(p.s))continue
    m.origin(p)
    m.front((5.2+3.52)*.5,-1.756,0,1.68,3.46,stone,P.wall)
    m.front(-(6.21+3.52)*.5,-.634,0,2.69,1.195,stone,P.wall)
  }
}

// Recessed vaulted stone boat-arches (voltoni), stepped projecting seawall
// bastions, and wooded cypress headland retaining terraces breaking up the
// straight quay waterline into an organic Lake Como / Varenna shoreline.
function waterfrontMasonry(m,line){
  if(m.compact)return
  const half=Math.PI*.5
  const darkVault=0x161411,ashlar=0x9c9282,tidalStone=0x5e5d4a,coping=0xd6cab6
  // 1. Stone boat-arches (voltoni) recessed along the seawall face at waterline,
  //    spaced strictly between the piers, landings, and waterside boathouse clusters.
  const archStations=[
    448,456,464,470,484,
    540,
    610,618,626,
    700,708,716
  ]
  for(const u of archStations){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    m.origin(besideLane(p,quayWidth(u)+.04,0,half))
    // Flanking projecting dressed stone piers with dark tidal footing
    for(const side of [-1,1]){
      m.box(side*2.15,-.84,.36,.92,1.58,.86,ashlar,P.wall,1.9,.80,'u')
      m.box(side*2.15,-2.52,.42,.98,1.82,.98,tidalStone,P.tidal,1.9,.70,'u')
      m.box(side*2.15,-.03,.42,1.02,.14,.94,coping,P.plaster,1.6,.88,'u')
    }
    // Deep recessed dark vaulted boathouse interior & stone lintel/spandrel
    m.front(0,-1.68,.12,3.44,2.52,darkVault,0,1,1,.32)
    m.box(0,-.17,.36,3.44,.32,.76,ashlar,P.wall,2.0,.78,'u')
    // Semicircular stone voussoir archivolt (8 dressed wedge blocks)
    const rIn=1.34,rOut=1.74,cy=-1.58
    for(let j=0;j<8;j++){
      const a=Math.PI*j/8,b=Math.PI*(j+1)/8
      const tint=dim(ashlar,.86+.09*(j%3))
      const p0=[Math.cos(a)*rIn,cy+Math.sin(a)*rIn,.76]
      const p1=[Math.cos(a)*rOut,cy+Math.sin(a)*rOut,.76]
      const p2=[Math.cos(b)*rOut,cy+Math.sin(b)*rOut,.76]
      const p3=[Math.cos(b)*rIn,cy+Math.sin(b)*rIn,.76]
      m.face(p0,p1,p2,p3,tint,P.wall,.5,.5,.84)
      m.face(p3,[p3[0],p3[1],.12],[p0[0],p0[1],.12],p0,dim(tint,.48),P.wall,.5,.5,.62)
    }
    // Dark recessed arch soffit shadows on the left/right reveals
    for(const side of [-1,1]){
      m.box(side*1.58,-1.95,.36,.28,1.9,.68,dim(tidalStone,.52),P.tidal,1.4,.55,'u')
    }
  }
  // 2. Stepped projecting stone seawall bastions & lowered landing terraces
  //    jutting irregularly out into the lake to break the flat shoreline shelf.
  for(const [u,len,reach,drop] of [
    [398,11.5,3.2,-.52],
    [560,10.5,3.4,-.48],
    [650,11.0,3.1,-.62],
    [742,10.8,3.6,-.55]
  ]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    m.origin(besideLane(p,quayWidth(u),0,half))
    // Upper stone bastion deck + lower stepped water-edge ledge
    m.box(0,drop-1.45,reach*.48,len,2.9,reach,ashlar,P.wall,2.2,.78,'u')
    m.box(0,-2.62,reach*.52,len+.32,1.65,reach+.26,tidalStone,P.tidal,2.2,.68,'u')
    m.box(0,drop+.02,reach*.48,len+.18,.14,reach+.16,coping,P.paving,2.4,.86,'u')
    // Lowered stepped water apron on one half of the bastion
    m.box(len*.22,drop-.82,reach+.72,len*.52,2.1,1.52,tidalStone,P.tidal,2.0,.72,'u')
    m.box(len*.22,drop-.66,reach+.72,len*.54,.12,1.58,stone,P.setts,1.8,.84,'u')
    // Low weathered masonry parapet & corner stone bollards
    m.box(-len*.24,drop+.46,reach-.22,len*.50,.76,.42,ashlar,P.wall,1.8,.82,'u')
    m.box(-len*.24,drop+.88,reach-.22,len*.54,.11,.50,coping,P.plaster,1.8,.90,'u')
    for(const sx of [-len*.44,len*.44]){
      m.box(sx,drop+.32,reach-.24,.38,.58,.38,0x706a5f,P.wall,1.2,.78,'u')
    }
    // Lakeside timber-and-iron café veranda shelter on the central seawall bastion (u=560)
    if(u===560){
      m.layer='trim'
      const vw=7.8,vd=3.0,vy=drop+.08
      for(const px of [-vw*.46,0,vw*.46])for(const pz of [.28,vd]){
        m.box(px,vy+1.45,pz,.09,2.9,.09,iron,0,0,.78,'u')
      }
      // Cream canvas pitched veranda awning & front scalloped valance
      m.face([-vw*.5,vy+2.58,vd+.22],[vw*.5,vy+2.58,vd+.22],[vw*.5,vy+3.08,0],[-vw*.5,vy+3.08,0],0xe6dbc4,P.linen,3,1.4,.94)
      m.face([-vw*.5,vy+2.38,vd+.22],[vw*.5,vy+2.38,vd+.22],[vw*.5,vy+2.58,vd+.22],[-vw*.5,vy+2.58,vd+.22],0xd5c7ab,P.linen,3,.4,.86)
      // Open waist-high iron balustrade along the veranda edge (keeps church sightline airy)
      m.box(0,vy+.92,vd,.08,.07,.08,iron,0,0,.78,'u')
      m.box(0,vy+.92,vd,vw-.2,.06,.06,iron,0,0,.78,'u')
      m.box(0,vy+.48,vd,vw-.2,.04,.04,iron,0,0,.78,'u')
      for(let bi=-4;bi<=4;bi++)m.box(bi*(vw*.105),vy+.48,vd,.035,.88,.035,iron,0,0,.78,'u')
      m.layer='structure'
    }
  }
  // 2b. Sloping cobbled stone boat-slipway ramp descending cleanly into Lake Como
  //     beside the central bastion (u=556), grounded to the submerged bed.
  const slipP=line.at(556)
  if(m.owns(slipP.s)){
    m.origin(besideLane(slipP,quayWidth(556),0,half))
    // Solid continuous ramped masonry slipway block + side stone curb walls
    m.face([-2.4,-.22,0],[2.4,-.22,0],[2.4,-2.28,7.4],[-2.4,-2.28,7.4],0x9e9585,P.setts,2.6,3.4,.80)
    for(const side of [-1,1]){
      m.box(side*2.32,-1.35,3.7,.28,2.65,7.4,tidalStone,P.tidal,2.0,.72,'u')
    }
    m.box(0,-2.65,3.7,4.9,1.25,7.6,tidalStone,P.tidal,2.2,.66,'u')
    m.layer='detail'
    m.box(.25,-1.28,3.95,3.6,.34,1.12,0x2f5343,P.timber,1.8,.76,'u')
    m.box(.25,-1.08,3.95,3.0,.14,.84,0x6e5138,P.timber,1.5,.72,'u')
    m.layer='structure'
  }
  // 3. Compact wooded northern lakeside villa headland (u=758..780) — Villa Cipressi /
  //    Villa Monastero style tiered stone promontory rising +3.2 m above quay level,
  //    ending cleanly at u=780 so a wide Lake Como bay opens around the bend.
  const north=line.at(769)
  if(m.owns(north.s)){
    m.origin(besideLane(north,14.8,0,half-.12))
    // Lower massive battered dark mossy Lombardy rubble-stone retaining cliff + tidal footing
    m.box(0,-1.05,.6,22.0,3.6,16.8,0x7c7362,P.wall,2.6,.78,'u')
    m.box(0,-2.65,.8,22.8,1.90,17.6,tidalStone,P.tidal,2.6,.64,'u')
    // Raised upper villa garden bastion (+3.15 m above quay) + mossy retaining wall
    m.box(0,1.65,-.6,18.6,3.1,13.6,0x847a68,P.wall,2.5,.80,'u')
    m.box(0,3.22,-.6,19.0,.26,13.8,stone,P.paving,3.0,.82,'u')
    m.box(0,3.72,6.05,19.2,.84,.48,0xb8a68a,P.plaster,2.4,.82,'u')
    m.box(0,4.18,6.05,19.6,.12,.58,coping,P.plaster,2.4,.86,'u')
    // Grounded stepped mossy stone bench & plinth flush against the road-facing bastion corner
    // (u≈759..766), sunken storm drain grate at kerb, plus climbing blush-pink roses on corner.
    m.box(-6.4,.42,-7.55,5.4,.58,.95,0x7e7565,P.wall,2.2,.78,'u')
    m.box(-6.4,.75,-7.55,5.6,.12,1.06,0x988f7e,P.paving,2.4,.84,'u')
    m.box(-8.2,.04,-9.65,.62,.05,.46,0x28292b,0,0,.62,'u')
    const nr=rng(77814)
    puff(m,nr,2,-9.5,1.65,-7.65,1.45,1.35,0x7e9472,11)
    puff(m,nr,2,-9.1,2.45,-7.70,1.30,1.15,0x748a68,9)
    for(let k=0;k<14;k++){
      const a=k*2.399
      const yBase=k<8?1.75:2.55
      spray(m,7,-9.45+Math.cos(a)*.34,yBase+(nr()-.4)*.38,-7.80-Math.abs(Math.sin(a))*.26,
        .46+nr()*.18,.42+nr()*.16,Math.PI+(nr()-.5)*1.4,.36+nr()*.55,(nr()-.5)*.9,k%3===0?0xf8f6e8:0xf5c8d2,.94)
    }
    // Stone garden pilasters along the raised lakefront balustrade
    for(let sx=-8;sx<=8;sx+=4){
      m.box(sx,3.82,6.05,.54,1.14,.62,coping,P.plaster,1.5,.88,'u')
    }
    // Mid-level hanging garden terrace shelf & stone parapet stepping down to the lake
    m.box(0,.82,7.6,17.8,.26,3.2,stone,P.paving,2.6,.82,'u')
    m.box(0,1.26,9.02,18.0,.74,.42,0xbca98e,P.plaster,2.2,.82,'u')
    m.box(0,1.68,9.02,18.4,.11,.50,coping,P.plaster,2.2,.88,'u')
    // Lower stepped stone water terrace + 3 deep vaulted lakeside boathouse arches
    m.box(0,-1.55,9.6,16.4,2.7,3.4,ashlar,P.wall,2.2,.76,'u')
    m.box(0,-.16,9.6,16.8,.14,3.6,coping,P.paving,2.4,.86,'u')
    for(const sx of [-5.2,0,5.2]){
      m.front(sx,-1.72,11.34,2.9,2.45,darkVault,0,1,1,.30)
      m.box(sx,-.30,11.22,3.4,.44,.64,ashlar,P.wall,1.6,.80,'u')
      for(const s of [-1,1])m.box(sx+s*1.65,-1.58,11.25,.56,2.75,.70,tidalStone,P.tidal,1.6,.72,'u')
    }
    // Sweeping stone garden stair flights descending the cliff face to the water
    for(let i=0;i<11;i++){
      m.box(-6.6+i*.40,3.02-i*.28,6.6+i*.26,1.65,.28,.48,coping,P.paving,1.5,.85,'u')
    }
  }
  // 3b. Lake Como stone-curb + dark wrought-iron lakeside parapets (u=224..343 &
  //     u=782..910) replacing motorway W-beams along both scenic bends, plus
  //     grounded left stone garden wall & ringhiera (u=786..816) with hydrangeas.
  if(!m.compact){
    const ironRail=0x262d2a
    for(const [uFrom,uTo] of [[224,343],[782,910]]){
      for(let u=uFrom;u<uTo;u+=2.4){
        const a=line.at(u),b=line.at(Math.min(uTo,u+2.4))
        if(!m.owns((a.s+b.s)*.5))continue
        const span=Math.hypot(b.x-a.x,b.s-a.s)+.04
        m.origin(besideLane(a,4.45,0,0))
        m.box(0,-.19,-span*.5,.36,1.22,span,0xa59b8a,P.wall,1.8,.78,'bu')
        m.box(0,.44,-span*.5,.44,.08,span+.02,0xbcb3a1,P.paving,1.8,.86,'bu')
        m.box(0,1.08,-span*.5,.055,.045,span,ironRail,0,0,.78,'u')
        m.box(0,.68,-span*.5,.038,.032,span,ironRail,0,0,.78,'u')
        m.box(0,.48,-span*.5,.034,.028,span,ironRail,0,0,.78,'u')
        m.box(0,.78,0,.048,.66,.048,ironRail,0,0,.78,'u')
        for(let pk=.48;pk<span-.1;pk+=.48){
          m.box(0,.78,-pk,.022,.60,.022,ironRail,0,0,.78,'u')
        }
      }
    }
    const leftRng=rng(786816)
    for(let u=786;u<816;u+=2.5){
      const a=line.at(u),b=line.at(Math.min(816,u+2.5))
      if(!m.owns((a.s+b.s)*.5))continue
      const span=Math.hypot(b.x-a.x,b.s-a.s)+.04
      m.origin(besideLane(a,-4.55,0,0))
      m.box(0,.10,-span*.5,.38,1.84,span,0xa49988,P.wall,1.9,.78,'bu')
      m.box(0,1.05,-span*.5,.46,.10,span+.02,0xbdb3a0,P.paving,1.9,.88,'bu')
      m.box(0,1.64,-span*.5,.048,.042,span,ironRail,0,0,.78,'u')
      m.box(0,1.24,-span*.5,.034,.030,span,ironRail,0,0,.78,'u')
      m.box(0,1.38,0,.048,.62,.048,ironRail,0,0,.78,'u')
      for(let pk=.45;pk<span-.1;pk+=.45){
        m.box(0,1.44,-pk,.022,.42,.022,ironRail,0,0,.78,'u')
      }
      if(leftRng()<.92){
        puff(m,leftRng,2,-.42,1.05,-span*.48,1.52,1.32,dim(0x7c9270,.82+leftRng()*.22),11)
      }
      if(leftRng()<.82){
        const fc=leftRng()<.42?0xf5c8d2:0xf8f6e8
        for(let k=0;k<9;k++){
          spray(m,7,-.08+(leftRng()-.5)*.28,1.12+leftRng()*.46,-span*.45+(leftRng()-.5)*.85,
            .46+leftRng()*.18,.42+leftRng()*.16,leftRng()*6,.28+leftRng()*.55,(leftRng()-.5)*1.0,fc,.94)
        }
      }
    }
  }
  // 4. Southern cypress rocky headland terrace (u=342..374) framing the bay entry.
  const south=line.at(356)
  if(m.owns(south.s)){
    m.origin(besideLane(south,11.6,0,half+.10))
    m.box(0,-1.18,0,22.0,3.4,10.6,0x8a8072,P.wall,2.4,.75,'u')
    m.box(0,-2.65,.2,22.8,1.8,11.4,tidalStone,P.tidal,2.4,.65,'u')
    m.box(0,.56,-.3,19.8,.22,9.2,stone,P.paving,2.6,.82,'u')
    m.box(0,.98,4.25,20.0,.76,.44,0xb8a890,P.wall,2.2,.80,'u')
    m.box(0,1.40,4.25,20.4,.11,.54,coping,P.plaster,2.2,.88,'u')
    // Single stone boathouse arch recessed at the base of the southern headland
    m.front(0,-1.72,5.36,3.1,2.3,darkVault,0,1,1,.30)
    for(const s of [-1,1])m.box(s*1.82,-1.55,5.32,.64,2.6,.72,tidalStone,P.tidal,1.6,.72,'u')
  }
  // 5. Clusters of narrow Varenna stucco fishermen's houses & vaulted boathouses
  //    rising straight out of Lake Como beside the pier bays (completely clear of
  //    piers 509/576/666, landings 433/552/643/732, quay trees, and moored boats).
  //    Uses P.plaster/P.wall/P.tidal/P.coppi/P.louvre (preserving P.lime plate count).
  const boathouses=[
    // Cluster 1A: south of Pier 1 bay (u=491..501) — lower 2-storey south house
    // frames the approaching quay street & sailboats instead of blocking horizon
    [493.5,4.4,5.4,2,0xddb254,0x86644f,0x41594a, .25, .03],
    [498.1,4.6,5.2,3,0xcf9b81,0x6e594d,0x455b66, .85,-.04],
    // Cluster 1B: north of Pier 1 bay (u=520..534)
    [522.2,4.6,5.8,3,0xc97b52,0x91664a,0x304438, .55, .04],
    [526.9,4.3,5.2,2,0xe2d0b4,0x74685c,0x5b4234,1.25,-.03],
    [531.5,4.5,5.5,3,0xd6a54a,0x5f4f45,0x733b30, .40, .02],
    // Cluster 2: HERO pier bay north of Pier 2 (u=587..605)
    [588.6,4.6,5.8,3,0xd5ac68,0x825942,0x41594a, .65, .03],
    [593.2,4.4,6.2,4,0xc9886b,0x665649,0x455b66,1.35,-.04],
    [597.8,4.6,5.3,2,0xe6d09e,0x9b6f51,0x556a6c, .35, .05],
    [602.5,4.5,5.7,3,0xbf783f,0x574b42,0x304438,1.05,-.02],
    // Cluster 3: north of Pier 3 bay (u=678..692)
    [679.6,4.6,5.6,3,0xd09a4a,0x86644f,0x5b4234, .50, .03],
    [684.4,4.5,5.2,2,0xb85e47,0x6e594d,0x41594a,1.15,-.04],
    [689.1,4.3,5.5,3,0xd9c29e,0x74685c,0x455b66, .30, .02]
  ]
  for(let idx=0;idx<boathouses.length;idx++){
    const [u,w,d,levels,wallCol,roofCol,shutCol,jut,yawOff]=boathouses[idx]
    const p=line.at(u)
    if(!m.owns(p.s))continue
    // Back face anchors cleanly into the quay wall; front rises straight from Lake Como.
    const centerD=quayWidth(u)+d*.5-.65+jut
    const H=levels*2.92+.45
    const origin=besideLane(p,centerD,0,half+yawOff)
    m.origin(origin)
    // Dark wet tidal stone foundation plunging into Lake Como + battered masonry slip base
    m.box(0,-2.48,0,w+.28,2.15,d+.28,tidalStone,P.tidal,2.1,.66,'ut')
    m.box(0,-.76,0,w+.16,1.52,d+.16,ashlar,P.wall,2.1,.78,'ut')
    // Vaulted dark water-level boat arch opening directly onto Lake Como (+Z face)
    const archW=Math.min(w-1.4,2.85)
    m.front(0,-1.68,d*.5+.10,archW,2.35,darkVault,0,1,1,.30)
    const rIn=archW*.44,rOut=rIn+.34,cy=-1.38
    for(let j=0;j<8;j++){
      const a=Math.PI*j/8,b=Math.PI*(j+1)/8
      const vt=dim(ashlar,.84+.10*(j%3))
      const q0=[Math.cos(a)*rIn,cy+Math.sin(a)*rIn,d*.5+.14]
      const q1=[Math.cos(a)*rOut,cy+Math.sin(a)*rOut,d*.5+.14]
      const q2=[Math.cos(b)*rOut,cy+Math.sin(b)*rOut,d*.5+.14]
      const q3=[Math.cos(b)*rIn,cy+Math.sin(b)*rIn,d*.5+.14]
      m.face(q0,q1,q2,q3,vt,P.wall,.4,.4,.82)
    }
    // Timber boat-landing sill & mooring pile right in front of the water arch
    m.box(0,-1.96,d*.5+.52,w*.78,.14,.84,0x6e553e,P.timber,1.4,.74,'u')
    m.box(-w*.36,-1.62,d*.5+.84,.18,1.55,.18,0x5a4633,P.timber,1.2,.72,'u')
    // Narrow weathered stucco upper storeys rising directly above the stone boat base
    m.box(0,H*.5,0,w,H,d,wallCol,P.plaster,2.9,.80,'ut')
    m.box(0,H-.14,0,w+.24,.18,d+.24,coping,P.plaster,3.2,.86,'u')
    // Warm timber eaves & pitched terracotta coppi roof (alternating ridge/hip profiles)
    const a=w*.5+.42,b=d*.5+.42,rise=1.35+(idx%3)*.32,hip=idx%3===0?.55:0
    const ridge=Math.max(.22,a-hip*b),top=H+rise
    for(const s of [-1,1]){
      m.face([-a,H,s*b],[a,H,s*b],[ridge,top,0],[-ridge,top,0],roofCol,P.coppi,2*a/2.4,Math.hypot(b,rise)/2.4)
      if(hip>0)m.face([a*s,H,b],[a*s,H,-b],[ridge*s,top,0],null,roofCol,P.coppi,2*b/2.4,Math.hypot(a-ridge,rise)/2.4)
      else m.face([(w*.5)*s,H,d*.5],[(w*.5)*s,H,-d*.5],[(w*.5)*s,top,0],null,wallCol,P.plaster,2,1)
    }
    m.box(0,H-.06,0,a*2,.13,b*2,0x624631,P.timber,2,1,'t')
    m.box(0,top,0,2*ridge,.09,.17,0x9b5a3d,0,0,.8,'u')
    // Brick chimney stack breaking the roofline
    m.box((idx%2?1:-1)*w*.24,H+rise*.72,(idx%3-1)*d*.18,.48,1.55,.46,dim(wallCol,.86),P.plaster,1.6,.82,'u')
    m.box((idx%2?1:-1)*w*.24,H+rise*.72+.82,(idx%3-1)*d*.18,.62,.14,.58,0x8f4e37,P.coppi,1.2,.76,'u')
    // Shuttered upper windows & small iron Juliet balconies on lake (+Z), street (-Z),
    // AND both end gable walls (+X / -X) so approaching quay-street views see crisp
    // Varenna joinery, shutters, and stone quoins instead of blank stucco sides!
    for(const dir of [0,Math.PI,-half,half]){
      m.origin({...origin,yaw:origin.yaw+dir})
      const sideFace=Math.abs(dir)===half
      const faceW=sideFace?d:w
      const fz=(sideFace?w:d)*.5
      const bays=2
      // Stone corner quoins & horizontal string course on side/front elevations
      for(const qSign of [-1,1])m.front(qSign*(faceW*.5-.14),H*.5,fz+.016,.24,H,dim(coping,.88),P.wall,.3,3)
      m.box(0,2.92,fz+.018,faceW+.08,.12,.12,coping,P.wall,1.8,.82,'b')
      if(sideFace&&hip===0)m.front(0,H+.58,fz+.022,.48,.58,0x2c322f,P.louvre)
      for(let lv=0;lv<levels;lv++){
        const wy=1.42+lv*2.92,wh=lv===1&&dir===0?1.88:1.42,ww=.92
        // Street side ground level gets a timber doorway instead of windows
        if(dir===Math.PI&&lv===0){
          m.front(0,1.22,fz+.03,1.32,2.38,0x523927,P.door)
          m.box(0,2.45,fz+.08,1.54,.16,.18,coping,P.plaster,1.2,.84,'b')
          continue
        }
        // Skip interior party-wall windows between touching neighbour boathouses;
        // wider gable flanks (>= 5.2 m) show two staggered bays rather than one.
        const count=sideFace&&d<5.2?1:bays
        for(let c=0;c<count;c++){
          const wx=count===1?0:(c-.5*(count-1))*(faceW*.46)
          m.front(wx,wy,fz+.022,ww+.14,wh+.14,dim(coping,.90))
          m.front(wx,wy,fz+.028,ww,wh,0xcfc5b4,P.hotel)
          m.box(wx,wy-wh*.5-.045,fz+.10,ww+.22,.09,.24,stone,0,0,.78,'b')
          // Varied open / half-ajar / closed Lombardy shutters
          for(const side of [-1,1]){
            const st=(idx*7+lv*3+c*5+(side>0?2:0)+(sideFace?1:0))%5
            const ang=st===0?2.94:st===1?1.15:st===2?.52:.20
            const edge=wx+ww*.5*side,sw=ww*.48
            const tip=edge+side*sw*Math.cos(ang),out=fz+.052+sw*Math.sin(ang)
            m.face([edge,wy-wh*.5,fz+.048],[tip,wy-wh*.5,out],[tip,wy+wh*.5,out],[edge,wy+wh*.5,fz+.048],shutCol,P.louvre)
          }
          // Iron balcony + terracotta flower box on selected lake-facing & end-gable windows
          if((dir===0&&lv===1&&c===idx%2)||(sideFace&&lv===1&&idx===0)){
            m.layer='trim'
            m.box(wx,wy-wh*.5-.06,fz+.38,ww+.52,.13,.76,stone,P.paving,1.8,.74,'b')
            m.box(wx,wy-wh*.5+.84,fz+.72,ww+.52,.055,.055,iron)
            for(let bI=0;bI<=5;bI++){
              const bx=wx+(ww+.48)*(bI/5-.5)
              m.front(bx,wy-wh*.5+.42,fz+.72,.034,.82,iron)
            }
            m.box(wx,wy-wh*.5+.74,fz+.82,ww*.76,.22,.22,0xae5c3f)
            m.box(wx,wy-wh*.5+.90,fz+.82,ww*.80,.18,.28,0x4c6835,P.leaves,.7,.6)
            m.layer='structure'
          }
        }
      }
    }
  }
  // 6. Working lakeside clutter along quay bastions & pier aprons:
  //    weathered wooden fish crates, coiled mooring ropes, terracotta amphorae,
  //    and an upturned wooden skiff resting on chocks near the boathouses.
  function ropeCoil(cx,cy,cz,r0=.14,turns=2.6,col=0xc1af8e){
    const pts=[]
    const steps=18
    for(let i=0;i<=steps;i++){
      const t=i/steps,a=t*turns*Math.PI*2,rad=r0+t*.18
      pts.push([cx+Math.cos(a)*rad,cy+.028+.018*Math.sin(t*Math.PI),cz+Math.sin(a)*rad])
    }
    m.pipe(pts,.024,col,4)
  }
  function dockBollard(u){
    const p=line.at(u)
    if(!m.owns(p.s))return
    m.origin(besideLane(p,quayWidth(u)-.72,.14,half))
    m.lathe(0,0,0,[[.18,0],[.17,.08],[.11,.13],[.10,.34],[.14,.39],[.13,.46],[0,.47]],0x373c39,8)
    ropeCoil(.34,0,-.12,.11,2.2,0xbba884)
  }
  function woodenCrate(cx,cy,cz,w,h,d,col){
    m.box(cx,cy+h*.5,cz,w,h,d,col,P.boards,1.2,.78,'u')
    for(const sx of [-1,1])for(const sz of [-1,1]){
      m.box(cx+sx*(w*.5-.02),cy+h*.5,cz+sz*(d*.5-.02),.045,h+.01,.045,dim(col,.76),P.boards,.8,.72,'u')
    }
    m.box(cx,cy+h*.5,cz+d*.5+.008,w,.05,.02,dim(col,.82),P.boards,.8,.76,'b')
    m.box(cx,cy+h*.5,cz-d*.5-.008,w,.05,.02,dim(col,.82),P.boards,.8,.76,'f')
  }
  m.layer='detail'
  for(const [u,off,kind] of [
    [400,2.1,'skiff'],[504,1.2,'crates'],[559,2.2,'crates'],[582,1.1,'amphora'],
    [651,2.0,'skiff'],[672,1.1,'crates'],[740,2.3,'amphora']
  ]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    m.origin(besideLane(p,quayWidth(u)+off,-.42,half+(u%5-.5)*.22))
    if(kind==='skiff'){
      // Upturned weathered timber rowing boat resting on chocks beside the water
      m.box(0,.22,0,3.45,.38,1.18,0x745840,P.timber,1.8,.76,'u')
      m.box(0,.44,0,3.10,.16,.92,0x5e4734,P.timber,1.6,.72,'u')
      for(const sx of [-.95,.95])m.box(sx,.04,0,.22,.14,1.28,0x493b2d,P.timber,1.2,.70,'u')
    }else if(kind==='crates'){
      // Stacked wooden dockside crates & coiled hemp mooring line
      woodenCrate(-.45,0,0,.76,.52,.54,0x8b6a49)
      woodenCrate(.26,0,.12,.64,.44,.48,0x795b3d)
      woodenCrate(-.36,.52,-.04,.58,.36,.44,0x947350)
      ropeCoil(.74,0,-.24,.12,2.4,0xa69478)
    }else{
      // Pair of weathered terracotta planters & coiled dock line
      m.frustum(-.38,.02,0,.28,.28,.64,1.22,0xa8593c,P.plaster,7)
      m.frustum(.32,.02,.18,.22,.22,.48,1.18,0x984f36,P.plaster,7)
      ropeCoil(.84,0,-.18,.12,2.3,0xa39278)
    }
  }
  // 7. Grounded quay-edge cast-iron mooring bollards & lived-in foreground
  //    waterfront clusters right along quay-street (u=455..490) and
  //    harbour-water (u=582..620), strictly !m.compact on m.layer='detail'.
  for(const u of [457,463.5,471,482,487,566,584.5,597.5,610,622,648,696]){
    dockBollard(u)
  }
  // Keep foreground quay-street sightline (u=458..489) open to moored boats
  // below the red railing (only low iron bollards + coiled rope along this stretch).
  for(const [u,off,kind] of [
    [447.0,8.8,'bistro-mini'],
    [585.5,9.4,'urns-rope'],[595.0,9.8,'crates-oars'],[601.5,9.4,'urns-rope'],
    [609.5,9.2,'crates-oars']
  ]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const cr=rng(Math.round(u*17)+31)
    m.origin(besideLane(p,off,.14,half+((u%7)-3)*.11))
    if(kind==='crates-oars'){
      woodenCrate(-.42,0,.04,.74,.48,.52,0x8d6c4b)
      woodenCrate(.28,0,.14,.60,.40,.46,0x76573a)
      woodenCrate(-.32,.48,-.05,.54,.34,.42,0x997856)
      // Pair of leaning weathered wooden rowing oars resting against the crates
      for(const [ox,oz,lean] of [[-.82,-.14,.18],[-.68,-.18,.11]]){
        m.pipe([[ox,0,oz],[ox+lean,1.42,oz+.22]],.022,0xc1905a,5,P.boards)
        m.box(ox+lean*.28,.22,oz+.04,.13,.42,.028,0xa67642,P.boards,.9,.78,'u')
      }
      ropeCoil(.72,0,-.16,.11,2.5,0xbba783)
    }else if(kind==='urns-rope'){
      for(const [ux,uz,sc,col] of [[-.34,.04,1,0xb46242],[.30,.16,.78,0x9f5238]]){
        m.lathe(ux,0,uz,[[.20*sc,0],[.26*sc,.07*sc],[.31*sc,.34*sc],[.27*sc,.56*sc],[.32*sc,.62*sc],[.26*sc,.64*sc],[0,.62*sc,0x493725]],col,10,P.plaster)
        puff(m,cr,2,ux,.64*sc,uz,.58*sc,.62*sc,0xb9cc9e,8)
        spray(m,7,ux,.68*sc,uz+.08*sc,.46*sc,.44*sc,cr()*6,.92,.2,0xffe4e4,.72)
      }
      ropeCoil(.76,0,-.20,.12,2.2,0xb4a07e)
    }else if(kind==='bistro-mini'){
      terrace(m,0x21594b,Math.round(u),false)
      m.layer='detail'
      menu(m,-1.18,0,.22)
    }
  }
  m.layer='structure'
}
function piazza(m,line){
  const p=line.at(565)
  if(!m.owns(p.s))return
  m.origin(besideLane(p,-21.42,.979,Math.PI*.5))
  m.box(0,-.899,2.883,30.026,.987,12.433,marble,P.paving,3.412,.719,'u')
  m.box(0,-.957,10.291,26.91,.972,5.249,stone,P.paving,3.412,.66,'u')
  for(let i=0;i<4;i++)m.box(0,-.584-.137*i,13.12+.346*i,10.73,.247,.41,marble,P.paving,2.411,.71,'u')
  for(const side of [-1,1]){
    m.box(side*9.633,-.323,11.374,4.986,.767,3.719,0xc2b39a,P.wall,2.61,.6,'u')
    m.box(side*9.633,.133,11.374,5.14,.137,3.847,ivory,P.plaster,3)
  }
  if(!m.compact)sagrato(m)
}
function alleys(m,line){
  // Steep stepped granite lanes (contrade) with weathered stone parapets and
  // arched masonry sottoportici climb between the staggered townhouse clusters.
  const lanes=m.compact?[424,492,636,682]:[384,418,452,486,518,544,596,630,666,704,742]
  const steps=m.compact?20:54
  for(const [idx,u] of lanes.entries()){
    const r=line.at(u)
    if(!m.owns(r.s))continue
    m.origin(besideLane(r,-15,.03,Math.PI*.5))
    for(let j=0;j<steps;j++){
      const y=.085+j*(m.compact?.153:.272),z=6.547-j*.435
      m.box(0,y,z,1.62,.42,.46,stone,P.paving,2,1,'ub')
      if(!m.compact&&j%5===0){
        for(const side of [-1,1])m.box(side*.96,y+.62,z-.68,.26,1.48,1.95,0xb8ae9f,P.wall,2.2,.74,'u')
      }
      if(!m.compact&&idx%2===0&&(j===14||j===32)){
        m.box(0,y+3.35,z-.4,2.25,.85,1.85,0xd9c29f,P.plaster,2.4,.82,'u')
        for(const side of [-1,1])m.box(side*.98,y+1.65,z-.4,.34,3.1,1.85,0xb5ab9c,P.wall,2.2,.76,'u')
      }
    }
  }
}
const ivory=0xffe8bb
function lamp(m,p,off){
  m.origin(besideLane(p,off,.114))
  const s=off>0?-1:1
  m.lathe(0,-.074,0,[[.173,0],[.176,.182],[.099,.796],[.074,.816],[.047,3.731],
    [.077,3.774,0x78695b],[.017,3.925]],0x39443b,6)
  m.pipe([[0,3.003,0],[.119*s,3.303,0],[.331*s,3.542,0],[.531*s,3.669,0]],.027,iron,4)
  m.pipe([[0,3.683,0],[s*.692,3.683,0],[s*.764,3.606,0]],.032,iron,4)
  m.frustum(s*.701,3.025,0,.199,.197,.459,1.35,0xf2d69b,0,4,.785)
  m.frustum(s*.701,3.47,0,.39,.387,.213,.099,iron,0,4,.785)
  m.frustum(s*.701,2.979,0,.287,.301,.075,.51,iron,0,4,.785)
  for(const z of [-1,1])m.face([s*.837,3.02,.131*z],[s*.868,3.02,.131*z],[s*.927,3.49,.193*z],[s*.89,3.49,.193*z],iron)
  // Hanging baskets frame the lake without a separate foliage batch.
  const x=.569
  m.front(x*.5,2.875,0,x,.042,iron)
  m.frustum(x,1.991,0,.14,.139,.223,1.995,0x96624a,0,5)
  for(const k of [-1,1])m.face([x+.197*k,2.189,0],[x+.213*k,2.189,0],[x+.008*k,2.876,0],[x-.008*k,2.876,0],iron)
  for(let j=0;j<7;j++){
    const a=j*2.4,d=.18*Math.sin(a),z=.18*Math.cos(a)
    const pt=(u,v)=>[x+d*(1+v*1.536)+z*u,2.054+v*(.375+.116*Math.sin(j*8)),z*(1+v*1.38)-d*u]
    m.face(pt(-1.4,0),pt(1.4,0),pt(1.4,1),pt(-1.4,1),0xc0be8a,Q.twig)
  }
}
function bench(m,p){
  m.origin(besideLane(p,5.788,.156,-Math.PI*.5))
  for(const x of [-.759,.759]){
    m.box(x,.245,0,.088,.471,.485,iron)
    m.box(x,.627,-.211,.073,.64,.091,iron)
  }
  m.box(0,.46,0,1.936,.081,.49,0x91664a,P.timber,1.24)
  for(const y of [.649,.844])m.box(0,y,-.184,1.935,.171,.052,0x99613e,P.timber,1.247)
}
function parasol(m,brand,canvas,spin){
  m.box(0,1.471,0,.059,2.958,.059,iron,0,0,1,'ut')
  const point=(a,r,h)=>[Math.sin(a)*r,h,Math.cos(a)*r]
  // Slightly bowed canvas panels and a separate scalloped valance.
  const segments=8,step=2*Math.PI/segments
  for(let j=0;j<segments;j++){
    const a=spin+step*j,b=a+step,mid=.5*(a+b)
    const tint=j%2?brand:canvas
    const edge=angle=>point(angle,1.471,2.218)
    const A=edge(a),B=edge(b)
    const draw=angle=>point(angle,1.471,2.096)
    const peak=[0,2.945,0]
    if(m.compact)m.face(A,B,peak,null,tint)
    else {
      const U=point(a,.657,2.723),V=point(b,.657,2.723)
      m.face(A,B,V,U,tint)
      m.face(U,V,peak,null,dim(tint,1.07))
    }
    const bow=point(mid,1.471*Math.cos(step*.5),2.021)
    m.face(draw(a),draw(b),B,A,dim(tint,.94))
    m.face(draw(a),bow,draw(b),null,dim(tint,.94))
  }
  m.frustum(0,2.903,0,.127,.127,.1,.531,brand,0,6)
}
function trattoria(m,brand,canvas,code){
  const round=code%3===0
  const n=round?10:4,rad=round?.508:.598
  const corners=[]
  for(let j=0;j<n;j++){
    const angle=Math.PI*(.25+2*j/n)
    const x=Math.cos(angle),z=Math.sin(angle)
    corners.push([[x*rad,.782,z*rad],[x*(rad+.016),round?.656:.411,z*(rad+.016)]])
  }
  for(let j=0;j<n;j++){
    const [A,B]=corners[j],[C,D]=corners[(j+1)%n]
    m.face(A,[0,.782,0],C,null,canvas)
    if(round)m.face(B,A,C,D,canvas)
    else{
      const middle=[(B[0]+D[0])*.5,.612,(B[2]+D[2])*.5]
      m.face(A,middle,C,null,brand)
      m.face(B,middle,A,null,dim(brand,.914))
      m.face(middle,D,C,null,dim(brand,.747))
    }
  }
  m.box(0,.019,0,.472,.043,.472,iron,0,0,1,'u')
  for(const sign of [-1,1]){
    const x=sign*(.646+.09*Math.sin(code+sign)),wood=0x9e653c
    m.box(x,.43,0,.404,.041,.435,wood,P.timber)
    for(const side of [-1,1]){
      const z=side*.178
      const a=x+sign*.177
      m.face([a+.024,0,z],[a-.024,0,z],[a-.024+sign*.052,.861,z],[a+.024+sign*.052,.861,z],iron)
      m.face([a,0,z+.016],[a,0,z-.016],[a+sign*.052,.861,z-.016],[a+sign*.052,.861,z+.016],iron)
      m.box(x-.178*sign,.223,z,.037,.446,.038,iron,0,0,1,'ut')
    }
    const at=x+sign*.217
    for(const y of [.706,.826])m.box(at,y,0,.037,.079,.419,wood,P.timber,0,1,'s')
    // A porcelain cup on its saucer, espresso dark at the rim.
    if(code%2===0||sign===1){
      const c=.283*sign
      m.frustum(c,.789,.134,.084,.084,.015,1,canvas,0,6)
      m.frustum(c,.803,.134,.032,.032,.065,1.43,white,0,6)
      m.face([c-.03,.864,.101],[c-.03,.864,.167],[c+.03,.864,.167],[c+.03,.864,.101],0x563021)
      m.front(c,.804,.131,.14,.02,canvas)
    }
  }
}
function caffe(m,line){
  const red=0xb6302b,green=0x21594b,canvas=0xfff0d2
  const tables=[[442,green,2],[489.5,canvas,2],[527,red,3],[553,red,2],
    [634,0xdaa044,2],[693,green,2],[715,red,2]]
  if(!m.compact)tables.push([596,green,2])
  for(const [u,brand,count] of tables){
    for(let i=0;i<count;i++){
      const isHeroCafe=u===489.5
      const spacing=m.compact?4.117:isHeroCafe?5.2:4.463+.72*Math.sin(u*.199)
      const p=line.at(u+i*spacing)
      if(!m.owns(p.s))continue
      const depth=m.compact?7.58:isHeroCafe?(6.65+(i%2)*.75):7.074+.697*Math.sin(u*4+i*1.52)
      m.origin(besideLane(p,depth+.21*Math.sin(u+i),.137,i*.34+Math.sin(u*.76)*.54))
      if(!m.compact){
        terrace(m,brand,u+i,(u===553||u===693)&&i===0,isHeroCafe)
        continue
      }
      m.layer='trim'
      parasol(m,brand,canvas,i*.33)
      m.layer='detail'
      trattoria(m,brand,canvas,u+i)
    }
  }
  m.layer='structure'
}
// Sculpted matte-draped summer Lake Como pedestrians & seated cafe diners
// (12-sided contoured cloth folds using non-emissive matte P.plaster rather than
// emissive P.linen so figures take full directional sun/shadow shading cleanly;
// sloped shoulders, waistbelts, articulated elbows/knees; detail layer, 0 B Compact).
function strollers(m,line){
  if(m.compact)return
  const prevL=m.layer
  m.layer='detail'
  function walker(topCol,bottomCol,hairCol,pose,scale=1,hatCol=0){
    const s=scale,skin=0xc69474,shoe=0x382d25,belt=0x3e3228
    const dress=pose===2
    const stride=pose===1?0:.17*s
    // Articulated striding legs with knee bend & matte trousers/skin shading
    for(const [sx,dir] of [[-.085*s,1],[.085*s,-1]]){
      const dz=dir*stride
      m.rings(4,6,dress?0:P.plaster,1,(t,a)=>{
        const r=(t<.10?.054:t<.48?.041+.011*t:.052+.022*(t-.48))*s
        const knee=Math.sin(t*Math.PI)*.038*s*dir
        const zOff=dz*(1-t*.82)+knee
        const c=t<.10?shoe:(dress&&t<.62?dim(skin,.86+.14*t):dim(bottomCol,.78+.22*t))
        return [sx+Math.cos(a)*r,t*.81*s,zOff+Math.sin(a)*r*(t<.10?1.52:1),c]
      })
    }
    // Draped matte cloth sundress or tailored shirt with natural sloped shoulders & waist
    if(dress){
      m.rings(5,8,P.plaster,2,(t,a)=>{
        const pleat=1+.09*Math.sin(a*7+t*1.9)*(1-t*.72)
        const rx=(.24-.122*t+.042*Math.sin(t*Math.PI))*pleat*s
        const rz=(.19-.098*t+.028*Math.sin(t*Math.PI))*pleat*s
        const shade=.74+.24*t+.07*Math.sin(a*7+t*1.9)
        return [Math.cos(a)*rx,(.44+t*.57)*s,Math.sin(a)*rz,dim(topCol,shade)]
      })
      m.rings(4,8,P.plaster,2,(t,a)=>{
        // Natural shoulder slope tapering cleanly into neck (t>0.82)
        const sh=t>.82?(1-(t-.82)/.18*.58):1
        const rx=(.115+.052*Math.sin(t*Math.PI*.78))*sh*s
        const rz=(.076+.028*Math.sin(t*Math.PI*.78))*sh*s
        const c=t<.12?belt:dim(topCol,.82+.18*t)
        return [Math.cos(a)*rx,(.99+t*.37)*s,Math.sin(a)*rz,c]
      })
    }else{
      m.rings(5,8,P.plaster,2,(t,a)=>{
        const fold=1+.045*Math.sin(a*5+t*3.1)
        const sh=t>.80?(1-(t-.80)/.20*.55):1
        const rx=(.136+.056*Math.sin(t*Math.PI*.80))*sh*fold*s
        const rz=(.086+.030*Math.sin(t*Math.PI*.80))*sh*fold*s
        const c=t<.10?belt:dim(topCol,.76+.24*t)
        return [Math.cos(a)*rx,(.78+t*.59)*s,Math.sin(a)*rz,c]
      })
    }
    // Neck, realistically scaled head, fuller sculpted hair / matte woven straw hat
    m.rings(2,6,0,1,(t,a)=>{
      const r=.041*s
      return [Math.cos(a)*r,(1.34+t*.08)*s,Math.sin(a)*r,dim(skin,.88+.08*t)]
    })
    m.rings(4,8,0,1,(t,a)=>{
      const r=.088*Math.sin((.10+.82*t)*Math.PI)*s
      const backHair=t>.40||Math.sin(a)<-.15&&t>.18
      return [Math.cos(a)*r,(1.40+t*.21)*s,Math.sin(a)*r,backHair?hairCol:dim(skin,.94)]
    })
    if(hatCol){
      m.lathe(0,1.55*s,0,[
        [.22*s,.004*s],[.215*s,.018*s],[.112*s,.028*s],[.100*s,.090*s,dim(hatCol,.86)],
        [.088*s,.108*s,dim(hatCol,.92)],[0,.110*s,dim(hatCol,.92)]
      ],dim(hatCol,.90),10,P.plaster)
    }else if(dress){
      m.rings(2,6,0,1,(t,a)=>{
        const r=.048*Math.sin((.15+.75*t)*Math.PI)*s
        return [Math.cos(a)*r,(1.43+t*.09)*s,-.082*s+Math.sin(a)*r,dim(hairCol,.90)]
      })
    }
    // Articulated curved arms joined smoothly at sloped shoulders + woven beach tote
    const sleeveC=dim(topCol,.86)
    if(pose===1){
      for(const sx of [-1,1]){
        m.pipe([[sx*.155*s,1.30*s,0],[sx*.185*s,1.10*s,.11*s]],.037*s,sleeveC,5)
        m.pipe([[sx*.185*s,1.10*s,.11*s],[sx*.140*s,1.01*s,.27*s]],.029*s,skin,5)
      }
    }else{
      for(const [sx,dir] of [[-1,-1],[1,1]]){
        const sw=dir*stride
        const elbow=[sx*.185*s,1.07*s,sw*.75]
        const hand=[sx*.160*s,.84*s,sw*1.25+.05*s]
        m.pipe([[sx*.155*s,1.30*s,0],elbow],.037*s,dress?skin:sleeveC,5)
        m.pipe([elbow,hand],.029*s,skin,5)
      }
      if(dress){
        m.box(.22*s,.70*s,stride*.85,.095*s,.25*s,.23*s,0xb4925e,P.plaster,1.5,.84,'u')
      }
    }
  }
  // Seated summer cafe diners tucked naturally around open cream parasols (u=489.5..495)
  function diner(topCol,bottomCol,hairCol,scale=1,hatCol=0){
    const s=scale,skin=0xc69474,shoe=0x382d25
    for(const sx of [-.085*s,.085*s]){
      m.pipe([[sx,.46*s,.04*s],[sx,.44*s,.33*s]],.050*s,bottomCol,5)
      m.pipe([[sx,.44*s,.33*s],[sx,.05*s,.35*s]],.040*s,bottomCol,5)
      m.box(sx,.03*s,.40*s,.075*s,.06*s,.13*s,shoe)
    }
    m.rings(4,8,P.plaster,2,(t,a)=>{
      const sh=t>.80?(1-(t-.80)/.20*.52):1
      const rx=(.138+.046*Math.sin(t*Math.PI*.82))*sh*s,rz=(.088+.026*Math.sin(t*Math.PI*.82))*sh*s
      return [Math.cos(a)*rx,(.47+t*.55)*s,-.02*s+Math.sin(a)*rz,dim(topCol,.80+.20*t)]
    })
    m.rings(3,6,0,1,(t,a)=>{
      const r=.086*Math.sin((.12+.80*t)*Math.PI)*s
      return [Math.cos(a)*r,(1.03+t*.20)*s,.01*s+Math.sin(a)*r,t>.44?hairCol:dim(skin,.94)]
    })
    if(hatCol)m.frustum(0,1.19*s,.01*s,.20*s,.20*s,.038*s,.52,dim(hatCol,.90),P.plaster,8)
    for(const sx of [-1,1]){
      m.pipe([[sx*.155*s,.95*s,0],[sx*.18*s,.77*s,.14*s],[sx*.12*s,.78*s,.32*s]],.030*s,skin,4)
    }
  }
  // Natural sunlit/shaded Lake Como pedestrians walking along the cafe promenade
  // & left sidewalk (mid-foreground u=489..518 + seated cafe diners u=488.5..498.5).
  for(const [u,off,yawOff,topC,botC,hairC,pose,sc,hatC] of [
    [490.8,5.6,.34,0xd6ccba,0xd6ccba,0x523824,2,.93,0xcfb990],
    [491.7,6.3,.16,0xb6c4ce,0x3d4a56,0x34261e,0,1.00,0],
    [494.5,-4.9,.24,0xd4c4ae,0x6e523e,0x442d1e,2,.94,0],
    [502.4,-4.8,2.92,0xc4b8a4,0x3a4754,0x35281e,0,.98,0],
    [505.5,5.9,.28,0xd2c0a4,0x384a58,0x36281e,0,1.00,0],
    [516.5,7.0,.18,0xcabaa0,0x344658,0x3b2c22,0,1.00,0],
    [517.8,7.9,-.22,0xd8d0c0,0xc6baa6,0x523624,2,.94,0xcfb990],
    [529.0,8.2,1.28,0x466070,0xb4a58c,0x2d241e,1,.98,0],
    [544.5,6.8,3.04,0x486250,0x36383c,0x442e20,0,1.01,0],
    [546.2,6.0,3.18,0xc49852,0x3a4858,0x2a201b,2,.94,0xcab68e],
    [562.5,7.4,.18,0xb6624a,0x35404a,0x4a3424,0,.98,0xcab68e]
  ]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    m.origin(besideLane(p,off,.156,yawOff))
    walker(topC,botC,hairC,pose,sc,hatC)
  }
  for(const [u,off,yawOff,topC,botC,hairC,sc,hatC] of [
    [489.5,6.05,1.45,0xc6bca6,0x3a4856,0x36261c,.97,0],
    [489.5,7.35,-1.65,0xd4c2b2,0x564036,0x503624,.92,0xcfb990],
    [494.7,6.80,1.52,0x4a6070,0x343940,0x2c221c,.99,0],
    [494.7,8.05,-1.58,0xd2ccbe,0x70503c,0x442e20,.93,0]
  ]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    m.origin(besideLane(p,off,.156,yawOff))
    diner(topC,botC,hairC,sc,hatC)
  }
  m.layer=prevL
}
const white=0xffffff
export function promenade(m,line){
  waterside(m,line)
  waterfrontMasonry(m,line)
  if(!m.compact)gutter(m,line)
  riva(m,line,quayWidth)
  piazza(m,line)
  alleys(m,line)
  for(let u=389;u<765;u+=23.4){
    const p=line.at(u)
    if(m.owns(p.s)){
      m.layer='trim'
      if(m.compact)lamp(m,p,4.81)
      else lampione(m,p,4.771,Math.round(u))
      m.layer='structure'
    }
  }
  m.layer='detail'
  for(const u of [414,433,468,510,545,580,611,656,738]){
    const p=line.at(u)
    if(m.owns(p.s)){
      if(m.compact)bench(m,p)
      else panchina(m,p,u)
    }
  }
  m.layer='structure'
  caffe(m,line)
  strollers(m,line)
  if(!m.compact)mercato(m,line)
}
