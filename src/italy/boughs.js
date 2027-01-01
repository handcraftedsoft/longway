// A card represents a twig or raceme, rooted with the same transformation
// as the timber which carries it. Store the atlas UV itself so the main
// view and the separate WebGPU sun pass sample the same leaf silhouettes.
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

const {PI,cos,sin,hypot}=Math
export function spray(m,id,x,y,z,w,h,yaw,lift,roll,col,shade=.68,twist=0,limit){
  const layer=m.layer
  m.layer='canopy'
  const a=cos(yaw),b=sin(yaw),c=cos(lift),d=sin(lift)
  // Plane and laurel shoots roll about the axis of the petiole.
  // The four photographed stems start inside their trimmed plates.
  const branch=id<4
  const rootU=id===0?.029:id===1?.05:id===2?.014:id===3?-.032:0
  const rootV=id===0?.036:id===1?.072:branch?.068:0
  const bank=roll*(id<2?1.42:branch?1.68:1),k=sin(bank),l=cos(bank)
  const point=(x0,y0)=>{
    const u=x0-rootU,v=y0-rootV
    const side=w*u*l-(branch?0:h*v*k)
    const up=branch?h*v:h*v*l+w*u*k
    // The cut end lies inside ABC. Only C carries twist there, with
    // barycentric weight rootV, so compensate its displacement.
    const bend=twist*(x0*y0-.5*rootV)+(branch?w*u*k:0)
    const reach=up*c+bend*d
    return [x+side*a+reach*b,y+up*d-bend*c,z-side*b+reach*a]
  }
  const cols=id<8?4:8,row=id<8?id>>2:4+((id-8)>>3)
  const A=point(-.5,0),B=point(.5,0),C=point(.5,1),D=point(-.5,1)
  // Train broad-leaved shrubs behind a garden rail. Keep the full
  // outline of each spray, even on an oblique face of the hedge.
  if(limit!==undefined){
    const excess=Math.max(A[2],B[2],C[2],D[2])-limit
    if(excess>0){
      A[2]-=excess
      B[2]-=excess
      C[2]-=excess
      D[2]-=excess
    }
  }
  m.face(A,B,C,D,col,id,1/cols,-1/cols,shade,(row+1)/cols,(id%cols)/cols)
  m.layer=layer
}

// Taper a living branch, keeping each ring in the plane normal to
// its growth. Splitting the elbows avoids rectangular lamp-post limbs.
export function limb(m,p,q,r1,r2,col,n=6){
  const [x,y,z]=p,dx=q[0]-x,dy=q[1]-y,dz=q[2]-z
  const d=hypot(dx,dz),length=hypot(d,dy)
  if(length<.001)return
  const a=d?dz/d:1,b=d?-dx/d:0
  const l=dy/length,t=d/length
  const circle=(u,base,r)=>{
    const i=r*cos(u),j=r*sin(u)
    return [base[0]+a*i+b*l*j,base[1]+t*j,base[2]+b*i-a*l*j]
  }
  for(let i=0;i<n;i++){
    const u=i*2*PI/n,v=(i+1)*2*PI/n
    m.face(circle(u,p,r1),circle(v,p,r1),circle(v,q,r2),circle(u,q,r2),
      dim(col,1-.099*cos(u)),P.bark,(r1+r2)*PI/n,length*.837,.91,0,u*r1)
  }
}

