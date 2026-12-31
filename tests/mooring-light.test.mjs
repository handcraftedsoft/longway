import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
import {LENGTH,TILE} from '../src/route.js'
import {path} from '../src/turnoffs.js'
import {quayWidth} from '../src/italy/promenade.js'
import {masonry,besideLane} from '../src/italy/kit.js'
import {quayBerths,flotilla} from '../src/italy/boatyard.js'
import {berths,pilingTransmission} from '../src/italy/berths.js'
import {surveyField} from '../src/italy/earthworks.js'

const line=path('harbour',0)
const chart=new URL('../public/textures/ormeggi.webp',import.meta.url)

test('A single waterline chart carries both the short contact shadow and the longer loss of skylight',async()=>{
  // The original contact scale must survive the stored distance, even
  // after quantisation to eight bits at a texel centre.
  for(let d=0;d<96;d+=.25){
    const g=Math.round(255*pilingTransmission(d))/255
    assert.ok(Math.abs(g**10-Math.exp(-.74*d))<.02,'contact at '+d)
  }
  const {data,info}=await sharp(fileURLToPath(chart)).raw().toBuffer({resolveWithObject:true})
  assert.equal(info.channels,4)
  for(const u of [462,486]){
    const near=[]
    for(const lap of [0,6]){
      const quay=path('harbour',lap*LENGTH).at(u)
      const values=[1,7,15,28,42,85].map(d=>{
        const p=besideLane(quay,quayWidth(u)+d)
        const x=Math.floor((p.x-berths.x)*4),y=Math.floor((p.s%LENGTH-berths.s)*4)
        assert.ok(x>=0&&y>=0&&x<info.width&&y<info.height)
        return data[4*(x+y*info.width)+1]
      })
      if(lap)assert.deepEqual(values,near)
      else near.push(...values)
    }
    assert.ok(near[0]>225&&near[1]>120&&near[2]>60,'missing sheltered water '+near)
    assert.ok(near[1]<near[0]&&near[2]<near[1]&&near[3]<near[2])
    assert.ok(near[4]<16&&near[5]===0,'dark water leaking out of the marina '+near)
  }
})

test('Varnished and canvas boats have distinct moorings and leave the landing open',()=>{
  const start=Math.floor(line.at(476).s/TILE)*TILE
  const {closest}=surveyField(line),m=masonry({start,line})
  flotilla(m,line)
  const boats=quayBerths.map(([u])=>({u,min:Infinity,max:-Infinity,ring:0,stern:0}))
  for(const {layer,data:{p}} of m.finish()){
    if(layer!=='watercraft')continue
    for(let i=0;i<p.length;i+=3){
      const at=closest(p[i],start-p[i+2])
      if(!at||at.side<0||at.u<449||at.u>491)continue
      const off=at.dist-quayWidth(at.u),height=p[i+1]-4.1
      const boat=boats.reduce((a,b)=>Math.abs(a.u-at.u)<Math.abs(b.u-at.u)?a:b)
      if(Math.abs(height-1.22)<.041&&Math.abs(off)<.13&&Math.abs(at.u-boat.u)<.11)boat.ring++
      if(off>6.80&&off<9&&height<.31)boat.stern++
      if(off<1.29||off>6.7||Math.abs(height)>.178)continue
      boat.min=Math.min(boat.min,at.u)
      boat.max=Math.max(boat.max,at.u)
    }
  }
  assert.equal(boats.filter(b=>b.u>479).length,4)
  for(const [j,b] of boats.entries()){
    assert.ok(b.ring>0&&b.stern>0,'untethered hull '+JSON.stringify(b))
    assert.ok(b.max-b.min>1.1,'no hull at '+b.u)
    assert.ok(b.max<473||b.min>479,'blocked water stairs '+JSON.stringify(b))
    if(j)assert.ok(b.min>boats[j-1].max+.08,'no clearance '+JSON.stringify(b))
  }
})
