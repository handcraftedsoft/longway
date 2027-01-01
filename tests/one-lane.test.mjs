import test from 'node:test'
import assert from 'node:assert/strict'
import {PlayerDrive} from '../src/player-drive.js'
import {STEP} from '../src/drive.js'
import {collide} from '../src/road-contact.js'
import {frame,route,section,crossings,LENGTH,TILE} from '../src/route.js'
import {bridgeCentre,guide,footwayTop,wingLength,throat,throatLength,bridgeLine,parapet,giveWay} from '../src/bridge-profile.js'
import {bridges} from '../src/bridge.js'
import {sealHeight} from '../src/road-profile.js'
import spyder from '../src/valdora.json' with {type:'json'}

const {abs,hypot,sin,cos}=Math

test('Tyres roll onto both ends of the bridge kerb without climbing a full kerb in one tick',()=>{
  for(const chassis of [undefined,spyder])for(const direction of [1,-1]){
    const approach=chassis?1.85:1.48 // clear the longer front wheelbase before rolling in
    const start=direction>0?2744-approach:2872+approach
    const d=new PlayerDrive(start,chassis,{rolling:true}),v=d.state
    Object.assign(v,{offset:chassis?2.4:2.495,speed:5,longitudinal:5,gear:1,parked:false,
      steer:direction>0?0:Math.PI})
    const tyre=v.tyres[direction>0?2:0]
    let low=1,high=-1,step=0,previous
    for(let i=0;i<40;i++){
      d.step({})
      assert.equal(v.impact,0)
      low=Math.min(low,tyre.bump)
      high=Math.max(high,tyre.bump)
      if(i)step=Math.max(step,abs(tyre.bump-previous))
      previous=tyre.bump
    }
    assert.ok(high-low>.09)
    assert.ok(step<.051,'kerb step '+step)
  }
})

test('Both ends of every wing stop a nose or a tail without side-stepping the car onto either shoulder',()=>{
  for(const c of crossings)for(const direction of [1,-1])for(const side of [-1,1])for(const reverse of [false,true]){
    const gate=direction>0?c.from-wingLength:c.to+wingLength
    const d=new PlayerDrive(2*LENGTH+gate-3.2*direction,spyder,{rolling:true})
    const v=d.state,speed=reverse?7:25
    Object.assign(v,{steer:(direction>0)!==reverse?0:Math.PI,speed,longitudinal:reverse?-speed:speed,
      offset:side*(reverse?3.95:3.65),gear:reverse?-1:4})
    let hit=0
    for(let i=0;i<120&&!hit;i++){
      const s=v.s,x=d.road.x+v.offset,limit=v.speed*STEP+.006
      d.step({})
      const movement=hypot(d.road.x+v.offset-x,v.s-s)
      assert.ok(movement<=limit,`rail terminal ${gate} moved a car by ${movement} m in one step (${limit} m)`)
      hit=v.impact
    }
    assert.ok(hit>speed*.58,`missed rail at ${gate}, ${side}, ${reverse}`)
    assert.ok(v.speed<speed*.65)
    assert.equal(v.recoveries,0)
  }
})

test('A crossing never lifts the car from the river, or drags a driver outside the rail into the lane',()=>{
  for(const c of crossings)for(const side of [-1,1]){
    const d=new PlayerDrive((c.from+c.to)/2),v=d.state
    const below=bridgeCentre+side*parapet
    Object.assign(v,{ground:{base:c.water},offset:below,lateral:-side*6})
    collide(v,d.road)
    assert.equal(v.offset,below)
    assert.equal(v.impact,0)
    v.ground=null
    v.offset=below+side*.56
    v.lateral=side*6
    collide(v,d.road)
    assert.ok(v.impact>5.8)
    assert.ok((v.offset-below)*side>.98)
    assert.ok(v.lateral*side<0)
    v.offset=side*53
    collide(v,d.road)
    assert.equal(v.offset,side*53)
  }
})

