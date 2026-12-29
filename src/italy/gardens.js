import {route,rng,noise,TILE} from '../route.js'
import {meadowPerTile} from '../plant-pages.js'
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
  foliage(m,r,0x435537,0,h*.094,0,h*.914,w*.86,true)
  for(let j=0;j<(m.compact?10:21);j++){
    const t=.06+.86*r(),a=j*2.174
    const radius=w*.551*sin(PI*pow(t,.72))**.51
    m.spray(cos(a)*radius,h*(.054+.854*t),sin(a)*radius,w*(.69+r()*.46),h*(.149+r()*.077),r()*.386,.566)
  }
  if(!m.compact)for(let i=0;i<5;i++){
    const a=i*2.46
    foliage(m,r,0x44592a,w*.451*cos(a),h*(.114+r()*.244),w*.451*sin(a),h*(.297+.328*r()),w*.493,true,true)
  }
}
function shrub(m,site,seed,height){
  const r=rng(seed),tint=laurel[Math.floor(r()*laurel.length)]
  m.origin(site)
  const width=height*(.496+.44*r())
  foliage(m,r,tint,0,-height*.345,0,height*1.127,width*.681,false,height<2.7)
  for(let i=0;i<(m.compact?6:12);i++){
    const a=i*2.399,d=width*(.18+.672*r())
    const h=height*(1.036+.41*r()-.234*d/width)
    m.spray(cos(a)*d,-h*.279,sin(a)*d,width*(.991+r()*.552),h,r(),.95)
  }
}
// Pollarded planes along the quay. Split the trunk low, then bend
// each arm towards its own crown. Leave open sky between the elbows.
function planeTree(m,p,seed){
  const r=rng(seed),bark=0x91806a
  const h=4.91+r()*2.07
  const col=laurel[Math.floor(r()*4)]
  const w=1.51+r()*.738, lean=(r()-.5)*.54, twist=r()*PI
  const fork=1.714+r()*.708
  m.origin(p)
  m.rings(3,7,P.timber,2,(t,a)=>{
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
    m.beam([lean,fork-.117,.162],elbow,.118,bark,P.timber)
    m.beam(elbow,tip,.088,bark,P.timber)
    const size=w*(.53+r()*.254)
    foliage(m,r,col,x,y-.481*size,z,1.842*size,size,false,m.compact)
    if(!m.compact){
      const twig=[x+cos(ang+1.3)*size*.855,y+.16*size,z+sin(ang+1.3)*size*.855]
      m.beam(elbow,twig,.062,bark,P.timber)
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
