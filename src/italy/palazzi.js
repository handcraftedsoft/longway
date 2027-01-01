import {borghi,spit,ridge,oppositeBank} from './borghi.js'
import {cipressi,residence,terraceTop} from './cipressi.js'
import {tetto} from './tetti.js'
import {terraces} from './terrazze.js'
import {signwriting,canvas,plumbing} from './botteghe.js'
import {pergola,boxFlowers,puff,spray,hydrangea} from './boughs.js'
import {sash,shopfront} from './joinery.js'
import {pattern as P,pocket as Q} from './patterns.js'
import {besideLane,dim} from './kit.js'
import {rng,route} from '../route.js'


// Sun-baked Varenna Lombardy plaster palette: rich golden ochre, warm amber,
// weathered apricot/salmon, aged sandstone cream, and dusty Venetian terracotta.
const borgo=[0xd8bc86,0xc88e44,0xdcb368,0xbd6e48,0xc4b08e,0xc99658,
  0xd4b986,0xb96c3c,0xcc9b58,0x984634,0xdcb872,0xc4805c,
  0xa4543c,0xcab184,0xaa9e82,0xc58840,0xd6ba88,0xbe7750,0xc69d6a]
// Warm golden-terracotta barrel coppi tiles mixed with occasional weathered clay/slate.
const roofs=[0x9c5e3a,0x825438,0xae6c42,0x744d36,0xba7c4c,0x645c56,
  0x965836,0x885c3e,0xa6663e,0x7a5038,0xb07246,0x6b5140]
const shutters=[P.olive,P.olive,P.olive,P.oxblood,P.olive,P.hotel]
// High-contrast dark bottle-green & cypress-green Lombardy persiane (matching target).
const shutterTones=[0x1c3627,0x223e2e,0x284534,0x1a3023,0x2f4b39,0x243b2d,0x384636]
const white=0xffffff,ivory=0xf5e2c2,iron=0x2d322d,pietra=0xc2b098
const pick=(list,r)=>list[Math.floor(r()*list.length)]
const half=Math.PI*.5

function roof(m,w,d,y,rise,tint,hip){
  const a=w/2+.47,b=d/2+.458,top=y+rise
  const ridge=Math.max(.18,a-hip*b)
  for(const s of [-1,1]){
    m.face([-a,y,s*b],[a,y,s*b],[ridge,top,0],[-ridge,top,0],tint,P.coppi,2*a/2.5,Math.hypot(b,rise)/2.5)
    if(hip>0)m.face([a*s,y,b],[a*s,y,-b],[ridge*s,top,0],null,tint,P.coppi,2*b/2.5,Math.hypot(a-ridge,rise)/2.5)
    else m.face([(w/2)*s,y,d*.5],[(w/2)*s,y,-d*.5],[(w/2)*s,top,0],null,0xd8ba91,P.plaster,2,1)
  }
  m.box(0,y-.08,0,a*2,.155,b*2,0x6a4b34,P.timber,2,1,'t')
  m.box(0,top,0,2*ridge,.093,.185,0xa66243,0,0,.8,'u')
}