export function puff(m,r,id,x,y,z,w,h,col,n,stems=false,scale=1,limit){
  // Tie the tips to a branching leader in the freestanding pots.
  // Plants in a hedge already have a closed volume beneath the sprays.
  if(stems)limb(m,[x,y-h*.043,z],[x,y+h*.573,z],.027,.009,0x5a4427,5)
  const leaf=id===2||id===3
  for(let i=0;i<n;i++){
    const a=i*2.399963+r()*.711
    const v=(i+r())/n
    const reach=w*(.23+.207*r())*Math.sqrt(1-v*v)
    const size=(.68+r()*.534)*scale
    const k=.796+v*.161+r()*.154
    const rise=r(),bank=r()-.5
    const tip=stems?.684*reach:reach
    const root=stems?.084+.46*v:v*.628-.122
    const lift=leaf?.267+.842*v+rise*.388:v*1.274-.099+rise*.316
    const yaw=PI*.5-a
    const length=h*size*(stems?.702:.764)
    const twist=leaf?w*size*.394*sin(3.79*i+a):0
    if(stems){
      // The atlas has a narrow gutter under the first pair of leaves.
      // Continue the wood into the visible part of the textured twig.
      const radial=tip+length*cos(lift)*.188
      limb(m,[x,y+h*(root-.115),z],[x+radial*cos(a),y+h*root+length*sin(lift)*.188,z+radial*sin(a)],
        .012,.005,0x594832,3)
    }
    spray(m,id,x+tip*cos(a),y+h*root,z+tip*sin(a),
      (stems?.999:1.17)*w*size,length,yaw,lift,bank*(leaf?.98:.64),dim(col,k),.72,twist,limit)
  }
}

// Each head has a visible stem and collar of leaves. Radiate smaller
// heads around the outside of a dome, not a row of parallel cutouts.
export function hydrangea(m,r,x,y,z,width,col,n,yaw=0,limit){
  for(let j=0;j<n;j++){
    const a=2.39996*j+r()*.42
    const t=Math.sqrt((j+.3)/n),radius=t*width*.43
    const h=width*(.40+.16*r()-.12*t)
    const lift=1.47-t*(.26+.46*r())
    const X=x+radius*Math.cos(a),Z=z+radius*Math.sin(a)*.72
    spray(m,7,X,y-.08*t+.05*r(),Z,h*(.85+r()*.33),h,
      yaw+a,lift,(r()-.5)*.68,dim(col,.80+.20*r()),.72,h*(r()-.5)*.55,limit)
  }
}

// Glicine climbs the pillars, crosses a wire and trails down the
// awnings. Individual pendulous flower heads stay vertical.
export function pergola(m,r,w,z){
  const layer=m.layer
  m.layer='trim'
  const timber=0x8a6641
  const x=(r()>.5?-1:1)*(w*.5-.37)
  const jog=(r()-.5)*.18
  const elbow=[x+jog,1.743,z+.341]
  const knot=[x-.104,3.625,z+.371]
  limb(m,[x,.04,z+.141],elbow,.122,.086,timber)
  limb(m,elbow,knot,.087,.069,timber)
  const count=Math.ceil(w/.836)
  let root=knot
  for(let i=0;i<count;i++){
    const u=i/count,v=(i+1)/count,span=1.13+r()*.803
    const tip=[x*(1-v*2),3.47+sin(7*v)*.15+r()*.228,z+.31+r()*.213]
    limb(m,root,tip,.075-u*.042,.071-v*.047,timber,5)
    const reach=.41+r()*.447
    const outer=[tip[0]+.164,tip[1]+.121,tip[2]+reach]
    limb(m,tip,outer,.041,.024,0x7a6543,4)
    const tint=dim(0xe4d5fa,.86+r()*.14)
    for(let j=0;j<8;j++){
      const a=(r()-.5)*2.184
      spray(m,j%3===0?2:5,tip[0]+(r()-.5)*.738,tip[1]+r()*.406,tip[2]+reach*r(),
        span*.86,span*(.46+r()*.40),a,r()*.762-.234,r()*.6-.32,dim(0xc8dcc2,.86+r()*.14),.592)
    }
    if(r()<.62)spray(m,6,outer[0],outer[1]-.46-.22*r(),outer[2]+.22,
      .96,.74+r()*.36,.24*r()-.12,1.62,.124*r()-.068,tint,.94)
    if(i<2||i===count-1&&r()>.35){
      for(let j=0,jj=2+Math.floor(r()*3);j<jj;j++)
        spray(m,j===jj-1?6:5,tip[0]+r()*.14,Math.max(1.55,tip[1]-.46*j-.62),tip[2]+.197+j*.047,
          .62+r()*.44,.72+r()*.26,0,1.64,r()*.371-.18,j===jj-1?0xd8c4f4:0xd5e4d2,.88)
    }
    root=tip
  }
  // Vertical climbing stem reaching up to the 2nd-storey balcony with violet racemes
  const stemX=(r()>.5?-1:1)*(w*.42)
  limb(m,[stemX,3.55,z+.22],[stemX*.92,6.25,z+.24],.052,.028,timber,4)
  for(let k=0;k<4;k++){
    const yy=4.35+k*.58
    spray(m,k%2===0?6:5,stemX*.95+(k%2?-.28:.24),yy,z+.28+.06*k,
      1.12,.92,(k%2-.5)*.28,1.72,(k%2-.5)*.22,k%2===0?0xd8c4f4:0xd5e4d2,.90)
  }
  m.layer=layer
}

