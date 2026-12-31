import {pattern as P} from './patterns.js'
import {dim} from './kit.js'
import {noise} from '../math.js'
import {terminalDrop} from '../turnoffs.js'

// One fold profile, in metres. Both upper and lower returns of a W
// section roll back on themselves to expose the dark underside.
const steel=[
  [.064,.404,.69],[.054,.431,.94],[-.023,.476,.72],[-.042,.495,.9],
  [-.042,.531,1.13],[.019,.577,.97],[.019,.599,.69],[-.042,.648,.751],
  [-.042,.682,1.15],[-.017,.705,1.1],[.056,.749,.863],[.064,.775,1.11]
]
const silver=0xb7bfc3

// Draw a strip along each fold. Neighbouring spans share the end
// section but the creases across the beam keep separate normals.
export function guardrail(m,line,side,from,to,count){
  let run=[]
  function flush(){
    if(run.length<2)return
    for(let h=0;h<steel.length-1;h++){
      m.grid(run.length-1,1,P.zinc,(j,edge)=>{
        const k=1-edge,{points,patina,index}=run[j]
        const ink=dim(patina,steel[h][2]*(k?1:.918))
        return [points[h+k],index*.96,steel[h][1]*.7+k*.084,ink]
      })
    }
    run=[]
  }
  function section(p,index){
    m.origin(p)
    const tip=terminalDrop(index,count)
    const y=-.997*tip+.013*(noise(p.u*.12,side)-.5)
    const points=steel.map(([x,h])=>m.coords(side*(4.18+x+.376*tip),y+h,0))
    const patina=dim(silver,.85+.272*noise(p.u*.096,side))
    run.push({points,patina,index})
  }
  let a=line.at(from)
  for(let i=0;i<count;i++){
    const b=line.at(from+(i+1)*(to-from)/count)
    if(m.owns((a.s+b.s)*.5)){
      if(!run.length)section(a,i)
      section(b,i+1)
      if(i>0&&i%2===0)post(m,a,side,i,count)
    }else flush()
    a=b
  }
  flush()
}

function post(m,a,side,i,n){
  m.origin(a)
  // A folded channel with the web and two short flanges. Only the
  // sides seen above the snow are modelled on the foot.
  const x=side*4.391,beam=side*4.18
  m.box(x,-.158,0,.139,1.74,.068,0x8e8778,P.zinc,1.37,.548,'ut')
  m.box(beam+side*.093,.581,0,.231,.219,.147,0x928a74,P.zinc,1.062,.742,'us')
  for(const z of [-.13,.13]){
    const h=.588
    m.face([beam-side*.004,h-.021,z-.022],[beam-side*.004,h-.021,z+.022],
      [beam-side*.004,h+.021,z+.022],[beam-side*.004,h+.021,z-.022],0x4b463f,P.zinc)
  }
  if(i%6!==2||i>=n-2)return
  const u=beam-side*.079
  m.box(u,.637,0,.086,.178,.049,0x423e32)
  // Red reflector on the driver's right, pale on the left, reversed
  // for anyone approaching from the other direction.
  for(const k of [-1,1]){
    m.front(u,.637,.026*k,.068,.135,side*k>0?0xf24321:0xffffee)
    m.front(u,.694,.027*k,.068,.008,0xffeed3)
  }
}

export function signBack(m,bottom,w,h,posts){
  const metal=0xabb3b0
  for(const k of [-1,1]){
    m.box(0,bottom+h*(.5+k*.484),-.046,w,.039,.056,metal,P.zinc,1.6,1,'f')
    m.box(k*(w*.5-.019),bottom+h*.5,-.045,.037,h,.056,metal,P.zinc,1.76,1,'ftu')
    const y=bottom+h*(.5+k*.292)
    m.box(0,y,-.059,w-.115,.054,.059,0x8c989a,P.zinc,1.41,.91,'f')
    for(let j=0;j<posts;j++){
      const x=(j-(posts-1)/2)*w*.62
      m.box(x,y,-.109,.181,.039,.056,metal,P.zinc,1.04,.812,'f')
      m.box(x,y,-.143,.079,.034,.016,0x766957)
    }
  }
}
