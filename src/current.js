import {pierPressure,bridgePlan,bridgeCentre} from './bridge-profile.js'
import {route,section,rng,TILE,bend,clamp,smooth,crossings,noise,benchEnd} from './route.js'

// Both the obstacle field and the visible outcrops come from this survey.
// The water worker and instance pass can request the same absolute
// tiles in either order. Keep one reach of read-only placements per
// worker, including the lap in the key so later banks vary naturally.
const surveys=new Map()
export function streamRocks(id){
  if(!surveys.has(id)){
    if(surveys.size>=8)surveys.delete(surveys.keys().next().value)
    surveys.set(id,survey(id))
  }
  return surveys.get(id)
}

function survey(id){
  const boulders=[]
  // Broad outwash fans are mostly sorted shingle. Preserve the stones
  // in the flow and their wakes together, thinning the dry shelves most.
  const keep=rng(Math.imul(id+231,0x46be3df))
  const tumble=rng(Math.imul(id+231,0x75e089d))
  // Stones grade from small, wet gravel to large angular blocks at the
  // toe of the cut. Cluster around natural shoals, leaving deeper runs.
  for(let i=0;i<3050;i++){
    const s=id*TILE+tumble()*TILE,r=route(s),c=r.crossing
    if(!c)continue
    const sign=tumble()<.5?-1:1
    const off=sign*(6.47+158*tumble()**1.31)
    // Lay down the natural field before the end supports are graded.
    // Excavating a dry terrace must not change the distribution of
    // wet obstacles or shift a whole tile's standing waves downstream.
    const q=section(r,off,false)
    const level=q.y-c.water
    if(q.river<.061||level< -1.53)continue
    const bluff=level>2.61
    if(bluff&&q.rock<.25||!bluff&&tumble()<.22)continue
    const size=(bluff?1.24+6.1*tumble()**1.82:.295+2.25*tumble()**2.01)
    if(level+size*.61<-.38)continue
    const ground=c.braided&&Math.abs(off)<benchEnd?section(r,off).y:q.y
    const piece=[r.x+off,ground-size*(bluff?.58:.426),-s,size*(1.15+tumble()*.91),size,size*(.966+.74*tumble()),tumble()*6.28,.42+.462*tumble()]
    if(!c.braided||keep()<(level>0?.08:.24))boulders.push(piece)
  }
  const r=route((id+.5)*TILE)
  if(r.crossing?.gorge)erratics(id,r.crossing,boulders)
  if(r.crossing?.braided||(r.crossing?.arches&&!r.crossing.gorge))bars(id,r.crossing,boulders)
  // Fast water scours the foot of a cutwater. Reject any large stone
  // in that trench before constructing either meshes or the flow map.
  if(r.crossing?.arches){
    const piers=bridgePlan(r.crossing).bearings.slice(1,-1)
    return boulders.filter(([x,,z,w,,d])=>{
      const at=route(-z)
      return Math.abs(x-at.x-bridgeCentre)>18+w*.56||!piers.some(s=>Math.abs(s-at.d)<3.7+d*.57)
    })
  }
  return boulders
}

// Low, oblique trains of broken rock in the glacial outflow. Some crests
// barely emerge. Submerged blocks still throw a wake. Reconstruct the
// same train on both sides of a tile boundary before clipping its members.
function bars(id,c,stones){
  const start=id*TILE,origin=start-route(start).d
  const random=rng(Math.imul(origin+(c.outwash?57:c.from),142967))
  const centre=origin+(c.from+c.to)*.5
  // In the inlet, sediment buries the trains beyond the bridge.
  // Confine the exposed riffles to the incoming side arms.
  // The smaller arched crossings have a much narrower bed. Follow its
  // handed bend, leaving the clear pool at the piers to the scour test.
  const narrows=!!c.arches
  const countTrains=narrows?20:c.outwash?65:31
  for(let i=0;i<countTrains;i++){
    const side=(narrows?i%2===0:!c.outwash||random()<.5)?-1:1
    const axis=side*(narrows?13+50*random()**1.3:10.6+141*random()**1.49)
    const width=(random()-.5)*(narrows?.47*(c.to-c.from):63)
    const strike=random()*1.089-.544
    const length=narrows?3.42+4.6*random():5.31+7.88*random()
    const count=3+Math.floor(7*random())
    const level=.281+random()**2*1.654
    for(let j=0;j<count;j++){
      const along=j?(random()+random()-1)*length:0
      const off=axis+along*strike+(random()-.5)*3.71
      const s=centre+bend(narrows?off*c.flow:off,c.from)+width+along
      const height=level*(j?.216+.892*random()**1.65:1)
      const theta=-strike+1.94*(random()-.5)
      const tone=.437+.389*random()
      if(s<start||s>=start+TILE||Math.abs(off)<8.91)continue
      const r=route(s),q=section(r,off),depth=c.water-q.y
      if(q.river<.62||depth<.54||depth>2.89)continue
      const h=Math.min(depth*1.321+height,1.91*height+.466)
      if(h*.713<depth-.41)continue
      stones.push([r.x+off,q.y-.287*h,-s,h*(1.211+.47*strike),h,h*(1.021+tone*.45),theta,tone])
    }
  }
}