export function boxFlowers(m,x,y,z,w,seed,riva=false){
  for(let j=0;j<5;j++){
    const X=x+w*(j-2)*.185,d=.40+.08*sin(seed+j)
    spray(m,5,X,y-.012,z,.81,.48,j*.731-1,.22,0,0x93ac74,.734)
    const c=(Math.round(seed)+j)%3===0?0xd53944:(Math.round(seed)+j)%3===1?0xf07c7b:0xce272b
    // The balcony is usually seen along the street. Fan the heads
    // across the rail so some look down the street, others inland.
    const rise=j%3===2?-.57+.22*sin(seed):1.08+.28*sin(seed*7+j*2.4)
    const flowerAngle=1.23*sin(j*2.31+seed*.916)
    spray(m,7,X,y+.016,z+.072,.431+.067*cos(seed-j),d+.087,flowerAngle,rise,.32*sin(seed+j),c,.92)
    if(!riva)continue
    // Lobelia tumbling over the iron, away from the flat rail.
    const drop=.66+.23*cos(j*1.8+seed)
    spray(m,5,X,y+.061,z+.094,.71,drop,.52*sin(j),-1.26,.46*sin(j+seed),0x769958,.719)
    spray(m,7,X,y+.112,z+.191,.49,drop*.67,.98*sin(j+.23*seed),-1.057,.36*cos(j+seed),j%2?c:0xda3d32,.93)
  }
}

// Far trees have a separate leaf silhouette on each spatial slice.
// Parallax between slices keeps the crowns round from the boat, road
// and overhead, without a rotating billboard or an extra shadow path.
export function groveTree(m,root,id,h,w,theta,colour){
  const layer=m.layer
  m.layer='canopy'
  m.origin({...root,yaw:theta})
  const low=-.13*h,top=low+h,d=w*(id===2?1.365:1.059)
  function panel(i,a,b,c,f,shade){
    m.face(a,b,c,f,colour,8+8*id+i,.125,-.125,shade,.625+id*.125,i*.125)
  }
  const flare=w*.07,dFlare=d*.07
  for(let i=0;i<3;i++){
    const z=(i-1)*d/3,x=(i-1)*w/3
    panel(i,[-w/2,low,z],[w/2,low,z],[w/2+flare,top,z],[-w/2-flare,top,z],.72)
    panel(i+3,[x,low,-d/2],[x,low,d/2],[x,top,d/2+dFlare],[x,top,-d/2-dFlare],.72)
  }
  for(let i=0;i<2;i++){
    const y=low+h*(i?.796:.51)
    panel(i+6,[-w/2-flare*.5,y,-d/2-dFlare*.5],[w/2+flare*.5,y,-d/2-dFlare*.5],[w/2+flare*.5,y,d/2+dFlare*.5],[-w/2-flare*.5,y,d/2+dFlare*.5],.92)
  }
  m.layer=layer
}
