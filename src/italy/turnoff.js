import {band,smooth,route} from '../route.js'
import {besideLane} from './kit.js'
import {pattern as P} from './patterns.js'

export {apron,apronWidth} from '../road-profile.js'

// The outside of the slip intersects the main centreline + 3.421 m
// at +5.8 m. Its inside edge reaches the same seam at +42.5 m.
// The wide vehicle/rail exclusion must continue beyond the paint.
export function forkPaint({line,start},{road,slip}){
  if(!road?.state||!slip?.state||line.turn.id!=='harbour')return
  const returning=start>line.from
  // The return bend is slightly tighter than the opening Y. Its
  // inside line meets the trunk 39 m before the end of the survey.
  const nose=returning?39:42
  for(let i=0;i<road.uv.length/2;i++){
    const x=road.uv[i*2]
    if(x<=0||road.state[i*4+3]>=0)continue
    const station=start-road.p[i*3+2]
    const d=returning?line.to-station:station-line.from
    if(d< -12||d>74)continue
    road.state[i*4+3]=-band(6,8,nose,nose+2,d)
    if(x>=3.25&&d>=0&&d<=46){
      // Follow the opening slip all the way to the last visible
      // fragment. Release the flare inside the shared pavement.
      const open=Math.min(8,Math.max(0,d))
      const startFlare=.00407*open*open*smooth(11,8,d)
      const exitFlare=.14*smooth(4,0,Math.abs(d-nose))
      road.state[i*4+1]=-startFlare-exitFlare
    }
  }
  // The slip is already clipped at the shared seam. Its outer edge,
  // broken centre and finally the inside edge emerge independently.
  for(let i=0;i<slip.uv.length/2;i++){
    const u=slip.uv[i*2+1]
    if((returning?line.length-u:u)<85)slip.state[i*4+3]=0
  }
}

export function portSign(m,line,ground){
  const point=line.at(28.72)
  if(!m.owns(point.s))return
  m.origin(besideLane(point,7.62,0,-.419))
  const h=.994,w=3.02,height=1.16
  for(const side of [-1,1]){
    const x=w*.311*side
    m.frustum(x,-.85,-.069,.036,.036,h+height+.74,1,0xa6a6a1,0,8)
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
