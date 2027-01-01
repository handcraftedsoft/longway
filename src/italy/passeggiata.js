// Static people on the pedestrian quay. The origin is on the walking
// surface between the shoes. +Z is forward, with distances in metres.
import {dim,besideLane} from './kit.js'
import {pattern as P} from './patterns.js'
import {seatHeight} from './terrace.js'

const {cos,sin,PI}=Math
const tan=0xb47c5f,calf=0xc18f6c,espresso=0x30251f
export const walkers=[
  // Station, signed offset, facing, shirt, bottoms, head, pose, stature, hat, optional hand gesture
  [478.7,6.40,PI+.066,0xf2e8d2,0xe6dbc6,0x422c21,2,.947,0xd9bd8d],
  [479.1,7.34,PI+.19,0xe0d3bd,0x243144,0x37271e,3,1.064,0],
  [482.2,-4.65,PI+.194,0xf0e4d2,0xdfd5bd,0x291b15,2,.979,0],
  [490.8,5.32,PI+.34,0xefe3d5,0xad674e,0x523824,2,.93,0],
  [496.3,4.82,PI+.16,0xb6c4ce,0x3d4a56,0x34261e,0,1.00,0],
  [494.5,-4.9,.24,0xd4c4ae,0x6e523e,0x442d1e,0,.94,0],
  [502.4,-4.8,2.92,0xc4b8a4,0x3a4754,0x35281e,0,.98,0],
  [505.5,5.9,.28,0xd2c0a4,0x384a58,0x36281e,0,1.00,0],
  [464.8,6.95,.17,0xcabaa0,0x344658,0x3b2c22,0,1.00,0],
  [464.4,7.91,-.22,0xc89c69,0x5f7481,0x523624,2,.94,0xcfb990],
  // A conversation at the parapet, beside the water stairs.
  [481.8,9.42,-2.12,0x375362,0xb4a58c,0x2d241e,1,1.012,0,true],
  [544.5,6.8,3.04,0x486250,0x36383c,0x442e20,0,1.01,0],
  [546.2,6.0,3.18,0xc49852,0x3a4858,0x2a201b,2,.94,0xcab68e],
  [482.7,8.30,.83,0xb6624a,0x35404a,0x4a3424,1,.961,0xcab68e],
  [484.7,8.68,1.52,0xa63e25,0xe2c89a,0x372922,1,.938,0],
  [486.2,4.84,.25,0x31505c,0xddc997,0x392b24,0,1.057,0],
  [495.4,-5.83,-.27,0xc08248,0x954d3e,0x784830,2,.957,0xe6cc9b],
  [505.8,-5.12,3.22,0xe3dbb4,0x61483c,0x432c21,2,.949,0],
  [511.3,5.05,2.88,0xab5939,0xc3b093,0x684327,0,.992,0],
  [512.2,5.99,3.19,0xe1c896,0x3f6857,0x37251f,2,.96,0xb9966e],
  [453.9,4.65,.24,0x435e75,0xd9d5b1,0x31271f,0,1.012,0],
  [455.6,5.43,.05,0xf4e9cf,0xb14229,0x684629,2,.965,0]
]

