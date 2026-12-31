// Lay out the bays on the surveyed curve. The wheel contacts use the
// very same diagonals as the indexed snow surface, including the thin
// margins where the packed snow disappears into the underlying ground.
import {besideLane,dim} from './kit.js'
import {pattern as P} from './patterns.js'
import {band,mix,noise,smooth,rng} from '../math.js'
import {route} from '../route.js'

export function winterLot(m,line,contact){
  const base=(x,s)=>contact(s,x-route(s).x).y
  const pad=[],rows=23,cols=13
  const blockers=[]
  let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity
  for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
    const t=i/rows,w=j/cols,u=mix(1328,1351,t),off=mix(8.32,22.62,w)
    const p=besideLane(line.at(u),off)
    const rut=Math.sin(off*2.8+noise(u*.4,off*.3)*2.2)
    const drift=noise(u*.35,off*.42)
    const edge=band(0,.092,.90,1,t)*band(0,.11,.88,1,w)
    const h=(.063+.091*drift+.036*rut)*edge-.062*(1-edge)
    const z=m.start-p.s
    left=Math.min(left,p.x);right=Math.max(right,p.x)
    near=Math.min(near,z);far=Math.max(far,z)
    pad.push([p.x,base(p.x,p.s)+h,z])
  }
  function occlusion(x,z){
    let value=1
    for(const car of blockers){
      const dx=x-car.x,dz=z-car.z
      if(Math.abs(dx)>3.26||Math.abs(dz)>3.26)continue
      const side=Math.abs(dx*car.c-dz*car.s)-car.halfTrack
      const along=Math.abs(dx*car.s+dz*car.c)-car.halfBase
      const body=(1-smooth(-.15,.62,side))*(1-smooth(.295,1.04,along))
      const tyre=1-smooth(.05,.48,Math.hypot(side,along))
      value=Math.min(value,(1-.62*body)*(1-.61*tyre))
    }
    return value
  }
  function cover(){
    // Refine each of the two triangles separately. This gives room
    // for contact shadows without changing the height under any tread.
    const n=3
    m.grid(rows*n,cols*n,P.firn,(i,j)=>{
      const r=Math.min(rows-1,Math.floor(i/n)),c=Math.min(cols-1,Math.floor(j/n))
      const a=i/n-r,b=j/n-c,k=r*(cols+1)+c
      const p=pad[k],q=pad[k+1],s=pad[k+cols+1],t=pad[k+cols+2]
      const point=p.map((v,l)=>a+b<=1?
        v*(1-a-b)+s[l]*a+q[l]*b:t[l]*(a+b-1)+s[l]*(1-b)+q[l]*(1-a))
      const u=i/n,off=mix(8.32,22.62,j/(cols*n))
      const rut=Math.sin(off*2.8+noise((1328+u)*.4,off*.3)*2.2)
      const dirt=noise(u*1.345,off*.99)
      const value=(.58+.29*dirt+rut*.12)*occlusion(point[0],point[2])
      return [point,off,u,dim(rut<-.23?0xb8b4ab:0xe2e6e8,value)]
    })
  }
  function height(x,z){
    const y=base(x,m.start-z)
    if(x<left||x>right||z<near||z>far)return y
    function at(a,b,c){
      const u=x-a[0],v=z-a[2]
      const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2]
      const det=bx*cz-bz*cx
      const p=(u*cz-v*cx)/det,q=(v*bx-u*bz)/det
      if(p>=0&&q>=0&&p+q<=1)return a[1]*(1-p-q)+b[1]*p+c[1]*q
    }
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      const k=i*(cols+1)+j
      const a=pad[k],b=pad[k+1],c=pad[k+cols+1],d=pad[k+cols+2]
      const top=at(a,b,c)??at(d,c,b)
      if(top!==undefined)return Math.max(y,top)
    }
    return y
  }
  // Fit the sprung mass to its four tyre patches. Split the diagonal
  // residual across both axles, allowing the tyres to sink into slush.
  function park(at,halfTrack,halfBase){
    blockers.push({x:at.x,z:m.start-at.s,c:Math.cos(at.yaw),s:Math.sin(at.yaw),halfTrack,halfBase})
    m.origin(at)
    function tyre(x,z){
      const p=m.coords(x*halfTrack,0,z*halfBase)
      return height(p[0],p[2])
    }
    const a=tyre(-1,-1),b=tyre(1,-1),c=tyre(-1,1),d=tyre(1,1)
    const roll=(b+d-a-c)/(4*halfTrack),pitch=(c+d-a-b)/(4*halfBase)
    const h=(a+b+c+d)*.25-.014-Math.abs(a+d-b-c)*.25
    m.origin({...at,h},roll,pitch)
  }
  return {height,park,cover,occlusion}
}

// The blade leaves small, dirty broken ridges along the outer limit
// of the lay-by. There are two openings for access to the upper bays.
export function ploughedEdge(m,line,lot){
  const r=rng(71232)
  const inner=u=>8.523+.176*noise(u*.59,4.5)
  const bank=u=>Math.max(band(1332,1334,1343,1345,u),band(1348,1349.4,1355,1357,u),
    band(1360.5,1361.7,1364,1364.7,u))
  const crest=u=>bank(u)*(.144+.22*noise(u*.62,3.8)**2+.139*noise(u*1.14,.688))
  const rows=163
  m.grid(rows,6,P.firn,(i,j)=>{
    const u=1332+32.7*i/rows,a=(j-3)/3
    const b=noise(u*.78+a*.9,4.71)
    const off=inner(u)+a*(.39+.203*b)+.074*(r()-.5)
    const q=besideLane(line.at(u+.089*(r()-.5)),off)
    const z=m.start-q.s
    const foot=lot.height(q.x,z),shoulder=Math.max(foot,q.h-.19)
    const top=(crest(u)+shoulder-foot)*(.775+.356*b+.34*(r()-.5))
    const h=foot+top*(1-a*a)-.088*Math.abs(a)**3-.093*(1-bank(u))
    const tint=dim(j<2?0xbab2a5:0xedefef,(.89+r()*.22)*(1-a*a*.38))
    return [[q.x,h,z],u-1332,off,tint]
  })
  for(let i=0;i<93;i++){
    const u=1332+32.7*r()
    if(bank(u)<.6)continue
    const at=besideLane(line.at(u),inner(u)-.489*r())
    const surface=lot.height(at.x,m.start-at.s)
    at.h=Math.max(surface,at.h-.17)+crest(u)*.284
    m.origin(at)
    const radius=.055+.163*r()**1.41
    const dirt=.648+.385*r(),phase=r()*.83
    m.rings(2,5,P.firn,radius*3.26,(t,a)=>{
      const w=radius*(1-t**2.6)*(.81+.49*r())
      const h=radius*(1.091-2.31*(1-t)**1.73+(t<1?.28*(r()-.5):0))
      return [w*Math.cos(a+phase)-.16*h,h,1.37*w*Math.sin(a+phase),dim(0xe3e1db,dirt*(.52+.48*t))]
    })
  }
}
