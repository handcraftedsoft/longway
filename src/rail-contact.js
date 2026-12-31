// Survey each physical beam as a finite parallelogram. At a terminal
// the bonnet or boot reaches the end face well before the car centre.
import {route} from './route.js'
import {lamps,alleys,firstStep,parking,parkedSize} from './italy/street-sites.js'
import {railOffset,railEnd,barrier} from './barrier.js'
import {bridgeCentre,channelEdge,deckEdge,parapet,guide,wingLength} from './bridge-profile.js'
import {beside,mouth,lanePosition,railCount,terminalDrop,path} from './turnoffs.js'
import {lakeWalls,pavement,quayWidth,balustrade,supported} from './italy/berths.js'

const {abs,cos,sin,hypot,floor,max,min}=Math
const surveys=new Map()
const branches=[new WeakMap(),new WeakMap()]

function chord(a,b,w,h=0){
  const dx=(b.x-a.x)*.5,ds=(b.s-a.s)*.5
  const len=hypot(dx,ds),span=hypot(w,h)
  return {x:a.x+dx,s:a.s+ds,dx,ds,w,h,tx:ds/len,ts:-dx/len,ex:-h/span,es:w/span}
}

// Fixed civil works with identical geometry on every lap.
function bridgeRails(c){
  if(surveys.has(c))return surveys.get(c)
  const rows=[]
  for(let d=c.from-wingLength;d<c.to+wingLength;d+=2){
    const row=[],deck=d>=c.from&&d<c.to
    const left=route(d).x,right=route(d+2).x
    function block(start,end,width){
      const w=width*.5
      row.push(chord({x:left+start+w,s:d},{x:right+end+w,s:d+2},w))
    }
    for(const k of [-1,1]){
      const width=deck&&c.arches?deckEdge-parapet:.23
      block(guide(c,d,k),guide(c,d+2,k),k*width)
    }
    if(c.walk&&deck){
      const x=bridgeCentre+channelEdge(c,-1)
      block(x,x,.307)
    }
    rows.push(row)
  }
  surveys.set(c,rows)
  return rows
}

function sideRails(line,compact){
  const cache=branches[Number(compact)]
  if(cache.has(line))return cache.get(line)
  const rows=[],winter=line.turn.id==='pass'
  function beam(from,to,x0,x1,w){
    const a=line.at(from),b=line.at(to),yaw=(a.yaw+b.yaw)*.5
    const rail=chord(lanePosition(a,x0),lanePosition(b,x1),w*cos(yaw),w*sin(yaw))
    for(let i=floor(from/4);i<=floor(to/4);i++)(rows[i]??=[]).push(rail)
  }
  for(const [start,end,k] of line.rails){
    const n=railCount(start,end,winter),step=(end-start)/n
    const drop=i=>winter?terminalDrop(i,n):0
    for(let i=0;i<n;i++){
      const a=drop(i),b=drop(i+1)
      // The pass terminals roll down into the snow. Cut each chord at
      // bumper clearance, before it disappears below the road datum.
      const f=a>.58?(a-.58)/(a-b):0,t=b>.58?(a-.58)/(a-b):1
      const x=phase=>k*(4.19+.376*min(.58,phase))
      beam(start+(i+f)*step,start+(i+t)*step,x(a),x(b),winter?.052:.048)
    }
  }
  if(!winter){
    for(const [start,stop,x,w] of lakeWalls){
      const n=Math.ceil((stop-start)/(compact?3.6:x<0?2.5:2.4)),step=(stop-start)/n
      for(let i=0;i<n;i++)beam(start+i*step,start+(i+1)*step,x,x,w)
    }
    for(let u=pavement.from;u<pavement.to;u+=3){
      const edge=balustrade(u,compact)?-.273:!compact&&supported(u)?1.15:null
      if(edge!==null)beam(u,u+3,quayWidth(u)+edge,quayWidth(u+3)+edge,.055)
    }
  }
  cache.set(line,rows)
  return rows
}


// Main route W-beams are posted every four *survey* metres. Cache
// the short span of rail near the car, independently of the visible LOD.
const roadside=[]
function approaches(i){
  if(roadside[i])return
  const d=i*4,here=route(d),row=roadside[i]=[]
  if(here.crossing&&d>=here.crossing.from-wingLength&&d<here.crossing.to+wingLength)return
  for(const k of [-1,1]){
    if(!barrier(here,k))continue
    const turn=k>0&&beside(d,12,12)
    if(turn&&mouth(turn,d))continue
    function beam(a,b){
      const theta=Math.atan2(b.x-a.x,b.s-a.s)
      row.push(chord(a,b,.0885*cos(theta),-.0885*sin(theta)))
    }
    const start=lanePosition(here,railOffset*k),next=route(d+4)
    beam(start,lanePosition(next,railOffset*k))
    for(const dir of [-1,1]){
      if(barrier(dir<0?route(d-4):next,k))continue
      const base=dir>0?d+4:d
      let a=lanePosition(route(base),railOffset*k)
      for(let j=1;j<=4;j++){
        // Last chord sinks below the bumper at about 81% of its run.
        const {width,reach}=railEnd(min(j/4,.81))
        const b=lanePosition(route(base+dir*reach),width*k)
        beam(a,b)
        a=b
      }
    }
  }
}

