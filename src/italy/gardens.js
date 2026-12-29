import {route,rng,noise,TILE} from '../route.js'
import {meadowPerTile} from '../plant-pages.js'
import {limb,puff,spray} from './boughs.js'
import {besideLane,dim} from './kit.js'
import {pattern as P} from './patterns.js'

const {cos,sin,pow,PI}=Math
const trunk=0x584633
const laurel=[0x638232,0x556932,0x63762d,0x395330,0x364e33,0x294235,0x435930,0x677b36]

// A narrow crown made from vertical rows of flattened, overlapping
// sprays. In the upper gardens the scattered domes of bay and olive
// leave small gaps to the lake.
function foliage(m,r,col,x,y,z,h,w,spire=false,small=false){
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
}
function cypress(m,site,seed,h){
  const r=rng(seed),w=h*(.088+.048*r())
  m.origin(site)
  m.frustum(0,-1.1,0,w*.125,w*.123,h*.467,.76,trunk,P.timber,5)
  foliage(m,r,m.compact?0x435537:0x384639,0,h*.094,0,h*.914,w*.86,true)
  if(!m.compact){
    for(let j=0;j<47;j++){
      const t=.07+.86*(j+r())/47,a=j*2.374
      const radius=w*.477*sin(PI*pow(t,.72))**.512
      const spread=w*(1.08+r()*.51)*(1-.467*t*t)
      spray(m,4,cos(a)*radius,h*t,sin(a)*radius,spread,h*(.191+r()*.051)*(1-.71*t*t),
        PI*.5-a,1.23+t*.274,(r()-.5)*.284,dim(0xa2a996,.573+.323*t+.238*r()),.597)
    }
    return
  }
  for(let j=0;j<10;j++){
    const t=.06+.86*r(),a=j*2.174
    const radius=w*.551*sin(PI*pow(t,.72))**.51
    m.spray(cos(a)*radius,h*(.054+.854*t),sin(a)*radius,w*(.69+r()*.46),h*(.149+r()*.077),r()*.386,.566)
  }

}
function shrub(m,site,seed,height){
  const r=rng(seed),tint=laurel[Math.floor(r()*laurel.length)]
  m.origin(site)
  const width=height*(.496+.44*r())
  foliage(m,r,tint,0,-height*.345,0,height*1.127,width*.681,false,height<2.7)
  if(!m.compact){
    puff(m,r,seed%3?2:3,0,-height*.093,0,width,height,0xd8e2c7,15)
    return
  }
  for(let i=0;i<6;i++){
    const a=i*2.399,d=width*(.18+.672*r())
    const h=height*(1.036+.41*r()-.234*d/width)
    m.spray(cos(a)*d,-h*.279,sin(a)*d,width*(.991+r()*.552),h,r(),.95)
  }
}
// Platanus at the edge of the promenade. Suckers and knuckles grow
// around an old pollard cut. The outer twigs droop over the rail.
function sycamore(m,p,seed){
  m.origin(p)
  const r=rng(seed)
  const index=seed%3,skin=[0xd6c8af,0xd0bea2,0xeadac7][index]
  const leaf=[0xd2d2c6,0xbed1c4,0xc2cfdb][index]
  const scale=.849+r()*.349
  const height=1.78+.775*r()
  const lean=(r()-.5)*.563,turn=2*PI*r()
  m.rings(7,11,P.bark,1,(t,a)=>{
    const d=(.194+.218*(1-t)**6+.084*t**4+.027*sin(a*4+1.3*t)+.022*r())*scale
    return [lean*t+d*cos(a),height*t,.284*t*t+d*sin(a),dim(skin,.58+.362*t+.24*r())]
  })
  const arms=4+(r()*3|0)
  for(let i=0;i<arms;i++){
    const a=turn+2*PI*i/arms+.264*(r()-.5)
    const branch=(1.154+r()*.984)*scale
    const dx=cos(a)*branch,dz=sin(a)*branch
    const bend=[lean+.462*dx-.202*sin(a),height+scale*(.553+r()*.561),.245+.489*dz+.166*cos(a)]
    const cut=[lean+dx,height+(1.24+r()*.814)*scale,.244+dz]
    limb(m,[lean,height-.241,.24],bend,.158*scale,.133*scale,skin,8)
    limb(m,bend,cut,.137*scale,.112*scale,skin,7)
    m.rings(4,6,P.bark,1,(t,q)=>{
      const w=(.162+.067*r())*sin(t*PI)*scale
      return [cut[0]+w*cos(q),cut[1]+(t-.533)*w*3,cut[2]+w*sin(q),dim(skin,.819+.207*r())]
    })
    const shoots=5+(r()*5|0)
    for(let j=0;j<shoots;j++){
      const c=a+j*2.39+.093*r()
      const k=(j+r())/shoots,reach=(.452+r()*1.303)*scale
      const x=cut[0]+cos(c)*reach,z=cut[2]+sin(c)*reach
      const y=cut[1]+(.435+k*1.361+.379*r())*scale
      const mid=[x*.457+.543*cut[0],y*.376+.624*cut[1],z*.408+.592*cut[2]]
      limb(m,cut,mid,.059,.042,skin,5)
      limb(m,mid,[x,y,z],.043,.012,0x88725c,4)
      const crown=scale*(.914+r()*.628)
      const tint=dim(leaf,.849+.212*k+.128*r())
      // A few forks grow out as far as the hanging tips. Keep gaps
      // between them for the sky and small points of light below.
      for(let b=0;b<10;b++){
        const theta=c+2.399*b+r()*.58
        const t=(b+r())/10,off=crown*(.101+.442*r())*(1-.58*t)
        const u=x+cos(theta)*off,v=z+sin(theta)*off
        const sy=y+crown*(.521*t-.164)
        const lift=2.179*t-.84+r()*.519
        if(b<3)limb(m,mid,[u,sy,v],.024,.007,0x746343,3)
        spray(m,b%2,u,sy,v,crown*(.542+r()*.617),crown*(.741+r()*.573),
          PI*.5-theta,lift,(r()-.5)*.924,dim(tint,.795+.241*t+.117*r()),.644)
      }
    }
  }
  puff(m,r,0,lean,height+scale*1.96,.27,2.15*scale,2.309*scale,leaf,47)
}