function awning(m,x,y,z,w,tint){
  if(!m.compact)return canvas(m,x,y,z,w,tint)
  const n=9
  for(let i=0;i<n;i++){
    const a=x-w*.5+i*w/n,b=a+w/n,k=i%2?ivory:tint
    m.face([a,y-.585,z+1.34],[b,y-.585,z+1.34],[b,y,z],[a,y,z],k)
    m.front((a+b)*.5,y-.686,z+1.34,b-a,.211,k)
  }
  for(const i of [-1,1]){
    const a=x+i*w*.488
    m.beam([a,y-1,z],[a,y-.585,z+1.34],.034,iron)
  }
}
function balcony(m,x,y,z,w,flowers,sparse=false,riva=false){
  m.box(x,y,z+.429,w,.15,.896,pietra,P.paving,2,.72,'b')
  m.box(x,y+.976,z+.834,w,.065,.064,iron)
  if(!m.compact&&!sparse)m.box(x,y+.41,z+.834,w,.046,.045,iron)
  const n=Math.ceil(w*(m.compact?2.28:sparse?1.5:4.84))
  for(let j=0;j<=n;j++){
    const at=x+w*(j/n-.5)
    m.front(at,y+.534,z+.83,.038,.904,iron)
    if(j===0||j===n)m.box(at,y+.956,z+.413,.055,.056,.826,iron)
  }
  if(flowers){
    m.box(x,y+.793,z+.958,w*.724,.248,.257,0xb66346)
    m.box(x,y+.953,z+.961,w*.75,.188,.32,0x63803d,P.leaves,.71,.57)
    if(!m.compact)return boxFlowers(m,x,y+.991,z+1.04,w,x+y,riva)
    for(let j=0;j<9;j++){
      const X=x+w*(j-4)*.087
      m.front(X,y+.989+.073*Math.sin(j*4),z+1.126,.119,.095,j%3?0xc92742:0xf0a2b6)
    }
  }
}
// An open persiana is two hinged leaves, a little proud of the wall.
// Their shadows break up the rows of painted, more distant windows.
function persiane(m,x,y,z,w,h,cell,f,toneSeed=0){
  const baseCol=toneSeed?shutterTones[toneSeed%shutterTones.length]:
    (cell===P.olive?0x456155:cell===P.oxblood?0x844b37:0x48616a)
  const col=dim(baseCol,.84+.24*((toneSeed*37)%11)/10)
  const hinge=w*.236
  const gap=Math.min(.62,w*.26)
  for(const sign of [-1,1]){
    // Vary individual leaf angles slightly (some latched back, some half-ajar)
    const leafAngle=f+(sign>0?((toneSeed%5)-2)*.07:0)
    const tip=hinge+gap*Math.cos(leafAngle)
    const edge=x+hinge*sign,lip=x+sign*tip,k=z+gap*Math.sin(leafAngle)
    const t=y+h*.5,b=y-h*.5
    m.face([edge,b,z],[lip,b,k],[lip,t,k],[edge,t,z],col,m.compact?P.shutter:P.louvre)
    if(!m.compact){
      const X=gap*Math.cos(leafAngle)*sign,Y=gap*Math.sin(leafAngle)
      const bar=dim(col,.82)
      for(const y of [b+.039,t-.039]){
        m.face([edge,y-.039,z+.006],[lip,y-.039,k+.006],[lip,y+.039,k+.006],[edge,y+.039,z+.006],bar)
      }
      for(const side of [0,.898]){
        const a=edge+X*side,e=z+Y*side+.004
        m.face([a,b,e],[a+.101*X,b,e+.101*Y],[a+.101*X,t,e+.101*Y],[a,t,e],bar)
      }
    }
    if(!m.compact)m.face([lip,b,k],[lip-.042*sign,b,k-.022],[lip-.042*sign,t,k-.022],[lip,t,k],dim(col,.84))
  }
}
function upperWindow(m,x,y,z,w,h,cell,light,r,toneSeed=0){
  const a=.248*w
  const baseShade=toneSeed?shutterTones[toneSeed%shutterTones.length]:
    (cell===P.olive?0x42584d:cell===P.ocean?0x4b6870:0x884f42)
  const shade=dim(baseShade,.80+.32*r())
  const surround=dim(pietra,.64+.14*r())
  const wScale=toneSeed%3===0?.45:toneSeed%3===1?.51:.54
  m.front(x,y,z+.021,w*(wScale+.065),h+.148,surround)
  m.front(x,y,z+.026,w*wScale,h,dim(white,light*(.24+.28*r())),P.hotel)
  m.box(x,y-h*.5-.045,z+.123,w*.65,.095,.29,pietra,0,0,.55,'b')
  // Mix wide-open, half-ajar, and tightly closed shutters against the sun.
  if(cell!==P.hotel)for(const side of [-1,1]){
    const state=r()
    const angle=state<.38?2.94+r()*.16:state<.64?.82+r()*1.15:.14+r()*.40
    const edge=x+a*side
    const tip=edge+side*a*Math.cos(angle)
    const out=z+.062+a*Math.sin(angle)
    const u=y+h*.5,b=y-h*.5
    m.face([edge,b,z+.059],[tip,b,out],[tip,u,out],[edge,u,z+.059],shade,P.louvre)
  }
}
// Stems of ivy run from the soil up the inside of the wall, then
// through the rails and over the outer lip. Each hanging shoot starts
// on its runner. Let small sprays turn to either side of the stone.
function ivy(m,rand,x,y,z){
  const count=2+Math.floor(rand()*3)
  const span=.442+1.09*rand()
  const drop=.183+.541*rand()
  for(let i=0;i<count;i++){
    const t=(i+.32+.3*rand())/count-.5
    const a=x+span*t
    const drift=.408*(rand()-.5)
    const end=y-Math.min(.554,drop*(.52+.62*rand()))
    const crest=[a,y+.14+rand()*.083,z+.019,.012]
    const lip=[a+drift,y+.069,z+.144,.011]
    const tip=[a+drift*3,end,z+.125,.005]
    m.pipe([[x,.05,z-.49,.019],[a,y+.209,z-.26,.014],crest,lip,tip],.012,0x645838,3,P.bark)
    for(let j=0;j<8;j++){
      const w=.205+.143*rand(),rise=.24+.153*rand()
      const p=j<2?crest:lip,q=j<2?lip:tip
      const f=j<2?.16+j*.59:((j-2)+.75*rand())/6
      const joint=k=>p[k]+(q[k]-p[k])*f
      const yaw=(j%2?1:-1)*(1.03+.858*rand())
      const angle=j<2?-.61-.23*rand():-.952-.48*rand()
      const tone=dim(j%4?0x839155:0x94a96d,.81+.36*rand())
      spray(m,j%3?3:2,joint(0),joint(1),joint(2),w,rise,yaw,angle,
        .482*(rand()-.5),tone,.76,.038*(rand()-.5),z+.302)
    }
  }
}

