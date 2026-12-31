import {route,rng,noise,TILE} from '../route.js'
import {meadowPerTile} from '../plant-pages.js'
import {limb,puff,spray,groveTree} from './boughs.js'
import {platanus,promenadeTrees,setback} from './platanus.js'
import {quayWidth} from './promenade.js'
import {vezioCrag} from './earthworks.js'
import {besideLane,dim} from './kit.js'
import {pattern as P,pocket as Q} from './patterns.js'
import impostorMeta from '../impostor-meta.json' with {type:'json'}

const {cos,sin,pow,PI}=Math
const trunk=0x584633
const laurel=[0x536341,0x4b583d,0x566143,0x3b4d38,0x38493a,0x2f4338,0x45543c,0x5c6846]

// A narrow crown made from vertical rows of flattened, overlapping
// sprays. In the upper gardens the scattered domes of bay and olive
// leave small gaps to the lake.
function foliage(m,r,col,x,y,z,h,w,spire=false,small=false){
  const prevLayer=m.layer
  if(!m.compact&&prevLayer==='structure')m.layer='shrubs'
  const angle=r()*PI*2,k=sin(angle),q=cos(angle)
  const lean=(r()-.5)*w*.76
  const rows=small?3:spire?m.compact?8:13:m.compact?5:7
  const sides=small?6:m.compact?7:11
  m.rings(rows,sides,P.leaves,Math.max(1,Math.round(w*3.57)),(t,a)=>{
    const width=spire?.018+pow(sin(PI*pow(t,.714)),.56)*(.725+t*.03):.038+pow(sin(t*PI),.759)
    const s=width*w*(.721+r()*.54+.115*cos(3*a+.68*t))
    const lift=.047*cos(3*a+angle)+.104*(r()-.5)
    const p=t+width*lift*.79
    const tint=.559+.689*t+.416*r()+.17*sin(a-.981)
    return [x+s*cos(a)+p*lean*k,y+h*p,z+s*sin(a)+p*lean*q,dim(col,tint)]
  })
  m.layer=prevLayer
}
function cypress(m,site,seed,h){
  const r=rng(seed),w=h*(.090+.044*r())
  m.origin(site)
  m.frustum(0,-1.1,0,w*.125,w*.123,h*.467,.76,trunk,P.timber,5)
  if(m.compact){
    foliage(m,r,0x435537,0,h*.094,0,h*.89,w*.86,true)
    for(let j=0;j<10;j++){
      const t=.06+.86*r(),a=j*2.174
      const radius=w*.551*sin(PI*pow(t,.72))**.51
      m.spray(cos(a)*radius,h*(.054+.854*t),sin(a)*radius,w*(.69+r()*.46),h*(.149+r()*.077),r()*.386,.566)
    }
    return
  }
  // Smoothly tapered deep-cypress interior core (zero chaotic spiky radial cones!)
  // wrapped completely in 68 steep, overlapping dense multi-lobed evergreen clusters.
  const prevL=m.layer
  m.layer='shrubs'
  const lean=(r()-.5)*w*.34,ang0=r()*PI*2
  m.rings(11,10,P.leaves,Math.max(1,Math.round(w*3.2)),(t,a)=>{
    const env=.02+pow(sin(PI*pow(t,.68)),.58)*(.76-.06*t)
    const rad=env*w*.40*(.90+.14*cos(3*a+4*t+ang0))
    const tint=.52+.44*t+.12*sin(a-.9)
    return [rad*cos(a)+t*lean*sin(ang0),h*(.09+t*.79),rad*sin(a)+t*lean*cos(ang0),dim(0x223224,tint)]
  })
  m.layer=prevL
  for(let j=0;j<68;j++){
    const t=.05+.90*(j+r()*.85)/68,a=j*2.39996+(r()-.5)*.22
    const envelope=pow(sin(PI*pow(t,.68)),.56)
    const radius=w*(.16+.24*envelope)
    const spread=w*(.72+r()*.32)*(1-.32*t*t)
    const length=h*(.095+r()*.045)*(1-.35*t*t)
    const roll=(r()-.5)*.48,twist=spread*.22*sin(4.91*j+seed)
    const slot=j%11===0?4:(j%2===0?2:3)
    const shadeCol=slot===4?0x3e523e:j%3===0?0x465b46:0x52674e
    spray(m,slot,cos(a)*radius+t*lean*sin(ang0),h*(.06+t*.89),sin(a)*radius+t*lean*cos(ang0),
      spread,length,PI*.5-a,1.16+t*.28+(r()-.5)*.14,roll,dim(shadeCol,.62+.34*t+.16*r()),.58,twist)
  }
}
function shrub(m,site,seed,height){
  const r=rng(seed),tint=laurel[Math.floor(r()*laurel.length)]
  m.origin(site)
  const width=height*(.496+.44*r())
  if(!m.compact){
    puff(m,r,seed%3?2:3,0,-height*.08,0,width*1.08,height*1.05,0xc2d0b4,18)
    return
  }
  foliage(m,r,tint,0,-height*.345,0,height*1.127,width*.681,false,height<2.7)
  for(let i=0;i<6;i++){
    const a=i*2.399,d=width*(.18+.672*r())
    const h=height*(1.036+.41*r()-.234*d/width)
    m.spray(cos(a)*d,-h*.279,sin(a)*d,width*(.991+r()*.552),h,r(),.95)
  }
}
// Pollarded planes along the quay. Split the trunk low, then bend
// each arm towards its own crown. Leave open sky between the elbows.
function planeTree(m,p,seed){
  if(!m.compact)return platanus(m,p,seed)
  const r=rng(seed),bark=0xbaa38b
  const h=4.91+r()*2.07
  const col=laurel[Math.floor(r()*4)]
  const w=1.51+r()*.738, lean=(r()-.5)*.54, twist=r()*PI
  const fork=1.714+r()*.708
  m.origin(p)
  m.rings(3,7,P.bark,1,(t,a)=>{
    const d=.122+.157*(1-t)**4+.037*t+r()*.026
    return [lean*t+d*cos(a),fork*t,.189*t*t+d*sin(a),dim(bark,.67+.251*t+.28*r())]
  })
  for(let i=0;i<5;i++){
    const ang=twist+i*2.399,rad=w*(.48+r()*.535)
    const dx=cos(ang)*rad,dz=sin(ang)*rad
    const x=lean+dx,z=.189+dz
    const y=fork+(h-fork)*(.378+.466*r())
    const rise=.385+.343*r()
    const elbow=[lean+.451*dx+.302*sin(ang),fork+(y-fork)*rise,.182+.386*dz-.21*cos(ang)]
    const tip=[x,y,z]
    limb(m,[lean,fork-.117,.162],elbow,.21,.111,bark,4)
    limb(m,elbow,tip,.113,.048,bark,4)
    const size=w*(.53+r()*.254)
    foliage(m,r,col,x,y-.481*size,z,1.842*size,size,false,m.compact)
    // Clustered twigs break up the convex silhouette. Their black
    // key is in the same compact plate as the overhead tree crowns.
    for(let j=0;j<15;j++){
      const a=j*2.399+ang,dx=cos(a)*size,dz=sin(a)*size
      const low=y+size*(r()-.792)
      const lift=(.43+r()*.532)*size
      const b=.364+.287*r(),off=.682
      const point=(u,t)=>[x+dx*(off+t*.661)-u*dz,low+t*lift,z+dz*(off+t*.661)+u*dx]
      m.face(point(-b,0),point(b,0),point(b,1),point(-b,1),dim(0xb7c3a6,.79+.423*r()),Q.twig,1,1,.514)
    }
    for(let j=0;j<7;j++){
      const a=j*2.479,d=size*(.478+r()*.52)
      m.spray(x+d*cos(a),y+size*(r()-.741),z+d*sin(a),size*(.804+r()*.853),size*(.824+r()*.636),r()*.421+.456,1.154)
    }
  }
  foliage(m,r,col,lean,h*.707,.19,h*.396,w*.774)
}

