import test from 'node:test'
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {groundMesh} from '../src/terrain-contact.js'
import {makeTile} from '../src/tiles.js'
import {soilLayout,SPAN} from '../src/sod.js'
import {frame,route,crossings,LENGTH,TILE,section,bend} from '../src/route.js'
import {bridges} from '../src/bridge.js'
import {bridgePlan,jointHeight,bridgeCentre,parapet,bridgeKerb,kerbTop,pierPressure,columnSeat,columnOffset,padAcross} from '../src/bridge-profile.js'
import {sealHeight} from '../src/road-profile.js'
import {riverFlow} from '../src/current.js'
import {PlayerDrive} from '../src/player-drive.js'
import {readContacts,collide} from '../src/road-contact.js'

const stone=crossings.filter(c=>c.arches)
const near=(x,y,tolerance=.001)=>assert.ok(Math.abs(x-y)<tolerance,`${x} vs ${y}`)

// Intersect worker output, keeping the original tile translation and
// winding. This catches missing surfaces, seams and inside-out faces.
function survey(c,lap,compact){
  const base=lap*LENGTH
  const parts=[]
  for(let id=Math.floor((base+c.from)/TILE);id<=Math.floor((base+c.to)/TILE);id++){
    for(const {data,layer} of bridges(id,compact)){
      assert.ok(layer==='bridge'||!compact&&layer==='detail')
      assert.ok(data.idx instanceof Uint16Array)
      assert.ok(data.p.length/3<=65535)
      assert.equal(data.p.length/3,data.uv.length/2)
      assert.equal(data.p.length/3,data.ink.length/4)
      for(let i=0;i<data.n.length;i+=4){
        near(Math.hypot(data.n[i],data.n[i+1],data.n[i+2])/32767,1,.002)
      }
      parts.push({data,at:id*TILE-base})
    }
  }
  const a=new Vector3(),b=new Vector3(),q=new Vector3(),hit=new Vector3()
  const ray=new Ray()
  return (s,x,y,ax,ay)=>{
    let closest=Infinity
    ray.direction.set(ax,ay,0)
    for(const {data:{p,idx},at} of parts){
      const z=at-s
      ray.origin.set(x,y,z)
      for(let i=0;i<idx.length;i+=3){
        const ia=3*idx[i],ib=3*idx[i+1],ic=3*idx[i+2]
        if(z<Math.min(p[ia+2],p[ib+2],p[ic+2])||z>Math.max(p[ia+2],p[ib+2],p[ic+2]))continue
        a.fromArray(p,ia);b.fromArray(p,ib);q.fromArray(p,ic)
        if(ray.intersectTriangle(a,b,q,true,hit))closest=Math.min(closest,ray.origin.distanceTo(hit))
      }
    }
    return closest
  }
}

test('all seven decks have expansion seals seated on the rendered crown on both laps and tiers',()=>{
  assert.ok(crossings.length>=7)
  for(const compact of [false,true])for(const c of crossings){
    const {joints}=bridgePlan(c),lap=compact?5:0
    const probe=survey(c,lap,compact)
    assert.equal(joints[0],c.from)
    assert.equal(joints.at(-1),c.to)
    assert.ok(joints.length>=3)
    for(const s of joints)for(const x of [bridgeCentre-1.18,2.15,bridgeCentre+1.18,-.19,.048,bridgeCentre-bridgeKerb+.012,bridgeCentre+bridgeKerb-.012]){
      for(const dx of [-.054,.013,.092]){
        const d=s+dx,r=route(d+lap*LENGTH)
        const height=1-probe(d,r.x+x,r.h+1,0,-1)
        near(height,sealHeight(x)+jointHeight(c,d))
      }
      assert.equal(jointHeight(c,s+.14),0)
    }
  }
})