// Build a small garden on the lip of each bench. The return walls are
// deep enough for the courses to meet the ground below a corner lot.
function belvedere(m,w,d,seed,trim,row=0,roadside=false,apron=0){
  const r=rng(seed+777),reach=Math.max(2.273+r()*.568,apron)
  const front=.5*d+reach,extra=.826+r()*.803,span=w+extra
  // Warm weathered Lombardy rubble-stone retaining wall grounded solidly below the sidewalk
  const tibur=dim(0xa49988,.88+.12*r()),cap=dim(trim,.92),iron=0x262d2a
  const top=roadside?.61+.13*r():1.10
  const hedge=apron?front+.302:undefined
  m.box(0,-4.8,front-.5*(reach+.5),span,9.8,reach+.5,tibur,P.wall,1.68,.76,'bu')
  if(apron){
    // A low stepped plinth between gateposts, stained just above the
    // kerb. Give the coping short, separately set slabs and bevel lips.
    const joints=rng(seed+819),count=Math.ceil(span/1.67)
    const width=span/count
    for(let j=0;j<count;j++){
      const x=width*(j+.5)-.5*span
      const wall=dim(tibur,.635+.194*joints())
      m.box(x,.5*top,front-.136,width,top,.317+.038*joints(),wall,P.wall,1.41,.62,'bu')
      const stone=dim(tibur,.687+.219*joints()),z=front-.105+.019*joints()
      m.box(x,top,z,width-.006,.101,.426,stone,P.wall,1.56,.82,'bu')
      m.box(x,top+.055,z,width-.01,.042,.398,dim(stone,1.11),P.paving,1.72,.80,'bu')
    }
  }else{
    m.box(0,.5*top,front-.14,span,top,.34,tibur,P.wall,1.58,.78,'bu')
    m.box(0,top,front-.12,span+.14,.12,.40,cap,P.paving,1.6,.88,'bu')
  }
  // Wrought-iron garden railing seated flush on the stone coping between corner pilasters
  for(const side of [-1,1]){
    const x=side*(span-.393)*.5
    m.box(x,top*.5+.11,front-.15,.392,top+.12,.39,tibur,P.wall,.92,.78,'but')
    m.box(x,top+.22,front-.15,.51,.16,.50,cap,P.wall,1.58,.90)
    if(r()<.467){
      const clay=dim(0xaa6549,r()*.318+.762)
      if(roadside){
        const plant=rng(seed*19+side)
        m.lathe(x,top+.29,front-.16,[
          [.113,0],[.132,.055],[.182,.253],[.20,.26],[.194,.32],[.165,.326],[.161,.312,0x412f23],[0,.312,0x412f23]
        ],clay,12,P.plaster)
        puff(m,plant,3,x,top+.536,front-.16,.51,.41,0xa5ac78,10)
        hydrangea(m,plant,x,top+.723,front-.123,.46,0xffebc9,4)
      }else m.box(x,top+.50,front-.15,.376,.444,.379,clay,P.plaster,1.46,1,'u')
    }
    if(r()<.766&&row<3){
      const width=.92+r()*1.28,h=width*(1.55+r()*.85)
      const g=dim(row===0?0x94aa86:0x9eb290,.74+r()*.24)
      puff(m,r,2,x,.24,front-(roadside?1.38:1.08),roadside?width*.66:width,roadside?h*.68:h,g,row>=2?6:10,false,1,hedge)
    }
  }
  if(row>=3)return
  if(row===0){
    const rLen=Math.max(1,span-.78)
    m.box(0,top+.62,front-.14,rLen,.045,.045,iron,0,0,.78,'u')
    m.box(0,top+.16,front-.14,rLen,.036,.036,iron,0,0,.78,'u')
    const pickets=Math.max(4,Math.round(rLen/(roadside?.184:.45)))
    for(let k=1;k<pickets;k++){
      const px=-rLen*.5+rLen*k/pickets
      // A rolled wrought-iron spindle. Both ends die inside the
      // horizontal rails so no separate cap or base is needed.
      m.rings(1,6,0,1,(t,a)=>[px+.014*Math.sin(a),top+.16+.46*t,
        front-.14+.014*Math.cos(a),t?iron:0x212423])
    }
  }
  // Continuous laurel bed behind the ironwork. Tops vary independently
  // of the coping. Occasional mopheads grow through the railing.
  const n=1+(w/(row>=2?2.8:row===0?1.22:1.95)|0)
  for(let i=0;i<n;i++){
    const x=span*((i+.5)/n-.5)+(r()-.5)*.39
    if(row>0){
      puff(m,r,i%2?2:3,x,.72,front-.59,1.37+r()*.53,1.26+r()*.61,dim(0x96a888,.80+r()*.24),5)
      continue
    }
    const width=1.04+.48*r(),height=(.82+.84*r())*(apron?1.287:1)
    const shCol=apron?(i%3?0x5d7047:0x546447):i%3?0x9baa75:0x7a9165
    puff(m,r,i%3?2:3,x,top-.23,front-.57,width,height,dim(shCol,.82+r()*.18),15,false,1,hedge)
    if(roadside){
      // A second, scattered row closes the spaces between the shrubs
      // at the level of the rail. Stagger light and dark flower heads.
      const bud=rng(seed*89+i*541)
      const lift=top+.56+.33*bud()+(apron?.211:0)
      puff(m,bud,3,x-.19,top+.03,front-.68,.91+bud()*.38,(apron?1.064:.82)+bud()*.31,apron?0x65744b:0x97aa77,10,false,1,hedge)
      if(bud()<.78)hydrangea(m,bud,x+.19,lift,front-.38,.92+.35*bud(),
        bud()<.31?0xf59898:0xffefd3,8)
    }
    if(apron){
      // The walled lane has no promenade on this side. Root a second
      // tier of glossy laurel deeper in the bed and let a few sprays
      // hang over the coping, against the wall rather than the street.
      const trail=rng(seed*17+i*74)
      // A low skirt in shadow, then shorter sprays along each high
      // leader. Stretching one layer to the full height magnifies
      // the individual laurel leaves into conspicuous green blades.
      const reach=1.75+1.54*trail()
      const spread=1.36+trail()*.517
      puff(m,trail,i%3?3:2,x,top-.19,front-1.43,spread,1.58,0x445537,7,false,1,hedge)
      puff(m,trail,i%2?2:3,x-.167,top+.866,front-1.33,spread*.85,reach-.86,0x596e45,6,false,1,hedge)
      // A bank of glossy leaves and heavy round heads leans through
      // the ironwork. Stagger the heights so the eye can still read
      // the base of the wall and the shutters above the bed.
      const base=x+.481*trail()-.229
      const h=.86+1.124*trail(),size=.87+.569*trail()
      puff(m,trail,i%2?2:3,base,top-.147,front-.16,size,h,dim(0x687948,.71+.201*trail()),18,false,1,hedge)
      // Beds are planted in uneven drifts with foliage in the gaps.
      if(Math.sin(seed*.461+i*1.67)>.06){
        const blush=(seed+2*i)%7===0
        const pigment=blush?0xe3a998:i%2?0xeee4ca:0xe2dfc8
        hydrangea(m,trail,base,top+h*.691,front-.053,.826+.397*trail(),pigment,14,0,hedge)
        hydrangea(m,trail,base+.276,top+h*.403,front-.083,.72,pigment,8,0,hedge)
      }
      if(trail()<.91)ivy(m,trail,x+.771*trail()-.386,top,front)
    }
    if(r()<.46){
      // Trail over the lip of the stone without reaching the driving lane.
      for(let k=0;k<5;k++)spray(m,k%2?2:3,x+.14*(k-2),top+.22,front-.16,
        .43+.24*r(),.53+.46*r(),(r()-.5)*1.18,-.51-.55*r(),(r()-.5)*.77,shCol,.80,.23,hedge)
    }
    if(r()<.62){
      const colour=r()<.34?0xf6929b:0xfff4ce
      hydrangea(m,r,x-.12,top+.19+r()*.52,front-.08,.68+.38*r(),colour,5+(r()*6|0))
    }
  }
}
// Each limewashed front has its own trace of the shutters, balustrades
// and eaves. Reserve extra density for the near shopfronts. The three
// shelves occupy the spare channel of the existing 2048px craft sheet.
function plastered(m,{w,d,color,near,lot},H){
  const a=.5*w,b=.5*d
  if(!near&&!m.compact){
    // Split uphill plaster side walls into flush lower body + 0.95 m top cast-shadow
    // band directly beneath projecting eaves (outward-winding top-first, t=2.0).
    m.box(0,H/2,0,w,H,d,color,P.plaster,3.149,.781,'utfs')
    const e=Math.max(.4,H-.95),span=3.149
    m.face([-a,0,-b],[-a,0,b],[-a,e,b],[-a,e,-b],color,P.plaster,d/span,e/span,.781)
    m.face([-a,H,b],[-a,H,-b],[-a,e,-b],[-a,e,b],color,P.plaster,d/span,.95/span,.54,2)
    m.face([a,0,b],[a,0,-b],[a,e,-b],[a,e,b],color,P.plaster,d/span,e/span,.781)
    m.face([a,H,-b],[a,H,b],[a,e,b],[a,e,-b],color,P.plaster,d/span,.95/span,.54,2)
  }else{
    m.box(0,H/2,0,w,H,d,color,P.plaster,3.149,.781,near?'utfs':'utf')
  }
  function panel(i,y,size,cols,rows,x,z,X,Z){
    if(i>=rows*cols)throw Error('Façade outside its light map shelf')
    const pad=size===256?6:3,span=(size-2*pad)/2048
    const u=(pad+i%cols*size)/2048,v=(pad+y+Math.floor(i/cols)*size)/2048
    m.face([x,0,z],[X,0,Z],[X,H,Z],[x,H,z],color,P.lime,span,span,.902,v,u)
  }
  if(near){
    panel(lot,0,256,8,4,-a,b,a,b)
    panel(lot*2,1024,128,16,4,-a,-b,-a,b)
    panel(lot*2+1,1024,128,16,4,a,b,a,-b)
  }else panel(lot,1536,64,32,8,-a,b,a,b)
}

