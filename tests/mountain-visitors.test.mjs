import test from 'node:test'
import assert from 'node:assert/strict'
import {skier,terraceGuests} from '../src/italy/skiers.js'
import {masonry} from '../src/italy/kit.js'
import {parkedCar} from '../src/italy/berlina.js'
import {pattern} from '../src/italy/patterns.js'
import {path} from '../src/turnoffs.js'

// Sample the actual contours passed to the masonry builder. Keep the
// hands in world coordinates so a turned visitor can't lose a pole.
function equipment(guest){
  const [x,z,yaw,coat,hat,pose,scale]=guest
  const body=[],mittens=[],sticks=[],soles=[],cuffs=[]
  let prior
  const m={
    rings(n,w,cell,tiles,f){
      for(let i=0;i<=n;i++)for(let j=0;j<w;j++){
        const p=f(i/n,j*Math.PI*2/w)
        if(!i&&p[1]===0)soles.push(p)
        body.push(p)
      }
    },
    pipe(points,cell,col){
      if(col===0x292122){
        mittens.push(points[1])
        cuffs.push([prior.at(-1),points[0],points[1]])
      }
      prior=points
      body.push(...points)
    },
    beam(a,b){sticks.push([a,b])}
  }
  skier(m,coat,hat,pose,scale,x,0,z,yaw)
  return {body,mittens,sticks,soles,cuffs}
}

function distance(p,[a,b]){
  const delta=b.map((v,i)=>v-a[i])
  const len=Math.hypot(...delta)
  const t=delta.reduce((k,v,i)=>k+(p[i]-a[i])*v,0)/(len*len)
  const gap=delta.map((v,i)=>p[i]-a[i]-Math.min(1,Math.max(0,t))*v)
  return Math.hypot(...gap)
}

test('Both mittens land on the sleeve and the standing, carried and planted skis stay in hand',()=>{
  for(const [pose,count] of [[0,1],[1,1],[2,2],[3,0]])for(const scale of [.92,1.05]){
    const {body,mittens,sticks,cuffs}=equipment([-3,15,2.16,0x612914,0x812617,pose,scale])
    assert.ok(body.every(v=>v.every(Number.isFinite)))
    assert.equal(mittens.length,2)
    for(const [cuff,wrist,palm] of cuffs){
      const xyz=v=>v.slice(0,3)
      assert.ok(distance(xyz(cuff),[xyz(wrist),xyz(palm)])<1e-6)
      assert.ok(cuff[3]>=wrist[3]&&wrist[3]>0)
    }
    assert.equal(sticks.length,count)
    const available=new Set(mittens)
    for(const stick of sticks){
      const grip=[...available].find(p=>distance(p,stick)<.044*scale)
      assert.ok(grip,'grip on the shaft in pose '+pose)
      available.delete(grip)
    }
  }
})

test('The terrace visitors leave the door clear, stand on the deck and miss all four picnic benches',()=>{
  const bounds=[]
  for(const guest of terraceGuests){
    const {body,soles}=equipment(guest)
    assert.ok(soles.length>=12)
    const box={left:Infinity,right:-Infinity,back:Infinity,front:-Infinity}
    for(const [x,y,z] of body){
      assert.ok(y>=0)
      assert.ok(Math.abs(x)>2.16&&Math.abs(x)<8.48&&z>9.7&&z<16.31)
      // Overall extents of the board ends, benches and overhanging rugs.
      assert.ok(Math.abs(Math.abs(x)-5.118)>1.15||z>15.95)
      box.left=Math.min(box.left,x)
      box.right=Math.max(box.right,x)
      box.back=Math.min(box.back,z)
      box.front=Math.max(box.front,z)
    }
    for(const b of bounds){
      assert.ok(box.right<b.left||box.left>b.right||box.back>b.front||box.front<b.back)
    }
    bounds.push(box)
  }
  assert.ok(bounds.length>=6)
})

test('The three near saloons have distinct rooflines and four recessed, vented steel wheels apiece',()=>{
  const line=path('pass',0),profiles=[]
  for(const style of [4,0,3]){
    const m=masonry({line,start:0},false)
    const lot={park(){m.origin({x:0,s:0,h:0,yaw:0})}}
    const rings=m.rings,wheels=[],vents=[]
    m.rings=(rows,cols,cell,tiles,f)=>{
      if(cell===pattern.zinc&&cols===24){
        const rim=f(1/rows,0),dish=f(3/rows,0),hub=f(1,0)
        assert.ok(Math.abs(hub[0])>Math.abs(rim[0])&&Math.abs(rim[0])>Math.abs(dish[0]))
        assert.ok(Math.abs(rim[2]-hub[2])>.18)
        wheels.push(hub)
      }
      if(f(1,0)[3]===0x171511)vents.push(f(1,0))
      rings(rows,cols,cell,tiles,f)
    }
    parkedCar(m,lot,{},0x715448,style,false)
    const g=m.finish().find(x=>x.layer==='glazing').data
    const heights=[]
    for(let k=0;k<g.p.length;k+=3)heights.push(g.p[k+1])
    profiles.push(Math.max(...heights))
    assert.equal(wheels.length,4)
    assert.equal(vents.length,20)
    for(const [x,y,z] of wheels){
      const sameWheel=vents.filter(p=>Math.hypot(y-p[1],z-p[2])<.17&&Math.abs(p[0]-x)<.065)
      assert.equal(sameWheel.length,5)
      assert.ok(sameWheel.every(p=>Math.abs(p[0])>Math.abs(x)-.054))
    }
  }
  assert.ok(profiles[0]>profiles[1]+.03&&profiles[1]>profiles[2]+.03)
})