// The profiles change width, depth and centre along a joint. Tessellate
// creases into cloth silhouettes so they also appear on the pavement.
function form(m,col,s,x,z,rows,n=8,slot=0,pleats=0){
  m.rings(rows.length-1,n,slot,1,(t,a)=>{
    const [y,rx,rz,shift=0,c=col,lean=0]=rows[Math.round(t*(rows.length-1))]
    const wave=sin(5*a+t*1.39)+.47*sin(3*a-t*2.84)
    const fold=1+wave*pleats
    return [(x+lean+rx*cos(a)*fold)*s,y*s,(z+shift+rz*sin(a)*fold)*s,
      pleats?dim(c,1+wave*pleats*1.38):c]
  })
}
// A shoe pivots around the front edge of the sole. Hold the toe on
// the granite as the heel rises. The supporting foot stays flat.
function loafer(m,s,x,z,col,sandal,pitch=0){
  if(pitch){
    const kit=m,c=cos(pitch),d=sin(pitch),toe=s*(z+.165)
    m={rings:(rows,n,slot,tiles,point)=>kit.rings(rows,n,slot,tiles,(t,a)=>{
      const [X,Y,Z,color]=point(t,a)
      return [X,c*Y-d*(Z-toe),toe+c*(Z-toe)+d*Y,color]
    })}
  }
  const sole=dim(col,.61)
  form(m,col,s,x,z,[
    [0,.05,.118,.047,sole],[.018,.055,.128,.047,sole],
    [.03,.053,.126,.049],[.052,.05,.108,.036,sandal?calf:col],
    [.078,.041,.067,.002],[.084,.026,.048]
  ],8)
}
function head(m,s,x,y,z,tone,cap,straw,bun){
  // Jaw, temples and nape. Keep the hat brim off the eyeline.
  const r=(dx,dy,dz)=>[(x+dx)*s,(y+dy)*s,(z+dz)*s]
  m.pipe([r(0,-.074,-.027),r(0,.061,-.003)],.054*s,tone,6)
  m.rings(6,10,0,1,(t,a)=>{
    const radius=[.041,.069,.081,.086,.087,.071,0][Math.round(6*t)]
    const cover=t>.65||sin(a)<.06&&t>.16
    return [...r(radius*cos(a),.228*t,.016-.028*t+radius*sin(a)*1.16),
      cover?cap:dim(tone,.83+.22*t)]
  })
  for(const sign of [-1,1])m.pipe([r(sign*.074,.081,.002),r(sign*.078,.13,-.002)],.016*s,tone,5)
  if(straw){
    const brim=(y+.17)*s
    m.lathe(s*x,brim,z*s,[[.186*s,0],[.201*s,.013*s],[.114*s,.025*s],
      [.107*s,.030*s,espresso],[.101*s,.054*s,espresso],[.097*s,.056*s],
      [.085*s,.109*s],[0,.113*s]],straw,14,P.plaster)
  }else if(bun){
    form(m,cap,s,x,z-.093,[[y+.094,.014,.012],[y+.123,.054,.053],
      [y+.172,.05,.041],[y+.192,0,0]],7)
  }
}

// Counter-rotation starts at the belt, with a smaller turn of the
// shoulders towards the lead foot. Turn the head about the neck,
// carrying the ears, nape and hat with it. Apply to every clothing
// attachment, including the basket handles.
function carriage(m,s,phase,glance){
  const move=([x,y,z,...tail])=>{
    const level=y/s
    const chest=Math.min(1,Math.max(0,(level-.78)/.53))
    const look=Math.min(1,Math.max(0,(level-1.36)/.08))
    const turn=-.232*phase*chest+glance*look
    const c=cos(turn),d=sin(turn)
    return [c*x+d*z-.034*phase*chest*s,
      y+x*(.094*phase*chest+.058*look)-.07*look*z,c*z-d*x+.046*s*chest,...tail]
  }
  return {
    pipe:(path,...rest)=>m.pipe(path.map(move),...rest),
    rings:(rows,n,slot,tiles,point)=>m.rings(rows,n,slot,tiles,(t,a)=>move(point(t,a))),
    lathe(x,y,z,profile,col,n,slot){
      m.rings(profile.length-1,n,slot,1,(t,a)=>{
        const [r,h,c]=profile[Math.round(t*(profile.length-1))]
        return move([x+r*cos(a),y+h,z+r*sin(a),c??col])
      })
    }
  }
}

// Ground contact, gesture and clothes belong to the person at a
// station. Inserting a diner or another walker must never flip the
// leading foot of an existing couple.
function strideAt(u,standing,talking){
  if(standing)return {phase:0,glance:talking?-.125:.065}
  switch(u){
    case 478.7:return {phase:-.85,glance:-.68,basket:true,length:.305}
    case 479.1:return {phase:1,glance:.67,tote:true}
    case 482.2:return {phase:.88,glance:.73,basket:true,length:.391}
    case 464.4:return {phase:.88,glance:-.41}
    default:return {phase:(cos(u*2.51)>0?.92:-.87)+.073*sin(u*3.1),glance:.375*sin(u*3.44)}
  }
}