// The shops along the quay share a continuous pavement. Span only the
// display bays, leaving room for an open door under the balconies.
// Lot, fabric, height of the wall rail, depth of the fabric.
const tendoni=new Map([
  [7,[0xa74932,2.89,1.94]],[8,[0x315738,2.95,1.79]],
  [9,[0xdeba7c,2.96,2.14]],[10,[0xa94a36,2.83,1.56]],
  [11,[0x344f43,2.94,1.76]]
])
function shopShades(m,z,pitch,n,portal,[cloth,rail,depth],hanging){
  const span=(first,count)=>{
    if(!count)return
    // A hanging trade sign projects from the outside jamb. Trim
    // that edge only so the opposite side still shades the window.
    const inset=hanging&&first+count===n?.33:0
    const x=(first+(count-n)*.5)*pitch-inset*.5
    canvas(m,x,rail,z+.29,pitch*count-.34-inset,cloth,depth)
  }
  span(0,portal)
  span(portal+1,n-portal-1)
}
function villa(m,origin,opts){
  const {w,d,levels,color,tint,cell,bays,cellar,seed,near,cafe}=opts
  const detailed=near||(!!opts.roadside&&!m.compact)
  // Subtle seed-keyed storey height variation prevents uniform horizontal cornice lines.
  const floorH=m.compact?3.04:3.18+((seed%11)-5)*.028
  const H=levels*floorH+(.103+(seed%83)*.0097),r=rng(seed)
  const carpentry=rng(seed+371)
  const variation=rng(seed+8117)
  const details=rng(seed+142081)
  const flowering=(cafe||variation()<(m.compact?.292:.34)||(!m.compact&&near&&(opts.lot%3===0)))&&!(near&&opts.lot===6)
  const trim=dim(ivory,.91+r()*.09)
  const rise=1.29+r()*.749
  m.origin(origin)
  if(!near&&!m.compact)belvedere(m,opts.party?w-1.44:w,d,seed,trim,opts.row||0,opts.roadside,opts.apron)
  // Ground hillside villas on weathered dark Lombardy rubble-stone retaining plinths
  // rising +0.92 m above terrain contact (strictly P.wall, zero P.lime plate change!).
  const cellarCol=!near&&!m.compact?0x6c665c:pietra
  const socleLift=!near&&!m.compact?.92:0
  m.box(0,(socleLift-cellar)*.5,0,w+.16,cellar+socleLift+.425,d+.18,cellarCol,P.wall,2.68,!near?.58:.67,'ut')
  if(m.compact)m.box(0,H*.5,0,w,H,d,color,P.plaster,3.149,.781,'ut')
  else plastered(m,opts,H)
  // Projecting dark timber eaves-soffit shadow fascia under hillside cornices
  const cornice=!near&&!m.compact?0x3b2c20:seed%3===0?pietra:dim(trim,.80+(seed%7)*.03)
  m.box(0,!near&&!m.compact?H-.16:H-.249,0,w+(!near&&!m.compact?.68:.263),!near&&!m.compact?.18:.21,d+(!near&&!m.compact?.68:.245),cornice,P.plaster,4,!near&&!m.compact?.55:1)
  const hip=r()>.269?.692:0
  if(m.compact)roof(m,w,d,H,rise,tint,hip)
  else tetto(m,opts,H,trim,seed)
  for(let i=0;i<(near?2:1);i++){
    const x=(w*.321)*(i===0?-1:1)
    const z=(r()-.42)*d*.607
    if(!m.compact)continue
    m.box(x,H+.832,z,.586,3.818,.523,i?trim:color,P.plaster,2,1,'ut')
    if(near)m.box(x,H+2.54,z,.583,.312,.531,0x322520,0,0,1,'ut')
    m.box(x,H+(near?2.857:2.436),z,.77,.195,.724,0xa15f44,0,0,.691,'u')
  }
  // Omit uphill window relief behind the next retaining wall. Give
  // the return elevation a complete end wall for street-level views.
  const fronts=near?4:m.compact?2:3
  for(let j=0;j<fronts;j++){
    if(j===1&&opts.left||j===2&&opts.right)continue
    m.origin({...origin,yaw:origin.yaw+[0,-half,half,Math.PI][j]})
    const a=j<3&&j>0?d:w,z=(j<3&&j>0?w:d)*.5
    const n=j===0?bays:Math.max(2,Math.round(a/3.42))
    const pitch=(a-.391)/n
    const portal=j===0?Math.floor(n*.5):-1
    const shade=near&&!m.compact&&j===0?tendoni.get(opts.lot):null
    const hasShop=(cafe||r()>.31||opts.lot===6||!!shade)&&near
    const wing=j!==0
    const style=Math.floor(r()*4)
    if(near&&j===0&&flowering&&!m.compact)pergola(m,carpentry,a,z)
    if(near&&j===0&&flowering&&m.compact){
      for(let k=0;k<n;k++){
        // The vine grows along a wire above the shopfronts and
        // trails down the piers, leaving the glass itself clear.
        const x=(k-(n-1)/2)*pitch
        const left=x-pitch*.5,right=x+pitch*.5
        const drop=1.12+variation()*.449
        m.face([left,3.8-drop,z+.188],[right,3.76-drop,z+.178],
          [right,3.841,z+.06],[left,3.871,z+.072],white,P.glicine)
        if(k>0&&variation()>.29){
          const hang=1.572+variation()*1.038
          const start=left+variation()*.17
          m.face([start-.583,3.47-hang,z+.219],[start+.728,3.39-hang,z+.216],
            [start+.441,3.585,z+.109],[start-.519,3.491,z+.088],0xdfd4e8,P.glicine)
        }
      }
    }
    if(detailed&&j<3){
      for(const sign of [-1,1]){
        m.front(sign*(a*.5-.153),H/2,z+.018,.294,H,trim,P.plaster,.27,4)
        if(!m.compact&&j===0&&sign===1)plumbing(m,sign*(a/2-.233),z,H)
      }
      m.front(0,.471,z+.022,a,.76,pietra,P.wall,a/3.1,.3)
      m.front(0,seed%3===1?6.53:3.29,z+.015,a,.142,trim)
    }
    for(let y=0;y<levels;y++)for(let col=0;col<n;col++){
      const x=(col-(n-1)/2)*pitch,h=.18+floorH*y
      const show=detailed&&(m.compact?j<=1:j<3),store=y===0&&hasShop&&j===0
      const door=col===portal&&y===0&&!cafe
      if(door||store){
        const width=door?1.52:Math.min(pitch-.407,2.37)
        if(near&&!m.compact){
          shopfront(m,x,h+1.211,z,width,2.456,door,trim,seed,cafe,carpentry,opts.lot===6)
          continue
        }
        m.front(x,h+1.253,z+.037,width+.18,2.683,trim)
        m.front(x,h+1.182,z+.043,width,2.464,white,door?P.door:P.arcade)
        if(door)m.box(x,h-.057,z+.24,width+.249,.201,.531,pietra,P.paving,1.4)
        continue
      }
      const w0=Math.min(pitch*.83,cell===P.hotel?1.455:2.011)
      const tall=y===1&&!wing&&style!==1
      const attic=levels>=4&&y===levels-1&&(detailed?(!m.compact&&n>=4&&seed%2===0):(seed%3===0))
      const paneH=attic?1.04:tall?2.186:1.583
      const cy=h+(attic?1.38:tall?1.182:1.501)
      const light=.641+.396*variation()
      const relief=show&&cell!==P.hotel&&(j===0||!m.compact)&&(variation()>.167||!m.compact)
      const width=relief?w0*.503:w0
      if(!detailed&&!m.compact){
        if(j===0){
          if(n>=3&&(seed+y*7+col*11)%7===0&&!(col===0&&n===3))continue
          if(y===levels-1&&col===Math.floor(n*.5)&&seed%3===0&&w0>1.1){
            m.layer='trim'
            m.front(x,cy+.06,z+.032,w0*.74,paneH+.12,white,P.arch)
            m.layer='structure'
            m.box(x,cy-paneH*.5-.04,z+.12,w0*.84,.10,.26,pietra,0,0,.769,'b')
            continue
          }
          upperWindow(m,x,cy,z,w0,paneH,cell,light,details,seed+y*3+col)
          if((y===1||y===3)&&col===style%3&&details()<.372){
            m.layer='trim'
            const flowers=opts.row===1&&(seed+y+col)%3!==2
            balcony(m,x,cy-paneH/2,z+.026,w0+.036,flowers,(opts.row||0)>=2)
            m.layer='structure'
          }
          continue
        }
        if((seed+y*5+col*3+j)%3===0)continue
        upperWindow(m,x,cy,z,w0*.92,paneH,cell,light*.92,details,seed+y*7+col+j*13)
        continue
      }
      if(detailed&&!m.compact&&j===0){
        if(y>=2&&n>=4&&(seed+y*7+col*11)%13===0)continue
        if(y===levels-1&&col===portal&&seed%3===0&&w0>1.2){
          m.layer='trim'
          m.front(x,cy+.05,z+.036,w0*.68,paneH+.14,white,P.arch)
          m.layer='structure'
          m.box(x,cy-paneH*.5-.05,z+.125,w0*.78,.10,.28,trim,0,0,.9,'b')
          continue
        }
      }
      const joinery=show&&!m.compact&&(relief||cell===P.hotel)
      if(joinery)sash(m,x,cy,z,width,paneH,trim,seed,carpentry())
      else{
        if(show)m.front(x,cy,z+.021,width+.119,paneH+.162,trim)
        m.front(x,cy,z+.038,width,paneH,dim(white,light),relief?P.hotel:cell)
      }
      if(show){
        if(relief){
          const fold=variation()
          persiane(m,x,cy,z+(joinery?.154:.064),w0,paneH,cell,fold>.82?2.22+fold*.55:.131+fold*.75,seed+y*5+col)
        }
        m.layer='trim'
        m.box(x,cy-paneH/2-.054,z+.127,width+.223,.101,.319,trim,0,0,.91,'b')
        const riva=near&&!m.compact&&j===0&&opts.lot>=1&&opts.lot<=11
        const rail=tall&&col%2===style%2||y===2&&col===1&&j===0
        if(rail||riva&&y===1&&(col+opts.lot)%2===1){
          const paint=rail&&r()>.37
          const planted=paint||near&&opts.lot>=5&&opts.lot<=7||riva&&y===1
          balcony(m,x,cy-paneH*.5,z+.028,w0+.177,planted,false,riva)
        }
        m.layer='structure'
      }
    }
    if(!wing&&near){
      m.layer='trim'
      if(!m.compact)signwriting(m,a,z,seed,n,pitch,hasShop,cafe,flowering,details,opts.lot)
      else if(hasShop&&!cafe){
        const w=Math.min(a-.73,3.46+seed%4*.263),height=w*.19
        m.box(0,3.23,z+.121,w+.139,height+.089,.154,iron,0,0,.876,'b')
        m.front(0,3.23,z+.199,w,height,white,Q.shop+opts.lot%Q.shopCount)
        if(seed%3){
          const X=a*.5-.55
          m.box(X,.691,z+.835,.704,1.15,.117,0x634324,0,0,.722,'u')
          m.front(X,.729,z+.898,.631,.999,ivory,Q.menu)
        }
      }
      if(cafe){
        m.box(0,2.998,z+.141,5.37,.86,.186,iron)
        m.front(0,2.998,z+.238,5.211,.8,white,P.cafe)
        awning(m,0,2.598,z+.119,a-.47,0x276451)
      }else if(hasShop&&opts.lot!==6){
        const roll=r()
        // Leave the shop door and its painted board clear. Shade the
        // fruit stands one or two bays at a time between the iron ties.
        if(shade){
          shopShades(m,z,pitch,n,portal,shade,!flowering&&seed%2===0)
        }else if(roll>.31){
          const color=r()>.53?0xaf432e:0xd79035
          if(m.compact)awning(m,-pitch/2,2.76,z+.1,a-pitch-.21,color)
          else if(!flowering&&(n>2||seed%2)){
            const width=Math.min(a-pitch-.274,2*pitch-.28)
            awning(m,(1-n)*pitch*.5+(width-pitch)*.5,2.768,z+.291,width,
              [color,0x8e3c31,0xdec8a3,0x2f5945,0x385367,0xebd7b9][seed%6])
          }
        }
      }
      m.layer='structure'
    }
  }
}

