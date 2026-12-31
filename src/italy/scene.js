// Only imported in the terrain worker as the distant junction enters
// the staging corridor. All output buffers transfer without cloning.
import {frame,TILE} from '../route.js'
import {footing} from '../footing.js'
import {gardens} from './gardens.js'
import {marina} from './marina.js'
import {promenade} from './promenade.js'
import {palazzi,mountainside} from './palazzi.js'
import {guardrail,signBack} from './guardrail.js'
import {forkPaint,portSign} from './turnoff.js'
import {cutbank,outcrops} from './cutbank.js'
import {railCount} from '../turnoffs.js'
import {lakeWalls} from './berths.js'
import {windrows} from './windrows.js'
import {refuge} from './refuge.js'
import {masonry,besideLane,dim} from './kit.js'
import {pattern as P} from './patterns.js'
export {earthworks,slip} from './earthworks.js'

const white=0xffffff,steel=0x9ca1a1
function panel(m,p,off,bottom,w,h,cell,rotation=0,posts=2){
  if(!m.owns(p.s))return
  m.origin(besideLane(p,off,0,rotation))
  const top=bottom+h
  for(let i=0;i<posts;i++){
    const x=(i-(posts-1)/2)*w*.62
    m.box(x,(top-2.1)*.5,-.079,.062,top+1.92,.065,steel,0,0,.72,'u')
  }
  m.box(0,bottom+h*.5,0,w,h,.064,0x93958e,0,0,1,'f')
  m.front(0,bottom+h*.5,.032,w,h,white,cell)
  if(m.winter)signBack(m,bottom,w,h,posts)
}