// Follow the leading shin in the lower third of the skirt. The
// weight of the fabric draws folds vertically near the waistband
// and spreads them into an uneven, turned hem below the knee.
function skirt(m,s,fabric,hem,phase){
  const cloth=[
    [hem,.263,.227,-.008],[hem+.021,.253,.222,-.005],[hem+.073,.226,.198],
    [.581,.202,.162],[.728,.167,.129],[.836,.155,.114],[.935,.126,.099],[1.012,.109,.082]
  ]
  m.rings(cloth.length-1,16,P.plaster,1,(t,a)=>{
    const [y,rx,rz,dz=0]=cloth[Math.round(t*(cloth.length-1))]
    const sweep=Math.max(0,1-t*1.59)
    const wave=sin(6*a+t*1.63+phase)+.48*sin(3*a-t*2.62)
    const flare=1+wave*(.055+.067*sweep)
    const lift=sweep*(.011*sin(3*a+phase)+.006*cos(5*a))
    const swing=phase*sweep
    const x=rx*cos(a)*flare+.033*swing
    const z=dz+rz*sin(a)*flare-.058*swing*cos(a)
    return [x*s,(y+lift)*s,z*s,dim(fabric,.985+.114*wave-.078*sweep)]
  })
}

function shoulderBag(m,s){
  const hide=0x664128
  // One continuous shoulder strap descends behind the upper arm.
  m.pipe([[-.298,.743,-.169],[-.221,.971,-.17],[-.161,1.232,-.132],
    [-.15,1.351,-.066],[-.149,1.368,.018],[-.164,1.308,.107],
    [-.211,1.174,.114],[-.287,.755,.068]].map(p=>p.map(t=>t*s)),.015*s,hide,5)
  form(m,0xab8156,s,-.291,-.04,[
    [.506,.045,.094],[.528,.068,.147],[.721,.069,.164,-.01],
    [.756,.061,.157,-.016,hide],[.759,.046,.135,-.015,0x573a26]
  ],10,P.plaster,.018)
}

