import {smooth} from './math.js'

// The lake is level outside the feathered river mouth. For each shared
// patch, bound the actual rise() displacement of every corner over all
// phases, including the eddy, standing crest and hydraulic jump. Coastal
// surf uses its own projection and retains its larger envelope.
export function lakeCells(cells,uv,depth,current){
  for(let i=0;i<cells.length;i+=8){
    const shape=cells[i+7],stride=shape>>>7
    const nx=(shape&7)+1,ny=(shape>>>3&15)+1
    let low=0,high=0
    for(let row=0;row<=ny;row++){
      let k=cells[i+3]+row*stride
      for(let col=0;col<=nx;col++,k++){
        const rapid=1-Math.abs(uv[2*k+1])
        if(!rapid)continue
        const eddy=1.64*Math.abs(.037+.069*current[4*k+2])
        const shoal=1-smooth(.28,1.86,depth[k])
        const jump=current[4*k+3]
        const amplitude=.036+.124*shoal+.32*jump
        const bias=.236*jump-.042
        low=Math.min(low,rapid*(bias-eddy-.37*amplitude))
        high=Math.max(high,rapid*(bias+eddy+.63*amplitude))
      }
    }
    cells[i+1]+=(low+high)*.5
    cells[i+5]=(high-low)*.5+.0625
  }
  return cells
}

// Same jittered, single-sample coverage test as the mountain survey.
// For p=c+v, y(p)/w(p)-y(c)/w(c) is linear in v divided by w(p).
// Use the nearest possible w and retain a margin at each sample centre.
export function coversWaterRow(m,halfHeight,x,y,z,a,b,h){
  const w=m[3]*x+m[7]*y+m[11]*z+m[15]
  const nearest=w-Math.abs(m[3])*a-Math.abs(m[7])*b-Math.abs(m[11])*h
  if(nearest<1000)return true
  const cy=(m[1]*x+m[5]*y+m[9]*z+m[13])/w
  const radius=halfHeight*(Math.abs(m[1]-cy*m[3])*a+
    Math.abs(m[5]-cy*m[7])*b+Math.abs(m[9]-cy*m[11])*h)/nearest
  const row=halfHeight*(1-cy)
  return Math.abs(row-Math.floor(row)-.5)<=radius+.08
}

// Same test when a compact device renders a film with the compute path.
export const waterRows=/* wgsl */`
fn waterCoversRow(box:Box)->bool{
  let c=vec4f(box.centre.xyz,1.);
  let extent=box.span.xyz;
  let w=dot(view.rowW,c);
  let nearest=w-dot(abs(view.rowW.xyz),extent);
  if(nearest<1000.){return true;}
  let cy=dot(view.rowY,c)/w;
  let radius=view.pairs.y*dot(abs(view.rowY.xyz-cy*view.rowW.xyz),extent)/nearest;
  return abs(fract(view.pairs.y*(1.-cy))-.5)<=radius+.08;
}`

// Only the lake projects a blurred image. The other surfaces sample
// level zero. Extend every cell's all-phase envelope by the height
// fade of projected() plus a centimetre for interpolation error.
export const reflectionFade=.451
export function reflectionRange(cells,side){
  if(side<=0)return null
  let low=Infinity,high=-Infinity
  const guard=reflectionFade+.01
  for(let i=0;i<cells.length;i+=8){
    const y=cells[i+1],span=cells[i+5]+guard
    low=Math.min(low,y-span)
    high=Math.max(high,y+span)
  }
  return high>=low?{low,high}:{low:-Infinity,high:Infinity}
}

export function needsBlur(mesh,level){
  const range=mesh.userData.blur
  return mesh.visible&&range!==null&&level>=range.low&&level<=range.high
}
