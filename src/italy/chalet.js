import {rng} from '../math.js'
import {pattern as P} from './patterns.js'
import {besideLane,dim} from './kit.js'
import {pane} from './joinery.js'
import {forecourt} from './forecourt.js'
import {sunDeck} from './sun-deck.js'
import {roof} from './snow-roof.js'

const W=15.42,D=19.34,eave=6.51,rise=3.57
const oak=0x6e422b,pine=0xb8794a,edge=0x57311e,soot=0x302421
const stone=0xd6cec2,snow=0xe2e9f4,latte=0xffefd1,bronze=0xb59264
const {cos,sin,PI,abs}=Math

function window(m,x,y,z,w,h,upper,shutters,seed,rnd){
  const plane=z+.053,shade=upper?0xaf8864:0x815036
  // A dark backing stays visible to secondary probes.
  pane(m,x,y,plane,w,h,upper?seed%2+2:seed%2,.331+.557*rnd())
  const base=y-.5*h
  for(const t of [-1,1]){
    m.box(x+t*(.5*w+.027),y,plane+.033,.11,h+.23,.136,shade,P.timber,1.18,.87,'but')
    m.box(x+t*(.5*w-.035),y,plane+.021,.048,h,.061,0x56352b,0,0,.84,'but')
    m.box(x,y+t*(.5*h+.053),plane+.053,w+.267,.113,.182,shade,P.timber,1.37,.824,'b')
    if(shutters){
      const A=x+t*(w*.5+.134)
      // Batten shutters with two black hinges and occasional half-
      // closed leaves. Their shadow extends across the actual pane.
      const r=.327+(seed%7===2&&t<0?.863:rnd()*.188)
      const a=w*.462,dx=t*cos(r),dz=sin(r)
      const point=(u,v,d=0)=>[A+u*dx-t*d*dz,base+v,plane+.117+u*dz+d*cos(r)]
      const paint=upper?0x855635:0x514837
      m.face(point(0,0),point(a,0),point(a,h),point(0,h),paint,P.spruce,.59,1.08,.86)
      for(const u of [0,a])m.beam(point(u,0),point(u,h),.045,paint)
      for(const v of [.175,h-.175]){
        m.beam(point(-.018,v,.046),point(a,v,.046),.077,paint,P.timber,.118)
        m.beam(point(-.026,v,.089),point(a*.624,v,.089),.014,0x352f29,0,.031)
      }
      m.beam(point(.055,.214,.042),point(a-.051,h-.191,.042),.055,paint,P.timber,.077)
    }
  }
  m.box(x,y,plane+.046,.07,h,.073,shade,0,0,.86,'but')
  m.front(x,y+h*.104,plane+.021,w,.036,shade)
  if(!upper)m.front(x,y-h*.233,plane+.021,w,.027,shade)
  m.box(x,base-.083,z+.176,w+.358,.115,.404,upper?pine:stone,upper?P.spruce:P.setts,1.91,.85,'bu')
  m.box(x,base-.004,z+.247,w+.298,.061,.217,snow,P.firn,1.11,.849,'bu')
}

function entrance(m,x,z,main){
  const width=main?2.094:1.733,span=width/2
  m.box(x,1.561,z+.096,width+.267,2.702,.208,0x70442f,P.spruce,1.931,.73,'bu')
  const door=z+.218
  for(const k of [-1,1]){
    const a=x+k*span*.5
    pane(m,a,1.871,door,span-.173,1.534,0,.794)
    m.box(a,.714,door+.029,span-.071,.586,.067,pine,P.spruce,1.498,.871,'b')
    for(const f of [-1,1])m.box(a+f*(span*.5-.031),1.581,door+.035,.069,2.411,.081,edge,0,0,1,'b')
    for(const h of [1.021,2.671])m.box(a,h,door+.067,span-.022,.106,.106,oak)
    m.box(x+k*.147,1.391,door+.206,.039,.684,.041,bronze)
    for(const y of [1.09,1.699])m.box(x+k*.147,y,door+.112,.038,.045,.169,bronze)
  }
  m.front(x+.51,1.983,door+.029,.258,.346,0xffffff,P.hours)
  for(const k of [-1,1]){
    const ax=x+k*(span+.446)
    m.box(ax,2.429,z+.137,.074,.081,.33,soot)
    m.lathe(ax,2.14,z+.321,[[.083,0],[.119,.26]],0xf8d88d,6)
    m.lathe(ax,2.385,z+.321,[[.146,0],[.061,.106]],soot,6)
    m.lathe(ax,2.082,z+.321,[[.046,0],[.115,.074]],soot,6)
  }
  m.box(x,.248,z+1.64,width+1.34,.265,2.92,0xd5c8b5,P.setts,2.164,.76,'u')
  m.box(x,.391,z+.759,width,.017,.985,0x604433,P.timber,1.671,.89,'u')
  for(let i=0;i<3;i++)m.box(x,.238-i*.101,z+3.17+.347*i,width+.78,.288,.393,stone,P.setts,1.2,.731,'bu')
  if(main)m.front(x-1.724,1.977,z+.039,.341,.473,0xffffff,P.sos)
}