// Slender weathered Lombardy grey-stone campanile (modeled after Varenna's
// San Giorgio): tall narrow ashlar shaft with twin belfry arches and a modest
// muted pyramid cap rather than an oversized red cone.
function campanile(m,p){
  const darkStone=0x76736c,midStone=0x88847c,quoin=0x5b5851,trim=0xc0bab0,belfryStone=0x969188
  m.origin(p)
  // Slender weathered grey fieldstone shaft rising to y = 37.5 m
  m.box(0,15.65,0,5.05,43.3,5.05,darkStone,P.wall,3.6,.78,'ut')
  // Clock storey in lighter dressed limestone + upper belfry
  m.box(0,34.8,0,5.14,4.4,5.14,midStone,P.wall,3.4,.80)
  m.box(0,40.0,0,4.85,6.0,4.85,belfryStone,P.wall,3.0,.82)
  for(const y of [12.0,19.6,27.4,37.0,43.0]){
    m.box(0,y,0,5.42,.40,5.42,trim,P.wall,3.0,.84)
    m.box(0,y-.25,0,5.16,.13,5.16,quoin)
  }
  for(let i=0;i<4;i++){
    m.origin({...p,yaw:p.yaw+half*i})
    // Restrained clock dial recessed on the upper stone shaft
    m.front(0,34.8,2.60,2.65,2.65,0xc4bcac,P.clock)
    if(!m.compact){
      const hoop=Array.from({length:29},(_,j)=>[1.35*Math.cos(j*Math.PI/14),34.8+1.35*Math.sin(j*Math.PI/14),2.63])
      m.pipe(hoop,.075,trim,5)
      for(const k of [-1,1]){
        m.box(1.88*k,33.7,2.72,.08,2.0,.11,0x3d3a35)
        m.box(1.88*k,32.7,2.80,.34,.18,.28,trim)
      }
      // Slender stone belfry piers framing twin bell arches
      for(const X of [-1.82,0,1.82]){
        m.box(X,39.9,2.50,.28,4.9,.30,trim,P.wall,1.6,.82,'b')
        m.box(X,42.3,2.52,.38,.18,.36,trim)
        m.box(X,37.5,2.52,.42,.22,.38,trim)
      }
    }
    // Weathered stone corner quoins running up the shaft
    for(const side of [-1,1]){
      m.box(side*2.39,18.4,2.55,.36,36.8,.14,quoin,P.wall,3.0,.80,'b')
      m.layer='trim'
      m.front(side*.90,39.9,2.44,1.62,4.55,white,P.arch)
      m.layer='structure'
    }
    // Tall narrow arched slit openings along the weathered stone shaft
    m.layer='trim'
    m.front(0,26.2,2.54,.72,2.35,white,P.arch)
    m.front(0,17.8,2.54,.66,2.05,white,P.arch)
    m.layer='structure'
  }
  m.origin(p)
  // Modest grey-stone attic parapet + restrained low-pitched muted clay/slate
  // pyramid cap (matching San Giorgio's slender silhouette from castle & lake)
  m.box(0,43.45,0,5.20,.58,5.20,trim,P.wall,2.6,.84,'u')
  m.frustum(0,43.75,0,2.72,2.72,5.35,0,0x7c5e4b,P.coppi,4,Math.PI*.25)
  m.frustum(0,49.05,0,.28,.28,.54,.18,0xa88a4c)
  m.box(0,50.35,0,.11,2.25,.11,iron)
  m.box(0,50.88,0,1.22,.09,.10,iron)
}
// Both side doors have their own entrance. Carry the weight of each
// arched opening on a continuous lintel with a pair of cut-stone jambs.
function portal(m,x){
  const spring=6.647,r=.864
  m.front(x,2.179,9.646,1.891,3.544,white,P.door)
  m.front(x,5.393,9.646,1.843,2.566,0x2e251f,P.timber)
  // A circular fanlight over a separate set of recessed oak slats.
  m.layer='trim'
  m.front(x,spring,9.659,1.932,1.937,white,P.arch)
  m.layer='structure'
  m.box(x,3.992,9.744,2.413,.224,.354,pietra,P.paving,2,.876,'b')
  m.box(x,.391,9.898,2.387,.103,.724,pietra,P.paving,1.93,.72,'b')
  if(m.compact){
    for(const side of [-1,1]){
      m.box(x+side*1.026,2.154,9.711,.193,3.732,.234,pietra,P.paving,1.73,.863,'but')
      m.front(x+side*.964,5.32,9.705,.164,2.617,ivory)
    }
    const point=(a,d)=>[x+Math.cos(a)*d,spring+Math.sin(a)*d,9.803]
    for(let j=0;j<10;j++){
      const a=j*Math.PI/10,b=(j+1)*Math.PI/10
      m.face(point(a,r),point(a,1.052),point(b,1.052),point(b,r),ivory,P.plaster,.221,.14,.764)
    }
    return
  }
  for(const side of [-1,1]){
    const u=x+side*1.023
    m.box(u,2.154,9.711,.193,3.732,.234,pietra,P.paving,1.73,.863,'b')
    m.box(u,.72,9.806,.264,.496,.293,dim(pietra,.973),P.paving,1.48,.753,'b')
    m.box(x+.956*side,5.32,9.706,.167,2.613,.192,ivory,P.plaster,2.2,.84,'b')
    m.box(x+.956*side,spring,9.755,.244,.176,.285,pietra,P.paving,1.54,.78,'b')
  }
  m.box(x,4.147,9.782,2.472,.111,.469,ivory,P.paving,1.71,.81,'b')
  for(let i=0;i<10;i++){
    m.box(x,4.269+i*.231,9.707,1.744,.127,.084,0x493a2a,P.boards,.926,.481,'b')
  }
  const point=(a,d,z)=>[x+Math.cos(a)*d,spring+Math.sin(a)*d,z]
  for(let i=0;i<11;i++){
    const a=Math.PI*i/11+.004,b=Math.PI*(i+1)/11-.004
    const z=i===5?9.881:9.817,outer=i===5?1.136:1.052
    const stone=dim(ivory,.872+.046*(i%3))
    m.face(point(a,r,z),point(a,outer,z),point(b,outer,z),point(b,r,z),stone,P.plaster,.21,.205)
    m.face(point(b,r,z),point(b,r,9.634),point(a,r,9.634),point(a,r,z),dim(stone,.74),P.plaster,.142,.138)
    m.face(point(a,outer,z),point(a,outer,9.634),point(b,outer,9.634),point(b,outer,z),stone,P.plaster,.221,.105)
  }
}

