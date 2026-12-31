import {parkedSize} from './street-sites.js'
// Low-volume parked cars in the alpine lay-by. Local +Z points at the
// tail. The chassis, tyres and greenhouse share one wheelbase datum.
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'
import {mix,smooth} from '../math.js'

const {abs,sin,cos,PI}=Math
const chrome=0xbebdb5,rubber=0x1c2024,black=0x141416

function wheel(m,side,x,z,r,segments){
  // The tread is round in the side view and lightly crowned across it.
  // A turned lip, dished steel centre and small polished hubcap.
  m.rings(4,segments,0,1,(t,a)=>{
    const radius=r*(t===0||t===1?.655:t===.5?1:.956)
    return [x+side*(t-.5)*.205,r+sin(a)*radius,z+cos(a)*radius,rubber]
  })
  m.rings(7,segments,P.zinc,1,(t,a)=>{
    const [frac,offset,tint]=[[.665,.103,0x2c2826],[.625,.112,0x989184],[.574,.099,0x514e4b],
      [.497,.094,0x34322e],[.373,.105,0x212022],[.342,.124,0x989283],
      [.232,.141,0x49453d],[0,.152,0x706f6b]][Math.round(t*7)]
    return [x+side*offset,r+sin(a)*frac*r,z+cos(a)*frac*r,tint]
  })
  // Ventilation holes in the dished steel surround leave a bright
  // rim and a small break before the domed, plated hub.
  for(let i=0;i<5;i++){
    const a=i*PI*.4+.24
    m.rings(1,5,0,1,(t,b)=>{
      const pitch=.44*r+(1-t)*.016*cos(b),across=(1-t)*.026*sin(b)
      return [x+side*.107,r+sin(a)*pitch+cos(a)*across,
        z+cos(a)*pitch-sin(a)*across,0x171511]
    })
  }
}

