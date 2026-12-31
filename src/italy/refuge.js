import {pattern as P} from './patterns.js'
import {besideLane} from './kit.js'
import {rng} from '../route.js'
import {chalet} from './chalet.js'

const stone=0xbdb8ac,snow=0xeaf1fa,pine=0x76452a,oak=0x442416,brass=0xbca16b,iron=0x3d3734
const white=0xffffff,cream=0xdccdb3

// Steep snow roof with a dark bargeboard, a rolled copper gutter and
// deep eaves. The ridge is parallel to local Z.
function gable(m,w,d,eave,rise){
  const W=w/2,D=d/2,L=W+1.34,U=D+1.14
  const Y=eave+rise,B=eave-rise*1.34/W
  for(const v of [-1,1]){
    m.face([-W,eave,D*v],[W,eave,D*v],[0,Y,D*v],null,pine,P.timber,5,2)
    m.face([0,Y,-U],[L*v,B,-U],[L*v,B,U],[0,Y,U],oak,P.timber,6,7)
    m.face([0,Y+.42,-U],[L*v,B+.36,-U],[L*v,B+.36,U],[0,Y+.42,U],snow,P.plaster,7,9)
    m.face([L*v,B,-U],[L*v,B,U],[L*v,B+.36,U],[L*v,B+.36,-U],snow,P.plaster,8,1)
    for(const side of [-1,1]){
      m.face([0,Y,U*side],[L*v,B,U*side],[L*v,B+.36,U*side],[0,Y+.42,U*side],snow,P.plaster,4,1)
      m.beam([0,Y-.084,side*U],[L*v,B-.084,side*U],.187,oak,P.timber,.255)
    }
    m.beam([L*v,B-.11,U],[L*v,B-.11,-U],.154,iron)
    m.box(.82*W*v,Y-rise*.82-.38,0,.284,.424,2*U+.79,oak,P.timber,2)
    m.box(.44*W*v,Y-rise*.44-.38,0,.29,.46,2*U+.79,oak,P.timber,2)
  }
  m.box(0,Y-.31,0,.37,.65,2*U+.91,oak,P.timber,2)
  for(const z of [D*.66,-D*.49]){
    m.box(.51*W,Y-.28,z,1.089,4.81,1.267,stone,P.wall,2.7)
    m.box(.51*W,Y+1.9,z,1.31,.14,1.42,0x5a4839)
    m.box(.51*W,Y+2.29,z,1,.311,1.13,iron)
    m.box(.51*W,Y+2.48,z,1.45,.193,1.56,0x9d7251)
    m.box(.51*W,Y+2.64,z,1.47,.13,1.61,snow)
  }
}

