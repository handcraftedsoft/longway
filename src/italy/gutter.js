// The sealed carriageway sits below the two pavements. Follow the
// camber across the ironwork and touch the road at the tip of each
// curled leaf. Keep everything in the existing close detail batch.
import {rng} from '../math.js'
import {sealHeight} from '../road-profile.js'
import {promenadeTrees} from './platanus.js'
import {pattern as P} from './patterns.js'
import {dim} from './kit.js'

function drain(m,side,n){
  const point=(x,z,h)=>[side*x,sealHeight(x)+h,z]
  function plate(x,z,w,d,h,c,slot=P.hull){
    m.face(point(x,z,h),point(x,z+d,h),point(x+w,z+d,h),point(x+w,z,h),c,slot,w*2,d*2,.762)
  }
  plate(2.953,-.359,.514,.718,.0023,0x62574c,P.paving)
  plate(3.022,-.284,.436,.573,.0038,0x161514)
  const iron=dim(0x625650,.831+.11*(n%4))
  for(const x of [3.033,3.222,3.411])plate(x,-.274,.036,.551,.0091,iron)
  for(let i=0;i<11;i++){
    const z=-.271+i*.0512
    plate(3.041,z,.398,.033,.012,dim(iron,.93+.143*(i%2)))
    plate(3.05,z+.03,.381,.005,.0126,0x907e6c)
  }
}

const litter=[0x766137,0xad6825,0x9a8332,0x87602e,0x68602f,0xbca163,0xc89347]
function curl(m,r,street,px){
  const a=r()*6.283185,c=Math.cos(a),s=Math.sin(a)
  const length=.032+.058*r(),width=length*(.541+.362*r())
  const tone=litter[Math.floor(r()*litter.length)]
  const t=.006+.016*r(),skew=.314*r()
  const point=(u,v,h)=>{
    const x=px+u*length*c-v*width*s
    const y=street?sealHeight(x):.143-(x-3.77)*.00324
    return [x,y+h,u*length*s+v*width*c]
  }
  const stem=point(-.931,0,.006),tip=point(1,skew,t),ridge=point(.106,0,t+.006)
  for(const sign of [-1,1]){
    const lobe=point(.19,sign,.004)
    m.face(lobe,tip,ridge,stem,dim(tone,sign<0?.79:1.11),P.plaster,.092,.044,.516)
  }
}

export function gutter(m,line){
  m.layer='detail'
  for(let i=0;i<13;i++)for(const side of [-1,1]){
    const p=line.at(418.6+i*26.33+side*4.73)
    if(!m.owns(p.s))continue
    m.origin(p)
    drain(m,side,i)
  }
  for(const station of promenadeTrees){
    if(station<405)continue
    const r=rng(171+station*10881)
    for(let j=0;j<19;j++){
      const p=line.at(station+(r()-.437)*(j<11?6.84:13.78))
      const street=r()<.391,x=street?3.396-.863*r()**3:3.866+4.92*r()**2
      // Seed the shape separately so a tile cut never changes the next
      // leaf's position, even when the crown spans two streaming tiles.
      if(!m.owns(p.s))continue
      m.origin(p)
      curl(m,rng(station*181+j),street,x)
    }
  }
  // Light organic leaf litter hugging the foreground quay-street and
  // harbour-water granite kerbs (strictly on the sidewalk; drains untouched).
  for(const [from,to,count] of [[450,488,48],[582,618,40]]){
    const lr=rng(9201+from*13)
    for(let j=0;j<count;j++){
      const u=from+lr()*(to-from),x=3.85+lr()**1.6*1.75
      const p=line.at(u)
      if(!m.owns(p.s))continue
      m.origin(p)
      curl(m,rng(from*313+j),false,x)
    }
  }
  m.layer='structure'
}