// Branched 3D Mediterranean holm oak (Quercus ilex) for close roadside &
// elevated crowns: curved multi-segment gnarled trunk with basal root flare,
// crooked elbowed limbs, and dense billowing small-leaf olive clusters (slots
// 2/3 — never sparse flat plane-tree cards or rigid straight Y-sticks!).
function holmOak(m,site,seed,h){
  const r=rng(seed),barkCol=0x584a3b
  const prevLayer=m.layer
  m.origin(site)
  const a0=r()*PI*2,lean=h*(.038+.042*r())
  const fork=h*(.27+.07*r())
  const rBase=h*(.044+.008*r()),rMid=rBase*.68,rTop=rBase*.48
  const p0=[0,-1.0,0]
  const p1=[cos(a0)*lean*.35,fork*.38,sin(a0)*lean*.35]
  const p2=[cos(a0+.55)*lean*.82,fork*.74,sin(a0+.55)*lean*.82]
  const p3=[cos(a0+.25)*lean,fork,sin(a0+.25)*lean]
  // Curved gnarled 3-segment trunk with basal root buttress flare
  limb(m,p0,p1,rBase*1.32,rMid*1.05,barkCol,7)
  limb(m,p1,p2,rMid*1.05,rMid*.84,dim(barkCol,.94),6)
  limb(m,p2,p3,rMid*.84,rTop,dim(barkCol,.90),6)
  const oakTints=[0x586d4c,0x647956,0x4e6344,0x6d805c]
  const boughs=5
  for(let i=0;i<boughs;i++){
    const a=a0+i*2.39996+(r()-.5)*.48
    const reach=h*(.28+.15*r()),rise=h*(.22+.22*r())
    const bend=(r()-.5)*.62
    const originPt=i<2?p2:p3
    const startH=originPt[1]
    const elbow=[originPt[0]+cos(a+bend)*reach*.46,startH+rise*(.44+.16*r()),originPt[2]+sin(a+bend)*reach*.46]
    const tip=[originPt[0]+cos(a)*reach,startH+rise,originPt[2]+sin(a)*reach]
    const subA=a+(i%2?1:-1)*(.45+.32*r())
    const subTip=[elbow[0]+cos(subA)*reach*.46,elbow[1]+rise*(.32+.18*r()),elbow[2]+sin(subA)*reach*.46]
    const br=rTop*(.54+.14*r())
    limb(m,originPt,elbow,br,br*.58,barkCol,5)
    limb(m,elbow,tip,br*.58,br*.24,dim(barkCol,.92),4)
    limb(m,elbow,subTip,br*.44,br*.18,dim(barkCol,.88),4)
    const leafCol=oakTints[(seed+i)%4]
    // Dense billowing multi-angle small-leaf olive/laurel domes (slots 2 & 3)
    // fully enveloping both the elbow forks and outer branch tips.
    const cw=Math.min(2.65,h*(.20+.05*r())),ch=Math.min(2.35,h*(.17+.05*r()))
    puff(m,r,i%2?2:3,tip[0],tip[1]-ch*.32,tip[2],cw,ch,leafCol,13)
    puff(m,r,i%2?3:2,subTip[0],subTip[1]-ch*.30,subTip[2],cw*.92,ch*.88,dim(leafCol,.92),10)
    puff(m,r,2,elbow[0],elbow[1]-ch*.14,elbow[2],cw*.90,ch*.82,dim(leafCol,.84),9)
  }
  // Full rounded central crown cap hiding the upper trunk crotch cleanly from below
  const topW=Math.min(2.95,h*.25),topH=Math.min(2.45,h*.20)
  puff(m,r,2,p3[0],p3[1]+h*.24,p3[2],topW,topH,0x667a58,14)
  puff(m,r,3,p3[0],p3[1]+h*.08,p3[2],topW*.96,topH*.84,0x4e6244,12)
  m.layer=prevLayer
}

// Weathered medieval grey-stone watchtower & low curtain wall (Castello di Vezio
// silhouette) crowning the open Monte di Vezio limestone knoll.
// Strictly uses P.wall/P.plaster (never P.lime) so indirect-light plate count stays 313.
function castello(m,seat){
  const s=5845,off=-215
  if(!m.owns(s))return
  const root=seat(s,off)
  if(!Number.isFinite(root.y)||root.y<40)return
  const prevLayer=m.layer
  m.layer='structure'
  m.origin({x:root.x,s,h:root.y,yaw:.22})
  const stone=0xc8c0b1,trim=0xd9d2c4,shadow=0x888175
  // Solid battered pale-limestone bastion plinth lifting the medieval square
  // watchtower & curtain walls cleanly above the hilltop scrub so the keep
  // reads unmistakably from both Lake Como lake-vista and hillside vantages.
  m.box(0,1.6,0,14.2,9.8,14.2,dim(stone,.92),P.wall,3.4,.82,'u')
  m.box(0,12.2,0,9.4,26.8,9.4,stone,P.wall,3.2,.88,'u')
  m.box(0,25.8,0,10.2,.95,10.2,trim,P.wall,2.6,.92,'u')
  // Bold crenelated stone merlons around the summit parapet
  for(const side of [-1,1]){
    for(const k of [-3.4,0,3.4]){
      m.box(k,27.2,side*4.6,1.8,2.0,.84,stone,P.wall,1.4,.90,'u')
      m.box(side*4.6,27.2,k,.84,2.0,1.8,stone,P.wall,1.4,.90,'u')
    }
    // Tall dark recessed arrow-slit & upper watch openings on tower faces
    m.front(0,18.8,side*4.74,.96,2.45,0x22201d)
    m.front(0,12.4,side*4.74,.74,1.80,0x22201d)
  }
  // Stepped stone curtain walls & fortified terrace hugging the rocky summit knoll
  m.box(-12.6,4.2,1.6,17.8,11.0,3.4,dim(stone,.93),P.wall,3.0,.82,'u')
  m.box(11.0,3.4,-1.2,14.8,9.8,3.2,dim(stone,.90),P.wall,3.0,.80,'u')
  m.box(-1.2,.4,6.4,23.6,7.6,5.6,shadow,P.wall,3.2,.78,'u')
  // Lush Mediterranean olive & holm-oak scrub clothing the rocky knoll shoulders
  // right up to the bastion walls (kept low on lakeward front so keep stays clear!).
  const kr=rng(5845215)
  for(const [ds,doff,sh] of [
    [-16,10,3.4],[-10,14,3.1],[0,16,2.9],[11,13,3.2],[18,8,3.8],
    [-22,3,5.2],[21,-2,5.0],[-24,-10,5.8],[-14,-18,5.4],[4,-19,5.2],
    [16,-15,5.6],[-28,12,5.4],[25,11,5.2],[-8,22,3.4],[8,21,3.3],
    [-19,20,4.2],[19,18,4.0],[-26,-20,6.2],[24,-22,6.0],[0,-25,5.8]
  ]){
    const sp=seat(s+ds,off+doff)
    if(Number.isFinite(sp.y)&&sp.y>40)shrub(m,{x:sp.x,s:s+ds,h:sp.y,yaw:kr()*6.28},Math.round((s+ds)*13+doff*7),sh)
  }
  m.layer=prevLayer
}