function loggia(m,n,w,z,y,open=false){
  const d=1.084,k=n*3
  m.box(0,y,z+.5*d,w,.207,d,pine,P.timber,2,.8,'b')
  m.box(0,y+.69,z+d,w,.35,.132,oak,P.timber,2,.71,'b')
  m.box(0,y+.993,z+d,w+.09,.13,.22,pine,P.timber,1)
  m.box(0,y+1.087,z+d,w+.086,.081,.231,snow,P.plaster,3)
  for(let j=0;j<=k;j++){
    const x=(j/k-.5)*w
    m.box(x,y+.47,z+d,.119,1.033,.156,pine,0,0,.8,'bu')
    if(j%3===0){
      m.box(x,y-.24,z+.618,.139,.289,1.272,oak,P.timber,2)
      if(open)m.box(x,y-1.84,z+d,.198,3.3,.2,pine,P.timber,1,.69,'u')
    }
  }
  if(!m.compact){
    m.layer='detail'
    for(let j=0;j<k;j++){
      const x=(j/k-.5)*w
      m.beam([x,y+.105,z+d],[x+w/k,y+.539,z+d],.057,pine)
      m.beam([x+w/k,y+.105,z+d],[x,y+.539,z+d],.057,pine)
      if(j%3===0)m.beam([x,y-.94,z],[x,y-.14,z+1.02],.163,oak)
    }
    m.layer='structure'
  }
}
function facade(m,w,z,end,front,main){
  const n=end?5:7
  for(let j=0;j<n;j++){
    const x=(j-(n-1)/2)*(w-2.7)/(n-1)
    const entrance=front&&j===(n-1)/2
    if(entrance){
      m.box(x,1.416,z+.04,1.85,2.83,.23,0x866441,P.timber,2)
      m.front(x,1.36,z+.161,1.55,2.53,white,P.door)
      m.box(x+.12,1.155,z+.21,.088,.36,.09,brass)
    }else{
      m.front(x,1.82,z+.013,1.785,1.698,white,P.hotel)
      m.box(x,1.023,z+.106,1.931,.116,.287,stone)
    }
    m.front(x,4.893,z+.03,2.01,1.56,white,P.oxblood)
    m.box(x,4.09,z+.09,2.06,.126,.27,cream)
    if(!m.compact){
      m.box(x,5.77,z+.087,2.17,.113,.203,oak,P.timber,1)
      m.box(x,5.861,z+.102,2.17,.096,.213,snow)
    }
    m.front(x,7.48,z+.016,1.568,1.427,white,P.olive)
  }
  m.box(0,3.585,z+.152,w+.16,.299,.472,oak,P.timber,2)
  if(front)loggia(m,n,w,z,3.521,true)
  if(!end&&front)loggia(m,n,w-.46,z,6.448)
  if(!end)return
  for(let j=-1;j<=1;j++)m.front(j*1.963,9.416,z+.036,1.376,1.139,white,P.hotel)
  if(!main)return
  m.box(0,7.29,z+.074,6.417,1.574,.13,pine,P.timber,3)
  m.front(0,7.29,z+.147,6.164,1.464,white,P.inn)
  m.box(0,8.177,z+.121,6.586,.164,.343,snow)
  // Steps and the sheltered porch.
  m.box(0,-.242,z+1.201,5.167,.979,2.601,stone,P.paving,1.99,.84,'u')
  for(let i=0;i<3;i++)m.box(0,.15-.113*i,z+2.594+.327*i,4.07,.227,.355,stone)
}

function hut(m,line){
  const p=line.at(1371)
  if(!m.owns(p.s))return
  const centre=besideLane(p,20.33,-.205,-.126)
  const w=14.32,d=19.77
  m.origin(centre)
  m.box(0,.482,0,w,6.006,d,stone,P.wall,3.95,.539,'ut')
  m.box(0,5.987,0,w,5.19,d,pine,P.timber,2.858,.78,'ut')
  m.box(0,4.985,0,w+.033,2.636,d+.042,cream,P.plaster,4.19,.92,'ut')
  gable(m,w,d,8.463,4.045)
  for(let i=0;i<4;i++){
    m.origin({...centre,yaw:centre.yaw-i*Math.PI*.5})
    facade(m,i%2?d:w,(i%2?w:d)/2,i%2===0,i<2,i===0)
  }
  m.origin(centre)
  // A low covered wood store, stacked splits and roof snow.
  m.box(3.78,1.277,12.761,3.06,3.002,4.61,oak,P.timber,1.927)
  m.box(3.78,2.805,12.761,3.55,.274,5.11,pine)
  m.box(3.78,3.011,12.761,3.685,.204,5.18,snow)
  m.front(3.78,1.36,15.081,2.7,2.46,0x996446,P.wall,2.4,2.12)
  m.layer='detail'
  // Two abandoned pairs of touring skis.
  for(let j=0;j<4;j++){
    const x=-3.84+.168*j
    m.beam([x,0,11.555],[x-.313,2.041,10.954],.076,j<2?0xc63319:0xd59c26)
    m.box(x-.12,.89,11.359,.075,.24,.075,iron)
    m.beam([x,0,11.62],[x+.224,1.49,11.256],.019,iron)
  }
  m.layer='structure'
}