export function parkedCar(m,lot,at,paint,style,skis,segments=24){
  const estate=style===1,utility=style===2,fastback=style===3,notch=style===4
  const size=parkedSize(style),hl=size.length*.5,hw=size.width*.5
  const belt=utility?.927:.837,roof=utility?1.57:fastback?1.296:estate||notch?1.4:1.347
  const radius=utility?.342:.306,axle=hl*.63,track=hw-.108
  lot.park(at,track,axle)
  m.box(0,.226,0,hw*1.62,.118,hl*1.74,black,0,0,.55,'t')
  for(const side of [-1,1])for(const end of [-1,1])wheel(m,side,side*track,end*axle,radius,segments)

  // A stamped sill wraps right over each tyre. Sample longitudinally
  // around the openings instead of slicing the whole car at even steps.
  const sill=.214,r=radius+.063
  const sections=[[-hl,sill+.075],[-hl+.112,sill+.047]]
  for(const hub of [-axle,axle]){
    sections.push([hub-r-.05,sill])
    for(let i=0;i<=8;i++){
      const a=PI*i/8
      sections.push([hub-r*cos(a),radius+r*sin(a)])
    }
    sections.push([hub+r+.05,sill])
  }
  sections.push([hl-.112,sill+.037],[hl,sill+.071])
  const width=z=>hw*(1-.118*(z/hl)**8)
  const shoulder=z=>belt-.093*smooth(-hl*.54,-hl,z)-.045*smooth(hl*.65,hl,z)
  m.grid(sections.length-1,14,P.hull,(i,j)=>{
    const [z,hem]=sections[i],x=width(z),top=shoulder(z)
    const k=Math.min(j,14-j)
    const [w,y,tone]=[[.804,hem+.007,.26],[.951,hem,.50],[.998,hem+.034,.71],
      [1,mix(hem,top,.52),.90],[.981,top-.062,.98],[.925,top-.016,1.015],
      [.823,top,1],[0,top+.025,1.018]][k]
    return [m.coords((j<7?1:-1)*x*w,y,z),i/5,k*.18,dim(paint,tone)]
  })
  for(const hub of [-axle,axle])for(const side of [-1,1]){
    // Fold the arch lip back into a dark liner over the tyre.
    m.grid(8,2,0,(i,j)=>{
      const a=i*PI/8,span=j===2?radius*.59:r
      const z=hub-span*cos(a),x=j===0?width(z)*.951:track-.13
      return [m.coords(side*x,radius+span*sin(a),z),i*.125,j*.5,j===0?0x3b342c:0x121212]
    })
  }
  // Rolled valances, recessed grille, tail lights and round headlamps.
  for(const end of [-1,1]){
    const z=end*hl,y=shoulder(z)
    m.face([-hw*.845,.267,z],[hw*.845,.267,z],[hw*.806,y-.008,z],
      [-hw*.806,y-.008,z],dim(paint,.885),P.hull)
    m.pipe([[-hw*.93,.37,z-end*.179],[-hw*.85,.37,z+end*.023],
      [0,.37,z+end*.064],[hw*.85,.37,z+end*.023],[hw*.93,.37,z-end*.179]],.049,chrome,6,P.zinc)
  }
  const lamp=belt-.237
  m.front(0,lamp,-hl-.009,hw*1.062,.207,black)
  for(const d of [-.077,-.025,.025,.077])m.front(0,lamp+d,-hl-.016,hw,.012,chrome,P.zinc)
  m.front(0,lamp,hl+.012,.46,.132,black)
  for(const side of [-1,1]){
    const x=side*(hw-.256)
    m.rings(2,10,P.zinc,1,(t,a)=>{
      const r=t===1?0:.123-.031*t
      return [x+r*cos(a),lamp+r*sin(a),-hl-.017-.042*t,t===.5?0x7d8078:0xe1e0cc]
    })
    m.front(x,lamp-.13,-hl-.022,.146,.038,0xc26a25)
    m.front(x,lamp,hl+.017,.202,.123,0x8e1913)
    m.front(x,lamp+.043,hl+.024,.198,.04,0xe56313)
    m.pipe([[side*hw*.942,belt-.104,-hl*.858],[side*hw*.997,belt-.088,-hl*.55],
      [side*hw,belt-.083,0],[side*hw*.995,belt-.091,hl*.63],
      [side*hw*.944,belt-.106,hl*.858]],.012,chrome,4,P.zinc)
  }

  // Separate front and rear rake for each roofline. The narrow bright
  // surround catches the sun while the rubber seals read as dark edges.
  const front=utility?-.817:-.748,back=estate||utility?hl*.87:1.352
  const lead=front+(utility?.205:notch?.335:.467)
  const trail=back-(fastback?.673:notch?.368:style===0?.466:.178)
  const beltW=hw*.882,topW=hw*(utility?.81:.722)
  const pane=(u,t,side,lift=0)=>{
    const z=mix(mix(front,lead,t),mix(back,trail,t),u)
    const x=mix(beltW,topW,t)+lift+.014*sin(t*PI)
    return [side*x,mix(belt-.006,roof,t),z]
  }
  const skin=m.layer
  // Reflect the surroundings on the outside of the glass. The inner
  // metal remains visible in captures that produce those reflections.
  for(const end of [0,1]){
    const dir=end?1:-1
    m.face(...[[-1,0],[1,0],[1,1],[-1,1]].map(([s,t])=>{
      const p=pane(end,t,s)
      p[2]-=dir*.016
      return p
    }),0x181b1d)
    m.layer='glazing'
    m.grid(4,4,end,(i,j)=>{
      const s=dir*(j*.5-1),t=i*.25
      const point=pane(end,t,s)
      point[2]+=dir*.058*(1-s*s)
      return [m.coords(...point),s*.5-4.5,t,0xffffff]
    })
    m.layer=skin
  }
  for(const side of [-1,1]){
    m.face(...[[0,0],[1,0],[1,1],[0,1]].map(([u,t])=>pane(u,t,side,-.016)),0x191a1c)
    m.layer='glazing'
    m.grid(4,4,side<0?2:3,(i,j)=>{
      const u=i*.25,t=side>0?j*.25:1-j*.25
      return [m.coords(...pane(u,t,side,.012*sin(u*PI))),u-5,t,0xffffff]
    })
    m.layer=skin
    const centre=utility?.486:estate?.437:fastback?.594:.494
    for(const u of [0,centre,1]){
      const rad=u===1?.049:u?.022:.028
      m.pipe([pane(u,0,side),pane(u,.51,side),pane(u,1,side)],rad,paint,5,P.hull)
    }
    for(const t of [.066,.956]){
      m.pipe([pane(.01,t,side,.006),pane(.99,t,side,.006)],.011,chrome,4,P.zinc)
    }
    const split=mix(front,back,centre)
    // Follow the pressed side at each break in the underlying section.
    // A straight chord disappears inside the convex door pressing.
    for(const z of fastback?[front,split]:[front,split,.78]){
      const hi=shoulder(z),x=width(z)
      const outline=[[.998,sill+.034],[1,mix(sill,hi,.52)],[.981,hi-.062],[.925,hi-.016]]
      m.grid(3,1,0,(i,j)=>{
        const [w,h]=outline[i]
        return [m.coords(side*(x*w+.0027),h,z+.009*j),i/3,j,dim(paint,.32)]
      })
    }
    const line=side*(hw-.007)
    for(const z of fastback?[split-.119]:[split-.139,.655]){
      m.pipe([[line,belt-.129,z-.061],[line,belt-.129,z+.061]],.015,chrome,5,P.zinc)
    }
    m.box(side*hw,belt+.074,front+.127,.139,.079,.087,chrome,P.zinc)
  }
  const roofZ=u=>mix(lead-.028,trail+.038,u)
  m.grid(4,4,P.hull,(i,j)=>{
    const u=i*.25,s=1-j*.5,crown=(1-s*s)*sin((.12+.76*u)*PI)
    return [m.coords(s*(topW+.021),roof+.073*crown,roofZ(u)),u,s,paint]
  })
  // A shallow dusting, broken at the sides and at the ends.
  m.grid(4,4,P.firn,(i,j)=>{
    const u=i*.25,s=1-j*.5,crown=(1-s*s)*sin((.12+.76*u)*PI)
    return [m.coords(s*topW,roof-.023+.13*crown,roofZ(u)),u,s,0xe8e9e6]
  })
  if(utility){
    m.rings(3,10,0,1,(t,a)=>{
      const r=t===1?0:t===0?.253:.309
      return [r*cos(a),.706+r*sin(a),hl+.06+t*.186,rubber]
    })
  }
  if(skis){
    const z=roofZ(.5)
    for(const end of [-1,1])m.pipe([[-topW*.95,roof+.092,z+.369*end],
      [topW*.95,roof+.092,z+.369*end]],.022,rubber,4)
    for(const [d,col] of [[-.128,0x762625],[.026,0x253343]]){
      m.box(d,roof+.128,z,.119,.038,1.811,col,0,0,.72,'u')
    }
  }
}
