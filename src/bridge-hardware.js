// A single worker batch for the two approaches, including the sign faces.
// Paint and lettering are geometry, readable in both renderers without
// an atlas, a font download or alpha-tested passes.
import {frame,section,route,mix,TILE} from './route.js'
import {sealHeight} from './road-profile.js'
import {giveWay,wingLength,guide,throat,throatLength} from './bridge-profile.js'

const metal=2,reflector=4,paint=5
const white=0xfffcf1,red=0xc01e1c,black=0x181919,zinc=0xbab9af
const {sin,cos,PI}=Math

// Single-stroke capitals. Coordinates are fifths of a cap height.
const glyphs={
  G:[[3.45,4.1,2.64,5,.84,5,0,4.15,0,.85,.84,0,2.64,0,3.45,.85,3.45,2.4,1.95,2.4]],
  I:[[.3,5,.3,0]],V:[[0,5,1.7,0,3.4,5]],
  E:[[3.23,5,0,5,0,0,3.23,0],[0,2.52,2.66,2.52]],
  W:[[0,5,1.08,0,2.32,3.47,3.51,0,4.6,5]],
  A:[[0,0,1.73,5,3.47,0],[.52,1.48,2.93,1.48]],
  Y:[[0,5,1.71,2.71,3.42,5],[1.71,2.71,1.71,0]]
}
function legend(m,y,z){
  // Extend the downstrokes inside the existing enamel frame. At
  // approach speed a thinner line can disappear between samples.
  const k=.0295,cap=.0342
  let origin=-.473
  for(const char of 'GIVE WAY'){
    let right=0
    for(const path of glyphs[char]||[]){
      for(let j=2;j<path.length;j+=2){
        const x=path[j-2],a=path[j-1],u=path[j],b=path[j+1]
        right=Math.max(right,x,u)
        const f=.556/Math.hypot(u-x,b-a),dx=f*(u-x),dy=f*(b-a)
        const p=(x,y0)=>[origin+x*k,y+y0*cap,z]
        m.face(p(x-dx+dy,a-dy-dx),p(u+dx+dy,b+dy-dx),
          p(u+dx-dy,b+dy+dx),p(x-dx-dy,a-dy+dx),red,paint)
      }
    }
    origin+=k*(right+(char===' '?1.14:1.51))
  }
}
function giveWayBoard(m){
  m.box(0,.82,0,.079,2.65,.073,0x9e9f9b,metal)
  m.box(0,1.294,.053,1.234,.364,.04,zinc,metal)
  m.front(0,1.294,.075,1.225,.354,white,reflector)
  m.front(0,1.294,.078,1.175,.311,red,paint)
  m.front(0,1.294,.081,1.136,.269,0xf7f6eb,reflector)
  legend(m,1.209,.085)
  const n=m.compact?20:36,y=2.012
  // Pressed edge, galvanized back, red annulus and the white enamel face.
  for(let i=0;i<n;i++){
    const vertex=(j,r,z)=>[r*cos(j*2*PI/n),y+r*sin(j*2*PI/n),z]
    const a=vertex(i,.496,.081),b=vertex(i+1,.496,.081)
    const u=vertex(i,.408,.081),v=vertex(i+1,.408,.081)
    m.face(a,b,v,u,red,paint)
    m.face(u,v,[0,y,.081],null,white,reflector)
    const q=vertex(i,.496,.039),p=vertex(i+1,.496,.039)
    m.face(a,q,p,b,zinc,metal)
    m.face(q,[0,y,.039],p,null,0x8b8d87,metal)
  }
  // A short red arrow towards the crossing, a tall black arrow coming
  // back. The plate faces its own approach at either end.
  function arrow(x,dy,h,w,colour){
    const d=Math.sign(h),top=y+dy+h,z=.087
    m.front(x,y+dy+.35*h,z,w*.487,Math.abs(h)*.706,colour,paint)
    m.face([x-d*w*.5,top-.318*h,z],[x+d*w*.5,top-.318*h,z],[x,top,z],null,colour,paint)
  }
  arrow(-.154,-.224,.441,.189,red)
  arrow(.145,.316,-.632,.247,black)
}

export function approaches(m,c,base,owns){
  for(const direction of [-1,1]){
    const end=direction===1?c.from:c.to
    const station=end-direction*giveWay
    if(owns(station)){
      const s=station+base,r=frame(s)
      const off=-direction*4.45
      const y=section(r,off).y
      m.origin({...r,x:r.x+off,h:Math.max(r.h-.23,y),yaw:r.yaw+(direction<0?PI:0)})
      giveWayBoard(m)
      // The stop bar follows the crown across just this approach's
      // lane. Its ends land on the inside edges of the white lines.
      const start=s-.167,finish=s+.167
      const point=(s,x)=>{
        const a=2*Math.floor(s/2),t=(s-a)*.5,f=route(a),g=route(a+2)
        return [mix(f.x,g.x,t)+x,mix(f.h,g.h,t)+sealHeight(x)+.006,tile-s]
      }
      const {median,line}=throat(c,station)
      const left=direction>0?.061:median-line
      const right=direction>0?median+line:-.061
      // A bar can live in an adjacent tile to its abutment.
      const tile=Math.floor(s/TILE)*TILE
      function stripe(a,b,lo,hi){
        m.poly(point(a,lo),point(a,hi),point(b,hi),point(b,lo),0xe9e6d6,paint)
      }
      stripe(start,finish,left,right)
      // Tie the half-width bar into the approach centre line. Split
      // exactly at asphalt seams so the stripe follows both gradients.
      const tie=s-direction*(throatLength-giveWay)
      const limit=Math.max(tie,finish)
      for(let a=Math.min(tie,start);a<limit;){
        const b=Math.min(limit,2*Math.floor(a/2)+2)
        stripe(a,b,-.061,.061)
        a=b
      }
    }
    for(let j=4;j<=wingLength+8;j+=6){
      const d=end-direction*j
      if(!owns(d))continue
      const r=frame(base+d)
      for(const side of [-1,1]){
        const x=guide(c,d,side)+side*.238
        m.origin({...r,x:r.x+x,yaw:r.yaw+(direction<0?PI:0)})
        m.box(0,.38,0,.094,1.38,.066,white,paint)
        m.front(0,.918,.034,.088,.118,red,reflector)
      }
    }
    // Reflective striped terminal boards sit on the outside of the nose.
    for(const side of [-1,1]){
      const d=end-direction*1.45
      if(!owns(d))continue
      const p=frame(base+d),hand=direction*side
      m.origin({...p,x:p.x+guide(c,d,side)+side*.128,yaw:p.yaw+(direction<0?PI:0)})
      // Raise the stripes clear of the flared beam. Run the bracket
      // into the post behind it so the whole face reads at eye height.
      m.box(0,.619,0,.068,.587,.066,zinc,metal)
      m.box(0,1.015,0,.193,.51,.043,black,paint)
      for(let j=0;j<3;j++){
        const y=.774+.158*j,z=.024
        m.face([-.095,y+.036-.036*hand,z],[.095,y+.036+.036*hand,z],
          [.095,y+.116+.036*hand,z],[-.095,y+.116-.036*hand,z],0xffc246,reflector)
      }
    }
  }
}