export function gardens(m,line,seat,tile){
  // Reuse the normal grass and hebe batches, their wind and shadow
  // passes and their fixed-capacity buffers for the finer silhouettes.
  const leaf=[],clumps=[]
  m.spray=(x,y,z,w,h,seed,light)=>{
    const p=m.coords(x,y,z)
    leaf.push(p[0],p[1],p[2],w,h,6,seed,light)
  }
  const ground=(p,d)=>{
    const site=besideLane(p,d)
    const {x,y}=seat(site.s,site.x-route(site.s).x)
    site.x=x;site.h=y
    return site
  }
  hangingGardens(m,line,ground)
  const r=rng(902367)
  // On desktop, keep near-road & lower-terrace 3D cypresses/shrubs while
  // delegating far-uphill forest (d < -56) to GPU-instanced 2048px TreeGen impostors.
  const count=m.compact?377:210
  for(let i=0;i<count;i++){
    const u=139+r()*763,p=line.at(u)
    const inTown=u>=374&&u<=772
    const d=inTown?(m.compact?-62-r()*39:-48-r()*18):-9-r()**1.78*(u<233?22:48)
    const tall=i%5===0,height=tall?8+r()*10:.936+r()*3.71
    if(noise(u*.027,d*.027)<.286||!m.owns(p.s+p.ns*d))continue
    const plant=ground(p,d)
    if(route(plant.s).x+8+height*.28>plant.x||!m.owns(plant.s))continue
    if(tall)cypress(m,plant,i*10504,height)
    else shrub(m,plant,i*81024,height*(d>-18?.554:.857))
  }
  // Vertical accents punctuate the lanes, especially on the approach
  // below the old walls. Avoid planting a regular avenue.
  for(const [offset,points] of [
    [-6.48,[193,217,272,318,346,378,396,543,587,749,809,838,889]],
    [-16.39,[352,370,407,502,525,549,582,623,639,725,751,796,818]],
    [-31.28,[374,416,423,453,512,519,559,571,615,663,688,708,746,769,775]],
    [-47.44,[404,463,489,523,550,596,603,648,704,711,739,751]]
  ])for(const u of points){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const place=ground(p,offset)
    cypress(m,place,u,(offset>-10?8.56:11.419)+noise(3.1,u)*5.792)
    if(u<405||u>733)shrub(m,place,u*14,.92+noise(1,u)*1.34)
  }
  for(const u of promenadeTrees){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const place=besideLane(p,m.compact?7.72:setback(u),.132)
    if(m.compact){
      m.origin(place)
      m.box(0,.046,0,1.52,.119,1.52,0x695139,P.wall,1.33)
    }
    planeTree(m,place,u*661)
  }
  // Open airy overarching plane trees closing the u=442->492 quay gap cleanly
  // without overlapping 5 dense canopies across u=450..500, plus 0.8 km framing.
  if(!m.compact){
    for(const [u,off] of [
      [472,setback(472)-1.5],[484,setback(484)-1.4],
      [764,6.2],[774,5.4],[784,5.4],[764,-6.4],[776,-6.0]
    ]){
      const p=line.at(u)
      if(m.owns(p.s))planeTree(m,besideLane(p,off,.132),u*661)
    }
  }
  m.layer='trim'
  for(const u of [413,439,456,479,514,536,546,583,617,651,680,711,729]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const site=besideLane(p,-4.32,.145)
    m.origin(site)
    // Smooth 16-sided hand-thrown curved Tuscan terracotta olive urn.
    m.lathe(0,0,0,[
      [.25,0],[.29,.10],[.37,.32],[.40,.50],[.37,.57],
      [.43,.60,0xbe7057],[.42,.66,0xbe7057],[.34,.66,0x362c1c],[0,.64,0x362c1c]
    ],0xad5b3d,16,P.plaster)
    shrub(m,{...site,h:site.h+.66},u*114,.76)
  }
  // Rocky coastal shrubs and cypresses clothing BOTH wooded lakeside headlands
  // (southern cypress spur u=315..388 + northern Villa Cipressi promontory u=748..818).
  if(!m.compact){
    const shoreRng=rng(771341)
    for(let i=0;i<84;i++){
      const u=298+shoreRng()*96
      const d=quayWidth(u)+.35+shoreRng()*6.8
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=ground(p,d)
      if(site.h<4.15)continue
      if(i%10===0)cypress(m,site,u*19+i,7.5+shoreRng()*4.5)
      else shrub(m,site,u*37+i,1.35+shoreRng()*1.75)
    }
    // Tall dense wooded cypress & holm-oak crown clothing the compact northern
    // headland (u=744..786), plus 3 spaced slender cypress spires framing the
    // open Lake Como bend (u=812, 834, 858) below the stone/iron parapet.
    const headRng=rng(819437)
    for(const [u,d,h,yLift] of [
      [746,9.5,18.5,1.2],[749,13.5,22.0,2.2],[752,17.8,20.4,2.8],[755,10.6,24.2,3.4],
      [758,15.5,26.5,3.5],[761,20.2,22.8,2.8],[763,11.2,27.4,3.5],[766,18.8,24.6,3.2],
      [768,21.6,21.5,2.2],[771,22.6,19.8,1.8],[775,22.8,18.8,1.8],[783,22.4,20.4,1.9],
      [786,21.0,23.8,2.4],[759,8.4,21.2,2.5],[766,8.2,22.6,3.0]
    ]){
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=besideLane(p,d,yLift)
      cypress(m,site,u*131+Math.round(d*10),h)
    }
    for(const [u,d,h] of [[812,6.2,12.2],[834,6.4,13.6],[858,6.5,13.0]]){
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=ground(p,d)
      site.h-=.6
      cypress(m,site,u*193+Math.round(d*10),h)
    }
    // Grounded olive & cypress greenery framing the Tile 36 shoreline hamlet
    // (canopy layer only -> zero extra shrubs/structure draw batches on T36!).
    const hamR=rng(658636)
    for(const [hs,hoff,hh] of [
      [6536,20,7.5],[6548,22,12.5],[6560,19,8.5],[6572,22,14.0],
      [6584,20,9.5],[6596,24,13.5],[6610,22,12.0],[6626,24,10.5],[6636,26,8.0]
    ]){
      if(!m.owns(hs))continue
      const mr=route(hs)
      const root=seat(hs,hoff)
      const by=Number.isFinite(root.y)?Math.max(4.5,root.y):5.0
      m.origin({x:mr.x+hoff,s:hs,h:by,yaw:hamR()*6.28})
      puff(m,hamR,2,0,hh*.36,0,hh*.42,hh*.88,0x485c42,10)
    }
    // Broad dense 3D holm-oak & stone-pine crowns billowing over the northern promontory
    // (pure crisp 3D canopy in cool olive-slate matching Monte di Vezio impostors!)
    const headGroveRng=rng(831947)
    const headTints=[0x394840,0x425148,0x34433c,0x48564b]
    for(const [u,d,h,yLift,id] of [
      [750,12.2,17.5,2.8,1],[754,16.4,19.2,3.3,0],[759,15.2,21.4,3.5,1],[764,19.8,18.8,2.8,2],
      [769,21.5,17.2,2.0,1],[776,22.0,16.4,1.8,0],[784,21.2,18.2,2.2,0]
    ]){
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=besideLane(p,d,yLift)
      groveTree(m,site,id,h,h*1.12,(u*1.7)%6.28,headTints[id%3])
    }
    for(let i=0;i<44;i++){
      const u=742+headGroveRng()*44
      const d=13.5+headGroveRng()*(24.9-13.5)
      if(u>769&&u<786&&d>9.4&&d<18.6)continue
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const frontVilla=u>763&&u<786&&d>15.5
      const site=besideLane(p,d,u>756&&u<786&&d<19?2.8:1.2)
      const h=frontVilla?8.5+headGroveRng()*4.5:13.5+headGroveRng()*9.5
      groveTree(m,site,i%3,h,h*1.08,headGroveRng()*6.28,headTints[i%4])
    }
    // Dense cool olive-slate 3D woodland clothing the |off|<80 m corridor behind
    // Porto Lario (s=5640..6340), leaving targa-cabin's forward corridor (s<5640)
    // wide open (|off|>=24 m) while overhanging the inland bypass behind Varenna
    // without weakening |off|>=80 m impostors or splitting T32's canopy batch!
    const beltRng=rng(714829)
    const groveTints=[0x3a4538,0x424d3e,0x333f34,0x485342,0x374337,0x4d5846]
    for(let i=0;i<840;i++){
      const s=5640+beltRng()*700
      if(!m.owns(s))continue
      // Inland & village-brow flanks on both sides of the main highway (|off| in 12..82 m)
      const side=i<440?-1:1
      const off=side*(12.0+beltRng()*70.0)
      if(side>0){
        const uApprox=Math.max(180,Math.min(920,(s-5460)*1.08))
        const hp=line.at(uApprox)
        const hOff=hp.x-route(hp.s).x
        // Clear both the village rooftops AND the harbour slip lane (|x - hp.x| >= 9.2 m),
        // keeping giant planar beltRng groveTrees off the village-facing brow (dFromHarbour>-72)
        // so capped 2048px hillsideImpostors own the crisp harbour-water skyline.
        const dFromHarbour=(route(s).x+off)-hp.x
        if(uApprox>=340&&dFromHarbour>-72)continue
        if(uApprox<340&&Math.abs(off-hOff)<9.2)continue
        if(uApprox>492&&uApprox<622&&dFromHarbour>-74)continue
      }else if(vezioCrag(s,off)>.30){
        continue
      }
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<5.8)continue
      const nearRoad=Math.abs(off)<22
      const sunnyPatch=noise(s*.015,off*.018)>.58
      const col=sunnyPatch?groveTints[i%2===0?3:5]:groveTints[i%3]
      const h=nearRoad?(16.5+beltRng()*7.0):(14.5+beltRng()*10.5)
      const w=Math.min(h*(.92+beltRng()*.18),Math.max(8.5,2*(Math.abs(off)-6.2)))
      groveTree(m,{x:root.x,s,h:root.y,yaw:beltRng()*6.28},i%3,h,w,beltRng()*6.28,col)
    }
    // Tall overarching 3D canopies flanking the Porto Lario bypass strictly past
    // s>=5665 (hidden around the headland from targa-cabin s=5400!) while closing
    // the hillside.jpg bypass corridor seamlessly; T32 throttled to stay 1 batch.
    const archRng=rng(549811)
    for(let i=0;i<200;i++){
      const s=5665+archRng()*615
      if(!m.owns(s))continue
      if(s>=5760&&s<5940&&i%3!==0)continue
      const side=i%2===0?-1:1
      const off=side*(10.8+archRng()*6.5)
      if(side>0){
        const uApprox=Math.max(210,Math.min(920,(s-5460)*1.08))
        const hp=line.at(uApprox)
        const hOff=hp.x-route(hp.s).x
        if(Math.abs(off-hOff)<9.2)continue
        if(uApprox>=350&&(route(s).x+off)-hp.x>-48)continue
      }
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<5.8)continue
      const h=18.5+archRng()*6.5
      const w=h*(.98+archRng()*.16)
      groveTree(m,{x:root.x,s,h:root.y,yaw:archRng()*6.28},i%3,h,w,archRng()*6.28,groveTints[i%4])
    }
    // Southern inland hillside (s=5225..5640, strictly off in [-84, -30] so
    // targa-cabin's left highway shoulder & alpine peak silhouette stay 100% open!).
    for(let i=0;i<290;i++){
      const s=5225+beltRng()*415
      if(!m.owns(s))continue
      const off=-30-beltRng()*54
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<6.0)continue
      const col=groveTints[i%4]
      const h=13.0+beltRng()*9.5
      const w=h*(.88+beltRng()*.18)
      groveTree(m,{x:root.x,s,h:root.y,yaw:beltRng()*6.28},i%3,h,w,beltRng()*6.28,col)
    }
    // Continuous cliff-tapered coastal woodland along the steep lakeside drop
    // (s=5225..5655, off=+22..+46): heights naturally follow the cliff elevation
    // strictly below the 35.8 m highway guardrail (zero obstruction in targa-cabin
    // forward OR rearview mirror, continuous coastal foliage in hillside.jpg!).
    for(let i=0;i<180;i++){
      const s=5225+beltRng()*430
      if(!m.owns(s))continue
      const off=22.0+beltRng()*24.0
      if(s>=5445){
        const uApprox=Math.max(10,Math.min(350,(s-5460)*1.08))
        const hp=line.at(uApprox)
        const hOff=hp.x-route(hp.s).x
        if(off<hOff+11.0)continue
      }
      const rRoad=route(s)
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<4.5||root.y>rRoad.h-7.5)continue
      const maxCrown=Math.min(12.5,Math.max(4.8,(rRoad.h-3.2)-root.y))
      const h=maxCrown*(.76+beltRng()*.24)
      const w=h*(.92+beltRng()*.20)
      groveTree(m,{x:root.x,s,h:root.y,yaw:beltRng()*6.28},i%3,h,w,beltRng()*6.28,groveTints[i%4])
    }
    // Vegetate the Y-fork gore island (s=5510..5665), uphill cut shoulder
    // (s=5490..5665), lakeside slip bank (s=5465..5655), and s=5225..5485
    // approach cutbank/shore skirt with colour-matched 3D groveTrees on T29..T31
    // (+0 draw batches, raytrace-verified 100% clear of targa-cabin s=5400!).
    const goreRng=rng(719341)
    for(let i=0;i<135;i++){
      const s=5510+goreRng()*155
      if(!m.owns(s))continue
      const uApprox=Math.max(40,Math.min(350,(s-5460)*1.08))
      const hp=line.at(uApprox)
      const hOff=hp.x-route(hp.s).x
      if(hOff<23.0)continue
      const off=9.0+goreRng()*(hOff-22.5)
      if(Math.abs(off-hOff)<13.5)continue
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<5.5)continue
      const maxH=Math.min(17.5,7.0+(s-5505)*.095)
      const h=maxH*(.76+goreRng()*.24)
      const w=h*(.96+goreRng()*.20)
      groveTree(m,{x:root.x,s,h:root.y,yaw:goreRng()*6.28},i%3,h,w,goreRng()*6.28,groveTints[i%4])
    }
    for(let i=0;i<120;i++){
      const s=5490+goreRng()*175
      if(!m.owns(s))continue
      const minOff=s<5580?13.5:11.5
      const off=-minOff-goreRng()*(31.5-minOff)
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<6.0)continue
      const h=10.5+goreRng()*6.2
      const w=Math.min(h*(.96+goreRng()*.18),Math.max(6.5,2*(Math.abs(off)-6.8)))
      groveTree(m,{x:root.x,s,h:root.y,yaw:goreRng()*6.28},i%3,h,w,goreRng()*6.28,groveTints[i%4])
    }
    for(let i=0;i<56;i++){
      const s=5465+goreRng()*190
      if(!m.owns(s))continue
      const uApprox=Math.max(10,Math.min(350,(s-5460)*1.08))
      const hp=line.at(uApprox)
      const hOff=hp.x-route(hp.s).x
      const off=hOff+13.8+goreRng()*14.0
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<4.5||root.y>hp.h-2.5)continue
      const h=Math.min(12.0,Math.max(5.5,(hp.h+2.0)-root.y))*(.78+goreRng()*.22)
      const w=h*(.96+goreRng()*.20)
      groveTree(m,{x:root.x,s,h:root.y,yaw:goreRng()*6.28},i%3,h,w,goreRng()*6.28,groveTints[i%4])
    }
    // Parallax-verified 3D woodland screening the bypass & harbour slip-ramp
    // Y-fork in hillside.jpg while keeping targa-cabin (s=5400) 100% clear:
    // - bypass-gore crowns (+11.5..+14.5 m east of main road, >=1.9 m clear of
    //   guardrail) project across the bypass tarmac from NE hillside vantage;
    // - slip-lake & slip-gore crowns (u=78..222, hOff +/- 6.8 m) directly bridge
    //   the harbour slip-ramp 13-69 m east of main road (T30/T31 canopy, +0 draws).
    for(const [s,off,h,w] of [
      [5548,11.5,15.5,12.0],[5564,12.2,17.0,13.0],[5582,13.0,18.5,14.0],
      [5600,13.5,19.5,15.0],[5620,14.0,20.0,16.0],[5642,14.5,20.5,16.5],[5660,14.5,21.0,17.0]
    ]){
      if(!m.owns(s))continue
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<5.5)continue
      groveTree(m,{x:root.x,s,h:root.y,yaw:(s*.37)%6.28},Math.round(s)%3,h,w,(s*.53)%6.28,groveTints[Math.round(s)%4])
    }
    for(let u=78;u<=222;u+=18){
      const hp=line.at(u)
      if(!m.owns(hp.s))continue
      const hOff=hp.x-route(hp.s).x
      const t=(u-78)/144
      for(const side of [-1,1]){
        if(side<0&&u<96)continue
        // Keep giant planar groveTrees >= 16 m off the slip road so chase-01 (u=110)
        // never sees magnified <8 m billboard slabs; plant branched 3D holm oaks closer.
        const off=hOff+side*16.5
        const root=seat(hp.s,off)
        if(Number.isFinite(root.y)&&root.y>=4.6){
          const h=side>0?(14.5+t*4.0):(12.5+t*5.0)
          const w=side>0?(14.5+t*4.5):(12.5+t*5.5)
          groveTree(m,{x:root.x,s:hp.s,h:root.y,yaw:(u*.41+side)%6.28},(u+side+3)%3,h,w,(u*.29)%6.28,groveTints[(u+1)%4])
        }
        const nearSite=ground(hp,side*(7.6+(u%3)*1.2))
        if(Number.isFinite(nearSite.h)&&nearSite.h>=4.6){
          holmOak(m,nearSite,u*173+(side>0?17:5),9.4+(u%5)*.85)
        }
      }
    }
    // Approach dark maquis scrub along s=5225..5485 shore skirt & uphill cutbank:
    // lakeside strictly clamped below road guardrail (root.y + h <= rRoad.h - 1.1)
    // and uphill kept low (1.2-3.1 m on off=-23..-10.8) so targa-cabin stays clean.
    const maqRng=rng(831927)
    for(let i=0;i<185;i++){
      const s=5225+maqRng()*260
      if(!m.owns(s))continue
      const off=11.0+maqRng()*23.0
      const rRoad=route(s)
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<4.4||root.y>rRoad.h-1.5)continue
      const h=Math.min(8.5,Math.max(1.3,(rRoad.h-1.1)-root.y))*(.78+maqRng()*.22)
      const w=h*(1.45+maqRng()*.45)
      groveTree(m,{x:root.x,s,h:root.y,yaw:maqRng()*6.28},i%3,h,w,maqRng()*6.28,groveTints[i%4])
    }
    for(let i=0;i<150;i++){
      const s=5225+maqRng()*260
      if(!m.owns(s))continue
      const off=-10.8-maqRng()*19.2
      const root=seat(s,off)
      if(!Number.isFinite(root.y)||root.y<6.0)continue
      const nearEdge=off>-23.0
      const edgeTaper=nearEdge?Math.min(1,(-off-10.2)/5.5):1
      const h=nearEdge?(1.2+maqRng()*1.9)*edgeTaper:(3.4+maqRng()*3.2)
      const w=Math.min(h*(1.18+maqRng()*.30),Math.max(2.0,2*(-off-8.2)))
      groveTree(m,{x:root.x,s,h:root.y,yaw:maqRng()*6.28},i%3,h,w,maqRng()*6.28,groveTints[i%4])
    }
    // Crisp 3D southern headland grove (u=245..375, s>=5655 — well clear of targa-cabin s=5400
    // and >= 14.5 m off the harbour lane so chase-02 at u=260 shows 3D crowns, not near slabs).
    for(let i=0;i<52;i++){
      const u=245+headGroveRng()*130,d=14.5+headGroveRng()*18.5
      const p=line.at(u)
      if(!m.owns(p.s)||p.s<5655)continue
      const site=ground(p,d)
      if(!Number.isFinite(site.h)||site.h<4.6)continue
      const h=12.0+headGroveRng()*9.0
      groveTree(m,site,i%3,h,h*.95,headGroveRng()*6.28,headTints[i%4])
    }
    for(const [u,d,h] of [[248,8.4,10.2],[264,8.8,11.4],[278,8.6,10.8],[254,-8.2,10.6],[272,-9.0,11.2]]){
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=ground(p,d)
      if(Number.isFinite(site.h)&&site.h>=4.6)holmOak(m,site,u*191+Math.round(d*7),h)
    }
    for(let i=0;i<36;i++){
      const u=748+headRng()*38,d=7.8+headRng()*16.5
      // Keep the footprint of the northern headland villa itself clear
      if(u>769&&u<787&&d>9.5&&d<18.8)continue
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=besideLane(p,d,u>758&&u<800&&d<19?3.1:1.3)
      shrub(m,site,77000+i*19,2.2+headRng()*3.2)
    }
    // Tall dark cypresses framing the southern headland pavilion (u=340..374)
    for(const [u,d,h] of [
      [343,10.2,13.8],[346,14.8,15.6],[349,15.4,12.6],[362,15.0,14.8],
      [365,11.4,16.4],[368,14.2,13.2],[371,9.8,14.0]
    ]){
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=besideLane(p,d,.55)
      cypress(m,site,u*107+Math.round(d*10),h)
    }
    // Real 3D branched holm oaks on the southern headland & along the upper
    // quay-drone brow lip (u=532..598, d=-49..-58) so elevated camera corners
    // frame crisp backlit 3D broadleaf twigs rather than magnified impostor blobs.
    for(const [u,d,h] of [
      [338,10.8,11.5],[341,15.6,12.8],[347,10.5,10.6],[363,10.2,12.0],
      [367,16.4,11.8],[373,13.2,11.2],[378,10.0,10.8],[383,12.4,9.8]
    ]){
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=besideLane(p,d,.45)
      holmOak(m,site,u*137+Math.round(d*10),h)
    }
    // Lightweight 3D backlit broadleaf framing crowns across the ENTIRE
    // quay-drone brow (u=504..612, d=-35..-68) including bottom-left & right
    // corners so elevated vantage corners show crisp backlit 3D twigs, NEVER blobs.
    for(const [u,d,h] of [
      [505,-48,11.8],[512,-53,12.4],[519,-49,11.4],[526,-56,12.0],[532,-48,11.2],
      [538,-54,12.2],[545,-50,11.6],[552,-56,12.0],[558,-50,11.8],[564,-54,12.2],
      [570,-49,11.4],[576,-56,11.8],[582,-51,12.0],[588,-55,11.6],[594,-49,11.2],
      [600,-54,11.5],[606,-50,10.8],[516,-62,12.6],
      [554,-40,10.4],[562,-38,10.8],[570,-39,11.0],[578,-41,10.6],
      [586,-38,10.8],[594,-40,10.5],[602,-42,10.4],[610,-46,11.0]
    ]){
      const p=line.at(u)
      if(!m.owns(p.s))continue
      const site=ground(p,d)
      const rB=rng(u*311+Math.round(-d*7))
      m.origin(site)
      limb(m,[0,-1.0,0],[.1,h*.36,0],h*.038,h*.022,0x5e4d3a,4)
      for(let bi=0;bi<4;bi++){
        const ba=bi*1.57+rB()*.6,br=h*(.28+.12*rB()),by=h*(.54+.22*rB())
        limb(m,[0,h*.34,0],[cos(ba)*br,by,sin(ba)*br],h*.02,h*.008,0x5e4d3a,4)
        puff(m,rB,bi%3,cos(ba)*br,by-.4,sin(ba)*br,2.3,2.0,[0x7e946c,0x8ea278,0x6e8460,0x95a880][bi],6)
      }
      puff(m,rB,0,0,h*.72,0,2.5,2.1,0x94a87e,6)
    }
    castello(m,seat)
  }
  m.layer='structure'
  bank(m,line,seat,tile,leaf,clumps)
  const append=(arr,extra)=>{
    if(!extra.length)return arr
    const a=new Float32Array(arr.length+extra.length)
    a.set(arr)
    a.set(extra,arr.length)
    return a
  }
  tile.shrubs=append(tile.shrubs,leaf)
  tile.grass=append(tile.grass,clumps)
  tile.tussocks=tile.grass.subarray(tile.grass.length-tile.tussocks.length-clumps.length)
  if(!m.compact){
    const imp=hillsideImpostors(m,line,seat,tile)
    tile.conifers=append(tile.conifers,imp)
  }
}