// Unlike the road rails, the winter car park extends well beyond
// the branch coordinate system. Index these contacts in world metres
// so driving around to the far side never turns collision off.
const street=[new WeakMap(),new WeakMap()]
function streetBoxes(line,compact){
  const cache=street[Number(compact)]
  if(cache.has(line))return cache.get(line)
  const rows=new Map()
  function box(u,off,width,length,height,angle=0){
    const p=line.at(u),{x,s}=lanePosition(p,off)
    const c=cos(p.yaw+angle),a=sin(p.yaw+angle),dx=-a*length*.5,ds=c*length*.5
    const shape=chord({x:x-dx,s:s-ds},{x:x+dx,s:s+ds},c*width*.5,a*width*.5)
    shape.lo=p.h-.42
    shape.hi=p.h+height
    const range=abs(shape.ds)+abs(shape.h)+2.66
    for(let i=floor((s-range)/4);i<=floor((s+range)/4);i++){
      if(!rows.has(i))rows.set(i,[])
      rows.get(i).push(shape)
    }
  }
  if(line.turn.id==='harbour'){
    for(const {u,off} of lamps(compact))box(u,off,.27,.27,4)
    for(const u of alleys(compact)){
      // The first riser is kerb height. The next tread catches the
      // bumper. The stone walls of the full stairs start at the toe.
      box(u,-firstStep-1.91,3.4,1.62,2.4)
      if(!compact)for(const dz of [-.96,.96])box(u+dz,-firstStep-.68,1.95,.26,1.48)
    }
  }else if(!compact)for(const [u,off,yaw,,style] of parking){
    const {width,length}=parkedSize(style)
    box(u,off,width,length,1.42,yaw)
  }
  cache.set(line,rows)
  return rows
}
export function streetContact(v,r,half,compact){
  if(!r.branch&&!v.ground)return
  const id=r.branch||beside(r.s)?.id
  if(!id||compact&&id==='pass')return
  const at=lanePosition(r,v.offset)
  const row=streetBoxes(path(id,r.s),compact).get(floor(at.s/4))
  if(row)return against(v,r,half,[row],0,at,at.s,false)
}

export function contactRail(v,r,half,compact=false){
  if(v.ground&&(v.ground.below||v.ground.base<r.h-1.33||v.ground.base>r.h+1.05))return
  const c=r.crossing
  let rows,index
  if(r.branch){
    if(abs(v.offset)>18)return
    rows=sideRails(path(r.branch,r.s),compact)
    index=floor(r.u/4)
  }else if(c&&r.d>=c.from-wingLength-2.8&&r.d<=c.to+wingLength+2.8){
    const nose=-(v.chassis?.nose??-2),tail=v.chassis?.tail??2.04
    const room=(parapet-abs(v.offset-bridgeCentre))*cos(r.yaw)
    if(abs(v.offset)>8||room>half+max(nose,tail)*abs(sin(v.steer))+.08)return
    rows=bridgeRails(c)
    index=floor((r.d-c.from+wingLength)*.5)
  }else{
    if(abs(v.offset)>9)return
    rows=roadside
    index=floor(r.d/4)
    for(let i=max(0,index-2);i<=index+2;i++)approaches(i)
  }
  const at=lanePosition(r,v.offset)
  const deck=!r.branch&&c&&r.d>=c.from&&r.d<=c.to
  return against(v,r,half,rows,index,at,r.branch?at.s:r.d,deck)
}

function against(v,r,half,rows,index,at,station,deck){
  const nose=-(v.chassis?.nose??-2),tail=v.chassis?.tail??2.04
  const angle=r.yaw+v.steer,C=cos(angle),A=sin(angle)
  const length=(nose+tail)*.5,bias=(nose-tail)*.5
  const x=at.x-A*bias,s=station+C*bias,y=v.ground?.base??r.h
  let hit
  // Separating axes of the car and rail. Resolve the deepest contact
  // first so that an internal joint cannot become a phantom end face.
  for(let i=max(0,index-2);i<=min(rows.length-1,index+2);i++){
    if(!rows[i])continue
    for(const rail of rows[i]){
      if(rail.lo!==undefined&&(y+.22>rail.hi||y+1.25<rail.lo))continue
      const dx=rail.x-x,ds=rail.s-s
      let depth=Infinity,nx,ns
      const axis=(u,w)=>{
        const distance=u*dx+w*ds
        const body=half*abs(C*u+A*w)+length*abs(C*w-A*u)
        const overlap=body+abs(rail.w*u+rail.h*w)+abs(rail.dx*u+rail.ds*w)-abs(distance)
        if(overlap<=1e-8)return false
        if(overlap<depth){
          depth=overlap
          nx=distance<0?-u:u
          ns=distance<0?-w:w
        }
        return true
      }
      if(!axis(rail.ex,rail.es)||!axis(rail.tx,rail.ts)||!axis(C,A)||!axis(-A,C))continue
      if(!hit||depth>hit.depth){
        const side=nx<0?-1:1
        const a=deck?side*sin(v.steer):A*nx-C*ns
        const b=deck?side*cos(v.steer):C*nx+A*ns
        hit={depth,nx,ns,a,b,tip:a<0?nose:tail}
      }
    }
  }
  return hit
}
