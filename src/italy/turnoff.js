import {band,smooth,route} from '../route.js'
import {besideLane} from './kit.js'
import {pattern as P} from './patterns.js'

// A paved fan outside the right edge gives turning traffic a little
// extra shoulder by the sign. Keep both surveyed centrelines intact.
// Skew the flare towards the entrance. A single peak avoids a
// second bend in the painted margin as it rejoins the narrow lane.
export const apron={start:0,span:48,width:2.14,skew:.38}
export function apronWidth(u){
  const t=(u-apron.start)/apron.span
  if(t<=0||t>=1)return 0
  // A raised cosine leaves both ends tangent to the seal with
  // finite curvature. The early peak follows the outside of the turn.
  const phase=t*(1+apron.skew*(1-t))
  return apron.width*Math.sin(Math.PI*phase)**2
}

// The flare carries the outer stripe across the main seal near
// the first three metres. Its inside edge reaches the same seam at +42.5 m.
// The wide vehicle/rail exclusion must continue beyond the paint.
export function forkPaint({line,start},{road,slip}){
  if(!road?.state||!slip?.state||line.turn.id!=='harbour')return
  for(let i=0;i<road.uv.length/2;i++){
    const x=road.uv[i*2]
    if(x<=0||road.state[i*4+3]>=0)continue
    const d=start-road.p[i*3+2]-line.from
    if(d< -12||d>74)continue
    road.state[i*4+3]=-band(6,8,42,44,d)
    if(x>=3.25&&d>=0&&d<=46){
      // The branch axis departs from the main road quadratically.
      // The two cross sections are staggered. Average over the
      // overlap to carry the slip's outer shoulder across the join.
      const open=Math.min(8,d),release=smooth(11,8,d)
      const u=1.04*open
      const fan=(apronWidth(u-.35)+apronWidth(u+.35))*.5
      const startFlare=.00407*open*open*release
      const exitFlare=.14*smooth(4,0,Math.abs(d-42))
      road.state[i*4+1]=-startFlare-exitFlare
      // Negative Z is the shoulder on top of the centreline flare.
      // Positive Z belongs to tunnels, which never overlap a junction.
      if(fan*release>0)road.state[i*4+2]=-fan*release
    }
  }
  // The slip is already clipped at the shared seam. Its outer edge,
  // broken centre and finally the inside edge emerge independently.
  for(let i=0;i<slip.uv.length/2;i++)if(slip.uv[i*2+1]<85)slip.state[i*4+3]=0
}

const board={u:27.48,offset:6.527,rotation:-.37,width:2.654,height:1.082}

// The cut back from the sealed shoulder is widest beside the tourist
// board. Verge crews can reach both sockets. The broken edge lets the
// longer seed heads return further down the bank.
export function grassStature(u,off,clump){
  const along=Math.abs(u-board.u)
  if(off<=0||along>=board.width+1.62)return 1
  const hem=off-board.offset+.39*(clump-.5)
  const verge=1-smooth(.88,2.086,hem)
  const cut=1-smooth(board.width*.58,board.width+1.62,along)
  return 1-cut*verge*(.76-.168*clump)
}

export function portSign(m,line,ground){
  const point=line.at(board.u)
  if(!m.owns(point.s))return
  m.origin(besideLane(point,board.offset,0,board.rotation))
  const h=1.033,{width:w,height}=board
  for(const side of [-1,1]){
    const x=w*.311*side
    m.frustum(x,-.85,-.069,.043,.043,h+height+.74,1,0x8c8980,0,8)
    if(m.compact)continue
    const [X,Y,Z]=m.coords(x,0,-.069)
    const s=m.start-Z
    const socket=ground?ground(s,X-route(s).x).y-Y:0
    m.frustum(x,socket-.124,-.069,.061,.061,.183,.86,0x84847c,0,8)
    for(const y of [h+.153,h+height-.153]){
      m.box(x,y,-.064,.157,.083,.096,0x949286,0,0,.74,'f')
      m.front(x,y,.037,.018,.018,0xa89f8b)
    }
  }
  m.box(0,h+height*.5,0,w,height,.064,0x99988f,0,0,1,'f')
  m.front(0,h+height*.5,.032,w,height,0xffffff,P.portExit)
  if(!m.compact)signChannels(m,h,w,height)
}
function signChannels(m,h,w,height){
  for(const y of [h+.153,h+height-.153])m.box(0,y,-.05,w-.08,.061,.034,0x92968a,0,0,.73,'f')
}