// Pollarded planes along the quay. Split the trunk low, then bend
// each arm towards its own crown. Leave open sky between the elbows.
function planeTree(m,p,seed){
  if(!m.compact)return sycamore(m,p,seed)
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
    m.beam([lean,fork-.117,.162],elbow,.118,bark,P.bark)
    m.beam(elbow,tip,.088,bark,P.bark)
    const size=w*(.53+r()*.254)
    foliage(m,r,col,x,y-.481*size,z,1.842*size,size,false,m.compact)
    if(!m.compact){
      const twig=[x+cos(ang+1.3)*size*.855,y+.16*size,z+sin(ang+1.3)*size*.855]
      m.beam(elbow,twig,.062,bark,P.bark)
      foliage(m,r,col,twig[0],y-.26*size,twig[2],size*.986,size*.553,false,true)
    }
    for(let j=0;j<(m.compact?7:12);j++){
      const a=j*2.479,d=size*(.478+r()*.52)
      m.spray(x+d*cos(a),y+size*(r()-.741),z+d*sin(a),size*(.804+r()*.853),size*(.824+r()*.636),r()*.421+.456,1.154)
    }
  }
  foliage(m,r,col,lean,h*.707,.19,h*.396,w*.774)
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
  if(!m.compact)hangingGardens(m,line,ground)
  const r=rng(902367)
  for(let i=0;i<377;i++){
    const u=139+r()*763,p=line.at(u)
    const inTown=u>=374&&u<=772
    const d=inTown?-62-r()*39:-9-r()**1.78*(u<233?22:58)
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
    [-6.48,[193,217,272,318,346,378,396,543,587,749,764,787,809,838,889]],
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
  for(const u of [396,421,442,492,518,541,570,592,605,627,650,685,724,743,755]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const place=besideLane(p,7.72,.132)
    m.origin(place)
    m.box(0,.046,0,1.52,.119,1.52,0x695139,P.wall,1.33)
    planeTree(m,place,u*661)
  }
  m.layer='trim'
  for(const u of [413,439,456,479,514,536,546,583,617,651,680,711,729]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    const site=besideLane(p,-4.824,.145)
    m.origin(site)
    m.frustum(0,.003,0,.388,.39,.628,1.226,0xad5b3d,P.plaster)
    m.frustum(0,.523,0,.509,.491,.131,1,0xbe7057,P.plaster)
    shrub(m,{...site,h:site.h+.66},u*114,.981)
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
      if(j%9||Math.abs(x-p.x)<6.46)continue
      const h=.2+1.5*r()**2+.72*slope
      tile.blocks.push(4+Math.floor(4*r()),root.x,root.y-.342*h,z,
        h*(.96+r()),h,h*1.225,r()*6.28,.25*r(),.451+r()*.373)
      continue
    }
    const spread=Math.min(1,.47*(Math.abs(p.x-x)-4.06))
    if(j%3===0&&moss>.523&&spread>.61){
      const h=(.281+1.521*r()**2)*spread*(.334+moss)
      leaf.push(root.x,root.y-h*.38,z,h*(1.732+.592*r()),h*1.37,6,r(),moss+.116)
    }else{
      const h=(.119+.455*r()**2)*(1.373*moss+.37)*(.364+.656*spread)
      clumps.push(root.x,root.y-h*.132,z,h*(1.47+r()),h,32+(j%4),r(),moss)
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
  for(let i=0;i<284;i++){
    const u=365+r()*411,d=-61-23*r(),w=2.45+r()*3.84
    const a=root(u,d)
    if(!a||route(a.s).x+13>a.x||noise(.03*u,.04*d)<.31)continue
    const s=rng(4497*i),h=w*(.87+s()*.685)
    const tint=laurel[2+(s()*5|0)]
    m.origin(a)
    foliage(m,s,dim(tint,.82),0,-1.473,0,h+.471,w*.86,false,true)
    puff(m,s,i%4===2?3:2,0,h*.26,0,w*1.16,h*.928,0xaebca6,10)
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
    foliage(m,s,laurel[i%8],0,-h*.51,0,h*1.236,w*.767,false,true)
    puff(m,s,i%2?2:0,0,0,0,w,h,0xa9bc97,11)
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
      foliage(m,s,dim(0x425136,.881+s()*.292),x,y-w*.428,z,w*.838,w,false,true)
      puff(m,s,4,x,y-w*.214,z,w*1.271,w*.841,0x9ca789,13)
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
    foliage(m,s,0x4b6533,0,-w*.673,0,w*1.787,w,false,true)
    puff(m,s,i%7===1?3:2,0,-.232,0,w*1.177,w*1.37,0xafc2ac,13)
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
      foliage(m,s,dim(laurel[2+(s()*6|0)],.892),0,-size*.49,0,size*1.876,size,false,true)
      puff(m,s,i%2?2:0,0,0,0,size*1.197,size*1.491,0xb2c8b6,19)
    }
  }
}