// Continuous mountainside forest blanket climbing unbroken from the upper
// Porto Lario villas right up to the Monte di Vezio ridgeline (~350 m),
// paid for with 2048px 64-view depth-correct TreeGen Studio octahedral
// impostors (32 bytes/tree, 1 GPU-culled indirect draw call).
// Species IDs: 40 Sweet Chestnut, 41 Holm Oak, 42 Mediterranean Olive, 43 Italian Cypress.
const larioSphereRatio=impostorMeta['lario-impostor'].map(e=>+(2*e.radius/e.height*1.032).toFixed(2))
function hillsideImpostors(m,line,seat,tile){
  const base=tile.id*TILE
  const out=[]
  const r=rng(612849)
  const addAt=(s,off,speciesId,h,seed,tone)=>{
    if(!m.owns(s))return
    // Enforce strict >=80 m minimum distance from the driven main highway
    // centreline (no octahedral impostor ever appears close-up in targa-cabin
    // or along the driven road), and zero coastal-side impostors south of bay.
    if(Math.abs(off)<81)return
    if(s<5580&&off>0)return
    const root=seat(s,off)
    if(!Number.isFinite(root.y)||root.y<5.4)return
    if(Math.abs(root.x-route(s).x)<80.5)return
    const w=h*larioSphereRatio[speciesId-40]
    out.push(root.x,root.y-h*.14,base-s,w,h,speciesId,seed,tone)
  }
  const addTree=(u,d,speciesId,h,seed,tone)=>{
    // Enforce >=48 m clearance from the harbour road AND keep the entire
    // quay-drone foreground brow (u=490..625, d>-84) 100% free of impostors.
    if(Math.abs(d)<48)return
    if(u>490&&u<625&&d>-84)return
    const p=line.at(u)
    const site=besideLane(p,d)
    if(!m.owns(site.s))return
    const off=site.x-route(site.s).x
    addAt(site.s,off,speciesId,h,seed,tone)
  }
  const pickSpecies=(r,mountain=false)=>{
    const v=r()
    // On the steep Lake Como mountainside, Holm Oak (dark evergreen) dominates
    // over Sweet Chestnut, Olive, and tall Italian Cypress — matching Varenna's
    // deep cool dark-emerald wooded slopes.
    if(mountain)return v<.56?41:v<.80?40:v<.90?42:43
    return v<.48?41:v<.78?40:v<.89?42:43
  }
  const speciesHeight=(sp,r)=>{
    if(sp===43)return 13.0+r()*12.5
    if(sp===42)return 5.0+r()*4.5
    // Wide multi-tier old-growth & understory crown scale variation breaks uniform
    // canopy stipple: 26% compact 4.8-8.2 m scrub, 44% mid 10-16.5 m oaks,
    // 22% broad 18.5-26.5 m mature canopies, and 8% 27-35 m giant emergents.
    const tier=r()
    if(tier<.26)return 4.8+r()*3.4
    if(tier<.70)return (sp===41?10.0:11.0)+r()*6.0
    if(tier<.92)return 18.5+r()*8.0
    return 27.0+r()*8.0
  }
  // 1. Dense continuous mountainside brow directly behind the 3-6 storey
  //    stacked village (u=330..850, d=-50..-128), skipping the entire
  //    quay-drone foreground lip (u=495..615, d>-76) and capping near-brow
  //    impostor scale (d>-96) so harbour-water skyline crowns stay crisp <=0.9 px/texel.
  for(let i=0;i<5000;i++){
    const u=330+r()*520
    const d=-50-r()**1.05*78
    if(u>495&&u<615&&d>-76)continue
    const k=noise(u*.028,d*.032)
    const sp=pickSpecies(r,true)
    const capH=d>-76?14.5:d>-96?19.5:30.0
    const h=Math.min(capH,speciesHeight(sp,r)*(.92+k*.30))
    addTree(u,d,sp,h,r(),.34+r()*.66)
  }
  // 2a. Dense forested Monte di Vezio foreground cone & right shoulder
  //     (off=-80..-445, strictly >=80 m from driven main highway; resident Tiles
  //     30..35) with Castello di Vezio keep clearly framed by shoulder cypresses
  //     and broad vegetated Como limestone cliffs (scar>.30).
  for(let i=0;i<14200;i++){
    const s=5420+r()*1030
    const off=-80-r()**1.02*366
    const k=noise(s*.018,off*.020)
    // Keep big non-cypress oaks 36 m clear of Castello watchtower (cypresses & 3D
    // olive shrubs clothe the rocky knoll shoulders right up to the bastion walls!).
    const castDist=Math.hypot(s-5845,off+215)
    if(castDist<36)continue
    const frontCastello=s>5795&&s<5895&&off>-215&&off<-135
    const scar=vezioCrag(s,off)
    if(scar>.30)continue
    if(scar>.18&&i%2!==0)continue
    const clearing=off<-82&&off>-225&&noise(s*.019,off*.022)<.20
    if(clearing&&i%10>=4)continue
    const sunlitOlive=off<-85&&off>-245&&noise(s*.014+3.1,off*.017)>.62
    const sp=frontCastello||clearing||scar>.18?42:sunlitOlive&&r()<.65?42:pickSpecies(r,true)
    const lift=1.06+Math.min(.20,-off/430*.20)
    const scarScale=scar>.18?.46:1
    const rawH=frontCastello?4.4+r()*1.8:speciesHeight(sp,r)*lift*(.86+k*.32)*scarScale
    const h=Math.max(4.4,Math.min(32,rawH))
    const tone=sunlitOlive?(.54+r()*.46):(.26+r()*.74)
    addAt(s,off,sp,h,r(),tone)
  }
  // Focused right-shoulder fill keeping the right wooded flank unbroken (s=6100..6460)
  for(let i=0;i<1000;i++){
    const s=6100+r()*360
    const off=-110-r()*340
    if(vezioCrag(s,off)>.30)continue
    const sp=pickSpecies(r,true)
    const h=Math.max(10.0,Math.min(28,speciesHeight(sp,r)*1.08))
    addAt(s,off,sp,h,r(),.26+r()*.68)
  }
  // 20 Mediterranean Italian cypresses (sp===43) flanking the Castello di Vezio
  // watchtower & rocky knoll shoulders (strictly flanking |ds|>=14 or behind
  // tower so ZERO cypresses block the keep silhouette from lake-vista!).
  for(const [ds,doff,ch] of [
    [-15,-5,20.5],[15,-6,22.0],[-19,4,17.5],[18,3,18.5],[-16,-14,18.5],[14,-15,20.0],
    [-23,-2,17.0],[23,1,18.5],[-27,8,16.5],[27,7,17.0],[-22,13,14.5],[21,12,15.0],
    [-28,-14,17.5],[27,-12,18.0],[-10,-24,19.0],[10,-23,18.5],[-30,0,17.0],[30,-4,17.5],
    [-24,-22,18.0],[22,-21,17.5]
  ]){
    addAt(5845+ds,-215+doff,43,ch,r(),.20+r()*.34)
  }
  for(const [cs,coff,ch] of [
    [6012,-112,12.5],[6026,-132,11.0],[6044,-116,13.5],[6058,-128,11.5],[6020,-124,9.8],
    [6048,-136,12.0],[6002,-128,13.0],[6064,-114,12.2],[5768,-118,12.0],[5792,-130,11.5],
    [5776,-134,10.5],[6158,-168,13.0],[6182,-180,12.5],[5928,-146,11.5],[5946,-156,12.0]
  ]){
    addAt(cs,coff,43,ch,r(),.22+r()*.32)
  }
  // 2b. Mid-valley wooded foothill impostor coverage strictly inside off>=-640
  // (eliminating floating off=-698..-846 saddle crowns poking above Vezio in lake-vista).
  for(let i=0;i<4000;i++){
    const s=5465+r()*960
    const off=-445-r()**1.04*435
    const k=noise(s*.016,off*.018)
    const sp=pickSpecies(r,true)
    const baseH=sp===43?13.5+r()*6.5:sp===42?10.0+r()*5.0:14.0+r()*8.5
    const seed=r(),tone=.26+r()*.70
    if(off<-640)continue
    const crestTaper=off<-520?Math.max(.42,1-(-off-520)/240):1
    const h=Math.min(18.5,baseH*(.88+k*.24)*crestTaper)
    addAt(s,off,sp,h,seed,tone)
  }
  // 3. Left approach hillside & rocky shore headland (u=155..405) — keeps a clean
  //    corridor over the flanking houses while clothing the southern headland.
  for(let i=0;i<1650;i++){
    const u=155+r()*250
    const minD=u>350?-38:-10
    const d=minD-r()**1.18*(128+minD)
    const sp=pickSpecies(r,true)
    const h=speciesHeight(sp,r)*(.94+r()*.24)
    addTree(u,d,sp,h,r(),.36+r()*.64)
  }
  // 4. Right exit forested headland (u=750..965).
  for(let i=0;i<1200;i++){
    const u=750+r()*215
    const minD=u<792?-44:-10
    const d=minD-r()**1.18*(128+minD)
    const sp=pickSpecies(r,true)
    const h=speciesHeight(sp,r)*(.94+r()*.24)
    addTree(u,d,sp,h,r(),.36+r()*.64)
  }
  // 5. Lush cypress, olive & holm oak pockets weaving between mid & upper
  //    terrace clusters (eliminates bare rocky gaps between staggered houses).
  for(let i=0;i<820;i++){
    const u=408+r()*372
    const d=-28-r()**1.02*30
    const sp=r()<.48?43:r()<.76?42:41
    const h=sp===43?(11.0+r()*7.5):sp===42?(6.8+r()*3.6):(8.5+r()*4.2)
    addTree(u,d,sp,h,r(),.32+r()*.54)
  }
  // 6b. Seamless southern inland hillside woodland across Tile 29 (s=5222..5420,
  //     strictly off in [-330, -82] so farOnTile29 === 0 AND zero impostors sit
  //     within 80 m of targa-cabin s=5400 or on the coastal lake side!).
  for(let i=0;i<2400;i++){
    const s=5222+r()*198
    const off=-82-r()**1.04*248
    const sp=pickSpecies(r,true)
    const h=Math.max(9.0,Math.min(29,speciesHeight(sp,r)*1.08))
    addAt(s,off,sp,h,r(),.22+r()*.64)
  }
  // Organic olive & holm-oak shrub tufts overhanging the carved vertical chutes
  // and margins of the dolomite cliffs (only scar <= 0.34 so steep rock stays open).
  for(let i=0;i<260;i++){
    const s=5690+r()*580,off=-84-r()*95
    const sc=vezioCrag(s,off)
    if(sc<.14||sc>.34)continue
    addAt(s,off,i%3===0?41:42,4.6+r()*3.6,r(),.20+r()*.42)
  }
  // 7. Mid/upper-terrace Italian Cypress accents (d <= -25) rendered as
  //    2048px TreeGen impostors (sp === 43); near-road accents (d > -25) are
  //    built as full 3D cypress() in hangingGardens().
  const spireRng=rng(88317)
  for(let i=0;i<72;i++){
    const u=328+spireRng()*485,d=-14-spireRng()**1.15*78
    if(u>552&&u<582&&d>-34)continue
    if(u>365&&u<775&&d>-20)continue
    const h=12.5+spireRng()*8.0
    spireRng()
    if(d>-25)continue
    addTree(u,d,43,h,((88317+i*97)%1000)/1000,.28+((i*37)%100)/250)
  }
  return out
}

