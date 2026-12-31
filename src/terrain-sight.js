// A closed terrain strip can hide a whole outcrop. Test the full
// bounding sphere on *both* cross sections: every ray to it must enter
// above and exit below the very same opaque tile. A valley below the
// eye, a missing tile, a far LOD or a gap in a silhouette is not proof.
const bins=256,pitch=4,sections=8,tiles=3
const words=4+bins*2
export const sightWords=4+tiles*words

// Rows of the fine grid run across the valley in world X. Bound every
// overlapping edge by both endpoints, including folds in a cut bank.
export function terrainRows({p}){
  let cols=1
  while(cols*3<p.length&&p[cols*3+2]===p[2])cols++
  const last=p.length/(3*cols)-1
  if(!Number.isInteger(last)||last<sections)return
  const middle=Math.floor(last/2)*cols+Math.floor(cols/2)
  const start=Math.floor(p[middle*3]/pitch)*pitch-bins*pitch/2
  // A ray may not enter or leave through one of the lateral edges.
  for(let i=0;i<=last;i++){
    if(p[3*i*cols]>=start||p[3*((i+1)*cols-1)]<=start+bins*pitch)return
  }
  const rows=[]
  for(let i=0;i<=sections;i++){
    const a=3*cols*Math.round(i*last/sections)
    const low=new Float32Array(bins).fill(1e6),high=new Float32Array(bins).fill(-1e6)
    for(let j=a;j<a+3*cols-3;j+=3){
      const l=Math.floor((Math.min(p[j],p[j+3])-start)/pitch)
      const h=Math.floor((Math.max(p[j],p[j+3])-start)/pitch)
      for(let k=Math.max(l,0);k<=Math.min(bins-1,h);k++){
        low[k]=Math.min(low[k],p[j+1],p[j+4])
        high[k]=Math.max(high[k],p[j+1],p[j+4])
      }
    }
    rows.push({low,high,z:p[a+2]})
  }
  return {rows,start}
}

// The two perimeter rows are preserved by every terrain LOD. Only
// the full grid can supply an interior row under the current camera.
export function sightLines(out,camera,corridor,origin,tileLength){
  const m=camera.matrixWorld.elements,dir=m[10]<0?-1:1
  out[0]=m[12];out[1]=m[13];out[2]=m[14];out[3]=camera.near
  const here=Math.floor((origin-m[14])/tileLength)
  for(let i=0;i<tiles;i++){
    const slot=4+i*words
    out[slot]=0
    const tile=corridor.get(here+dir*i)
    if(!tile?.sight||!tile.group.visible||!tile.ground.visible)continue
    const {start,rows}=tile.sight
    const z=tile.group.position.z-m[14]
    const last=dir>0?sections:0,exit=rows[last]
    let first=sections-last
    if(tile.ground.userData.fine){
      while(first!==last&&-dir*(z+rows[first].z)<2)first+=dir
    }
    const entry=rows[first],distance=-dir*(z+entry.z)
    if(distance<2||first===last)continue
    out[slot]=distance
    out[slot+1]=-dir*(z+exit.z)
    out[slot+2]=start
    out[slot+3]=dir
    out.set(entry.high,slot+4)
    out.set(exit.low,slot+4+bins)
  }
}

// Project the box enclosing the sphere on each section. For offset
// u/d, the quotient error is at most (1+abs(u/d))*r/(d-r).
export const sightWGSL=/* wgsl */`
struct Gate {
  plane:vec4f,
  entry:array<vec4f,${bins/4}>,
  exit:array<vec4f,${bins/4}>
}
struct Sight {
  eye:vec4f,
  gates:array<Gate,${tiles}>
}
fn hiddenByLand(centre:vec3f,r:f32,depth:f32)->bool{
  let eye=view.sight.eye;
  let delta=centre-eye.xyz;
  for(var i=0u;i<${tiles}u;i++){
    let g=view.sight.gates[i].plane;
    let d=-delta.z*g.w;
    if(g.x<=0. || d-r<=g.y+.15 || (depth-r)*g.x<=(eye.w+.05)*(d+r)){continue;}
    let tangent=delta.xy/d;
    let error=(abs(tangent)+1.)*(r/(d-r));
    let base=vec2f(eye.x-g.z,eye.y);
    let a=base+g.x*tangent;
    let b=base+g.y*tangent;
    let pad=g.x*error+.03;
    let farPad=g.y*error+.03;
    let lo=vec2i(floor((vec2f(a.x,b.x)-vec2f(pad.x,farPad.x))/${pitch}.));
    let hi=vec2i(floor((vec2f(a.x,b.x)+vec2f(pad.x,farPad.x))/${pitch}.));
    if(any(lo<vec2i(0))||any(hi>=vec2i(${bins}))||any(hi-lo>vec2i(1))){continue;}
    let in0=view.sight.gates[i].entry[lo.x/4][lo.x%4];
    let in1=view.sight.gates[i].entry[hi.x/4][hi.x%4];
    let out0=view.sight.gates[i].exit[lo.y/4][lo.y%4];
    let out1=view.sight.gates[i].exit[hi.y/4][hi.y%4];
    if(a.y-pad.y>max(in0,in1)+.25 && b.y+farPad.y<min(out0,out1)-.25){return true;}
  }
  return false;
}
`