test('stone vaults are open to the river, with complete barrels and solid piers',()=>{
  assert.ok(stone.length>=3)
  for(const compact of [false,true])for(const c of stone){
    const lap=compact?5:0,probe=survey(c,lap,compact)
    const {bearings}=bridgePlan(c)
    assert.equal(bearings.at(-1),c.to)
    for(let i=1;i<bearings.length;i++){
      const s=(bearings[i-1]+bearings[i])*.5+.717,r=route(s+lap*LENGTH)
      for(const side of [-1,1]){
        assert.equal(probe(s,r.x+bridgeCentre+side*12,c.water+1,-side,0),Infinity)
        const vault=probe(s,r.x+bridgeCentre+side*2,c.water+1,0,1)
        near(r.h-vault-(c.water+1),1.32,compact?.14:.06)
        near(probe(s,r.x+bridgeCentre,r.h+.57,side,0),parapet,.008)
        near(probe(s,r.x+bridgeCentre+side*(bridgeKerb+.12),r.h+.8,0,-1),.8-kerbTop,.003)
      }
      const p=bearings[i]-.031
      const edge=route(p+lap*LENGTH).x+bridgeCentre-c.flow*(parapet+5.82)
      assert.ok(probe(p,edge,c.water+.3,c.flow,0)<6,`missing cutwater at ${p}`)
    }
  }
})

test('the gorge crosses a broad live channel and each arch river has two banks',()=>{
  for(const c of stone){
    const middle=(c.from+c.to)/2
    const stream=[]
    for(let s=c.from-12;s<=c.to+12;s++){
      const q=section(route(s),0)
      if(q.river>.5&&q.y<c.water-.1)stream.push(s)
    }
    assert.ok(stream.length>15)
    if(c.gorge){
      assert.ok(c.to-c.from>=200)
      assert.ok(stream.length>=80)
    }
    assert.ok(stream[0]>c.from)
    assert.ok(stream.at(-1)<c.to)
    for(const x of [-33,0,39]){
      assert.ok(section(route(middle+bend(x*c.flow,c.from)),x).y<c.water)
    }
  }
})

test('current divides around the actual pier and leaves a wake only downstream',()=>{
  for(const c of stone){
    const p=bridgePlan(c).bearings[1]
    assert.equal(pierPressure(c,p,0),1)
    assert.equal(pierPressure(c,p+6,0),0)
    const steps=Array.from({length:49},(_,i)=>i*.5-12)
    const bed=new Float32Array(steps.length*33).fill(2.5)
    const flow=riverFlow(p-8,p+8,0,steps,32,1,1,0,bed,c.water)
    const sample=(x,d,k)=>flow[((d*2+16)*steps.length+24+x*2)*4+k]
    assert.ok(sample(0,0,0)<.64*sample(0,6,0))
    assert.ok(sample(7,0,2)>sample(-7,0,2)+.12)
    assert.ok(sample(-3,-2,1)<0&&sample(-3,2,1)>0)
  }
})

test('a skew seal moves the wheels independently and both parapets stop outward motion',()=>{
  for(const c of crossings){
    const s=bridgePlan(c).joints[1],r=frame(s)
    const drive=new PlayerDrive(s)
    const v=drive.state
    v.steer=.09;v.offset=1.12
    const peaks=[0,0,0,0],times=peaks.slice()
    for(let i=-210;i<=210;i++){
      readContacts(v,frame(s+i*.01))
      for(const [j,t] of v.tyres.entries())if(t.bump>peaks[j]){
        peaks[j]=t.bump
        times[j]=i
      }
    }
    for(const peak of peaks)near(peak,.013,.0001)
    assert.ok(times[0]<times[1]&&times[2]<times[3])
    if(Math.abs(r.yaw)>.2)assert.ok(Math.abs(times[0]-times[2])>6)
    for(const side of [-1,1]){
      Object.assign(v,{offset:bridgeCentre+side*(parapet-.12),longitudinal:10,lateral:-side*4,steer:0})
      collide(v,r)
      assert.ok(v.impact>3)
      assert.ok(v.longitudinal>7&&v.lateral*side>=0)
      assert.ok(Math.abs(v.offset-bridgeCentre)<=parapet-.76)
      v.offset=bridgeCentre+side*(bridgeKerb-.556)
      readContacts(v,r)
      assert.ok(v.kerb>0)
    }
  }
})

