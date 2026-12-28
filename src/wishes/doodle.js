import {Sculpt} from './sculpt.js'
import {tint} from '../encounters/shape.js'
import {TAU,band,rng} from '../route.js'
import {lock} from './curls.js'

const {PI,cos,sin,exp,abs,sqrt,max,round}=Math
const apricot=0xde914a,caramel=0xb3622a,oat=0xffdc9e,cream=0xffedc6
const cocoa=0x371d14,black=0x1e1410

// A crimped undercoat, then overlapping curls following the fall of
// the fleece. The muzzle, eye sockets and ear roots have shorter hair.
function fleece(shape,centre,size,dark,light,rows,around,seed,face=false){
  const [x,y,z]=centre,[rx,ry,rz]=size,random=rng(seed)
  function point(a,b,h){
    const d=1+.034*sin(7*b+2*a)+.027*sin(11*a+2*sin(4*b))
    return [x+(rx*d+h)*cos(a)*sin(b),y+(ry*d+h)*sin(a),z-(rz*d+h)*cos(a)*cos(b)]
  }
  shape.patch(32,18,true,(u,v)=>{
    const a=(v-.5)*PI,b=u*TAU
    const hue=tint(dark,light,.28+.16*sin(a)+.07*cos(12*b))
    return [...point(a,b,0),hue,.88,[u*8,v]]
  },true)
  // Scatter the centres on a spiral instead of latitude bands. Curl
  // each clump along the tangent, keeping the roots in the undercoat.
  const count=round(rows*around*.85)
  for(let i=0;i<count;i++){
    const a=Math.asin((i+.5)*2/count-1),b=i*2.399963
    const hue=tint(dark,light,.25+.62*random())
    const phase=TAU*random(),twist=(random()-.5)*1.12
    const height=rx*(rx<.04?.088:.143)*(.84+.48*random())
    const arc=(.93+.48*random())*PI/rows
    const short=face&&cos(b)>.52?1-.98*band(-.48,-.33,.37,.81,a):1
    if(short<.1)continue
    const curl=t=>{
      const l=a+arc*(.61-t+.07*sin(t*TAU+phase))*short
      const theta=b+(.13*sin(t*TAU+phase)+t*twist)*arc/max(.26,cos(a))
      const h=height*short*(.94*sin(PI*t)-.37+.43*t)
      return [...point(l,theta,h),height*short*(.015+.79*sin(PI*t)**.63)]
    }
    lock(shape,hue,face?10:8,curl,6)
    if(face||i%5===0)lock(shape,tint(hue,light,.34),7,t=>{
      const [x,y,z,w]=curl(t)
      const d=w*.92
      return [x+d*sin(b)*cos(a),y+d*sin(a),z-d*cos(b)*cos(a),w*.15]
    },4)
  }
}

function ear(s){
  const w=new Sculpt()
  const random=rng(s*671)
  function point(t,a){
    const r=sqrt(max(.00001,1-(2*t-1)**2))
    const width=.031+.022*t
    const x=s*(.031*sin(2.41*t)+.025*cos(a)*r+.009*t)
    const y=.012-.144*t
    const z=.021*t+.0035*sin(11*t)+width*r*sin(a)
    return [x,y,z]
  }
  w.patch(20,19,true,(u,v)=>[...point(v,u*TAU),tint(caramel,0x894522,v*.81),1,[u*5,v]],s<0)
  for(let i=0;i<21;i++){
    const a=TAU*i/21,phase=random()*TAU
    const h=tint(0x8e471d,0xe39a4d,random()*.91)
    const length=.88+.12*random()
    lock(w,h,20,t=>{
      const [x,y,z]=point(t*length,a+.23*sin(10*t+phase))
      const r=.0048*sin(15*t+phase)
      return [x+s*(.005+r)*cos(a),y-.005*t,z+.007*sin(a)+.003*cos(13*t+phase),
        .00016+.011*sin(t*PI)**.62]
    },6)
  }
  for(let i=0;i<15;i++){
    const a=TAU*i/15,phase=random()*TAU
    lock(w,0xf0b36c,17,t=>{
      const [x,y,z]=point(t,a+.41*sin(10*t+phase))
      const r=.016*sin(PI*t)+.005*sin(11*t+phase)
      return [x+s*r*cos(a),y-.007*t,z+r*sin(a),.0001+.0014*sin(PI*t)]
    },4)
  }
  return w.pack()
}