function clearance(d){
  const r=d.road,v=d.state,c=r.crossing,t=r.yaw+v.steer
  let room=Infinity
  for(const f of [-spyder.tail,-spyder.nose])for(const side of [-1,1]){
    const s=r.d+cos(t)*f+side*sin(t)*spyder.width*.5
    if(s<c.from-wingLength||s>c.to+wingLength)continue
    const x=r.x+v.offset-sin(t)*f+side*cos(t)*spyder.width*.5
    const a=Math.floor(s/2)*2
    const rail=z=>route(z).x+guide(c,z,side)
    const wall=rail(a)+(s-a)*.5*(rail(a+2)-rail(a))
    room=Math.min(room,(wall-x)*side)
  }
  return room
}

test('Scenic Cruise slows for the single lane and keeps all four corners clear, including after a handover',()=>{
  for(const c of crossings){
    const d=new PlayerDrive(c.from-174,spyder,{cruise:true}),v=d.state
    let margin=Infinity,atBridge
    for(let i=0;i<11000&&v.s<c.to+36;i++){
      d.step({})
      if(!atBridge&&v.s>=c.from)atBridge=v.speed
      margin=Math.min(margin,clearance(d))
    }
    assert.ok(v.s>c.to+35&&margin>.18&&atBridge<14,`${c.from} at ${atBridge} m/s, clearance ${margin}`)
    const close=new PlayerDrive(c.from-33,spyder,{rolling:true})
    Object.assign(close.state,{offset:-1.8,longitudinal:23,speed:23})
    assert.equal(close.pilot(true),false)
    close.state.offset=bridgeCentre
    assert.ok(close.pilot(true))
    let hit=0
    for(let i=0;i<500&&!hit;i++){
      close.step({steering:-1,throttle:.54})
      assert.ok(clearance(close)>-.003,`crossed rail near ${close.state.s}`)
      hit=close.state.impact
    }
    assert.ok(hit>1)
    assert.ok(!close.state.assistance)
  }
})

test('The pedestrian side of the pass has a raised floor and an outside parapet, with space under its arch',()=>{
  const c=crossings.find(c=>c.walk),d=new PlayerDrive(c.from-4,spyder,{rolling:true}),v=d.state
  Object.assign(v,{offset:-2.28,steer:0,speed:14,longitudinal:14})
  let highest=0
  for(let i=0;i<260;i++){
    d.step({})
    if(v.ground)highest=Math.max(highest,v.ground.base)
  }
  assert.ok(v.s>c.from+6)
  assert.ok(v.ground&&v.ground.base>c.grade[0]+.14&&highest<c.grade[0]+.27,`footway height ${v.ground?.base}`)
  v.offset=-3.34
  v.lateral=2
  collide(v,d.road)
  assert.ok(v.impact>1.9&&v.offset>-3)
  v.ground.base=c.water
  v.offset=-3.34
  collide(v,d.road)
  assert.equal(v.impact,0)
})

test('Grades run down both banks to a level span, and edge lines narrow inside the rails',()=>{
  for(const c of crossings){
    const deck=c.grade[0]
    for(let s=c.from;s<=c.to;s+=2){
      const r=frame(s)
      assert.ok(abs(r.h-deck)<1e-5&&abs(r.pitch)<.001)
      const width=(guide(c,s,1)-guide(c,s,-1))*cos(r.yaw)
      assert.ok(width>3.05&&width<=3.93)
      assert.ok(2*bridgeLine*cos(r.yaw)>spyder.width+.48)
    }
    for(const dir of [-1,1]){
      const d=dir>0?c.to:c.from
      for(let lap=-1;lap<=2;lap++){
        const r=route(lap*LENGTH+d+dir*103)
        assert.ok(r.h-deck>1.2,`flat approach at ${r.s}, ${r.h-deck} m`)
      }
      let last=0
      for(let j=0;j<=53;j++){
        const p=throat(c,d+dir*j)
        assert.ok(p.line>=last&&p.line<3.29)
        if(j===0)assert.equal(p.line,bridgeLine)
        if(j===giveWay)assert.ok(p.line>2.69)
        if(j<=wingLength)for(const side of [-1,1]){
          const rail=guide(c,d+dir*j,side)
          assert.ok((rail-p.median)*side-p.line>.03,`paint outside wing at ${d+dir*j} on side ${side}`)
        }
        last=p.line
      }
    }
  }
})