function wayfinding(m,{line,pass},ground){
  // A paired advance and gore sign; the latter sits on the outside
  // of the chosen lane where both roads are easy to distinguish.
  panel(m,frame(line.from-150),5.95,1.35,3.16,1.35,pass?P.torri:P.porto,-.19)
  if(pass)panel(m,line.at(20),5.46,1.32,2.87,1.16,P.passExit,-.29)
  else portSign(m,line,ground)
  if(!pass){
    panel(m,line.at(351),5.97,1.41,2.83,.74,P.arrival,-.18)
    panel(m,line.at(817),-5.3,1.45,2.8,.72,P.arrival,Math.PI+.18)
    return
  }
  panel(m,line.at(1341),10.36,1.27,2.69,1.83,P.summit,-.21)
  panel(m,line.at(1398),-6.43,1.37,2.69,1.83,P.summit,Math.PI+.23)
  for(const [u,sign] of [[471,-1],[868,1],[1877,1],[2273,-1]]){
    panel(m,line.at(u-106),4.86,1.38,1.12,1.12,P.hairpin,-.29,1)
    for(const d of [-49,-18,13,44]){
      const at=u+d
      panel(m,line.at(at),sign*5.09,.81,2.21,.627,sign===1?P.left:P.right,-sign*.54)
    }
  }
}
// On the compact tier retain both stone faces and the iron handrail.
// Endpoints follow the road normal so adjoining spans meet on a grade.
function compactWalls(m,line){
  m.layer='structure'
  for(const [from,to,x,w] of lakeWalls){
    const top=x>0?.48:1.10
    const count=Math.ceil((to-from)/3.6)
    const stations=[]
    let a=line.at(from)
    for(let i=1;i<=count;i++){
      const b=line.at(from+(to-from)*i/count)
      if(m.owns((a.s+b.s)*.5)){
        if(!stations.length)stations.push(a)
        stations.push(b)
        m.origin(a)
        m.box(x,top+.288,0,.071,.58,.071,0x262d2a,0,1,.8,'tu')
      }
      a=b
    }
    if(!stations.length)continue
    // A shared strip per exposed face, hard edges at the coping. The
    // solid stone base has no underside or top beneath the cap.
    function part(lo,hi,radius,tint,base=false){
      const ring=[[-radius,lo],[-radius,hi],[radius,hi],[radius,lo]]
      const coords=(p,j)=>{
        m.origin(p)
        const [d,y]=ring[j%4]
        return m.coords(x+d,y,0)
      }
      for(const j of base?[0,2]:[0,1,2,3]){
        m.grid(stations.length-1,1,0,(i,k)=>[coords(stations[i],j+k),i,k,
          j===1?tint:dim(tint,ring[(j+k)%4][1]===lo?.68:.94)])
      }
      const start=stations[0],end=stations.at(-1)
      if(start.u===from)m.poly(...[3,2,1,0].map(j=>coords(start,j)),tint)
      if(end.u===to)m.poly(...[0,1,2,3].map(j=>coords(end,j)),tint)
    }
    part(-1.15,top-.09,w-.035,0xa59b8a,true)
    part(top-.09,top,w,0xc3b8a4)
    part(top+.533,top+.6,.033,0x262d2a)
  }
}
function guard(m,line,pass){
  if(!pass&&m.compact)compactWalls(m,line)
  // W-beams follow the actual downhill edge, changing hands as the
  // road turns back on itself. Keep the inside of a bend low.
  const silver=0xb1b6b6
  const pole=(p,d,sign)=>{
    const x=d+sign*.118
    m.origin(p)
    if(m.compact){
      m.front(x,-.192,0,.12,1.92,0x837d70,0,1,1,.64)
      m.face([x,-1.15,-.054],[x,-1.15,.054],[x,.768,.054],[x,.768,-.054],0x827d74,0,1,1,.64)
      m.front(x,.695,.061,.075,.126,sign>0?0xcf3516:0xf5f2e7)
      return
    }
    m.box(x,-.192,0,.111,1.916,.09,0x837d70,0,0,.65,'u')
    m.box(x,.695,.07,.069,.125,.027,sign>0?0xcc3515:0xf5f2e7)
  }
  function rail(a,b,sign,i){
    if(!m.owns((a.s+b.s)/2))return
    const d=4.18*sign
    if(m.compact){
      // A rolled steel barrier seen almost edge-on. Preserve the
      // highlight on the top fold and the darker face of the web.
      m.grid(1,2,0,(i,j)=>{
        m.origin(i?b:a)
        const h=[.43,.659,.747][j],lip=j===1?-.032:.033
        return [m.coords(d+sign*lip,h,0),i,j*.5,[0x756f66,0x999b98,0xd9d9cf][j]]
      })
      if(i%2===0)pole(a,d,sign)
      return
    }
    const section=p=>{
      m.origin(p)
      return [[.43,.018],[.537,-.038],[.595,.021],[.692,-.028],[.747,.045]]
        .map(([y,x])=>m.coords(d+x*sign,y,0))
    }
    const A=section(a),B=section(b)
    for(let j=0;j<4;j++)m.poly(A[j],B[j],B[j+1],A[j+1],j===1||j===3?silver:0x82888b)
    pole(a,d,sign)
  }
  m.layer='trim'
  for(const [start,stop,sign] of line.rails){
    const n=railCount(start,stop,m.winter)
    if(m.winter){
      guardrail(m,line,sign,start,stop,n)
      continue
    }
    let a=line.at(start)
    for(let i=0;i<n;i++){
      const b=line.at(start+(i+1)*(stop-start)/n)
      rail(a,b,sign,i)
      a=b
    }
  }
  for(let u=92;u<line.length-84;u+=pass?26:21){
    const p=line.at(u)
    if(!m.owns(p.s)||(pass?u>1283&&u<1444:u>327&&u<824))continue
    m.origin(p)
    for(const side of [-1,1]){
      if(pass){
        const x=side*(m.winter?4.99+.166*Math.sin(u):4.51)
        const height=m.winter?1.634+.089*Math.sin(u*1.81):1.978
        if(m.winter){
          m.frustum(x,-1.09,0,.024,.024,height+.711,.93,0xf0822f,0,6)
          m.frustum(x,height-.619,0,.023,.023,.619,1,white,P.pole,6)
          m.frustum(x,height,0,.025,.025,.028,0,0x402517,0,6)
        }else{
          for(const [b,t,dye,slot] of [[-1.237,1.054,0xe77527,0],[1.054,1.648,white,P.pole]]){
            m.front(x,(b+t)*.5,0,.057,t-b,dye,slot)
            m.face([x,b,-.029],[x,b,.029],[x,t,.029],[x,t,-.029],dye,slot)
          }
        }
      }else{
        m.box(4.6*side,.1,0,.125,1.67,.1,0xe3dbbe,0,0,.54,'u')
        m.front(4.6*side,.802,.051,.123,.234,0x202126)
        m.front(4.6*side,.81,.054,.077,.112,side>0?0xc83213:white)
      }
    }
  }
  m.layer='structure'
}
export function scene(grade,compact,tile){
  const m=masonry(grade,compact)
  const ground=grade.pass?null:footing(tile.ground,tile.id)
  wayfinding(m,grade,ground)
  guard(m,grade.line,grade.pass)
  if(grade.pass){
    windrows(m,grade.line,tile)
    if(!compact){
      cutbank(m,tile)
      outcrops(m,tile,grade)
    }
    refuge(m,grade.line,tile)
  }
  else{
    if(m.owns(grade.line.from)||m.owns(grade.line.to))forkPaint(grade,tile)
    palazzi(m,grade.line,ground)
    gardens(m,grade.line,ground,tile)
    promenade(m,grade.line)
    marina(m,grade.line)
  }
  return m.finish()
}

// Houses across the inlet use the unmodified terrain. No slip or road
// grading is necessary on this side of the waterfall.
export function hillside(tile){
  const m=masonry({start:tile.id*TILE})
  mountainside(m,footing(tile.ground,tile.id))
  return m.finish()
}