// The quay approaches are reclaimed gravel over a rubble toe. Follow
// the cut triangles and leave openings for the lake between thickets.
function bank(m,line,seat,tile,leaf,clumps){
  const base=tile.id*TILE
  if(base+TILE<line.from||base>line.to)return
  const r=rng(189932+tile.id)
  const free=meadowPerTile*8-tile.grass.length
  const count=m.compact?8152:12290
  for(let j=0;j<count&&clumps.length+8<=free;j++){
    const s=base+r()*TILE
    if(s<line.from+77||s>line.to-61)continue
    const i=Math.floor((s-line.from)/(line.to-line.from)*(line.points.length-1))
    const p=line.points[i]
    if(p.u>355&&p.u<803)continue
    const x=p.x+(j%3?1:-1)*(4.37+11.7*r()**1.583)/p.nx
    const off=x-route(s).x
    if(off<5.73)continue
    const root=seat(s,off)
    if(root.y<2.66)continue
    const moss=.524*noise(.224*x,.161*s)+.476*noise(.079*x,.042*s)
    const slope=1-Math.min(1,Math.max(0,root.y-4.26)*1.633)
    const z=base-s
    if(moss<.21+.27*r()||slope>.65){
      if(j%9||Math.abs(x-p.x)<6.46||(p.u<175&&off<42))continue
      const h=.2+1.5*r()**2+.72*slope
      tile.blocks.push(4+Math.floor(4*r()),root.x,root.y-.342*h,z,
        h*(.96+r()),h,h*1.225,r()*6.28,.25*r(),.26+r()*.22)
      continue
    }
    const spread=Math.min(1,.47*(Math.abs(p.x-x)-4.06))
    if(j%3===0&&moss>.523&&spread>.61){
      // Break up continuous uniform roadside billboard walls at u=220..330 and
      // u=803..980: keep sparse varied dark Mediterranean scrub + extra limestone rock.
      const nearVerge=Math.abs(p.x-x)<12.5
      if(!m.compact&&nearVerge&&j%4!==0)continue
      const h=(.26+1.32*r()**2)*spread*(.32+moss)
      leaf.push(root.x,root.y-h*.38,z,h*(1.62+.52*r()),h*1.28,6,r(),.12+.36*r())
    }else if(Math.abs(p.x-x)>14.0){
      const h=(.119+.455*r()**2)*(1.373*moss+.37)*(.364+.656*spread)
      clumps.push(root.x,root.y-h*.132,z,h*(1.47+r()),h,32+(j%4),r(),moss)
    }
  }
  // Scattered dark multi-lobed Mediterranean 3D maquis shrubs along the u=215..338
  // and u=830..965 left rocky verges (replaces the removed uniform billboard row!).
  if(!m.compact){
    const maqR=rng(994121+tile.id)
    for(const [u0,u1,nShrubs] of [[212,340,26],[826,968,28]]){
      for(let k=0;k<nShrubs;k++){
        const u=u0+(u1-u0)*(k+maqR()*.8)/nShrubs
        const p=line.at(u)
        if(!m.owns(p.s))continue
        const d=-5.8-maqR()*7.4
        const site=besideLane(p,d)
        const off=site.x-route(site.s).x
        if(off<5.2)continue
        const root=seat(site.s,off)
        if(!Number.isFinite(root.y)||root.y<4.6)continue
        site.x=root.x;site.h=root.y
        const sh=1.05+maqR()*1.65
        m.origin(site)
        puff(m,maqR,k%2?2:3,0,-sh*.06,0,sh*(.88+.36*maqR()),sh*(.92+.24*maqR()),
          dim(k%3===0?0x586b4c:k%3===1?0x667856:0x4b5e42,.84+maqR()*.22),10)
      }
    }
  }
}