function walk(m,shirt,pants,cap,pose,s,straw,gait,talking){
  const {basket,tote,phase,glance,length}=gait
  const dress=pose===2,shorts=pose===3,standing=pose===1
  const skin=dress?calf:tan
  const stride=standing?0:phase*(dress?.172:.247)
  const hem=length??(!straw?.469:s<.94?.384:.343)
  const shoe=dress?0x835133:0x463126
  for(const side of [-1,1]){
    const step=standing?side*(talking?.073:-.041):-side*stride,x=side*(standing?.111:.092)
    const lift=!standing&&step<0?.154+.121*Math.abs(phase):0
    const track=standing?0:dress?.041:.032
    loafer(m,s,x-side*track,step,shoe,dress,lift)
    const c=dress||shorts?skin:pants
    // Keep the hidden end of the calf inside the skirt. Extending a
    // full thigh through the moving folds used to pierce the fabric.
    const leg=[[.046+lift*.071,.034,.038,step+.081*lift,c,-side*track],
      [.121+lift*.09,.035,.04,.88*step+.056*lift,c,-side*track*.93],
      [.256,.052,.062,.62*step-.007+.12*lift,c,-side*track*.47]]
    if(!dress||hem>.36)leg.push([.36,.047,.057,.51*step+.018])
    if(dress)leg.push([hem+.067,.038,.041,.331*step])
    else leg.push([.44,.052,.061,.43*step+.042],[.55,.064,.068,.36*step+.021],
      [.745,shorts?.06:.078,shorts?.069:.091,.12*step],[.827,shorts?.047:.074,shorts?.058:.095])
    form(m,c,s,x,0,leg,7)
    if(shorts)form(m,pants,s,x,0,[[.466,.083,.085,.38*step+.03],
      [.482,.086,.087,.38*step+.028],[.708,.088,.099,step*.173],[.771,.071,.083,step*.081],[.826,.059,.068,-.009]],8,P.plaster,.032)
  }
  m=carriage(m,s,standing?0:phase,glance)
  if(dress){
    skirt(m,s,pants,hem,phase)
    form(m,shirt,s,0,0,[
      [.97,.122,.086],[1.029,.119,.083],[1.158,.144,.103,.019],
      [1.252,.158,.107,.026],[1.30,.156,.078,.014],[1.32,.142,.059]
    ],10,P.plaster,.028)
    form(m,skin,s,0,0,[[1.278,.143,.064],[1.335,.163,.075],[1.378,.116,.061],[1.40,.052,.044]],10)
    for(const a of [-1,1])m.pipe([[s*a*.101,s*1.271,s*-.066],
      [s*a*.12,s*1.335,-.059*s],[s*a*.117,s*1.379,0],[s*a*.12,s*1.34,.06*s],
      [s*a*.11,s*1.26,s*.11]],.014*s,shirt,5)
    form(m,dim(pants,.79),s,0,0,[[.96,.121,.093],[.994,.119,.089]],12,P.plaster,.031)
  }else{
    form(m,shirt,s,0,0,[
      [.742,.195,.144,-.011],[.778,.199,.149,-.012],[.875,.171,.126,-.016],
      [.947,.158,.111,-.012,dim(shirt,.943)],[1.037,.155,.117,-.017],
      [1.162,.181,.117,.009],[1.27,.207,.11,.017],
      [1.323,.189,.103],[1.381,.127,.086],[1.4,.069,.065,0,dim(shirt,.87)]
    ],12,P.plaster,.037)
    m.lathe(0,1.359*s,0,[[.102*s,0],[.073*s,.064*s],[.05*s,.057*s]],shirt,9,P.plaster)
  }
  if(tote)shoulderBag(m,s)
  head(m,s,0,1.415,.047,skin,cap,straw,dress)
  for(const side of [-1,1]){
    const point=(x,y,z,r)=>[x*side*s,y*s,z*s,r*s]
    const speaking=talking&&side>0
    const swing=standing?speaking?.291:side*.064+.062:tote&&side<0?-.116:side*stride
    // A slight bend opens the space between forearm and waist.
    // The gesturing palm turns up, while the other hand hangs down.
    const angle=standing?side>0?.64:.34:Math.max(0,swing*2.77+.21)
    const holding=basket&&side===-1
    const upper=point(dress?.14:.163,1.326,0,dress?.037:.045)
    const elbow=point(dress?.209:.253,1.062+.027*phase+.018*angle,swing*.59-.052,.038)
    const wrist=speaking?point(.261,1.275,.308,.027):tote&&side<0?point(.311,.877,.043,.027):
      point(holding?.235:dress?.192:.22,holding?.838:standing?.837+.233*angle:.819+.44*swing*swing+.062*angle,
        standing?.089+.267*angle:holding?.05:swing+.064+.063*angle,.026)
    if(!dress)m.pipe([upper,point(.191,1.293,-.006,.067),point(.206,1.229,.15*swing-.021,.068),
      point(.221,1.16,.32*swing-.036,.067),point(.225,1.128,.41*swing-.041,.073),
      point(.225,1.116,.42*swing-.041,.062)],.054*s,shirt,8,P.plaster)
    const palm=speaking?point(.246,1.324,.36,.036):
      [wrist[0],wrist[1]-.067*s,wrist[2]+.017*s,.036*s]
    const tips=speaking?point(.219,1.345,.411,.013):
      [palm[0]-.012*s*side,palm[1]-.056*s,palm[2]+.012*s,.014*s]
    const bicep=point(dress?.17:.216,dress?1.257:1.181,swing*.216-.024,dress?.044:.047)
    const forearm=[.64*elbow[0]+.36*wrist[0],.64*elbow[1]+.36*wrist[1],
      .64*elbow[2]+.36*wrist[2],.043*s]
    m.pipe([...(dress?[upper]:[]),bicep,elbow,forearm,wrist,palm,tips],.037*s,skin,7)
    m.pipe([wrist,[palm[0]-.021*side*s,palm[1]+.028*s,palm[2]+.03*s],
      [palm[0]-.026*side*s,palm[1]-.006*s,palm[2]+.024*s,.01*s]],.014*s,skin,4)
    if(basket&&side===-1){
      form(m,0xb08250,s,-.255,.05,[[.405,.067,.109],[.434,.077,.122],
        [.649,.084,.153],[.664,.086,.155,0,0x815b38],[.664,.06,.138,0,0x563521]],10,P.plaster)
      for(const x of [-.29,-.222])m.pipe([[s*x,.64*s,-.033*s],[s*x,.75*s,.005*s],
        [s*-.237,.779*s,.06*s],[s*x,.743*s,.119*s],[s*x,.641*s,.147*s]],.009*s,0x96683a,5)
    }
  }
}

