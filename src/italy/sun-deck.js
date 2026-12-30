import {dim} from './kit.js'
import {pattern as P} from './patterns.js'
import {noise} from '../math.js'

const foundation=0xbfab94,oak=0x693e24,slat=0xbb8554,grey=0x726c5f,ice=0xe9f1fa,walnut=0x92532c
const {sin,cos,PI}=Math

function picnic(m,x,y,z,paint,rnd){
  // Two splayed trestles carry four broad boards and two benches.
  const lev=y+.776
  for(const s of [-1,1]){
    const at=x+s*.799
    for(const k of [-1,1])m.beam([at,y,z+k*.541],[at,lev-.056,z-k*.225],.074,oak,P.timber,.142)
    m.box(at,y+.339,z,.099,.146,1.94,0xad6c45,P.timber,1.56,.788,'t')
    m.box(at,lev-.111,z,.132,.091,.88,oak,P.timber,1.269,.69)
    for(let i=0;i<2;i++)m.box(x,y+.456,z+s*(.674+i*.181),2.182,.073,.171,slat,P.timber,1.771,.741,'u')
    for(let i=0;i<2;i++)m.box(x,lev,z+s*(.114+i*.227),2.241,.076,.216,slat,P.timber,1.496,.792,'u')
    if(s===1){
      m.box(x+s*.12,y+.51,z+s*.772,1.325,.047,.332,paint,0,0,.787,'u')
      m.box(x+.599,y+.432,z+s*.94,.358,.205,.04,paint)
      m.box(x+.599,y+.381,z+s*.963,.358,.024,.014,0xe4b094)
    }
  }
  // The runners, enamel cups and a thermos are only needed in
  // close views. Their handles share the same mesh as the railings.
  m.layer='detail'
  m.box(x+.496,lev+.046,z,.339,.011,.872,paint)
  const h=lev+.045
  m.lathe(x+.52,h,z-.081,[[.05,0],[.051,.208],[.037,.23],[.033,.276]],0x6a614f,7,P.zinc)
  m.lathe(x+.52,h+.268,z-.081,[[.044,0],[.044,.048]],0x302520,7)
  for(const s of [-1,1]){
    const a=x+s*.314+rnd()*.135,b=z+s*.213
    m.lathe(a,h,b,[[.049,0],[.056,.095],[.045,.098],[.04,.081],[.001,.081,0x432619]],0xf5edd4,9)
    m.pipe([[a+.039,h+.076,b],[a+.076,h+.079,b],[a+.086,h+.053,b],[a+.075,h+.022,b],[a+.045,h+.018,b]],.006,0xeee1c6,4)
  }
  m.layer='trim'
}

function fence(m,x,z,w,y){
  const n=Math.ceil(w/.19)
  for(let i=0;i<n;i++){
    const u=x+((i+.5)/n-.5)*w
    const tint=dim(slat,.821+.342*noise(u*3.7,z))
    m.box(u,y+.485,z,.146,.879,.068,tint,P.spruce,1.879,.627,'bu')
    m.front(u,y+.821,z+.035,.022,.028,grey)
  }
  for(let i=-1;i<=1;i++)m.box(x+i*.49*w,y+.442,z-.089,.114,1.074,.127,oak,P.spruce,1.21,.79,'u')
  for(const d of [.225,.824])m.box(x,y+d,z-.069,w,.093,.086,oak,P.timber,1.829)
  m.box(x,y+.967,z,w+.116,.129,.196,walnut,P.timber,1.521,.755,'u')
  m.box(x,y+1.067,z,w+.132,.074,.211,ice,P.firn,2.69,.923,'u')
}

function umbrella(m,x,y,z,paint){
  m.lathe(x,y,z,[[.313,0],[.28,.073],[.062,.112],[.038,.174],[.029,3.185]],0xac967c,8,P.zinc)
  const pi=PI*2/18
  for(let j=0;j<18;j++){
    const point=(a,t)=>{
      const r=(.039+.217*(1-t)**.673+.051*(j%2))*(.981+.136*sin(5*t+a*3))
      return [x+r*cos(a),y+1.114+t*1.958+.053*sin(3*a)*((1-t)**6),z+r*sin(a)]
    }
    for(let k=0;k<7;k++){
      const q=j*pi,r=q+pi,a=k/7,b=(k+1)/7
      m.face(point(q,a),point(r,a),point(r,b),point(q,b),dim(j%6<2?0xf8e2bc:paint,j%2?.741:1))
    }
  }
  m.lathe(x,y+1.955,z,[[.228,0],[.214,.135]],0xac331f,13)
}

