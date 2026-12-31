// Civil structures are built with the terrain tile. All dimensions in
// metres. An arch, a pier or a coping stone belongs to exactly one tile,
// including where a skew bridge crosses a floating origin.
import {TILE,LENGTH,crossings,hash,mix,smooth} from './route.js'
import {masonry,dim} from './italy/kit.js'
import {sealHeight} from './road-profile.js'
import {approaches} from './bridge-hardware.js'
import {shadowPositions} from './stone-shadows.js'
import {girder,deckStation,columnOffset,columnRadius,columnSeat,padAcross,padAlong,pierOutline,bridgeCentre,deckEdge,channelEdge,wingLength,throatLength,guide,bridgeKerb,kerbTop,footwayTop,parapet,bridgePlan,jointProfile} from './bridge-profile.js'

const {abs,ceil,floor,min,max,hypot,sin,cos}=Math
const WALL=0,DRESS=1,METAL=2,RUBBER=3,GLASS=4,CAST=6
const stones=[0xb4a692,0xa89b88,0xc4b9a5,0xaaa89e,0xb4aa9c]
const ashlar=s=>stones[floor(hash(s)*stones.length)]

export function bridges(id,compact=false){
  const start=id*TILE,base=LENGTH*floor(start/LENGTH)
  const first=start-base
  const c=crossings.find(c=>c.from-throatLength<first+TILE&&c.to+throatLength>=first)
  if(!c)return []
  const {bearings,joints}=bridgePlan(c)
  // Pale river cobble in the valley, grey dolomite in the snow,
  // iron-stained gneiss among the forest cliffs.
  const wall=c.gorge?0x857f72:c.water>10?0x98948b:0xa39781
  const m=masonry({start},compact)
  m.layer='bridge'
  function finish(){
    const parts=m.finish()
    // Opaque casters need the same triangles but can share positions
    // across hard edges, mortar, UV seams and painted steel faces.
    if(!compact)for(const {data} of parts){
      const shadow=shadowPositions(data.p,data.idx)
      if(shadow)data.shadowIndices=shadow
    }
    return parts
  }
  const owns=s=>m.owns(s+base)
  approaches(m,c,base,owns)
  m.origin({x:0,h:0,s:start,yaw:0})
  const left=channelEdge(c,-1),right=channelEdge(c,1)
  // Match the two-metre seal chords even at the crown of a hump.
  const cache=new Map()
  function centre(s){
    if(cache.has(s))return cache.get(s)
    const r=deckStation(s)
    cache.set(s,r)
    return r
  }
  function at(s,x,y){
    const r=centre(s)
    return [r.x+bridgeCentre+x,r.h+y,first-s]
  }
  // Four corners in front-face order. UVs are in metres.
  const face=(a,b,d,e,color,slot=DRESS,u=1,v=1,shadow=1)=>m.poly(a,b,d,e,color,slot,u,v,shadow)
  function course(a,b,lo,hi,bottom,top,tint,slot=DRESS,shade=.83,caps=true){
    const l=at(a,lo,bottom),r=at(a,hi,bottom),L=at(b,lo,bottom),R=at(b,hi,bottom)
    const p=at(a,lo,top),q=at(a,hi,top),P=at(b,lo,top),Q=at(b,hi,top)
    const run=hypot(b-a,centre(b).x-centre(a).x),h=top-bottom
    // Keep beds and drip marks continuous through the two-metre
    // deck chords and across the boundary of the owning tile.
    if(slot===CAST){
      // Map all faces in metres from the abutment. Use signed runs
      // on the return face so the aggregate meets on both sides.
      const start=a-c.from,len=b-a
      m.poly(r,R,Q,q,tint,slot,len,h,shade,bottom,start)
      m.poly(L,l,p,P,tint,slot,-len,h,shade,bottom,start+len)
      m.poly(p,q,Q,P,tint,slot,hi-lo,len,1,start,lo)
      m.poly(l,L,R,r,dim(tint,.66),slot,len,hi-lo,1,lo,start)
    }else if(slot===WALL){
      for(const side of [-1,1])m.grid(1,1,slot,(i,j)=>{
        const s=(side>0?j:1-j)?b:a
        const y=i?top:bottom
        return [at(s,side>0?hi:lo,y),s-c.from,y,dim(tint,i?1:shade)]
      })
    }else{
      face(r,R,Q,q,tint,slot,run,h,shade)
      face(L,l,p,P,tint,slot,run,h,shade)
    }
    if(slot!==CAST){
      face(p,q,Q,P,tint,slot,hi-lo,run)
      face(l,L,R,r,dim(tint,.66),slot,run,hi-lo)
    }
    if(caps){
      face(l,r,q,p,tint,slot,hi-lo,h,shade)
      face(R,L,P,Q,tint,slot,hi-lo,h,shade)
    }
  }
  // The steel nosings follow the crown rather than floating above the
  // downhill lane. The elastomer in the middle is below both lips.
  for(const s of joints){
    if(!owns(s))continue
    for(const side of [-1,1]){
      for(let i=1;i<jointProfile.length;i++){
        let [a,y]=jointProfile[i-1],[b,h]=jointProfile[i]
        if(side<0)[a,b,y,h]=[-b,-a,h,y]
        for(const [l,r] of [[-bridgeKerb,-bridgeCentre],[-bridgeCentre,bridgeKerb]]){
          const p=(d,x,v)=>at(s+d,x,sealHeight(x+bridgeCentre)+v)
          face(p(a,l,y),p(a,r,y),p(b,r,h),p(b,l,h),i===1?0x2d2924:i===2?0x655e51:0x756c5b,
            i===1?RUBBER:METAL,r-l,b-a)
        }
      }
    }
  }
  // Approach wings and the low double rail share a contact survey.
  // Bend a rolled W profile along the two-metre chords. Show the posts,
  // return on the top of the beam and retroreflectors from both banks.
  const concrete=0xb5afa7
  const profile=compact?[[.076,.409],[0,.556],[.064,.724]]:
    [[.116,.414],[.051,.414],[0,.471],[.067,.561],[0,.645],[.061,.722],[.13,.722]]
  const approach=c.from-wingLength,exit=c.to+wingLength
  // Roll the galvanised sheet back around the post. The nose stops at
  // the end of the same 230 mm wide beam used by the collision survey.
  function terminal(rail,s,k,dir){
    const edge=(along,x,y)=>rail(s+dir*along,x,y)
    const bend=[[.425,0],[.115,0],[.041,.024],[0,.088],[0,.142],[.041,.206],[.115,.23],[.316,.23]]
    if(dir*k<0)bend.reverse()
    const cap=edge(.192,.115,.751)
    for(let i=1;i<bend.length;i++){
      const a=bend[i-1],b=bend[i]
      const p=edge(...a,.751),q=edge(...b,.751)
      face(edge(...a,.385),edge(...b,.385),q,p,0xb2b9b9,METAL,1,1,.72)
      face(p,q,cap,null,0xc4c8c7,METAL)
    }
    // Amber retroreflector on the flat face of the folded end.
    const [x,y,z]=edge(.006,.115,.581)
    m.box(x,y,z,.071,.194,.024,0xffb035,GLASS)
  }
  function post(rail,s,k,on,marker){
    const foot=rail(s,.154,on?.093:-.79)
    m.beam(foot,rail(s,.154,on?.82:.778),.131,on?0xc5c2b6:0x786b5c,on?METAL:DRESS,.163)
    if(!compact){
      const [x,y,z]=rail(s,.154,on?.19:.734)
      m.box(x,y,z,on?.249:.148,.037,on?.242:.181,0xa2a4a2,METAL)
      const bolt=rail(s,-.009,on?.767:.561)
      m.box(...bolt,.033,.044,.044,0x656256,METAL)
    }
    if(marker){
      const [x,y,z]=rail(s,.115,.799)
      m.box(x,y,z,.112,.198,.075,0xf9f8e9,5)
      m.box(x,y+.02,z,.09,.086,.081,k>0?0xf2f0da:0xd0231c,GLASS)
    }
  }
  for(let a=approach;a<exit;a+=2){
    const on=a>=c.from&&a<c.to
    if(!owns(a)||on&&c.arches)continue
    const b=a+2
    for(const k of [-1,1]){
      const rail=(s,d,y)=>at(s,guide(c,s,k)-bridgeCentre+k*d,y)
      if(!on){
        const start=a===approach?a+.16:a,end=b===exit?b-.16:b
        const [p,q]=k>0?[end,start]:[start,end]
        for(let j=1;j<profile.length;j++){
          const [dx,y]=profile[j-1],[xx,yy]=profile[j]
          const col=j%2?0xc2c8c9:0xa9adb1
          face(rail(p,dx,y),rail(q,dx,y),rail(q,xx,yy),rail(p,xx,yy),col,METAL)
        }
        face(rail(q,.134,.414),rail(p,.134,.414),rail(p,.134,.722),rail(q,.134,.722),0x939996,METAL)
        // The outer supports belong to the final two-metre chord,
        // including when a tile ends at the terminal.
        if(a===approach||b===exit){
          const dir=a===approach?1:-1,s=dir>0?a:b
          terminal(rail,s,k,dir)
          post(rail,s+dir*.323,k,false,false)
        }
      }else{
        m.beam(rail(a,.061,.767),rail(b,.061,.767),.13,0xe4e1d4,METAL,.112)
        m.beam(rail(a,.053,.454),rail(b,.053,.454),.101,0xd2d1c7,METAL,.096)
      }
      if(a!==approach&&((a-c.from)%4===0||!compact&&on))post(rail,a,k,on,(a-c.from)%12===0)
    }
    if(!on)continue
    const end=a===c.from||b===c.to
    course(a,b,-deckEdge,deckEdge,girder.slab,-.031,concrete,CAST,.79,end)
    for(const k of [-1,1]){
      course(a,b,k<0?-deckEdge:bridgeKerb,k<0?-bridgeKerb:deckEdge,-.17,kerbTop,0xcac8bd,CAST,.73,end)
      const x=k*girder.axis
      course(a,b,x-.22,x+.22,-1.168,-.409,0x817f78,CAST,.73,end)
      course(a,b,x-girder.flange,x+girder.flange,girder.bottom,-1.061,0x9d9b94,CAST,.82,end)
    }
  }
  if(!c.arches){
    // Expansion bearings, twin columns and a cap beam. The end
    // diaphragm continues below the gravel at each abutment.
    for(const s of bearings){
      if(!owns(s))continue
      const level=c.water-centre(s).h
      if(s===c.from||s===c.to){
        course(s-.74,s+.74,-deckEdge,deckEdge,level-1.17,-.265,concrete,CAST)
      }else{
        course(s-.774,s+.774,-deckEdge,deckEdge,girder.cap,girder.bottom,0xa09d95,CAST)
        for(const k of [-1,1]){
          const [x,y,z]=at(s,k*columnOffset,level-4)
          const seat=columnSeat(c,s,k)
          if(seat!==null){
            const d=k*columnOffset
            course(s-padAlong,s+padAlong,d-padAcross,d+padAcross,
              level-4,seat-centre(s).h,0x928c80,CAST,.58)
          }
          // Smooth the column round its circumference, but keep the
          // concrete collar and the wet foundation as separate courses.
          // Glacial silt dries above a dark algae line. Follow low water
          // around the column, with a little extra splash on the upstream
          // side and mineral streaks bleeding out of the concrete above.
          function shaft(w,d,levels){
            const last=levels.length-1
            m.rings(last,compact?8:14,CAST,3,(j,a)=>{
              const [height,tint,scale=1,stain=0]=levels[Math.round(j*last)]
              const trail=sin(4*a+s)*cos(3*a+k)
              const wet=.046*sin(a)+.028*trail
              return [x-w*scale*sin(a),y+4+height+wet*stain,z+d*scale*cos(a),
                dim(tint,1+.053*trail+.024*cos(3*a+s))]
            })
          }
          shaft(.551,columnRadius,[[-4,0x57584b],[.51,0x777264],[.85,0x968f82,1,1],[-level-1.77,0x9c9789]])
          shaft(.594,.651,[[-4,0x464b44],[.13,0x4b5248,1,1],[.214,0x928e7c,1,1],[.31,0x797769]])
          shaft(.593,.651,[[.28,0x615f53],[.516,0x898477,.937]])
        }
      }
    }
    return finish()
  }
  // Each reinforced deck sits in a thin course of projecting limestone.
  // The kerb and the inside of the parapet are the collision survey.
  for(let a=c.from;a<c.to;a+=2){
    if(!owns(a))continue
    const b=a+2
    const end=a===c.from||b===c.to
    course(a,b,left,right,-.624,-.029,wall,WALL,.71,end)
    for(const k of [-1,1]){
      function strip(s,t,x,u,bottom,top,col,slot,shade,caps=false){
        course(s,t,k>0?x:-u,k>0?u:-x,bottom,top,col,slot,shade,caps)
      }
      const width=k<0?-left:right
      // Raised footway and outer coping on the old pass road.
      if(c.walk&&k<0){
        strip(a,b,deckEdge,width,-.058,footwayTop,0xada99e,DRESS,.77,end)
        strip(a,b,width-.262,width,.184,.881,wall,WALL,.59,end)
        strip(a,b,width-.307,width+.019,.863,.956,ashlar(a),DRESS,.8,end)
      }
      strip(a,b,bridgeKerb,width+.108,-.323,-.084,dim(wall,1.06),DRESS,.73,end)
      strip(a,b,bridgeKerb,deckEdge,-.099,kerbTop,dim(wall,1.09),DRESS,.66,end)
      strip(a,b,parapet,deckEdge-.039,kerbTop,.882,wall,WALL,.56,end)
      const count=compact?1:2
      for(let j=0;j<count;j++){
        const s=a+j*2/count,t=s+2/count
        const y=.998+.009*hash(5*s+k)
        strip(s+.005,t-.005,parapet-.035,deckEdge,.867,y,dim(ashlar(s+k*750),1.073),DRESS,.86,true)
        if(!compact){
          m.layer='detail'
          strip(s+.012,t-.012,parapet-.018,deckEdge-.022,y,y+.018,dim(ashlar(s+k*750),1.131),DRESS,.94,true)
          m.layer='bridge'
        }
      }
      const post=(a-c.from)%16===0||b===c.to
      if(post){
        const s=b===c.to?b-.19:a+.19
        strip(s-.166,s+.166,parapet-.012,deckEdge+.043,.051,1.063,0x9a8e78,DRESS,.69,true)
        strip(s-.191,s+.191,parapet-.043,deckEdge+.068,1.049,1.138,0xc0b59c,DRESS,.9,true)
        if(!compact)m.layer='detail'
        strip(s-.091,s+.091,parapet-.038,parapet-.009,.616,.78,0x393631,METAL,.92,true)
        strip(s-.075,s+.075,parapet-.048,parapet-.036,.642,.757,k>0?0xe6dec8:0xb33820,GLASS,.94,true)
        m.layer='bridge'
      }
    }
  }
  // Segmental stone barrels. The intrados is continuous through the
  // water-facing opening. The two exposed rings step out from the wall
  // and the tapered blocks are separated by real recessed mortar beds.
  const pier=c.pier
  for(let i=1;i<bearings.length;i++){
    const {a,mid,scale,run,cap,radius,sweep}=bridgePlan(c).arches[i-1]
    if(!owns(mid))continue
    const block=min(.86,.41+.026*run)
    const count=compact?18:2*ceil(sweep*radius/.961)+1
    const arch=(t,extra=0)=>{
      const angle=(2*t-1)*sweep
      return [mid+(radius+extra)*sin(angle)/scale,cap-radius+(radius+extra)*cos(angle)]
    }
    m.grid(4,count,WALL,(i,j)=>{
      const [s,y]=arch(j/count),x=mix(left,right,i*.25)
      const light=.46+.37*smooth(.63,1,abs(x/(x<0?left:right)))
      return [at(s,x,y),j/count*radius*2*sweep,x,dim(wall,.81*light)]
    })
    for(const k of [-1,1]){
      const width=k<0?-left:right
      m.grid(2,count,WALL,(i,j)=>{
        const [s,y]=arch(k>0?j/count:1-j/count)
        const h=mix(y,-.624,i*.5)
        return [at(s,k*width,h),s-c.from,h,dim(wall,i===2?.59:i?1:.78)]
      })
      for(let j=0;j<count;j++){
        const key=j===(count-1)*.5
        const l=(k>0?j+.013:j+.987)/count,r=(k>0?j+.987:j+.013)/count
        const front=k*(width+(key?.223:.117)+.021*hash(i*99+j))
        const top=key?block+.161:block
        const vertex=(t,d,x)=>{const [s,y]=arch(t,d);return at(s,x,y)}
        const p=vertex(l,0,front),q=vertex(r,0,front),P=vertex(l,top,front),Q=vertex(r,top,front)
        const f=vertex(l,0,k*width),g=vertex(r,0,k*width)
        const u=vertex(l,top,k*width),v=vertex(r,top,k*width)
        const shade=key?0xbfaf93:dim(ashlar(149*a+17*j),.897+.15*hash(j*147+a))
        face(p,q,Q,P,shade,DRESS,2*radius*sweep/count,top,.86)
        face(f,g,q,p,dim(shade,.78))
        face(P,Q,v,u,shade)
        if(!compact){
          m.layer='detail'
          face(f,p,P,u,dim(shade,.79))
          face(q,g,v,Q,dim(shade,.79))
          m.layer='bridge'
        }
      }
    }
  }
  for(let j=0;j<bearings.length;j++){
    const s=bearings[j]
    if(!owns(s))continue
    const end=j===0||j===bearings.length-1
    const level=c.water-centre(s).h
    // A triangular upstream cutwater parts the current. Its cap slopes
    // into the pier below the spring of the vault.
    const outlines=(h,d,f)=>pierOutline(c,s,d,f).map(([off,ds])=>at(s+ds,off,h))
    const taper=bridgePlan(c).tips[j]/2.93
    const shelves=[[level-5,.39,1,.42],[level-.68,.31,1,.39],[level,.15,1,.29],
      [level+.53*taper,.092,1,.42],[level+.76*taper,.06,1,.74],[level+1.29*taper,.042,1,.87],
      [level+1.34*taper,.148,1,.58],[level+1.53*taper,.148,1,1.09],[level+1.58*taper,0,1,.93],
      [level+2.93*taper,0,.02,.81],[-.616,0,.02,.86]]
    for(let i=1;i<shelves.length;i++){
      const prev=shelves[i-1],next=shelves[i]
      const a=outlines(...prev),b=outlines(...next)
      for(let k=0;k<a.length;k++){
        const t=(k+1)%a.length
        const u=hypot(a[t][0]-a[k][0],a[t][2]-a[k][2])
        face(a[k],a[t],b[t],b[k],dim(wall,next[3]),WALL,u,next[0]-prev[0],prev[3]/next[3])
      }
    }
    if(!end){
      // A slight oversailing impost marks the spring of each arch.
      // Above it, a projecting buttress carries the edge of the deck.
      for(const k of [-1,1]){
        const x=k<0?left:right,w=.57*pier
        const h=max(level+3.14,-.69*min(18,-level))
        course(s-w,s+w,x-.192,x+.192,h,-.267,dim(wall,.92),WALL,.68)
        course(s-w-.164,s+w+.164,x-.26,x+.26,h-.186,h+.176,dim(wall,1.086),DRESS,.74)
      }
    }
    course(s-pier-.117,s+pier+.117,left-.11,right+.11,-.965,-.575,0xb3a78d)
  }
  return finish()
}