function chiesa(m,p){
  m.origin(p)
  const whitewash=0xd6c7ae,rose=0xb38768
  m.box(0,3.5,0,15.45,14.64,19.27,whitewash,P.plaster,4,.71,'ut')
  // Weathered Lombardy grey-slate church nave roof with bold stone ridge spine
  // & raking gable verge coping (matching San Giorgio in Varenna_elevated_from_Vezio.jpg).
  {
    const a=15.44*.5+.52,b=19.25*.5+.50,y=10.824,rise=3.7,top=y+rise
    for(const s of [-1,1]){
      m.face([-a,y,s*b],[a,y,s*b],[a,top,0],[-a,top,0],0x6e6a63,P.slate,2*a/2.8,Math.hypot(b,rise)/2.8)
      m.face([a*s,y,b],[a*s,y,-b],[a*s,top,0],null,0xd8ba91,P.plaster,2,1)
      m.beam([a*s,y+.04,b],[a*s,top+.06,0],.26,0xbdb5a6,P.wall,.20)
      m.beam([a*s,y+.04,-b],[a*s,top+.06,0],.26,0xbdb5a6,P.wall,.20)
    }
    m.box(0,y-.10,0,a*2,.20,b*2,0x493524,P.timber,2,.8,'t')
    m.box(0,top+.06,0,a*2+.24,.24,.34,0xc4bbb0,P.wall,1.6,.86,'u')
  }
  m.face([-7.727,10.798,9.64],[7.727,10.798,9.64],[0,14.36,9.64],null,whitewash,P.plaster,2,1)
  if(!m.compact){
    // Deep horizontal cornice shadow band + raking gable verge cast shadows on chiesa facade.
    m.face([7.72,10.44,9.652],[-7.72,10.44,9.652],[-7.72,9.48,9.652],[7.72,9.48,9.652],whitewash,P.plaster,4,.32,.36,2)
    m.face([0,14.36,9.655],[-7.72,10.80,9.655],[-7.72,9.95,9.655],[0,13.51,9.655],whitewash,P.plaster,2,.28,.36,2)
    m.face([7.72,10.80,9.655],[0,14.36,9.655],[0,13.51,9.655],[7.72,9.95,9.655],whitewash,P.plaster,2,.28,.36,2)
  }
  m.box(0,10.648,9.816,15.992,.426,.932,rose)
  m.box(0,.031,9.786,15.665,.63,.948,pietra)
  for(const sign of [-1,1]){
    for(const x of [3.43,7.49]){
      m.box(sign*x,5.455,9.754,.682,10.983,.51,rose,P.plaster,4,.83,'b')
      m.box(sign*x,10.026,9.835,.94,.265,.724,ivory)
    }
    m.beam([sign*8.032,10.851,9.759],[0,14.817,9.759],.361,ivory)
    portal(m,sign*5.459)
  }
  m.front(0,2.612,9.648,3.433,4.664,white,P.door)
  m.layer='trim'
  m.front(0,7.706,9.647,2.87,2.87,white,P.rose)
  m.layer='structure'
  if(!m.compact){
    const ring=(r,z)=>Array.from({length:33},(_,i)=>[r*Math.cos(i*Math.PI/16),7.706+r*Math.sin(i*Math.PI/16),z])
    m.pipe(ring(1.43,9.716),.129,pietra,7)
    m.pipe(ring(1.61,9.702),.064,rose,5)
    // The enamel street plate belongs in the clear bay between the
    // central door surround and the first pilaster.
    m.box(-2.494,2.373,9.658,1.054,.469,.079,0x937764,0,0,.756,'b')
    m.front(-2.494,2.373,9.701,1.023,.429,white,P.piazza)
    m.front(0,2.586,9.711,3.34,4.593,0xe6d2bb,P.portone)
    for(const side of [-1,1]){
      for(const y of [.714,2.284,3.839]){
        const x=.817*side
        m.box(x,y,9.754,1.282,.644,.091,0x6d4123,P.boards,1.251,.818,'b')
        m.box(x,y,9.809,1.103,.49,.048,0x755033,P.boards,1.283,.812,'b')
      }
      m.box(.147*side,1.879,9.824,.046,.376,.079,0xc69954)
    }
  }
  for(const side of [-1,1]){
    m.box(1.81*side,2.65,9.756,.231,4.691,.235,pietra)
    m.beam([side*2.11,5.163,9.88],[0,5.914,9.88],.156,rose)
    m.beam([side*2.21,5.317,9.83],[0,6.069,9.83],.212,ivory)
  }
  m.box(0,5.019,9.769,4.042,.301,.497,pietra)
  // A shared landing spans the three entrance bays. Sink the last
  // riser into the existing -0.471 m court and stop short of the beds.
  m.box(0,.219,10.241,13.91,.249,1.243,pietra,P.paving,2.341,.852,'bu')
  for(let i=1;i<=4;i++){
    const y=.343-.161*i,z=10.665+.39*i
    m.box(0,y-.142,z,13.91,.284,.438,pietra,P.paving,2.321,.837,'bu')
    if(!m.compact)m.box(0,y-.023,z+.218,13.928,.049,.082,ivory,P.paving,2.12,.89,'b')
  }
  m.box(0,14.85,9.746,.137,2.379,.112,iron)
  m.box(0,15.291,9.746,1.427,.117,.127,iron)
}

