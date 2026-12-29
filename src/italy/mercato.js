// Street life on the lungolago. All parts are built in metres in the
// existing district batches. No per-frame simulations, extra materials
// or independent draw calls for small objects.
import {rng} from '../route.js'
import {besideLane,dim} from './kit.js'
import {pattern as P} from './patterns.js'
import {puff,spray} from './boughs.js'

const {cos,sin,PI}=Math,TAU=2*PI
const enamel=0x1d493b,iron=0x252725,chrome=0xe2e2d8,brass=0xdda24c,leather=0x794025

// The bicycle rims, pushcart and chain wheel share a turned profile in
// the vertical plane. Spokes have a slight lateral dish on either hub.
function rim(m,x,y,z,profile,sides=32){
  m.rings(profile.length-1,sides,P.hull,1,(t,a)=>{
    const [r,d,c]=profile[Math.round(t*(profile.length-1))]
    return [x+r*cos(a),y+r*sin(a),z+d,c]
  })
}
function wheel(m,x,y,z,cart=false){
  const r=y+.004
  const tyre=cart?.031:.023,sidewall=cart?0x6a4d32:0x997352
  const band=r-tyre,inside=band-tyre-.012
  rim(m,x,y,z,[[inside,0,iron],[inside,-.014,chrome],[band,-tyre,sidewall],[r-.012,-tyre,iron],
    [r,-tyre*.596,iron],[r,tyre*.596,iron],[r-.012,tyre,iron],[band,tyre,sidewall],
    [inside,.014,chrome],[inside,0,iron]])
  const axle=cart?.041:.024
  m.pipe([[x,y,z-.066,0],[x,y,z-.055],[x,y,z+.055],[x,y,z+.066,0]],axle,chrome,8)
  const n=cart?12:28
  for(let j=0;j<n;j++){
    const a=TAU*j/n,s=j%2?1:-1
    if(cart){
      m.pipe([[x,y,z,.018],[x+inside*cos(a),y+inside*sin(a),z,.011]],.013,enamel,5)
      continue
    }
    const b=a+.743*s,px=x+axle*cos(b),py=y+axle*sin(b),pz=z+.033*s
    const X=x+inside*cos(a),Y=y+inside*sin(a),dx=.0017*sin(a),dy=-.0017*cos(a)
    m.face([px-dx,py-dy,pz],[X-dx,Y-dy,z],[X+dx,Y+dy,z],[px+dx,py+dy,pz],chrome)
  }
}
function bici(m,colour,basket){
  const r=.346
  m.layer='trim'
  for(const x of [-.533,.533]){
    wheel(m,x,r,0)
    // Curved mudguards.
    m.grid(20,3,P.hull,(i,j)=>{
      const a=i*.116+(x<0?.226:.531),t=(j-1.5)/1.5
      const d=r+.025-.012*t*t
      return [m.coords(x+d*cos(a),r+d*sin(a),.031*t),i/20,j/3,j%3?colour:chrome]
    })
  }
  const tube=(path,r=.018,c=colour)=>m.pipe(path,r,c,6,P.hull)
  const crank=[-.094,.286,0],head=[.373,.812,0]
  tube([[-.245,.898,0],crank])
  tube([crank,[.085,.411,0],[.228,.564,0],[.418,.722,0]],.025)
  tube([head,[.412,.683,0]])
  tube([[-.18,basket?.584:.756,0],[.051,basket?.584:.79,0],head],.016)
  for(const s of [-1,1]){
    tube([[.534,r,s*.044],[.487,.406,s*.049],[.412,.682,s*.035],[.412,.682,0]],.013)
    tube([crank,[-.533,r,s*.064],[-.223,.789,s*.018]],.011)
    tube([[-.534,r,s*.045],[-.661,.756,s*.062],[-.236,.769,s*.062]],.0085,chrome)
    tube([[-.094,.286,s*.09],[-.094+s*.096,.286+s*.131,s*.09]],.012,chrome)
    m.box(-.094+s*.096,.286+s*.131,s*.143,.091,.027,.102,iron)
  }
  for(let j=0;j<5;j++){
    const a=TAU*j/5
    tube([[-.094,.286,.097],[-.094+.088*cos(a),.286+.088*sin(a),.097]],.006,chrome)
  }
  tube([[-.619,.766,-.06],[-.619,.766,.06]],.009,chrome)
  rim(m,-.094,.286,.083,[[0,.011,chrome],[.021,.009,iron],[.078,.009,iron],[.092,.008,colour],[.105,.003,colour],[.105,-.007,iron]],16)
  for(const s of [-1,1])tube([[-.094,.286+.101*s,.073],[-.533,r+.038*s,.073]],.0065,iron)
  tube([[-.507,.426,.079],[-.123,.413,.079],[.024,.373,.079]],.024,colour)
  tube([[-.188,.754,0],[-.246,.946,0]],.013,chrome)
  tube([[-.351,.952,0,.023],[-.308,.954,0,.071],[-.221,.944,0,.044],[-.101,.948,0,.015]],.031,leather)
  tube([[.371,.803,0],[.323,.981,0],[.39,1.004,0]],.015,chrome)
  for(const s of [-1,1]){
    tube([[.39,1.004,0],[.39,1.013,s*.116],[.342,1.056,s*.211],[.273,1.052,s*.257]],.012,chrome)
    tube([[.29,1.055,s*.246],[.16,1.05,s*.291]],.02,leather)
    tube([[.3,1.049,s*.233],[.49,.995,s*.084],[.513,.813,s*.05],[.46,.619,s*.032]],.004,iron)
  }
  tube([[-.151,.316,.042],[-.257,.003,.212]],.011,iron)
  if(basket){
    m.layer='detail'
    const wicker=0xc78a49
    m.lathe(.584,.785,0,[[0,0],[.115,0],[.172,.222],[.178,.239],[.16,.239],[.158,.196],[0,.19,0x5b3b22]],wicker,12,P.boards)
    for(let i=0;i<6;i++){
      const size=.124+.01*i
      m.lathe(.584,.795+i*.043,0,[[size,.005],[size+.002,.017]],dim(wicker,.764),12)
    }
    const rand=rng(1713)
    puff(m,rand,5,.584,.996,0,.239,.178,0xcedaae,7)
    puff(m,rand,7,.58,1.033,0,.223,.28,0xffecf2,10)
  }
}