function puppyHead(){
  const wool=new Sculpt(),eye=new Sculpt(),muzzle=new Sculpt()
  fleece(wool,[0,.001,.006],[.077,.071,.074],caramel,oat,10,21,302,true)
  const random=rng(29)
  for(const s of [-1,1]){
    const rot=[.03,-s*.29,0]
    eye.oval([s*.032,.009,-.057],[.018,.019,.013],cocoa,rot)
    eye.oval([s*.033,.01,-.061],[.0145,.015,.0124],0x5f3319,rot,20,14)
    eye.oval([s*.032,.011,-.065],[.0123,.0127,.0108],0x120d0c,rot,18,12)
    eye.oval([s*.032-.003,.016,-.074],[.0027,.0028,.0023],0xfffdf3,null,10,7)
    eye.oval([s*.032+.004,.01,-.075],[.0012,.0012,.0011],0xe4f1fa,null,8,5)
    // Brows sweep away from the bridge, revealing the warm iris.
    for(let j=0;j<10;j++){
      const y=.027+.014*random(),z=-.056-.007*random()
      lock(wool,tint(apricot,oat,random()),12,t=>[
        s*(.003+t*.058),y+.008*sin(PI*t)-.018*t*t,z-.006*sin(t*PI)+.017*t**3,.0003+.008*sin(PI*t)
      ],6)
    }
    fleece(wool,[s*.019,-.021,-.077],[.03,.026,.034],0xc58a4e,cream,5,11,291+s)
    for(let j=0;j<11;j++){
      const z=-.081-.024*random(),y=-.016-.013*random(),width=random()*.009
      lock(wool,tint(oat,cream,random()),8,t=>[s*(.012+(.039+width)*t),y+.004*sin(6*t)-.02*t*t,
        z+.025*t*t,.0003+.005*sin(PI*t)],5)
    }
  }
  // Cowlicks on the bridge and the top of the head.
  for(let i=0;i<18;i++){
    const x=.068*(random()-.5),a=.5+random()*1.67
    lock(wool,tint(apricot,oat,random()),15,t=>[x+.013*sin(7*t+a),
      .045+.028*t+.017*sin(4*t+a),-.023+.041*cos(3*t+a),.0004+.011*sin(PI*t)],6)
  }
  fleece(wool,[0,-.01,-.076],[.025,.024,.031],apricot,oat,5,10,405)
  muzzle.oval([0,-.019,-.071],[.032,.032,.038],0xf0bc7f)
  muzzle.oval([0,-.041,-.079],[.042,.017,.029],0x401c17)
  eye.loft('y',[
    [-.028,-.112,0,.003,.003],[-.024,-.111,0,.01,.011],[-.015,-.11,0,.014,.022],
    [-.008,-.108,0,.015,.023],[-.003,-.105,0,.011,.018],[0,-.104,0,.003,.003]
  ],0x30201b,24,3)
  for(const s of [-1,1])eye.oval([s*.013,-.014,-.121],[.0056,.0038,.0026],0x0b0807,[0,-s*.46,.39*s])
  eye.tube([[0,-.022,-.114,.0008],[0,-.031,-.112,.0014],[0,-.04,-.106,.0007]],black,6)
  const chin=new Sculpt()
  chin.oval([0,-.021,-.03],[.034,.018,.036],0xedb46e)
  chin.oval([0,-.014,-.032],[.034,.013,.037],0x381718)
  chin.loft('z',[
    [-.081,0,-.015,.0004,.0006],[-.08,0,-.014,.006,.003],[-.077,0,-.012,.012,.0045],[-.069,0,-.009,.017,.005],
    [-.056,0,-.006,.018,.006],[-.04,0,-.005,.016,.006],[-.02,0,-.006,.017,.006]
  ],0xfc777f,16,3,(p,u,t)=>{
    p[1]-=.0018*exp(-(p[0]*p[0])/.000004)
    p[4]=1-.45*t
  })
  return {chin:chin.pack(),wool:wool.pack(),gaze:eye.pack(),muzzle:muzzle.pack(),
    leftEar:ear(-1),rightEar:ear(1)}
}

function foreleg(s){
  const leg=new Sculpt()
  fleece(leg,[0,.054,0],[.023,.073,.025],apricot,oat,5,8,58*s)
  return leg.pack()
}
function paw(){
  const foot=new Sculpt()
  foot.oval([0,0,0],[.026,.021,.035],oat)
  for(let j=-1;j<=1;j++){
    foot.oval([j*.014,-.006,-.021+.005*abs(j)],[.011,.014,.018],cream)
    foot.oval([j*.014,-.011,-.036+.005*abs(j)],[.0036,.003,.004],caramel)
  }
  return foot.pack()
}

function collar(){
  const strap=new Sculpt()
  strap.loft('y',[[.043,0,0,.055,.055],[.045,0,0,.062,.062],
    [.061,0,0,.062,.062],[.063,0,0,.055,.055]],0x13898c,40,2)
  for(const y of [.046,.06])strap.tube(Array.from({length:33},(_,i)=>
    [.062*cos(i*TAU/32),y,.062*sin(i*TAU/32),.00094]),0x8cdfcb,5)
  // A brass tag with a tiny embossed paw.
  strap.oval([0,.042,-.063],[.005,.008,.003],0xd49434)
  strap.oval([0,.025,-.066],[.015,.015,.0033],0xffbb45,null,16,11)
  strap.oval([0,.022,-.069],[.006,.0048,.001],0x934b19)
  for(let j=-1;j<=1;j++)strap.oval([j*.006,.031-.002*abs(j),-.069],[.002,.0027,.001],0x934b19)
  return strap.pack()
}

export function labradoodle(){
  const hind=new Sculpt(),body=new Sculpt(),ruff=new Sculpt()
  fleece(hind,[0,0,0],[.075,.072,.069],caramel,oat,7,12,76)
  for(const s of [-1,1]){
    hind.oval([s*.047,-.022,-.014],[.038,.047,.052],apricot)
    hind.oval([s*.049,-.048,-.046],[.027,.022,.042],oat)
  }
  fleece(body,[0,.087,0],[.062,.12,.066],caramel,oat,11,14,46)
  fleece(ruff,[0,.076,0],[.053,.108,.053],apricot,cream,6,13,65)
  return {haunch:hind.pack(),torso:body.pack(),ruff:ruff.pack(),tag:collar(),...puppyHead(),
    leftFront:foreleg(-1),rightFront:foreleg(1),paw:paw()}
}