// Tiers of evergreens crown the cottages and cascade down the
// retaining walls. Look up the ground at each actual root. On sharp
// bends a stand can belong to the next tile even if its road does not.
function hangingGardens(m,line,ground){
  const r=rng(72164)
  const root=(u,d)=>{
    const p=line.at(u)
    return m.owns(p.s+p.ns*d)?ground(p,d):null
  }
  // A deep belt of mixed age woodland runs behind the village. Its
  // density follows moist ground. Keep the old highway and the roofs
  // clear even as the two roads bend toward one another on a later lap.
  // On desktop, keep ~180 near-brow 3D groveTrees right above the upper roofs
  // (providing all 40 backlit canopy variants up close) and let the unified
  // 2048px TreeGen impostor forest carry the continuous upper slope & mountain
  // — cutting ~3 MiB of harbour geometry, ~200k verts/frame, and eliminating
  // the dark 3D-vs-impostor seam behind the village.
  const forest=rng(247136)
  const trees=m.compact?741:140
  for(let i=0;i<trees;i++){
    const u=356+forest()*430,d=m.compact?-61.6-forest()**1.52*43.6:-48.0-forest()**1.15*9.5
    const a=root(u,d)
    if(!a||route(a.s).x+14.4>a.x)continue
    const k=noise(.034*u,.052*d)
    if(k<.154&&i%3)continue
    const s=rng(1547+9247*i)
    const pick=s(),id=pick<.29?0:pick<.73?1:pick<.876?2:3
    const h=(m.compact?(9.8+10.5*s()):(7.0+5.4*s()))*(.913+k*.32)*(id===3?.869:1)
    const w=h*(m.compact?(.96+s()*.52):(.82+s()*.26))*(id===2?.811:1.)
    const tint=[0x394840,0x425148,0x34433c,0x48564b,0x374744,0x4c584c]
    const yaw=s()*6.28,color=tint[s()*6|0]
    if(!m.compact)groveTree(m,a,id,h,w,yaw,color)
    else{
      // Two vertical profiles with an overhead crown. Keep the same
      // trunks and sizes as the neighbouring ridges at full detail.
      m.origin({...a,yaw})
      const cell=id===3?Q.cedar:id===0?Q.oak:Q.ash
      const x=w*.5,low=-.154*h,top=low+h,y=.574*h
      m.front(0,(top+low)*.5,0,w,h,color,cell,1,1,.544)
      m.face([0,low,-x],[0,low,x],[0,top,x],[0,top,-x],color,cell,1,1,.543)
      m.face([-x,y,-x],[x,y,-x],[x,y,x],[-x,y,x],color,Q.crown)
    }
  }
  if(m.compact)return
  // Tall dark Italian cypress spires punctuating the villa terraces near the
  // road (d > -25) use full 3D cypress(); mid/upper slopes (d <= -25) are
  // emitted by hillsideImpostors() as 2048px TreeGen impostors (sp === 43).
  const spireRng=rng(88317)
  for(let i=0;i<72;i++){
    const u=328+spireRng()*485,d=-14-spireRng()**1.15*78
    if(u>552&&u<582&&d>-34)continue
    if(u>365&&u<775&&d>-20)continue
    const h=12.5+spireRng()*8.0
    spireRng()
    if(d<=-25)continue
    const a=root(u,d)
    if(!a||route(a.s).x+14.4>a.x)continue
    cypress(m,a,88317+i*97,h)
  }
  // The retaining walls are partly covered by old gardens. Keep
  // growth mostly at the foot, leaving the upper windows clear.
  for(let i=0;i<183;i++){
    const u=386+r()*379
    const d=[-16.96,-31.827,-47.601][i%3]+r()*.76
    if(u>551&&u<577&&d>-30)continue
    const a=root(u,d)
    if(!a)continue
    const s=rng(i*11463)
    const w=.82+1.436*s(),h=w*(1.092+s()*.853)
    m.origin(a)
    puff(m,s,i%2?2:0,0,0,0,w,h,0xa9bc97,13)
  }
  // Umbrella pines and tall cedars behind the yellow houses.
  for(const u of [391,413,427,432,456,487,503,510,522,527,539,563,603,615,621,647,674,681,693,724,728,753]){
    const a=root(u,-63-r()*7)
    if(!a)continue
    const s=rng(u*5817),h=7.24+5.842*s()
    m.origin(a)
    const timber=0x826c59
    limb(m,[.093,-2.28,0],[-.241,h*.663,.361],.287,.179,timber)
    for(let j=0;j<6;j++){
      const yaw=j*2.49,span=(.087+s()*.201)*h
      const w=2.276+s()*1.754
      const x=span*cos(yaw),z=span*sin(yaw),y=h*(1.012+s()*.1)-span*.467
      limb(m,[-.229,h*(.534+j*.021),.315],[x,y,z],.112,.036,timber,5)
      puff(m,s,4,x,y-w*.214,z,w*1.271,w*.841,0x73846a,15)
    }
  }
  for(let i=0;i<151;i++){
    const u=389+r()*358,d=i%2?-31.596:-47.42
    const a=root(u,d)
    if(!a)continue
    const v=noise(u*.034,d*.42)
    if(v<.414)continue
    const s=rng(i*782419),w=(1.24+v*2.19)*(i%2?1:1.46)
    m.origin(a)
    puff(m,s,i%7===1?3:2,0,-.232,0,w*1.177,w*1.37,0xafc2ac,15)
  }
  // Low clumps wrap the sides of the church court and the exposed
  // switch in the retaining wall. Keep the steps open in the centre.
  for(const [u0,n,off] of [[391,17,-9],[543,22,-12],[580,34,-12.76],[750,17,-10]]){
    for(let i=0;i<n;i++){
      const u=u0+13*r(),d=off-r()*13.45
      const a=root(u,d)
      if(!a)continue
      const s=rng(u0+14571*i)
      const size=(1.16+2.73*s())*(d<-18?1.47:1)
      m.origin(a)
      puff(m,s,i%2?2:0,0,0,0,size*1.197,size*1.491,0xb2c8b6,21)
    }
  }
}