// Angular blocks in the splash zone and larger, partly submerged granite
// erratics that direct the fastest water. Trace the same placements when
// baking the wake field, including groups that straddle a tile boundary.
function erratics(id,c,stones){
  const lap=route(id*TILE)
  const origin=lap.s-lap.d
  const rand=rng(Math.imul(origin+127,62349))
  const center=origin+(c.from+c.to)*.5
  for(let i=0;i<126;i++){
    const axis=(rand()>.76?-1:1)*(23+rand()**1.31*224)
    const shore=(rand()-.52)*84
    const mouth=center+bend(axis,c.from)+shore
    const diameter=2.81+rand()**1.43*5.46
    const count=2+Math.floor(rand()*6.)
    const strike=rand()*6.28
    for(let j=0;j<count;j++){
      const off=-(axis+(rand()-.5)*diameter*3.59)
      const s=mouth+(rand()-.5)*diameter*2.5
      const height=diameter*(j===0?1:.193+.721*rand()**1.76)
      const w=height*(1.01+.472*rand()),d=height*(1.04+.837*rand())
      const yaw=strike+.58*(rand()-.5),hue=.417+.462*rand()
      if(s<lap.s||s>=lap.s+TILE||Math.abs(off)<12)continue
      const r=route(s),q=section(r,off)
      const above=q.y-c.water
      if(q.river<.13||above>4.65||above< -height*.582)continue
      stones.push([r.x+off,q.y-height*.405,-s,w,height,d,yaw,hue])
    }
  }
}

