import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTile} from '../src/tiles.js'
import {crossings,route,bend,TILE,LENGTH,section} from '../src/route.js'

test('The inlet side arm curves back into the main run over a full gravel bar',()=>{
  const c=crossings.find(c=>c.braided&&!c.outwash)
  for(const lap of [0,1,3,5]){
    const centre=(c.from+c.to)*.5+lap*LENGTH
    const path=[]
    // Follow the centre of the deeper water. A single deepest vertex
    // can jump several metres when the shallows split around a shoal.
    for(let off=-130;off<=-84;off+=2){
      const axis=centre+bend(off*c.flow,c.from)
      let moment=0,weight=0
      for(let j=17;j<=48;j+=.25){
        const depth=Math.max(0,c.water-section(route(axis+j),off).y)
        moment+=j*depth*depth
        weight+=depth*depth
      }
      assert.ok(weight>5)
      path.push(moment/weight)
    }
    assert.ok(path[0]-path.at(-1)>10)
    for(let i=3;i<path.length;i++){
      // In a six metre reach the channel used to hook sideways by
      // more than its downstream travel, leaving a square corner.
      assert.ok(Math.abs(path[i]-path[i-3])<6,'abrupt bend on lap '+lap)
    }
  }
})

test('Outwash bars vary across the full reach instead of a flat shelf at one height',()=>{
  for(const c of crossings.filter(c=>c.braided)){
    const bands=new Map(),centre=(c.from+c.to)*.5
    let gravel=0,braids=0
    for(let off=-150;off<=150;off+=2){
      const axis=centre+bend(off*c.flow,c.from)
      let count=0,wet=false
      for(let j=-42;j<=42;j++){
        const h=section(route(axis+j),off).y-c.water
        if(!wet&&h<0)count++
        wet=h<0
        if(h<.05||h>1.2)continue
        const k=Math.floor((h+.015)*10)
        bands.set(k,(bands.get(k)||0)+1)
        gravel++
      }
      if(count>=3)braids++
    }
    assert.ok(braids>=50&&gravel>2300,`${c.from} • ${braids} splits, ${gravel} exposed`)
    assert.ok(Math.max(...bands.values())/gravel<.36)
  }
})

// Two wet vertices of a rendered terrain triangle share a submerged
// edge. Join their components, also welding the ends of adjacent tiles.
// Isolated deep sections would animate as fast water with no inlet.
function reaches(c,compact,lap){
  const middle=(c.from+c.to)*.5+lap*LENGTH
  const links=[],heights=[],east=[],seams=new Map()
  function find(n){
    while(n!==links[n])n=links[n]=links[links[n]]
    return n
  }
  function join(a,b){
    if(a>=0&&b>=0)links[find(a)]=find(b)
  }
  for(let id=Math.floor((middle-180)/TILE);id<=Math.floor((middle+180)/TILE);id++){
    const {p,idx,uv}=makeTile(id,true,undefined,compact).ground
    const keys=new Int32Array(p.length/3).fill(-1)
    for(let i=0;i<keys.length;i++){
      const off=uv[i*2],height=c.water-p[i*3+1],z=-p[i*3+2]
      if(height<=0||Math.abs(off)>c.span)continue
      if(Math.abs(id*TILE+z-middle-bend(off*c.flow,c.from))>63)continue
      const n=keys[i]=links.length
      links.push(n)
      heights.push(height)
      east.push(off)
      if(z===0&&seams.has(off))join(n,seams.get(off))
      if(z===TILE)seams.set(off,n)
    }
    for(let i=0;i<idx.length;i+=3){
      const a=keys[idx[i]],b=keys[idx[i+1]],d=keys[idx[i+2]]
      join(a,b);join(b,d);join(d,a)
    }
  }
  const groups=new Map()
  for(let i=0;i<links.length;i++){
    const root=find(i)
    const group=groups.get(root)??{min:Infinity,max:-Infinity,depth:0,n:0}
    group.min=Math.min(group.min,east[i])
    group.max=Math.max(group.max,east[i])
    group.depth=Math.max(group.depth,heights[i])
    group.n++
    groups.set(root,group)
  }
  return Array.from(groups.values()).sort((a,b)=>b.n-a.n)
}

test('The primary channels and deep side arms of the two braided rivers remain connected across real terrain tiles',()=>{
  for(const c of crossings.filter(c=>c.braided))for(const compact of [false,true]){
    const [main,...side]=reaches(c,compact,0)
    assert.ok(main.min< -210&&main.max>210,JSON.stringify([c.from,compact,main]))
    const separate=side.filter(g=>g.depth>.8&&g.n>=6&&g.max>=-280&&g.min<=280)
    assert.deepEqual(separate,[],JSON.stringify([c.from,compact,separate.slice(0,3)]))
  }
})

test('The riverbed meets the shingle bench without a remnant ridge or a slot at the mouth',()=>{
  for(const c of crossings.filter(c=>c.braided))for(const lap of [0,1,4,23]){
    const centre=lap*LENGTH+(c.from+c.to)*.5
    for(let off=-250;off<=170;off+=3){
      if(Math.abs(off)<32)continue
      const axis=centre+bend(off*c.flow,c.from)
      for(const side of [1,-1])for(let t=40;t<=74;t+=2){
        const y=section(route(axis+t*side),off).y-c.water
        assert.ok(y<3&&y> -3,'bank step at '+[axis+t*side,off,y])
      }
    }
  }
})
