// One local frame for the house and every planting on the raised
// garden. The quay bends underneath the terrace. Sampling a new road
// tangent at each plant would move the outer row out over the water.
import {besideLane,dim} from './kit.js'
import {puff,hydrangea,limb,spray} from './boughs.js'
import {pattern as P} from './patterns.js'
import {rng} from '../route.js'

export function cipressi(line,x=0,z=0,y=0){
  const base=besideLane(line.at(769),14.8,0,Math.PI*.5-.12)
  return {...base,x:base.x+base.nx*x+base.ns*z,
    s:base.s+base.ns*x-base.nx*z,h:base.h+y}
}
export const terraceTop=3.35

// A return keeps the high garden above the bend. The bench stops
// before the first plane tree, leaving the root flare and lantern free.
export function gardenReturn(m,line){
  const r=rng(700113),base=cipressi(line)
  m.origin(base)
  const stone=0x92816b,cap=0x86755e
  m.box(-10.042,1.583,-6.748,1.974,3.19,2.566,stone,P.tidal,3.44,.76,'u')
  m.box(-10.075,3.212,-6.747,2.09,.159,2.71,cap,P.tidal,2.28,.78,'u')
  m.box(-10.065,3.318,-6.724,2.179,.079,2.832,0xb3a28a,P.paving,2.214,.73,'u')
  // Return the same course around the corner. The lip takes
  // the last light and casts a narrow shadow on the rubble face.
  m.box(-10.068,2.98,-6.737,2.021,.081,2.653,0x77634e,P.tidal,3.282,.71,'u')
  m.box(-9.264,.344,-7.985,4.2,.659,1.243,0x968169,P.tidal,2.55,.69,'u')
  for(let j=0;j<6;j++){
    const x=-11.034+.701*j
    const tint=dim(0xb29b79,.822+.179*r())
    m.box(x,.713,-7.994,.694,.127,1.36,tint,P.tidal,1.42+.38*r(),.703,'u')
    m.box(x,.783,-7.99,.683,.029,1.32,dim(tint,1.045),P.paving,2.375,.77,'u')
  }
  m.origin(cipressi(line,.733,-.641,.047))
  cornerGarden(m)
  m.origin(base)
  m.box(-10.093,3.347,-6.799,1.846,.09,2.256,0x473f27,P.wall,1.42,.71,'u')
  for(let i=0;i<6;i++){
    const x=-10.626+.98*r(),z=-7.39+.343*i
    puff(m,r,2+i%2,x,3.34,z,1.36+.48*r(),1.46+r()*.97,
      dim(0x8d995e,.69+.27*r()),13)
  }
}

export const residence={x:2.32,z:-.56,w:12.64,d:8.54}
export const orchard=[
  [-7.92,-4.57,15.8],[-5.22,-2.54,18.8],[-7.65,1.33,16.6],
  [-5.67,4.27,13.9],[5.61,4.91,13.1],[8.01,-5.96,12.0]
]

// The upper walk ends in a small planting pocket at the outside corner.
// Keep runners against the two stone faces, letting the outermost stems
// carry a second flush of flowers above the stone bench.
export function cornerGarden(m){
  const r=rng(77814)
  m.box(-10.1,.763,-7.47,1.54,.05,.756,0x594f35,P.wall,1.52,.67,'u')
  m.box(-10.09,.798,-7.888,1.62,.221,.143,0x988369,P.tidal,2.63,.72,'u')
  for(const side of [-1,1])m.box(-10.09+.742*side,.79,-7.45,.133,.198,.76,0xab997c,P.tidal,2.45,.74,'u')
  const elbow=[-9.77,1.41,-7.71]
  const root=[-9.92,.759,-7.53]
  limb(m,root,elbow,.058,.036,0x5c4934)
  const branches=[
    [[-9.63,1.75,-7.89],[-9.61,2.66,-7.75]],
    [[-10.15,1.79,-7.67],[-10.14,2.07,-7.83]],
    [[-9.45,1.64,-7.42],[-9.51,2.22,-7.28]],
    [[-10.32,1.22,-7.61],[-10.54,1.63,-7.76]],
    [[-9.83,2.05,-7.68],[-10.01,2.34,-7.82]]
  ]
  for(const [i,[arch,head]] of branches.entries()){
    limb(m,i===3?root:elbow,arch,.024,.013,0x695239,4)
    limb(m,arch,head,.015,.006,0x736042,4)
    const [x,y,z]=head
    puff(m,r,i%2===0?3:2,arch[0],arch[1]-.17,arch[2],.58,.63,0x839960,8)
    puff(m,r,i%2===0?2:3,x,y-.14,z,.704,.637,0x8e9b6b,10)
    if(i!==2)hydrangea(m,r,x-.29,y+.124,z-.094,.53+.112*r(),
      [0xfdb7b1,0xe57789,0xfff7d8,0xffefca,0xec958e][i],5,-Math.PI*.49)
  }
  for(let i=0;i<4;i++)puff(m,r,i%2?2:3,-10.593+i*.35,.8,-7.53-.17*r(),.69,.54+.27*r(),0x737e43,9)
  // Offshoots droop over the masonry lip.
  for(let i=0;i<15;i++)spray(m,3,-10.75+i*.092,.969+.174*r(),-7.91,
    .15+.25*r(),.328+.25*r(),Math.PI+.720*(r()-.5),-.7-.44*r(),.7*r()-.35,0x98a063,.73)
}
