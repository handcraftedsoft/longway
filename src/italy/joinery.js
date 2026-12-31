// Components in metres. Glass, shadow openings and glazing bars are
// separate so a mirror can still see the dark room behind each sash.
import {pattern as P} from './patterns.js'
import {dim} from './kit.js'
const olive=0x2c4837,ivory=0xe3cba9,bronze=0x55483b
export function pane(m,x,y,z,w,h,room,light){
  m.front(x,y,z-.011,w+.031,h+.042,0x1a1915)
  const prior=m.layer
  m.layer='glazing'
  // Encode aperture size and transmittance into the normal paint bytes.
  const width=Math.min(255,Math.round(255*w/4)),height=Math.min(255,Math.round(255*h/3))
  const tone=width<<16|height<<8|Math.floor(Math.min(1,light)*255)
  m.front(x,y,z,w,h,tone,room)
  m.layer=prior
}
function casing(m,x,y,z,w,h,surround,depth,thick){
  for(const side of [-1,1]){
    const a=x+side*w/2
    const f=a+thick*side
    const b=y-h*.5,c=y+h*.5
    m.front((a+f)/2,y,z+depth,thick+.003,h,surround,P.plaster,thick*.63,h*.63,.831)
    const edge=(at,color)=>m.face([at,b,z],[at,b,z+depth],[at,c,z+depth],[at,c,z],color,P.plaster,.07,h*.63,.791)
    edge(a,dim(surround,.767))
    edge(f,dim(surround,.924))
  }
  m.box(x,y+h*.5+thick*.5,z+depth*.5,w+thick*2,thick,depth,surround,P.plaster,1.85,.865,'b')
}
export function sash(m,x,y,z,w,h,trim,code,exposure){
  const oak=code%4?0xcfb797:0x784e36
  const plane=z+.037
  casing(m,x,y,z+.012,w,h,trim,.113,.094)
  pane(m,x,y,plane,w,h,code%3===0?1:3,.195+exposure*.44)
  for(const side of [-1,1]){
    m.front(x+side*(w/2-.024),y,plane+.012,.062,h,oak)
    m.front(x,y+side*(h/2-.036),plane+.013,w,.066,oak)
  }
  const split=code%5===1
  m.box(x,y,plane+.031,.061,h,.042,oak,0,0,.92,'but')
  for(let j=1;j<(split?2:3);j++)m.front(x,y+h*(j/(split?2:3)-.5),plane+.019,w,.029,oak)
  // Interrupt the rake of light with a shallow drip moulding.
  if(code%3!==1)m.box(x,y+h*.5+.142,z+.112,w+.386,.067,.248,trim,P.wall,2,.86,'b')
}
// Loaves on the oak rails in the two bakery windows. Split the rack
// at the mullions, with the scored crust catching the low evening sun.
function bakery(m,x,sill,z,w,leaves){
  const width=w/leaves
  for(const [i,sy] of [sill+.72,sill+1.17,sill+1.61].entries()){
    m.box(x,sy,z+.141,w-.20,.055,.156,0xb3783f,P.boards,1.2,.92,'b')
    for(let k=0;k<leaves;k++){
      const cx=x+width*(k+.5)-w*.5
      const n=(i+k)%2?2:1
      for(let j=0;j<n;j++){
        const centre=cx+width*((j+.5)/n-.5)*.84
        const r=(width-.199)*.46/n,h=n===1?.176:.127
        const crust=[0xb65c1f,0xd18a43,0xbf712b][(i+k+j)%3]
        m.rings(4,8,0,1,(t,a)=>{
          const y=Math.sin(t*1.57)
          const l=.16+.84*Math.cos(t*1.57)
          return [centre+Math.cos(a)*r*l,sy+.028+y*h,z+.144+Math.sin(a)*.076*l,
            dim(crust,t<.5?.79:1.13)]
        })
        for(let g=-1;g<=1;g++){
          const u=centre+r*.342*g
          m.beam([u-.026,sy+h*.464,z+.212],[u+.025,sy+h*.928,z+.186],.014,0xe8ba76)
        }
      }
    }
  }
}
export function shopfront(m,x,y,z,w,h,door,trim,seed,cafe,r,warmDisplay=false){
  const paint=warmDisplay?0x2e2118:cafe?0x254c3b:[0x382e28,0x524537,olive,0x4e3325,0x57372e][seed%5]
  const reveal=z+.146
  const sill=y-h/2
  casing(m,x,y,z+.026,w,h,dim(trim,.91),.208,.154)
  m.box(x,sill-.025,z+.178,w+.373,.158,.456,0xb2a696,P.setts,1.68,.719,'bu')
  m.box(x,y+h*.5+.198,z+.145,w+.446,.093,.303,trim,P.wall,1.86,.84,'b')
  if(door){
    m.front(x,y,reveal,w,h,0xece0d1,P.portone)
    const width=w*.5
    for(const side of [-1,1]){
      const a=x+side*width*.5
      for(const sign of [-1,1]){
        m.box(a+sign*(width*.5-.038),y,reveal+.024,.068,h,.064,paint,P.timber,.765,.91,'but')
      }
      for(const i of [0,1,2,3]){
        m.box(a,y+h*(i/3-.5),reveal+.028,width,.082,.067,paint,P.timber,1.2,.88,'bs')
      }
      m.box(x+side*.119,y-.047,reveal+.091,.041,.232,.05,0xb99b55)
    }
    return
  }
  const shop=(seed*301)%8
  const room=warmDisplay||cafe?0:shop===3||shop===5||shop===6?2:shop===0||shop===1?0:1
  pane(m,x,y+.072,z+.067,w,h-.156,room,warmDisplay?.98:.664+r()*.324)
  const leaves=seed%3===2?2:3
  if(warmDisplay)bakery(m,x,sill,z,w,leaves)
  for(let i=0;i<=leaves;i++)m.box(x+w*(i/leaves-.5),y,z+.134,
    i===0||i===leaves?.119:.066,h,.153,paint,P.timber,1.16,.77,'utb')
  for(const Y of [sill+.313,sill+h-.421,sill+h-.025])m.box(x,Y,z+.133,w,.088,.141,paint,P.timber,1.78,.91,'bs')
  m.box(x,sill+.147,z+.123,w,.278,.194,paint,P.timber,.721,.647,'b')
  for(let i=0;i<leaves;i++){
    const a=x+w*((i+.5)/leaves-.5)
    m.front(a,sill+.161,z+.224,w/leaves-.119,.147,dim(paint,1.26),P.timber,.931,.34,.612)
    if(i)continue
    m.box(a+.182,sill+.989,reveal+.103,.035,.341,.056,bronze)
    for(const k of [-1,1])m.box(a+.182,sill+.989+k*.13,reveal+.057,.034,.032,.085,ivory)
  }
}