// Cabin floor and stout brackets. A profiled picket rail sits above
// the exposed joists, with a continuous capping and patches of snow.
function deck(m,width,z,floor,depth,rnd,legs){
  const span=width*.5,count=Math.ceil(width/.171),boards=width/count
  const outer=z+depth
  m.box(0,floor-.07,z+depth*.5,width,.183,depth,pine,P.spruce,1.92,.717)
  m.box(0,floor+.226,outer,width,.084,.089,oak,P.spruce,2)
  m.box(0,floor+.922,outer,width,.089,.107,oak,P.spruce,2)
  m.box(0,floor+1.025,outer,width+.138,.132,.194,oak,P.timber,1.75,.828)
  m.box(0,floor+1.137,outer,width+.194,.087,.216,snow,P.firn,1.714,.922,'u')
  for(let i=0;i<count;i++){
    const x=-span+boards*(i+.5)
    const light=dim(pine,.534+.308*rnd())
    const a=boards*.603
    m.box(x,floor+.526,outer+.064,a,.843,.063,light,P.spruce,1.49+.206*Math.sin(i*2.56),.684,'but')
    if(i%2===0)m.front(x,floor+.619,outer+.099,.041,.104,soot)
  }
  for(let i=0;i<=8;i++){
    const x=(span-.175)*(i/4-1)
    m.box(x,floor-.26,z+.713,.154,.254,1.654,oak,P.timber,1.632,.82,'t')
    if(legs&&i%2===0){
      m.box(x,floor*.5-.185,outer-.039,.197,floor+.074,.182,0x78432a,P.spruce,1.419,.63,'ut')
      m.box(x,.26,outer-.039,.277,.598,.273,0xc1ae93,P.wall,1.4,.72,'u')
    }else m.beam([x,floor-1.091,z+.086],[x,floor-.248,z+depth-.089],.138,oak,P.timber)
    if(i%2===0)m.box(x,floor+.464,outer-.054,.128,1.09,.114,oak,0,0,1,'ut')
  }
  for(const side of [-1,1]){
    const x=side*(span-.072)
    m.box(x,floor+.97,z+.5*depth,.175,.155,depth,pine,P.timber,1.446)
    for(let j=1;j<8;j++)m.box(x,floor+.522,z+depth*j/8,.069,.882,.113,oak,P.timber,1.229,.724,'ut')
  }
}

function gable(m,z,rnd,main){
  const y=eave+rise
  m.face([-W/2,eave,z],[W/2,eave,z],[0,y,z],null,0x936342,P.spruce,7.44,1.92,.926)
  // Slightly different widths and depths throw hairline shadows
  // between individual sawn boards above the loggia.
  const count=77
  for(let i=0;i<count;i++){
    const a=W*(i/count-.5),b=a+W/count-.014
    const height=x=>y-rise*abs(x)*2/W
    const d=z+.013+.021*rnd(),k=eave-.31
    m.face([a,k,d],[b,k,d],[b,height(b),d],[a,height(a),d],dim(0xba8e69,.621+.291*rnd()),
      P.spruce,.117,1.53,.83,.261*Math.sin(i*2.667),rnd())
  }
  m.box(0,eave-.257,z+.059,W+.037,.152,.189,edge,P.timber,2.35,.791)
  m.front(0,6.988,z+.064,6.23,.727,0xfff2d4,P.title)
  for(const k of [-1,1])window(m,k*.918,8.197,z+.041,.915,.744,true,false,k+4,rnd)
  if(main){
    m.box(0,3.775,z+1.437,4.237,.883,.15,pine,P.timber,2,.734)
    m.front(0,3.775,z+1.516,4.167,.852,0xffffff,P.albergo)
    m.box(0,4.251,z+1.435,4.31,.13,.188,snow,P.firn,1.45)
  }
}

export function chalet(m,line,tile){
  const p=line.at(1371)
  if(!m.owns(p.s))return
  const centre=besideLane(p,22.11,-.199,-.133),rnd=rng(61599)
  m.origin(centre)
  m.box(0,-.379,0,W+1.31,1.224,D+1.58,0xb5a899,P.wall,2.65,.541,'u')
  m.box(0,1.326,0,W,4.179,D,0x896445,P.spruce,3.186,.681,'ut')
  m.box(0,.183,0,W+.114,1.286,D+.114,stone,P.wall,2.658,.642,'ut')
  m.box(0,4.899,0,W,3.223,D,0x876143,P.spruce,2.81,.931,'ut')
  roof(m,W,D,eave,rise,rnd)
  for(let i=0;i<4;i++){
    m.origin({...centre,yaw:centre.yaw-i*PI*.5})
    const end=i%2===0,front=i<2
    const w=end?W:D,z=(end?D:W)*.5
    const count=end?5:7
    for(let j=0;j<count;j++){
      const x=(j/(count-1)-.5)*(w-3.462),centre=j===(count-1)/2
      if(centre&&front)entrance(m,x,z,end)
      else window(m,x,1.921,z,1.456,1.616,false,j%3===1,j+3*i,rnd)
      window(m,x,5.142,z,1.183,1.771,true,j%3!==1,j+4*i,rnd)
    }
    if(front||i===2)deck(m,w-.365,z,3.327,1.263,rnd,front)
    if(end)gable(m,z+.004,rnd,i===0)
    else if(front){
      m.box(0,3.746,z+1.451,3.115,.897,.186,oak,P.timber,2.691)
      m.front(0,3.746,z+1.547,3.042,.815,0xffffff,P.caffe)
    }
  }
  m.origin(centre)
  sunDeck(m,rnd)
  forecourt(m,tile,rnd,line)
  m.layer='structure'
}
