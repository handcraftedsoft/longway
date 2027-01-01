// Snow rolls over the bargeboards, falls short at a warm flue and
// undercuts at the eaves. Each skirt shares the lip's exact control
// points. The bottom of the skirt turns back under the roof.
import {noise,mix} from '../math.js'
import {pattern as P} from './patterns.js'
import {dim} from './kit.js'

const beam=0x79462e,soffit=0xaa7251,rain=0x786657,deep=0x372d26
const pale=0xe8f0f9,blue=0xb9c9db
const {abs,exp}=Math

export function roof(m,width,depth,eave,rise,rnd){
  const W=width/2,D=depth/2,L=W+1.32,U=D+1.36
  const Y=eave+rise,B=eave-rise*1.32/W
  // One live flue per pitch. Use the same centre to shape the
  // thaw line in the cap and to build the masonry below the pots.
  const flues=[[W*.493,-D*.34,Y+.83],[-2.10,8,Y+1.02]]
  for(const side of [-1,1]){
    const S=side*L
    m.face([0,Y,-U],[S,B,-U],[S,B,U],[0,Y,U],soffit,P.spruce,4.1,5.14)
    m.beam([S,B-.05,U],[S,B-.05,-U],.23,beam,P.timber,.224)
    const drain=side*(L+.091)
    const points=Array.from({length:11},(_,j)=>[drain,B-.114+.003*j,-U+2*U*j/10])
    m.pipe(points,.082,rain,9,P.zinc)
    for(const f of [.42,.824]){
      m.box(side*W*f,Y-rise*f-.373,0,.192,.408,U*2+.254,beam,P.timber,1.72,.74)
    }
    // Half-round gutter, bent offsets into the two vertical downpipes.
    for(const k of [-1,1]){
      const z=k*(D-.231),edge=side*(W+.154)
      m.pipe([[drain,B-.06,z],[drain,B-.34,z],[drain-.12*side,B-.442,z],
        [edge+side*.15,B-.83,z],[edge,B-.984,z],[edge,.42,z],[edge+.103*side,.194,z],
        [edge+side*.48,.133,z]],.057,rain,7,P.zinc)
      for(let j=0;j<4;j++)m.box(edge,1.18+1.22*j,z,.158,.041,.132,deep,0,0,1,'bt')
    }
    for(let j=0;j<25;j++){
      const z=(j/24-.5)*U*1.94
      m.beam([S,B-.137,z],[side*W,B+.355,z],.118,soffit,P.timber,.186)
      if(j%2===0)m.box(drain,B-.087,z,.188,.137,.038,0x67574b)
    }
    for(const sign of [-1,1]){
      m.beam([0,Y-.113,sign*U],[S,B-.113,sign*U],.207,beam,P.timber,.26)
      m.beam([0,Y+.046,sign*(U+.12)],[S,B+.046,sign*(U+.12)],.064,rain,P.zinc,.114)
      m.beam([S,B-.237,sign*(U+.089)],[0,Y-.237,sign*(U+.089)],.035,0xcb9062)
    }
    m.layer='trim'
    const rows=38,cols=20
    // The ridge has a common profile on both sides.
    function cap(i,j){
      const u=i/rows,v=j/cols,t=2*u-1,run=v*S
      const margin=abs(t)**6
      const wav=noise(run*.47+43,18*t)
      const roll=noise(run*1.51,48*t)
      const z=t*(U+.171+.182*wav+.064*roll)
      const x=run+side*(.191+.187*wav+.074*roll)*v**11
      // Both pitches share the ridge vertices, including the small
      // depression caused by the nearer flue.
      const squared=([x0,z0])=>(run-x0)**2+(z-z0)**2
      const flue=exp(-.91*Math.min(squared(flues[0]),squared(flues[1])))
      const snow=.256+.226*wav+.115*roll+.081*t+.133*(1.-v)**6-.138*flue
      const height=mix(Y,B,v)+snow-.066*margin
      return [x,height,z]
    }
    m.grid(rows,cols,P.firn,(i,j)=>{
      const p=cap(i,j)
      const q=.93+.074*noise(i*.33,side*j*.427)
      return [m.coords(...p),p[0]*.22,p[2]*.22,dim(pale,q)]
    })
    function edge(length,fetch){
      m.grid(length,5,P.firn,(i,j)=>{
        const [x,h,z]=fetch(i)
        const weight=[0,1,.91,.54,-.15,-1][j]
        const transverse=[0,.013,.183,.392,.62,.925][j]
        const v=abs(x)/L,y=mix(Y,B,v)
        const drop=[h,h-.036,mix(y,h,.66),y+.039,y-.018-.076*noise(x,z),y-.037][j]
        const dx=v**9*side*.49*transverse,dz=(z/U)**9*.46*transverse
        const tone=[pale,0xeaf2fa,0xdce7f3,0xc2d5e8,0xabbfd7,0x8896a8][j]
        const wobble=weight*(.034+.056*noise(x*3,z*3))
        return [m.coords(x-dx+side*v**8*wobble,drop,z-dz+(z/U)**7*wobble),
          i*.125,j*.041,tone]
      })
    }
    edge(rows,i=>cap(i,cols))
    for(const k of [0,rows])edge(cols,j=>cap(k,j))
    m.layer='detail'
    // Discrete groups of tapered meltwater icicles below the fascia.
    for(const k of [-1,1]){
      for(let r=0;r<11;r++){
        const a=rnd()*.914
        for(let j=0;j<2+5*rnd();j++){
          const f=a+j*.0113
          const x=S*f,y=mix(Y,B,f)-.051,z=k*(U+.137)
          const len=(.092+.44*rnd()**1.84)*(.486+.68*f)
          const radius=.011+len*.048
          m.frustum(x,y,z,radius,radius*.86,-len,.079,
            [0xe7f5ff,0xacbbc4,0xc8d9e4,0xccd5d8],4,rnd()*6.28,.952)
        }
      }
    }
    m.layer='structure'
  }
  m.box(0,Y-.235,0,.295,.526,2*U+.437,beam,P.timber,2)
  // Mortared flues with a lead flashing and individual terracotta pots.
  for(const [x,z,h] of flues){
    m.box(x,h-1.68,z,.842,3.31,.745,0xc3b099,P.wall,1.719,.68,'u')
    m.box(x,h-.118,z,1.014,.163,.859,0x574841,P.zinc,1)
    m.box(x,h+.014,z,1.064,.163,.887,pale,P.firn,1.54)
    for(const k of [-1,1]){
      const a=x+k*.235
      m.lathe(a,h+.08,z,[[.179,0],[.13,.29],[.166,.314],[.166,.368],[.092,.386]],
        0x864d3a,9,P.timber)
      m.lathe(a,h+.41,z,[[.094,0],[.001,0]],0x271f1c,9)
    }
  }
}
