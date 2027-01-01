import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {path} from '../src/turnoffs.js'
import {besideLane,masonry} from '../src/italy/kit.js'
import {strollers,walkers,guest} from '../src/italy/passeggiata.js'
import {pavementHeight} from '../src/italy/promenade.js'
import {spray} from '../src/italy/boughs.js'

const route=path('harbour',0)
function capture(u){
  const [station,off,,,,,,scale]=walkers.find(([station])=>station===u)
  const r=route.at(station)
  const target=besideLane(r,off)
  const pipes=[],rings=[]
  let at=false
  const m={owns:s=>s===r.s,origin:p=>{at=p.x===target.x},
    pipe:path=>{if(at)pipes.push(path.map(v=>v.slice(0,3).map(x=>x/scale)))},
    rings:(rows,n,_,tiles,point)=>{
      if(!at)return
      const p=Array.from({length:rows+1},(_,i)=>Array.from({length:n},(_,j)=>{
        const [x,y,z]=point(i/rows,2*Math.PI*j/n)
        return [x/scale,y/scale,z/scale]
      }))
      rings.push({n,rows,p})
    }
  }
  strollers(m,route,[],pavementHeight)
  return {pipes,rings}
}

test('The waterfront couple lead on opposite feet, each swinging the free arm against its leg',()=>{
  for(const [u,lead] of [[478.7,1],[479.1,-1]]){
    const {rings,pipes}=capture(u)
    const steps=rings.filter(a=>a.n===8&&a.rows===5&&a.p[0][0][1]<.1)
    const arms=pipes.filter(a=>a.length>=6&&a.at(-1)[1]<1&&a.at(-1)[0]>0)
    assert.equal(steps.length,2)
    assert.equal(arms.length,1)
    const stride=steps[1].p[0][0][2]-steps[0].p[0][0][2]
    assert.ok(lead*stride>.25,'stride at '+u)
    const hand=arms[0].at(-1)
    assert.ok(lead*(hand[2]-.08)<0,'swing at '+u)
  }
})

// Count crossings of a ray with the shirt at the actual height and
// lateral position of the shorts. This includes the lean of the torso
// and the displacement of each pleat.
function inside([x,y,z],surface){
  let count=0
  function triangle([a,b,c],[d,e,f],[g,h,i]){
    const area=(d-a)*(h-b)-(e-b)*(g-a)
    if(Math.abs(area)<1e-9)return
    const u=((x-a)*(h-b)-(y-b)*(g-a))/area
    const v=((d-a)*(y-b)-(e-b)*(x-a))/area
    if(u>=0&&v>=0&&u+v<1&&c*(1-u-v)+f*u+i*v>z)count++
  }
  for(let k=1;k<surface.length;k++)for(let j=0;j<surface[k].length;j++){
    const next=(j+1)%surface[k].length
    const p=surface[k-1],q=surface[k]
    triangle(p[j],q[j],p[next])
    triangle(p[next],q[j],q[next])
  }
  return count%2===1
}

test('The moving shirt covers both waistbands through the turn',()=>{
  const {rings}=capture(479.1)
  const shorts=rings.filter(a=>a.n===8&&a.p[0][0][1]>.4&&a.p[0][0][1]<.5)
  const shirt=rings.find(a=>a.n===12&&a.rows===9)
  assert.equal(shorts.length,2)
  for(const {p} of shorts)for(const row of p.slice(-2))for(const point of row){
    assert.ok(inside(point,shirt.p),'shorts visible through shirt at '+point)
  }
})

test('The raised side of the hem follows the skirt and covers both shins at the bakery and the quay',()=>{
  for(const u of [478.7,482.2,464.4]){
    const {rings}=capture(u)
    const skirt=rings.find(a=>a.n===16)
    const hem=skirt.p[0].map(p=>p[1])
    assert.ok(Math.max(...hem)-Math.min(...hem)>.018)
    const legs=rings.filter(a=>a.n===7&&a.p[0][0][1]<.1)
    assert.equal(legs.length,2)
    for(const {p} of legs)for(const point of p.at(-1))assert.ok(inside(point,skirt.p))
  }
})

test('A diner can sip from either hand and leave the same seat, hip and foot contacts in a conversation',()=>{
  const patterns=[]
  for(const gesture of [0,1,2]){
    let seating,cup
    const m={origin(){},pipe(){},rings:(n,k,_,tiles,point)=>{
      if(n===6&&k===10&&!seating)seating=point(0,0)
    },lathe(x,y,z,profile){if(profile.length===6)cup={x,y,z}}}
    guest(m,{x:0,s:0,h:0,yaw:0},0,gesture)
    patterns.push({seating,cup})
  }
  const [left,right,chat]=patterns
  assert.ok(left.cup.x<0&&right.cup.x>0&&left.cup.y>1)
  assert.equal(chat.cup,undefined)
  for(const p of patterns)assert.deepEqual(p.seating,left.seating)
})

test('The flower plate keeps a broken three-head outline and green leaves at its root',async()=>{
  const m=masonry({start:0})
  spray(m,7,0,0,0,1,1,0,1,0,0xffffff)
  const {uv}=m.finish()[0].data
  const pixel=i=>Math.round(uv[i]*2048/65535)
  const image=await sharp('public/textures/fronde.webp')
    .extract({left:pixel(0),top:pixel(5),width:512,height:512}).raw().toBuffer()
  const red=(x,y)=>{
    const k=4*(512*y+x)
    return image[k+3]>140&&image[k]>image[k+1]*1.5
  }
  const centres=[[145,199],[374,187],[244,117]]
  for(const [x,y] of centres){
    let covered=0
    for(let i=-32;i<32;i++)for(let j=-32;j<32;j++)if(red(x+i,y+j))covered++
    assert.ok(covered>3150,'missing flowers at '+[x,y])
  }
  let upper=0,lower=0,leaves=0
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    if(y<100&&(x<134||x>372)&&red(x,y))upper++
    if(y>218&&y<268&&Math.abs(x-256)<30&&red(x,y))lower++
    const k=4*(512*y+x)
    if(y>310&&image[k+3]>190&&image[k]<image[k+1])leaves++
  }
  assert.ok(upper<480&&lower<450,'flower heads fused')
  assert.ok(leaves>12000)
})