test('Portrait, Chase, Touring and Cinema keep the car in sight past the real stone end posts',async()=>{
  const {Director}=await import('../src/director.js')
  const {frameCar}=await import('../src/lens.js')
  const {bridges}=await import('../src/bridge.js')
  const {TILE}=await import('../src/route.js')
  const {Vector3,Ray,PerspectiveCamera}=await import('three/webgpu')
  const eye=new PerspectiveCamera()
  const a=new Vector3(),b=a.clone(),p=a.clone(),hit=a.clone(),ray=new Ray()
  for(const s of [16948,11660,2091,17040]){
    const d=new PlayerDrive(s,spyder,{rolling:true}),v=d.state,r=d.road
    const id=Math.floor(s/TILE)
    const faces=[]
    for(let k=id-1;k<=id+1;k++)for(const {data} of bridges(k)){
      const point=i=>new Vector3().fromArray(data.p,i*3)
      for(let j=0;j<data.idx.length;j+=3){
        const tri=[0,1,2].map(i=>point(data.idx[j+i]))
        if(tri.every(q=>q.y<r.h+.79||abs(q.z-(k*TILE-s))>25))continue
        for(const q of tri)q.z-=TILE*k
        faces.push(tri)
      }
    }
    assert.ok(faces.length>12)
    for(const direction of [0,Math.PI])for(const side of [1,-1]){
      Object.assign(v,{speed:16,steer:direction-side*.12,offset:bridgeCentre+side*.60})
      if(clearance(d)<0)continue
      for(const view of [5,0,1,4])for(const aspect of [16/9,393/852,852/393]){
        const director=new Director(view)
        eye.aspect=aspect
        const {shot}=director.frame(v,1/24,aspect)
        frameCar(eye,v,shot)
        assert.equal(shot.view,view)
        const car=a.set(r.x+v.offset,r.h+.84,-s)
        const distance=eye.position.distanceTo(car)
        ray.set(car,b.subVectors(eye.position,car).normalize())
        for(const [x,y,z] of faces){
          if(ray.intersectTriangle(x,y,z,false,hit))
            assert.ok(p.copy(hit).distanceTo(car)>distance,`post in view ${view} at ${s} looking ${direction} / ${side}`)
        }
      }
    }
  }
})

test('The glacial outwash has traversable dry bars separated by multiple wet threads on later laps too',()=>{
  for(const c of crossings.filter(c=>c.braided)){
    for(const lap of [0,3,31]){
      let braided=0
      for(let off=-96;off<=100;off+=8){
        let runs=0,wet=false,bar=0,gravel=0
        for(let d=c.from-7;d<=c.to+7;d++){
          const q=section(route(lap*LENGTH+d),off)
          if(q.y<c.water-.14){
            if(!wet&&bar>=2)runs++
            wet=true
            bar=0
          }else if(q.y>c.water+.11){
            wet=false
            bar++
            if(q.gravel>.45)gravel++
          }
        }
        if(runs>=3&&gravel>=10)braided++
      }
      assert.ok(braided>=10,`${c.from} had only ${braided} braided sections on lap ${lap}`)
    }
  }
})