test('the dry floodplain clears the outer spans without leaving a floating abutment',()=>{
  for(const c of stone){
    for(const side of [-1,1]){
      const s=side>0?c.from:c.to
      const size=side>0?c.arches[0]:c.arches.at(-1)
      const foot=route(s)
      assert.ok(Math.abs(section(foot,0).y-foot.h)<.35)
      for(const x of [-5,-3,0,3,5]){
        const r=route(s+side*size*.5)
        assert.ok(section(r,x).y<r.h-4,`buried vault near ${s}, ${x}`)
      }
    }
  }
})

test('WebGL2 keeps each current local to its channel, with wet piers and no open water edges',async()=>{
  const {scenery}=await import('../src/webgl/scenery.js')
  const {lakes}=await import('../src/basin.js')
  for(const [water,[from,to,sign,size,h]] of lakes.entries()){
    const c=crossings.find(c=>c.water===h)
    for(const lap of [0,12]){
      const {p,index,flow}=scenery({water,lap})
      assert.ok(p.length/3<65536)
      assert.equal(flow.length/4,p.length/3)
      assert.ok(index.every(i=>i<p.length/3))
      let foam=0,upstream=0,downstream=0,still=0
      for(let i=0;i<flow.length/4;i++){
        const [course,d,depth,wake]=flow.subarray(4*i,4*i+4)
        const level=p[3*i+1],s=-p[3*i+2]
        near(level,h)
        assert.ok(Number.isFinite(course+d+depth+wake))
        if(wake>.35)foam++
        if(wake<-.99)still++
        if(depth>.05&&wake>-.2){
          if(course< -12)upstream++
          if(course>12)downstream++
        }
        if(c.arches&&!sign&&(Math.abs(course)>=size-.001||Math.abs(d-from)<.001||Math.abs(d-to)<.001)){
          const r=route(s+lap*LENGTH)
          assert.ok(section(r,p[i*3]-r.x).y>h,`wet river edge at ${s}, ${course} on lap ${lap}`)
        }
      }
      assert.ok(foam>2&&upstream>15&&downstream>15)
      if(sign)assert.ok(still>foam)
    }
  }
})

test('All cast footings are buried beneath the rendered bed and the stepped bases darken the slope',()=>{
  for(const compact of [false,true]){
    const lap=(compact?5:0)*LENGTH
    const tiles=new Map()
    function bank(id){
      if(!tiles.has(id)){
        const {ground,sod}=makeTile(id,true,undefined,compact)
        tiles.set(id,{height:groundMesh(id,ground),sod})
      }
      return tiles.get(id)
    }
    let pads=0
    for(const c of crossings){
      const {bearings}=bridgePlan(c),seen=new Set()
      const probe=survey(c,lap/LENGTH,compact)
      for(let id=Math.floor((lap+c.from)/TILE);id<=Math.floor((lap+c.to)/TILE);id++){
        for(const {data:{p},layer} of bridges(id,compact)){
          if(layer!=='bridge')continue
          for(let i=0;i<p.length;i+=3){
            const y=p[i+1]
            if(y>c.water-1)continue
            const s=id*TILE-p[i+2]
            const bed=bank(Math.floor(s/TILE)).height(p[i],s)
            assert.ok(bed>y+.5,'footing at '+s+' reaches '+y+', bed '+bed)
            seen.add(bearings.reduce((a,b)=>Math.abs(s-lap-a)<Math.abs(s-lap-b)?a:b))
          }
        }
      }
      assert.equal(seen.size,bearings.length)
      if(c.arches)continue
      for(const s of bearings.slice(1,-1))for(const k of [-1,1]){
        const top=columnSeat(c,s,k)
        if(top===null)continue
        pads++
        const off=bridgeCentre+k*columnOffset
        // Ray from above the projecting shoulder of the pad.
        near(probe(s,route(s).x+off+k*(padAcross-.09),top+.3,0,-1),.3,.016)
        const id=Math.floor((lap+s)/TILE)
        const {width,height}=soilLayout(compact)
        const x=Math.floor(width*(.5+off/SPAN)),z=Math.floor(height*((s+lap)/TILE-id))
        assert.ok(bank(id).sod[2*(z*width+x)]>150)
      }
    }
    assert.ok(pads>=4)
  }
})
