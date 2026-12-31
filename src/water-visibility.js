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