// Contact point of each ski on the packing. Each pair has the same
// length and bends, with separate toe and heel pieces and sprung tips.
function rack(m,x,y,z,rnd){
  const metal=0x564f49
  for(const s of [-1,1]){
    m.box(x+1.696*s,y+.367,z,.121,1.324,.128,oak,P.spruce,1.91,.514,'u')
    m.box(x+1.696*s,y+.049,z,.196,.174,.942,oak,P.timber,1.385)
  }
  m.box(x,y+.907,z,3.622,.18,.12,slat,P.timber,1.517,.71)
  m.layer='detail'
  const colours=[0xc44826,0x334e4b,0xd1a439,0x94302c,0x457291,0xe2cbb0]
  for(let j=0;j<6;j++){
    const a=x+.512*(j-2.6),rake=(rnd()-.5)*.196,len=1.57+.47*rnd()
    const paint=colours[j]
    for(const s of [-1,1]){
      const ski=(t,offset=0)=>[a+.067*s+rake*t+.017*s*t,y+len*t,z+.323-.387*t+offset]
      m.beam(ski(0),ski(.929),.099,paint,0,.029)
      m.beam(ski(.929),ski(.982,.017),.112,paint,0,.03)
      m.beam(ski(.982,.017),ski(1,.062),.083,paint,0,.02)
      m.beam(ski(.654,.017),ski(.893,.017),.027,0xfff1c4,0,.009)
      m.beam(ski(.861,.02),ski(.915,.02),.087,0x2d302d,0,.012)
      for(const t of [.316,.486]){
        m.box(...ski(t,.034),.08,.117,.085,metal)
        m.box(...ski(t+.023,.078),.073,.044,.01,0xc4c7bf,P.zinc)
      }
      const k=a+.164+s*.024
      m.pipe([[k,y,z+.286],[k-.259,y+1.235,z+.023]],.009,0xc2c3c0,4,P.zinc)
      m.beam([k-.259,y+1.235,z+.023],[k-.274,y+1.336,z+.013],.029,metal)
    }
  }
  m.layer='trim'
}

function woodpile(m,rnd){
  const x=9.062,z=9.78,w=3.526
  m.box(x,1.238,z,w,3.014,1.491,0xbe956d,P.spruce,1.991,.597,'ut')
  for(const s of [-1,1])m.box(x+s*w*.48,1.32,z+.794,.133,2.587,.357,walnut,P.timber,2)
  m.box(x,2.672,z,w+.531,.139,2.012,oak,P.timber,2)
  m.box(x,2.865,z,w+.628,.279,2.099,ice,P.firn,1.433,.914)
  m.front(x,2.328,z+.759,1.42,.588,0xffffff,P.ski)
  m.layer='detail'
  for(let row=0;row<8;row++){
    let a=x-.409*w+rnd()*.078
    while(a<x+.419*w){
      const r=.062+.049*rnd(),y=.353+row*.202+.048*(rnd()-.5),base=z+.824+rnd()*.123
      const point=(angle,d)=>[a+r*cos(angle),y+r*sin(angle),base+d]
      const grain=dim(0xc69255,.69+.527*rnd())
      for(let j=0;j<5;j++){
        const b=j*PI*.4,c=b+PI*.4
        m.face(point(b,0),point(c,0),[a,y,base],null,dim(grain,rnd()*.187+.885))
        m.face(point(b,0),point(b,-.263),point(c,-.263),point(c,0),oak,P.timber,.14,.12)
      }
      a+=r+.111
    }
  }
  m.layer='trim'
}