// A ribbon runs across the road, from the upstream side of the bridge
// to the delta or the next reach. Track pressure against the bed and a
// decaying wake from each shoal. Store downstream velocity, transverse
// diversion, aeration and the height of standing waves at hydraulic jumps.
export function riverFlow(start,end,base,steps,rows,sign,mode,id,bed,level){
  const columns=steps.length
  const size=(rows+1)*columns
  const obstacle=new Float32Array(size),wake=new Float32Array(size)
  const c=crossings.find(c=>c.water===level)
  // Shallow gravel slows the flow without breaking everywhere. Higher
  // energy reaches in stone gorges shed their bubbles in the deep pools.
  const gravel=c.braided?.14:.33
  const drag=c.braided?.654:c.gorge?.55:.479
  const mixing=c.gorge?.62:c.braided?.443:.5
  const dy=(end-start)/rows
  const direction=sign||mode
  const course=steps.map(x=>x*direction)
  const first=sign!==0||mode>0?0:columns-1,inc=first===0?1:-1
  const a=Math.floor((base+c.from-228)/TILE)
  const b=Math.floor((base+c.to+228)/TILE)
  for(let n=a;n<=b;n++){
    const mid=route((n+.5)*TILE)
    if(mid.crossing!==c)continue
    for(const [x,y,z,w,h,d,yaw] of streamRocks(n)){
      const top=y+h-level
      if(top<-.69||y>level+.85)continue
      // A shallow tongue crossing a tall, just-submerged boulder
      // still sheds a standing wave. Pressure depends on the depth
      // above its lip relative to the rise from the gravel bed.
      const sill=!c.gorge?smooth(.51,1.6,h)*smooth(-.69,-.24,top)*smooth(-.39,.007,top/h):0
      const block=Math.max(smooth(-.69,.49,top),Math.min(.685,sill))
      const ox=x-route(-z).x,along=ox*direction
      // Work in the rock's own axes, like the instance transform.
      // Pressure rises steeply upstream, then releases into the lee.
      // The subsequent advection pass stretches the bubbly tail.
      const width=.32+w*.51,span=.27+.505*d
      const C=Math.cos(yaw),S=Math.sin(yaw)
      const radius=1.45*Math.max(width,span)
      for(let j=0;j<columns;j++){
        const fromRock=course[j]-along
        const xLocal=fromRock*direction*(fromRock<0?1.18:.83)
        if(Math.abs(xLocal)>radius)continue
        const station=-z-base-start-(sign?0:bend(course[j],c.from))
        const lo=Math.max(0,Math.floor((station-radius)/dy))
        const hi=Math.min(rows,Math.ceil((station+radius)/dy))
        for(let row=lo;row<=hi;row++){
          const zLocal=station-row*dy
          const dx=(C*xLocal-S*zLocal)/width
          const dz=(S*xLocal+C*zLocal)/span
          const hit=block*smooth(2.09,.034,dx*dx+dz*dz)
          const k=row*columns+j
          obstacle[k]=Math.max(obstacle[k],hit)
        }
      }
    }
  }
  // Insert each pier before advecting the wake. The same stations
  // locate the cutwaters on the deck and split the stream below.
  const flow=new Float32Array(4*size)
  for(let j=0;j<columns;j++){
    const x=course[j]
    if(Math.abs(x)>8)continue
    const d=start+(sign?0:bend(x,c.from))
    for(let i=0;i<=rows;i++){
      const k=i*columns+j
      const station=d+i*dy
      obstacle[k]=Math.max(obstacle[k],pierPressure(c,station,x))
      // Flow turns ahead of the nose, but there is no wake there.
      flow[4*k+1]=pierPressure(c,station-dy,x,true)-pierPressure(c,station+dy,x,true)
    }
  }
  for(let j=first;j>=0&&j<columns;j+=inc){
    const prev=j===first?j:j-inc
    const dx=Math.abs(course[j]-course[prev])
    const retention=Math.exp(-dx*(c.braided?.079:.127))
    const spread=clamp(dx*(c.braided?.163:.21)/dy,0,.36)
    const bendRate=sign?0:(bend(course[j]+.5,c.from)-bend(course[j]-.5,c.from))
    for(let i=0;i<=rows;i++){
      const k=j+i*columns
      const last=prev+i*columns
      const l=i?k-columns:k,r=i<rows?k+columns:k
      const depth=bed[id+k]
      const shallow=1.-smooth(.065,1.36,depth)
      const isWet=smooth(-.32,.32,depth)
      const slope=clamp((bed[id+last]-depth)/(dx+.36),-1.,1.)
      const shoal=shallow*(gravel+.44*Math.abs(slope))
      const obstacleEnergy=Math.max(obstacle[k],shoal)
      const spreadWake=spread*(wake[l+prev-j]+wake[r+prev-j])
      const carry=retention*(wake[last]*(1.-2*spread)+spreadWake)
      const jump=clamp(.42*obstacleEnergy+.65*Math.max(0,slope)+.21*obstacle[last])
      // A dry gravel bar interrupts the wake. Foam cannot advect
      // through it into an independent branch downstream.
      const surge=Math.max(carry,obstacleEnergy,.61*jump)*isWet
      wake[k]=surge
      const deviation=.701*(obstacle[l]-obstacle[r])+.379*(wake[l+prev-j]-wake[r+prev-j])
      const ripple=.27*noise(course[j]*.216,(base+start+i*dy)*.15)
      const block=clamp(.68*obstacle[k]+drag*shallow)
      const speed=(.864+ripple+.246*jump)*(1.-.81*block)
      const crest=.709*jump+.228*carry+.312*Math.abs(deviation)
      flow[4*k]=speed
      flow[4*k+1]=clamp(bendRate*speed+deviation+flow[4*k+1],-1.45,1.45)
      // Keep the pressure wave downstream of each erratic. In the
      // deep pools the bubbles mix through a larger water column.
      const dilution=smooth(.52,2.32,depth)*(mixing-.25*obstacle[k])
      // The upstream pressure lifts the surface. Aeration trails it
      // as the current accelerates into the lee. Keep these separate
      // so the crest is not also painted as a circular patch of foam.
      const release=Math.max(0,obstacle[last]-obstacle[k])
      const bubbles=Math.max(carry+.22*release,.34*jump,.84*shoal)
      flow[4*k+2]=Math.min(surge,bubbles)*(1.-dilution)
      flow[4*k+3]=crest
    }
  }
  return flow
}