function overlook(m,line){
  const base=line.at(1367)
  if(!m.owns(base.s))return
  m.origin(base)
  // Retain the downhill side with coursed stone and a cap of snow.
  for(let i=-4;i<5;i++){
    const z=5.7*i
    m.box(-10.442,-.866,z,1.12,2.507,5.699,stone,P.wall,3.4,.558,'ut')
    m.box(-10.442,.465,z,1.15,.184,5.703,snow,P.plaster,3)
    for(let j=-1;j<=1;j++)m.box(-10.42,.798,z+j*1.9,.142,.879,.142,pine,0,0,1,'t')
    m.box(-10.42,1.264,z,.16,.153,5.703,oak,P.timber,2.4)
    m.box(-10.42,1.356,z,.156,.047,5.703,snow)
  }
  // The forward-facing timber hiking fingerpost and trail map.
  m.box(-4.734,.321,3.865,.143,4.697,.146,pine,P.timber,1.44)
  for(let i=0;i<3;i++){
    const f=i===1?-1:1
    const x=-4.734+f*.489,y=2.441-i*.339
    m.box(x,y,4,1.291,.286,.06,cream)
    m.front(x,y,4.032,1.291,.286,white,P.trails)
    m.face([x+.64*f,y+.143,4.022],[x+.64*f,y-.143,4.022],[x+.877*f,y,4.022],null,0xad2420)
  }
  // Roadside rest benches facing over the valley.
  for(const z of [-14,-7,10,16]){
    m.box(-8.41,.246,z,.552,.113,2.473,pine,P.timber,2)
    m.box(-8.134,.588,z,.094,.341,2.476,pine,P.timber,2)
    for(const k of [-.866,.866])m.box(-8.348,-.039,z+k,.401,.541,.21,oak)
  }
  // A pair of flags breaks the long roof silhouette against the snow.
  for(let j=0;j<2;j++){
    const x=11.879+j*4.26,z=-14+j*2.65
    m.box(x,3.311,z,.069,7.606,.069,0xb8bcba)
    for(let i=0;i<9;i++){
      const point=(q,h)=>[x+q*.217,6.92-q*.048+h*1.22+.056*Math.sin(q*.76),z+Math.sin(q*.89)*.169-.04*q]
      const color=j===0?[0x15613d,0xf8f3e3,0xba2c27][Math.floor(i/3)]:[0x98281a,0xf9edcf,0x98281a][Math.floor(i/3)]
      m.face(point(i,-1),point(i+1,-1),point(i+1,0),point(i,0),color)
    }
  }
}

export function refuge(m,line,tile){
  if(m.compact)hut(m,line)
  else chalet(m,line,tile)
  overlook(m,line)
  if(!m.compact)return
  const rnd=rng(336711)
  // Staggered snow berms along the lay-by, separate from the parked
  // width. Snow softened into small lobes by thawing along the edge.
  m.layer='trim'
  for(const u of [1318,1326,1397,1406])for(const d of [-5.14,9.64]){
    const p=line.at(u)
    const length=6+rnd()*7,h=.24+rnd()*.32
    if(!m.owns(p.s))continue
    m.origin(besideLane(p,d,-.16))
    const points=[[0,0],[.56,.58],[.98,.97],[1.63,1],[2.681,.39],[3.49,0]]
    const steps=m.compact?7:13
    let prev
    for(let j=0;j<=steps;j++){
      const v=j/steps,rise=h*Math.sin(v*Math.PI)**.58
      const row=points.map(([x,y])=>[(x+rnd()*.14-.61)*Math.sign(d),
        y*(.82+rnd()*.41)*rise-(1-y)*.457,(v-.5)*length+.21*rnd()])
      if(prev)for(let k=1;k<row.length;k++)
        m.face(prev[k-1],row[k-1],row[k],prev[k],0xdee8f3,P.plaster,1,1,.944)
      prev=row
    }
  }
  m.layer='structure'
}