export function sunDeck(m,rnd){
  m.layer='trim'
  const y=.314
  for(const k of [-1,1]){
    const x=5.393*k
    m.box(x,-.306,13.052,6.43,1.19,6.906,foundation,P.wall,2.47,.712,'u')
    m.box(x,y-.077,13.052,6.61,.149,6.968,slat,P.spruce,2.193,.76,'u')
    for(let i=0;i<2;i++){
      const z=12.527+2.423*i
      picnic(m,x-k*.275,y,z,[[0x763d32,0x4b623f],[0x9e3d24,0x5c4636]][(k+1)/2][i],rnd)
    }
    umbrella(m,x+k*1.89,y,13.767,k<0?0xa73b28:0x855c37)
    fence(m,x,16.441,6.48,y)
    m.box(8.591*k,y+.938,13.077,.137,.156,6.94,oak,P.timber,1.757)
    m.box(8.591*k,y+1.051,13.077,.144,.071,6.966,ice,P.firn,1.94)
    for(let i=0;i<39;i++)m.box(8.592*k,y+.446,9.82+i*.171,.057,.925,.14,slat,P.spruce,1.594,.629,'ut')
    m.box(x,.472,16.526,6.512,.298,.141,walnut,P.timber,2.81)
  }
  for(let i=0;i<2;i++){
    const k=i*2-1
    m.box(-1.689+k*.369,.786,14.324,.071,1.424,.128,walnut,P.timber,1)
  }
  m.box(-1.689,.988,14.338,.846,1.201,.093,oak)
  m.front(-1.689,.988,14.386,.751,1.094,0xffffff,P.menu)
  rack(m,-4.898,-.019,17.634,rnd)
  rack(m,4.95,-.019,17.55,rnd)
  // Lively crowd of standing alpine skiers & hikers along the sunlit wooden
  // terrace railing (desktop !m.compact keeps compact pass memory well under cap;
  // all standing so every jacket & hat reads clearly above the 1.07 m snow rail!).
  m.layer='detail'
  // Rustic timber corner lantern post at the outer left corner of the sun deck
  m.box(-8.55,y+1.65,16.45,.14,3.3,.14,oak,P.timber,1.4,.75,'u')
  m.box(-8.55,y+3.35,16.45,.52,.58,.52,0xe8d9b8,0,0,.92,'u')
  m.frustum(-8.55,y+3.65,16.45,.46,.46,.42,0,oak,P.timber,4,PI*.25)
  if(!m.compact){
    for(const [fx,fy,fz,jacket,hat,sc,hasSki] of [
      [-7.8,y,15.8,0x2d587a,0xd0962a,1.04,true],
      [-7.0,y,15.5,0xb4382a,0xe8e0d2,.96,false],
      [-6.2,y,15.9,0xc89232,0x25313e,1.02,false],
      [-5.4,y,15.6,0x2f5f44,0xa8362a,.95,true],
      [-4.6,y,15.9,0x364452,0xd49e34,1.05,false],
      [-3.9,y,15.4,0xa63628,0x263240,.98,false],
      [-3.1,y,15.8,0xd6cbb8,0x8f2e26,1.02,true],
      [-2.3,y,15.6,0x2c5678,0xc89230,.94,false],
      [ 0.4,y,15.3,0x9e3428,0xe6dfd0,1.01,false],
      [ 1.3,y,15.5,0x384856,0xc8962e,.97,true],
      [ 2.2,y,15.8,0x2f5f44,0xa43428,1.04,false],
      [ 2.9,y,15.5,0xc48e30,0x263240,.95,false],
      [ 3.6,y,15.9,0xb03428,0xe6dfd2,1.03,true],
      [ 4.3,y,15.6,0x2c5678,0xd09832,.96,false],
      [ 5.0,y,15.9,0x405446,0xb23828,1.05,false],
      [ 5.7,y,15.5,0xa8382c,0x283442,.98,true],
      [ 6.4,y,15.8,0x325e7c,0xd6a036,1.02,false],
      [ 7.1,y,15.6,0x943026,0xe8e2d6,.96,false],
      [ 7.7,y,15.8,0x364654,0xc89232,1.03,false],
      [-5.2,y,14.5,0xb8462c,0x2a4838,1.00,false]
    ]){
      for(const sx of [-.10*sc,.10*sc]){
        m.rings(2,5,0,1,(t,a)=>[fx+sx+Math.cos(a)*.075*sc,fy+t*.84*sc,fz+Math.sin(a)*.075*sc,t<.25?0x262220:0x262b33])
      }
      m.rings(3,6,0,1,(t,a)=>{
        const rx=(.17+.05*Math.sin(t*PI))*sc,rz=(.11+.03*Math.sin(t*PI))*sc
        return [fx+Math.cos(a)*rx,fy+(.84+t*.64)*sc,fz+Math.sin(a)*rz,dim(jacket,.86+.18*t)]
      })
      m.rings(2,6,0,1,(t,a)=>{
        const r=.105*Math.sin((.18+.72*t)*PI)*sc
        return [fx+Math.cos(a)*r,fy+(1.48+t*.25)*sc,fz+Math.sin(a)*r,t>.52?hat:0xd1a282]
      })
      if(hasSki){
        m.beam([fx+.26*sc,fy,fz+.14],[fx+.20*sc,fy+1.86*sc,fz-.04],.068,0xb83624,0,.022)
      }
    }
  }
  m.layer='trim'
  woodpile(m,rnd)
}