test('Each GIVE WAY bar joins the edge stripe and an unbroken centre line on its own side of the bridge',()=>{
  assert.ok(wingLength>giveWay)
  for(const c of crossings)for(const direction of [-1,1]){
    const end=direction>0?c.from:c.to
    const station=end-direction*giveWay
    const id=Math.floor(station/TILE)
    const paint=[]
    for(const {data:{ink,p}} of bridges(id)){
      for(let i=0;i<ink.length;i+=4){
        if(ink[i+3]!==5)continue
        const j=i*3/4,s=id*TILE-p[j+2]
        const a=Math.floor(s/2)*2,f=route(a),g=route(a+2),t=(s-a)*.5
        const x=p[j]-f.x-t*(g.x-f.x)
        if(abs(x)>3.4||(station-s)*direction<-.17||(station-s)*direction>throatLength-giveWay+.1)continue
        const h=p[j+1]-f.h-t*(g.h-f.h)-sealHeight(x)
        assert.ok(h>.004&&h<.008,'bar floating or embedded near '+s)
        paint.push({s,x})
      }
    }
    const {median,line}=throat(c,station)
    const has=(s,x)=>paint.some(q=>abs(q.s-s)<.001&&abs(q.x-x)<.001)
    const tie=end-direction*throatLength
    for(const s of [station-.167,station+.167]){
      assert.ok(has(s,.061*direction)&&has(s,median+direction*line),'stop bar at '+s)
    }
    for(const side of [-1,1]){
      assert.ok(has(tie,side*.061),'missing end of tie at '+tie)
      for(let s=tie+2*direction;(station-s)*direction>0;s+=direction*2){
        assert.equal(paint.filter(q=>abs(q.s-s)<.001&&abs(q.x-side*.061)<.001).length,2,'broken stripe near '+s)
      }
    }
  }
})

test('Both broad glacial beds sit below their terraces with a smooth approach to either end',()=>{
  const beds=crossings.filter(c=>c.braided)
  assert.ok(beds.length>=2)
  for(const c of beds)for(const lap of [-1,0,1,4])for(const side of [-1,1]){
    const end=(side<0?c.from:c.to)+lap*LENGTH
    const height=x=>route(end+x*side).h
    assert.ok(height(90)-height(0)>3.6,'shallow approach at '+end)
    const distance=c.grade[side<0?1:2]
    let prev=height(-1),h=height(0)
    for(let i=0;i<=distance;i++){
      const next=height(i+1)
      // A smooth run-in at 65 km/h, even at the abutments and the
      // two joins between the terrace curves and the surrounding road.
      assert.ok(abs(next-prev)/2<.08,'steep approach at '+(end+side*i))
      assert.ok(abs(next-2*h+prev)*18**2<1.45,'vertical acceleration at '+(end+side*i))
      if(i<90)assert.ok(next>=h,'reverse grade on the approach at '+end)
      if(i%2===1)assert.ok(abs(h-(prev+next)*.5)<.002,'asphalt chord at '+end)
      prev=h
      h=next
    }
  }
})

test('Both chassis roll across the snowy footway caps on stone in either direction',()=>{
  const c=crossings.find(c=>c.walk)
  for(const chassis of [undefined,spyder])for(const direction of [1,-1])for(const leave of [false,true]){
    const edge=direction*(leave?-1:1)>0?c.from:c.to
    const drive=new PlayerDrive(edge-direction*2.25,chassis,{rolling:true})
    const v=drive.state
    Object.assign(v,{offset:-2.28,steer:direction>0?0:Math.PI,longitudinal:3,speed:3,gear:1,parked:false})
    let prev,top=false,base=false,solid=false
    for(let tick=0;tick<600;tick++){
      drive.step({})
      const heights=v.tyres.map(t=>t.height-c.grade[0])
      top||=Math.max(...heights)>footwayTop-.002
      base||=Math.min(...heights)<.002
      if(prev)for(let i=0;i<4;i++){
        assert.ok(abs(heights[i]-prev[i])<.04,'tyre climbed an entire step at '+v.s)
      }
      if(Math.min(...heights)>footwayTop-.002){
        assert.equal(v.loose,0)
        solid=true
      }
      prev=heights
      if(direction*(v.s-edge)>2.25)break
    }
    assert.ok(top&&base&&(!leave||solid))
  }
})
