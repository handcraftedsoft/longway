import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {spray} from '../src/italy/boughs.js'

test('The painted tips of laurel stems meet the branch at every roll angle',async()=>{
  const plane=await sharp('public/textures/fronde.webp').extractChannel(3).raw().toBuffer()
  for(const id of [2,3]){
    // Locate the lower tip of the real photograph, including its gutter.
    let foot
    for(let row=511;row>=0&&!foot;row--){
      const xs=[]
      for(let x=0;x<512;x++)if(plane[2048*row+512*id+x]>130)xs.push(x)
      if(xs.length>1)foot=[(xs[0]+xs.at(-1)+1)/1024,1-(row+.5)/512]
    }
    const [u,v]=foot
    for(const bank of [-.48,0,.51])for(const lift of [-.812,.196,1.08]){
      const start=[1.17,1.45,-.38]
      let vertices
      const m={face:(...args)=>{vertices=args}}
      spray(m,id,...start,1,.75,.462,lift,bank,0xced0ac)
      const [a,b,,d]=vertices
      const point=(x,y)=>a.map((z,i)=>z+x*(b[i]-z)+y*(d[i]-z))
      const base=point(u,v),tip=point(u,v+1)
      assert.ok(Math.hypot(...base.map((x,i)=>x-start[i]))<.006,'stem detaches at '+id+' / '+bank)
      spray(m,id,...start,1,.75,.462,lift,bank,0xced0ac,.68,-.34)
      const [A,B,C]=vertices
      const root=A.map((x,i)=>x*(1-u)+B[i]*(u-v)+C[i]*v)
      assert.ok(Math.hypot(...root.map((x,i)=>x-start[i]))<.006,'twisted stem detaches')
      const forward=[Math.sin(.462)*Math.cos(lift),Math.sin(lift),Math.cos(.462)*Math.cos(lift)]
      assert.ok(Math.hypot(...tip.map((x,i)=>x-base[i]-.75*forward[i]))<.0001,'bank must roll about the shoot')
    }
  }
})


import {masonry} from '../src/italy/kit.js'
import {earthworks} from '../src/italy/earthworks.js'
import {forkGrove} from '../src/italy/fork-grove.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'

test('Every shoot on the two rows of chestnuts emerges from a woody lateral',()=>{
  const grade=earthworks(30,false),tile=makeTile(30,true,undefined,false,grade)
  const m=masonry(grade),{pipe,face,origin}=m
  let twigs=[],shoots=0,loose=0,trees=0
  m.origin=site=>{twigs=[];origin(site)}
  m.pipe=(points,...rest)=>{
    if(points.length===3&&points[2][3]===.012){
      if(!twigs.length)trees++
      twigs.push([points[0],points[1]],[points[1],points[2]])
    }
    pipe(points,...rest)
  }
  m.face=(a,b,c,d,color,id,...parameters)=>{
    if(m.layer==='canopy'&&twigs.length&&id<2){
      // UV tip measured in each of the first two fronde cells.
      const [u,v]=id===0?[.529,.036]:[.55,.072]
      const p=a.map((x,i)=>x*(1-u)+b[i]*(u-v)+c[i]*v)
      shoots++
      if(!twigs.some(([q,r])=>{
        const x=r[0]-q[0],y=r[1]-q[1],z=r[2]-q[2]
        const t=Math.max(0,Math.min(1,((p[0]-q[0])*x+(p[1]-q[1])*y+(p[2]-q[2])*z)/(x*x+y*y+z*z)))
        return Math.hypot(p[0]-q[0]-t*x,p[1]-q[1]-t*y,p[2]-q[2]-t*z)<.004
      }))loose++
    }
    face(a,b,c,d,color,id,...parameters)
  }
  forkGrove(m,grade.line,footing(tile.ground,tile.id),tile,[])
  assert.equal(trees,10)
  assert.equal(shoots,4140)
  assert.equal(loose,0)
})