export function palazzi(m,line,ground){
  // Advance the plate index before the ownership check so separate
  // tiles agree on the address of every wall in the lighting sheet.
  let uphill=0,street=0
  const square=565
  const church=line.at(square)
  const tower=line.at(square+10)
  if(m.owns(church.s))chiesa(m,besideLane(church,-21.42,.979,half))
  if(m.owns(tower.s))campanile(m,besideLane(tower,-18.432,1.15,half))
  terraces(line,(x,plot)=>{
    const lot=uphill++
    if(!m.owns(x.s))return
    const r=rng(plot.seed+121731)
    const extent=plot.d*.5
    const xs=x.x+extent*Math.sin(x.yaw),s=x.s-extent*Math.cos(x.yaw)
    const seat=ground(s,xs-route(s).x)
    // Set the door at the surveyed front of the lot. The stepped rear
    // descends into a deep stone cantina / retaining wall on the steeper 38° slope.
    x.h=Math.max(x.h,seat.y)+.51
    const color=pick(borgo,r),tint=pick(roofs,r),cell=pick(shutters,r)
    villa(m,x,{...plot,lot,color,tint,cell,cellar:m.compact?8.6:24.5,near:false,cafe:false})
  },m.compact)
  // Flanking hillside-approach townhouses bridging the village edges cleanly
  // into the curving shore road without altering any baked waterfront lot IDs.
  if(!m.compact){
    const edgeRng=rng(482917)
    for(const [from,to] of [[364,405],[748,786]]){
      for(let u=from;u<to;){
        const bays=2+Math.floor(edgeRng()*3),w=bays*(2.45+edgeRng()*.55),d=6.2+edgeRng()*3.2
        const levels=3+Math.floor(edgeRng()*3)
        const setback=6.60+edgeRng()*2.2
        const seed=edgeRng()*1e6|0,spin=(edgeRng()-.5)*.16
        const here=u+.5*w
        u+=w+1.1+edgeRng()*1.8
        const p=line.at(here)
        const warmNorth=[0xddb87e,0xd9c49a,0xd29c68,0xe0cda6]
        const baseColor=pick(borgo,edgeRng),tint=pick(roofs,edgeRng),baseCell=pick(shutters,edgeRng)
        const color=from===748?warmNorth[seed%warmNorth.length]:baseColor
        const cell=from===748?P.olive:baseCell
        const lot=uphill++
        if(!m.owns(p.s))continue
        const x=besideLane(p,-setback-d*.5,0,half+spin)
        const seat=ground(x.s,x.x-route(x.s).x)
        x.h=Math.max(x.h,seat.y)+.25
        const form=['gable','stepped','dormer','hip','ridge','stepped'][seed%6]
        const apron=from===748?setback-4.35-Math.abs(spin)*w*.42:0
        villa(m,x,{lot,levels,w,d,color,tint,cell,bays,cellar:14.5,seed,near:false,roadside:true,apron,cafe:false,form,row:0})
      }
    }
    // Wooded lakeside headland villas (Villa Cipressi / Monastero style):
    // 1) Grand cream-ochre 3-storey villa perched high (+3.3 m) on the raised northern cypress promontory,
    // 2) Warm terracotta 2-storey boathouse pavilion on the southern cypress spur (u=356).
    const nx=cipressi(line,residence.x,residence.z,terraceTop)
    const northLot=uphill++
    if(m.owns(nx.s)){
      villa(m,nx,{lot:northLot,levels:3,w:residence.w,d:residence.d,color:0xdec494,tint:0x865740,cell:P.olive,bays:5,cellar:8.4,seed:77801,near:false,cafe:false,form:'stepped',row:0})
    }
    const southPt=line.at(356)
    const southLot=uphill++
    if(m.owns(southPt.s)){
      const sx=besideLane(southPt,11.2,.68,half+.10)
      villa(m,sx,{lot:southLot,levels:2,w:8.8,d:6.2,color:0xcf895e,tint:0x785644,cell:P.ocean,bays:3,cellar:4.8,seed:35601,near:false,cafe:false,form:'hip',row:0})
    }
  }
  const r=rng(12774)
  let last=-1
  for(let u=411;u<742;){
    const bays=2+Math.floor(r()*4),w=bays*(2.624+r()*.673),d=6.622+r()*3.477
    // Preserve the original street seed. The baked skylight plate
    // assigns one address to each house in precisely this order.
    r()
    const tint=pick(roofs,r),cell=pick(shutters,r)
    const levels=m.compact?2+Math.floor(r()*3):3+Math.floor(r()*3.1)
    // Stagger waterfront building depths boldly (5.2..9.3 m) so the quay frontage
    // steps forward and back organically instead of forming a straight wall.
    const setback=m.compact?6.18+r()*1.278:5.22+r()*4.05
    const seed=r()*1000000|0,spin=(r()-.5)*(m.compact?.082:.11)
    const here=u+.5*w
    const pitch=Math.max(.674,1+line.at(here).k*(-setback-.5*d))
    u+=w/pitch+.796+r()**2*4.92
    const p=line.at(here)
    if(Math.abs(here-square-2)<16+.5*w)continue
    const cafe=last<469&&here>=469
    last=here
    const lot=street++
    if(!m.owns(p.s))continue
    const x=besideLane(p,-setback-d*.5,0,half+spin)
    const color=borgo[seed%borgo.length]
    const form=m.compact?(bays<=3&&seed%3===1?'gable':seed%3?'hip':'ridge'):
      ['gable','stepped','dormer','hip','dormer','ridge'][seed%6]
    // A low boatman's house and the taller neighbouring pensione
    // break the line of equal cornices beside the ferry landing. Keep
    // the same parcel, doorway and baked façade address at street level.
    const extra=lot===3||lot===8||lot===10?-1:lot===4?1:0
    const profile=lot===8?'stepped':lot===4?'gable':lot===10?'ridge':form
    const lime=lot===8?0xe0af65:lot===10?0xd69a75:lot===4?0xdbaa62:color
    villa(m,x,{lot,levels:levels+(m.compact?0:extra),w,d,color:m.compact?color:lime,
      tint,cell:lot===5&&!m.compact?P.olive:cell,bays,cellar:1.786,seed,near:true,cafe,form:m.compact?form:profile})
  }
  if(!m.compact)borghi(m,ground,spit,roof)
}

export function mountainside(m,ground){
  if(!m.compact){
    oppositeBank(m,roof)
    borghi(m,ground,ridge,roof)
  }
}