const patrons=[
  [0xc6bca6,0x3a4856,0x36261c,.97,0],
  [0xd4c2b2,0x564036,0x503624,.92,0xcfb990],
  [0x4a6070,0x343940,0x2c221c,.99,0],
  [0xd2ccbe,0x70503c,0x442e20,.93,0],
  [0xa05742,0x675544,0x56483c,1.02,0],
  [0xf5ebcb,0x435c72,0x594237,.94,0]
]

export function guest(m,frame,id,gesture=id%5){
  m.origin(frame)
  const [shirt,trousers,cap,s,hat]=patrons[id%patrons.length]
  const hip=seatHeight+.068*s
  const lean=[.032,.068,.113,.126,.046][gesture]
  for(const side of [-1,1]){
    const x=side*.079*s,z=.299*s
    const seat=[x,hip,.014,.068*s]
    const knee=[x,hip-.018,z,.058*s]
    const ankle=[x*1.23,.058,z-.069,.037*s]
    m.pipe([seat,[x,hip+.008,z*.67,.066*s],knee,[x,.302,z-.026,.048*s],ankle],.062*s,trousers,7)
    loafer(m,s,side*.097,ankle[2]/s,espresso,false)
  }
  // Sit at the full-size seat plane, regardless of stature.
  m.rings(6,10,P.plaster,1,(t,a)=>{
    const sh=t>.80?1-(t-.8)*2.8:1
    const rx=(.136+.055*sin(t*PI*.82))*sh*s,rz=(.091+.022*sin(t*PI*.82))*sh*s
    return [cos(a)*rx,seatHeight+.58*t*s,-.015+lean*t+sin(a)*rz,
      t<.15?trousers:dim(shirt,.84+.16*t)]
  })
  const y=seatHeight+.63*s
  head(m,s,0,y/s,lean/s+.035,tan,cap,hat,false)
  for(const side of [-1,1]){
    const active=side===(gesture%2?1:-1)
    const sip=active&&gesture<2,chat=active&&gesture===2
    const elbow=[side*(sip?.256:.208),sip?.876:chat?.855:.787,.176+lean*.57]
    const wrist=sip?[side*.124,y+.027,lean+.194]:
      chat?[side*.165,.962,.285]:[side*.14,.834,.287]
    const palm=sip?[side*.094,y+.052,lean+.17]:
      chat?[side*.106,.992,.321]:[side*.11,.843,.341]
    m.pipe([[side*.155*s,y-.119,lean,.063*s],elbow],.044*s,shirt,6,P.plaster)
    m.pipe([elbow,[...wrist,.023*s],[...palm,.03*s]],.034*s,calf,6)
    if(sip){
      // The espresso rim is just in front of the lower lip.
      const ivory=0xeee6d9,cx=side*.042,cz=lean+.174
      m.lathe(cx,y+.017,cz,[[.024,0],[.031,.01],[.038,.063],
        [.033,.065],[.032,.052,espresso],[0,.052,espresso]],ivory,9)
      m.pipe([[cx+side*.033,y+.032,cz],[cx+side*.056,y+.026,cz],
        [cx+side*.059,y+.065,cz],[cx+side*.036,y+.069,cz]],.006,ivory,4)
    }
  }
}
export function strollers(m,line,chairs,pavementHeight){
  if(m.compact)return
  const original=m.layer
  m.layer='detail'
  for(const [u,off,yaw,shirt,pants,cap,pose,s,hat,talking] of walkers){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const y=pavementHeight(u,off)
    m.origin(besideLane(p,off,y,yaw))
    walk(m,shirt,pants,cap,pose,s,hat,strideAt(u,pose===1,talking),talking)
  }
  for(const [frame,id,gesture] of chairs)guest(m,frame,id,gesture)
  m.layer=original
}