function cassetta(m,x,z,k,r){
  const oak=0xdca365
  const width=.51,depth=.617
  const y=1.028
  // Display crates tilt up from the counter. Exposed ends of the
  // retaining battens sit proud of the fruit.
  const pos=(a,b,c)=>[x+a,y+b-.347*c,z+c+.347*b]
  for(const s of [-1,1]){
    for(const h of [-.102,-.024]){
      m.beam(pos(-width/2,h,depth/2*s),pos(width/2,h,depth/2*s),.016,oak,P.boards,.067)
      m.beam(pos(width/2*s,h,-depth/2),pos(width/2*s,h,depth/2),.016,oak,P.boards,.067)
    }
    for(const j of [-1,1])m.beam(pos(.228*s,-.132,.28*j),pos(.228*s,.037,.28*j),.036,oak,P.boards)
  }
  m.face(pos(-.25,-.113,.3),pos(.25,-.113,.3),pos(.25,-.113,-.3),pos(-.25,-.113,-.3),0x6e4925,P.boards)
  for(let i=0;i<5;i++)for(let j=0;j<6;j++){
    const [a,b,c]=pos((i-2)*.093+(r()-.5)*.023,.036+r()*.019-.013*((i-2)**2+(j-2.5)**2),(j-2.5)*.096)
    const lemon=k===1||k===2&&r()>.539
    const colour=dim(lemon?0xffd330:0xff7915,.847+.258*r()),rad=.05+r()*.008
    // Stem, sunlit cheek, warm reflected light and the contact point.
    m.lathe(a,b,c,[[0,-rad,0x743822],[rad*.896,-rad*.55,dim(colour,.843)],
      [rad,.007],[rad*.724,rad*.812],[0,rad*(lemon?1.278:1),dim(colour,.894)]],colour,6)
    if(r()>.72)spray(m,2,a,b+rad*.719,c,.088,.146,r()*TAU,r()*.483,0,0xbfd09c)
  }
}
function spremute(m){
  const rand=rng(90451),width=1.89,h=.385,timber=0xa67346
  m.layer='trim'
  m.box(0,.566,0,width,.399,.788,enamel,P.boards,1.244,.622,'t')
  m.box(0,.794,0,width+.149,.061,.963,timber,P.boards,.924,.768,'u')
  for(const side of [-1,1]){
    const x=side*.918
    wheel(m,-.578,h,side*.52,true)
    // Shafts, support feet and brass finials.
    m.pipe([[-.58,.451,side*.315],[1.074,.451,side*.315],[1.45,.54,side*.353]],.034,timber)
    m.pipe([[.837,.452,side*.326],[.94,.012,side*.327]],.036,enamel)
    m.box(x,1.314,0,.058,1.894,.055,enamel,0,0,.815,'ut')
    m.lathe(x,1.985,0,[[.057,0],[.057,.053],[.039,.058],[.041,.331],[.019,.396],[0,.409]],brass,7)
    m.beam([x,1.738,.012],[x,2.2,.647],.024,enamel)
    m.beam([x,1.738,-.012],[x,2.2,-.647],.024,enamel)
  }
  for(const y of [.397,.736])m.front(0,y,.397,width,.017,brass)
  m.pipe([[-1.217,2.328,0],[1.217,2.328,0]],.024,timber)
  m.pipe([[-.578,h,-.591],[-.578,h,.59]],.031,iron)
  m.box(.353,.574,.419,1.066,.301,.059,brass,0,0,1,'f')
  m.front(.353,.574,.449,1.047,.279,0xffffff,P.spremute)
  for(let i=0;i<3;i++)cassetta(m,-.582+.54*i,.093,i,rand)
  // Squeezer with a long handle on the end of the counter.
  m.lathe(.793,.828,.183,[[.113,0],[.113,.024],[.071,.038],[.044,.042],[.038,.089],[.081,.14],
    [.092,.15],[.082,.153],[.041,.137],[.012,.177],[0,.177]],chrome)
  m.pipe([[.79,.829,.081],[.79,1.233,.081],[.79,1.281,.191],[.79,1.333,.434]],.017,brass)
  m.pipe([[.79,1.319,.383],[.79,1.349,.52]],.021,leather)
  m.lathe(.79,1.083,.177,[[.072,0],[.052,.044],[.019,.067],[.019,.19]],chrome)
  // Serrated canvas edge follows each individual gore.
  const span=2.496,n=13
  const ends=t=>[2.355-.233*t*t,.809*t]
  for(let i=0;i<n;i++){
    const col=i%2?0xfff3cd:0xf7ac22
    const x=span*(i/n-.5),w=span/n
    const lift=j=>.022*sin(PI*j)
    m.grid(8,2,P.linen,(k,j)=>{
      const [y,z]=ends((k-4)*.25)
      return [m.coords(x+j*w*.5,y-lift(j*.5),z),j*.5,k*.25,col]
    })
    for(const side of [-1,1]){
      const [y,z]=ends(side)
      m.grid(1,6,P.linen,(k,j)=>{
        const a=j/6,b=cos(PI*a)
        const h=k?.064+.08*Math.sqrt(1-b*b):lift(a)
        return [m.coords(x+w*a,y-h,z+side*.015*h),a,k,dim(col,.932)]
      })
    }
  }
}
export function sagrato(m){
  m.layer='trim'
  const r=rng(5543)
  for(const side of [-1,1]){
    // Retained soil and low box hedging between clay jars, with the
    // central stair left clear of planting.
    const x=side*9.633
    m.box(x,.271,11.341,4.426,.154,2.914,0x4c3d29,P.wall,2,.7,'u')
    for(let i=0;i<11;i++)for(const z of [10.551,12.301]){
      const X=x+side*(i-5)*.351,Y=.284+r()*.158
      puff(m,r,2,X,Y,z,.714+r()*.294,.572+r()*.34,0xc5c887,21)
      if(r()>.467)puff(m,r,r()<.79?7:6,X,Y+.156,z,.478+r()*.252,.532,0xf9dfdf,8)
    }
    for(const j of [-1,0,1]){
      const X=x+j*1.563
      const h=2.256+r()*2.054
      m.frustum(X,.277,11.385,.067,.067,h*.673,.49,0x624832,P.bark)
      for(let i=0;i<50;i++){
        const t=(i+r())/50,a=2.374*i
        const radius=.392*sin(PI*t**.763)**.614
        spray(m,4,X+.62*radius*cos(a),.26+h*t*.932,11.385+.62*radius*sin(a),
          .094+1.461*radius,h*(.181+r()*.119)*(1-.374*t),PI*.5-a,1.165+t*.361,.174*r()-.095,
          dim(0x7d8361,.592+.438*t+.129*r()),.454)
      }
    }
    for(const j of [-1,1]){
      const X=x+side*j*2.112,z=12.751
      m.lathe(X,.196,z,[[.222,0],[.254,.062],[.237,.083],[.39,.51],[.336,.672],[.311,.704],
        [.372,.725],[.376,.793],[.341,.793],[.307,.756],[0,.756,0x5a432c]],0xc67852,14,P.plaster)
      puff(m,r,2,X,.952,z,.491,.511,0xdac992,20)
      puff(m,r,7,X,.994,z,.641,.51,0xffefee,16)
    }
  }
  m.layer='structure'
}
export function mercato(m,line){
  for(const [u,d,angle,c,basket] of [[615.7,7.54,-PI*.5-.308],[574.2,-7.12,PI*.5+.111,0x538f83,true],
    [613.18,6.5,-PI*.5+.23,0x913634,false],[491.17,6.843,-PI*.5-.25,enamel,true]]){
    const p=line.at(u)
    if(!m.owns(p.s))continue
    m.origin(besideLane(p,d,.138,angle))
    if(c)bici(m,c,basket)
    else spremute(m)
  }
  m.layer='structure'
}
