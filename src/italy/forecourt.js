// Crushed firn on the path to each door. Let the edges and a few
// patches in the centre dip back through the actual terrain triangles.
import {footing} from '../footing.js'
import {route,TILE} from '../route.js'
import {band,noise,smooth,mix} from '../math.js'
import {besideLane,dim} from './kit.js'
import {pattern as P} from './patterns.js'

const {sin,cos,abs,ceil,PI}=Math
export function forecourt(m,tile,rnd,line){
  const contact=footing(tile.ground,tile.id)
  const start=TILE*tile.id
  function snow(x,z,h){
    const p=m.coords(x,0,z),s=start-p[2]
    p[1]=contact(s,p[0]-route(s).x).y+h
    return p
  }
  // The run from the car park curves round the rack of skis.
  const radius=3.46,arc=PI*radius*.5
  function path(d,u){
    if(d<3.66)return [u,13.36+d]
    const t=d-3.66
    if(t>=arc)return [-radius-t+arc,17.02+radius+u]
    const a=t/radius
    return [(radius+u)*cos(a)-radius,17.02+(radius+u)*sin(a)]
  }
  const side=(d,u)=>[-11.372-d,u]
  function trail(curve,length){
    const n=ceil(length/.155)
    m.grid(n,18,P.firn,(i,j)=>{
      const d=length*i/n
      const u=(j-9)*.167
      const [x,z]=curve(d,u+.114*noise(2.743*d,u*.719))
      const slush=noise(x*3.7,z*4.8)
      const grit=noise(x*17.12,z*12.438)
      const rim=smooth(.66,1.58,abs(u)+.24*slush)
      const fade=band(0,.45,length-.46,length,d)
      const y=.009+.026*grit+.032*rim*slush-.076*rim**2-.043*(1-fade)
      const packed=dim(0xccc6b8,.751+.294*grit+.249*slush)
      const ink=rim>.3?dim(0xe1e6e6,.85+.21*slush):packed
      return [snow(x,z,y),x*1.28,z*.941,ink]
    })
    for(let j=0;j<6;j++){
      const reverse=j%2===1?-1:1
      for(let d=.41+rnd()*.32,k=1;d<length-.44;d+=.48+.32*rnd(),k=-k){
        if(rnd()<.294)continue
        const u=.321*(j-2.5)+k*.113+.196*sin(d*.88+3.56*j)+.304*(rnd()-.5)
        const skew=(rnd()-.5)*.606+k*.134
        const footprint=(a,b)=>{
          const [x,z]=curve(d+reverse*b,u+a+b*skew)
          return snow(x,z,.014+.0032*j+.009*rnd())
        }
        // A split heel with gaps at the instep. Faint and broken
        // where fresh snow has covered a previously compacted step.
        for(const [b,len] of [[-.148,.084],[-.037,.179]]){
          const r=.046+.018*rnd()
          const pigment=dim(0xb5b2ac,.839+.312*rnd())
          for(let k=0;k<2;k++){
            const q=b+len*.53*k
            const end=q+.44*len
            m.poly(footprint(-.9*r,q),footprint(.81*r,q),footprint(.74*r,end),footprint(-.62*r,end),pigment,P.firn,.095,.147)
          }
        }
      }
    }
  }
  m.layer='detail'
  trail(path,16.86)
  trail(side,2.364)
  // Churn marks and small pebbles where skiers take their bindings off.
  for(let j=0;j<114;j++){
    const x=mix(-7.81,-1.89,rnd()),z=17.371+rnd()*1.684
    const w=.021+rnd()*.095
    const point=(a,b)=>snow(x+w*a,z+w*b,.002+.019*rnd())
    m.poly(point(-1,0),point(.39,.74),point(.46,-1),null,
      dim(0x9f9788,.643+.632*rnd()),P.schist,.047,.062)
  }

  // A delivery vehicle turned through the apron before the most
  // recent dusting. Both ruts are normal offsets from one curved path.
  // Coordinates here start at the centre of the lay-by, facing uphill.
  m.origin(line.at(1348))
  const loop=t=>[7.98+7.52*sin(PI*t)+1.316*sin(PI*2*t),17.17-23.39*t]
  const n=82,profile=[-.264,-.187,-.108,-.075,.075,.121,.202,.293]
  for(const side of [-1,1]){
    m.grid(n,7,P.firn,(i,j)=>{
      const t=i/n,[x,z]=loop(t)
      const dx=PI*(7.52*cos(PI*t)+2.632*cos(PI*2*t))
      const dz=-23.39,r=Math.hypot(dx,dz)
      const scatter=noise(i*.131,j*.46)
      const worn=noise(t*13.65,1.781*side+j*.072)
      const a=profile[j]
      const k=side*.828+a+.036*(scatter-.54)
      const margin=smooth(.086,.181,abs(a))
      const lift=.009+.018*scatter+.031*margin-.115*smooth(.182,.263,abs(a))
      const buried=smooth(.548,.214,worn)*.058+.13*(1-band(0,.048,.963,1,t))
      const tone=mix(.887,1.093,margin)-.157*(1-smooth(8.12,13.68,x))
      const col=dim(0xfbf7ef,tone*(.753+.288*scatter+.294*noise(i*.76,j*.48)))
      return [snow(x-dz*k/r,z+dx*k/r,lift-buried),t*23.65,a*1.294,col]
    })
  }

  // The snowplough empties its blade at the ends of the cut. Sculpt low,
  // broken, angular salt-gritted snow berms tucked clear of the front porch
  // (eliminating giant smooth white marshmallow domes in summit-refuge).
  for(const [x,z,width,depth,height] of [[14.4,24.4,5.4,3.8,.62],
    [17.6,25.6,5.8,4.1,.54],[9.8,-53.4,4.0,8.2,.68],
    [-6.2,14.7,3.5,8.4,.44],[-6.2,-44.1,4.1,5.2,.68]]){
    m.grid(14,10,P.firn,(i,j)=>{
      const a=(j-5)/5,b=1-i/7
      const u=x+width*(a*.5+.05*(rnd()-.5))+.38*b
      const v=z+depth*(b*.5+.048*(rnd()-.5))
      const coarse=noise(u*.58,v*.84)
      const chip=noise(u*2.15,v*1.92)
      const ridge=1-Math.abs(a*.88+0.15*(coarse-.5))
      const lip=Math.max(0,1.-a*a-b*b)
      const edge=lip**.48*Math.max(0,ridge)
      const h=height*edge*(.42+.68*coarse+.36*chip)+.14*(rnd()-.5)-.19*(1-lip)
      const baseCol=edge<.38?0x9d988f:0xedeeef
      const tint=dim(baseCol,.64+.32*edge+.18*chip+.16*(coarse-.52))
      return [snow(u,v,h),u*.842,v*.921,tint]
    })
  }
  for(let i=0;i<346;i++){
    const x=8.011+3.48*rnd()**2,z=20-rnd()*68
    const r=.019+.091*rnd()**3.74
    const chip=(u,v)=>snow(x+u*r,z+v*r,.009+.027*rnd())
    m.poly(chip(-1.2,.13),chip(.778,.5),chip(.19,-1.),null,
      dim(0x8d8a7f,.527+.719*rnd()),P.schist,.053,.079)
  }

  // Lived-in alpine refuge forecourt (strictly desktop !m.compact on m.layer='detail'):
  // parked period winter cars on the wide chalet apron (offset >= 10.6 m, clear of
  // the [-3.5, +6.8] pass lay-by driving/parking lane), alpine hikers/skiers,
  // foreground ski rack, and weathered snow fencing + piste marker poles.
  const placeAt=(u,off,yawOff=0)=>{
    const at=besideLane(line.at(u),off,0,yawOff)
    at.h=contact(at.s,at.x-route(at.s).x).y
    m.origin(at)
  }
  function parkedCar(bodyCol,wagon,hasSkis){
    const L=wagon?4.25:3.88,W=1.56,dark=0x1e2226,glass=0x587189,chrome=0xd4d4cc,snowCap=0xf0f2f4
    const hw=W*.5,hl=L*.5
    // Dark shadow skirt + 4 grounded winter tyres tucked cleanly under wheel arches
    m.box(0,.16,0,W-.14,.10,L-.32,0x1a1c1e,0,0,.6,'t')
    for(const sx of [-1,1])for(const sz of [-1,1]){
      m.box(sx*(hw-.12),.30,sz*(L*.31),.24,.56,.56,dark,0,0,.7,'u')
      m.box(sx*(hw-.01),.30,sz*(L*.31),.04,.30,.30,0x94989a,P.zinc,1,.82,'u')
    }
    // Lower body slab & steel bumpers
    m.box(0,.57,0,W,.48,L,bodyCol,P.hull,2,.85,'u')
    m.box(0,.42,hl+.04,W+.04,.10,.09,chrome,P.zinc,1,.88,'u')
    m.box(0,.42,-hl-.04,W+.04,.10,.09,chrome,P.zinc,1,.88,'u')
    // Tapered vintage European cabin greenhouse (sloped windscreen, tumblehome
    // side glass, sloped rear glass, and snow-dusted roof — not a vertical box!)
    const zF=-hl*.24,zR=wagon?hl*.82:hl*.62
    const rF=zF+.38,rR=wagon?zR-.14:zR-.36
    const y0=.81,y1=1.28,bw=hw-.08,tw=hw-.20
    // Front windscreen & rear window sloped quads
    m.face([-bw,y0,zF],[bw,y0,zF],[tw,y1,rF],[-tw,y1,rF],glass,0,1,1,.78)
    m.face([bw,y0,zR],[-bw,y0,zR],[-tw,y1,rR],[tw,y1,rR],glass,0,1,1,.72)
    // Tumblehome side windows + corner pillars
    for(const s of [-1,1]){
      const p0=[s*bw,y0,zF],p1=[s*bw,y0,zR],p2=[s*tw,y1,rR],p3=[s*tw,y1,rF]
      if(s>0)m.face(p1,p0,p3,p2,glass,0,1,1,.76)
      else m.face(p0,p1,p2,p3,glass,0,1,1,.76)
      m.beam([s*(bw-.01),y0,zF],[s*(tw-.01),y1,rF],.055,bodyCol)
      m.beam([s*(bw-.01),y0,zR],[s*(tw-.01),y1,rR],.075,bodyCol)
      m.beam([s*(bw-.01),y0,(zF+zR)*.5],[s*(tw-.01),y1,(rF+rR)*.5],.05,bodyCol)
    }
    // Roof panel + subtle snow dusting on roof and bonnet
    m.box(0,y1+.025,(rF+rR)*.5,tw*2,.06,rR-rF,dim(bodyCol,1.05),P.hull,2,.92,'u')
    m.box(0,y1+.068,(rF+rR)*.5,tw*1.85,.04,Math.max(.4,rR-rF-.14),snowCap,P.firn,1.2,.95,'u')
    m.box(0,.83,-hl*.62,W-.26,.04,L*.32,snowCap,P.firn,1.2,.92,'u')
    // Warm headlamps front (-Z), ruby tail-lamps rear (+Z)
    for(const sx of [-1,1]){
      m.front(sx*(hw-.22),.62,-hl-.01,.22,.15,0xf2ecd6)
      m.front(sx*(hw-.20),.63,hl+.01,.20,.13,0xa3261f)
    }
    if(hasSkis){
      const cz=(rF+rR)*.5
      for(const sz of [-.38,.38])m.box(0,y1+.09,cz+sz,tw*1.9,.035,.035,dark)
      m.box(-.22,y1+.12,cz,.15,.035,1.82,0xc03924)
      m.box(.20,y1+.12,cz,.15,.035,1.76,0x2a5472)
    }
  }
  function alpineFigure(jacketCol,hatCol,withSkis){
    const boot=0x262220,trouser=0x262a31,skin=0xd4a482
    for(const sx of [-.11,.11]){
      m.box(sx,.14,0,.13,.28,.20,boot,0,0,.78,'u')
      m.box(sx,.56,0,.15,.62,.17,trouser,0,0,.82,'u')
    }
    m.box(0,1.14,0,.46,.60,.26,jacketCol,0,0,.88,'u')
    for(const sx of [-.29,.29])m.box(sx,1.10,.02,.12,.48,.14,dim(jacketCol,.92),0,0,.84,'u')
    m.box(0,1.56,0,.19,.22,.20,skin,0,0,.90,'u')
    m.box(0,1.68,0,.22,.12,.22,hatCol,0,0,.88,'u')
    m.box(0,1.18,-.17,.29,.38,.13,0x493b2d,0,0,.78,'u')
    if(withSkis){
      m.beam([.36,0,.06],[.30,1.82,-.06],.075,0xc43b24,0,.025)
      m.beam([.43,0,.08],[.39,1.26,-.04],.016,0x8d8e8c)
    }
  }
  function forecourtRack(rx,rz){
    const wood=0x6e432a,skiCols=[0xc43b22,0x2c5674,0xd49c2b,0x2f5e42,0x8d2b2b,0xd8cbb2]
    for(const sx of [-1.45,1.45])m.box(rx+sx,.52,rz,.11,1.15,.11,wood,P.timber,1.4,.75,'u')
    m.box(rx,.92,rz,3.1,.13,.10,0xa87447,P.timber,1.5,.80,'u')
    for(let j=0;j<6;j++){
      const ax=rx+(j-2.5)*.46
      for(const s of [-.05,.05]){
        m.beam([ax+s,0,rz+.26],[ax+s+(j%2-.5)*.08,1.72,rz-.06],.072,skiCols[j],0,.022)
      }
      m.beam([ax+.12,0,rz+.24],[ax-.06,1.22,rz-.02],.012,0x9fa2a0)
    }
  }
  // 6 angled period winter vehicles in realistic sunlit silver/ivory/alpine-red/slate
  // finishes arranged in two open forecourt parking rows clearly visible from
  // summit-refuge (all offset >= 10.2 m, clear of [-3.5, +6.8] lay-by lane & u=1353 sunDeck).
  for(const [u,off,yawOff,col,wagon,skis] of [
    [1331,10.2,.52,0xd2d7dc,false,true],
    [1336,10.8,.55,0xebe7dd,true,true],
    [1341,11.3,.48,0xa43429,false,true],
    [1346,11.8,.52,0x5a768e,true,false],
    [1339,16.8,.46,0xc9a556,false,true],
    [1346,17.6,.50,0x5f7165,true,true]
  ]){
    placeAt(u,off,yawOff)
    parkedCar(col,wagon,skis)
  }
  // Grounded skiers & alpine hikers grouped naturally around the cars, chalet walk & overlook
  // (placed clear of the PASSO DELLE TORRI roadside sign at u=1326..1330).
  for(const [u,off,yawOff,jacket,hat,skis] of [
    [1333,13.6,.7,0xc83a28,0x25303d,true],
    [1335,14.2,-2.1,0x2b6290,0xd8a02a,false],
    [1338,14.0,.5,0xd8a02a,0x2f4b3c,true],
    [1343,14.4,-1.8,0x2f6b4a,0xb83827,false],
    [1348,14.6,.3,0xc2352a,0xebe5d8,true],
    [1350,15.2,-.6,0x2e587a,0xd8a02a,false],
    [1352,16.0,.2,0xc83a28,0x25303d,true],
    [1335,-7.6,-1.3,0xc43c2a,0x25313e,false],
    [1341,-8.1,-1.1,0x2f5a44,0xd49b28,true]
  ]){
    placeAt(u,off,yawOff)
    alpineFigure(jacket,hat,skis)
  }
  // Prominent roadside alpine ski rack right at the chalet forecourt walkway
  placeAt(1351,13.4,-.15)
  forecourtRack(0,0)
  // Weathered wooden snow-fence along the outer snowbank behind the car park
  for(let i=0;i<6;i++){
    const u=1322+i*5.2,off=21.8+i*.42
    placeAt(u,off,0)
    m.box(0,.58,0,.09,1.25,.09,0x6e452b,P.timber,1.2,.76,'u')
    if(i<5){
      m.box(.16,.88,-2.6,.05,.09,5.2,0x8f5f3c,P.timber,2,.78,'u')
      m.box(.16,.44,-2.6,.05,.09,5.2,0x8f5f3c,P.timber,2,.76,'u')
    }
  }
  for(const [u,off] of [[1324,8.2],[1332,14.2],[1341,19.8],[1374,14.8],[1331,-7.0],[1345,-8.4]]){
    placeAt(u,off,0)
    m.box(0,1.05,0,.045,2.2,.045,0xd88e2c)
    m.box(0,1.98,0,.052,.36,.052,0xc42d22)
  }
}
