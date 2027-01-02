import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {mountainGrid,clusterLinks,targetQuarterStep} from '../src/mountain-grid.js'
import {LENGTH} from '../src/route.js'

test('clusterLinks finds crack-free adjacent neighbors across real massif.bin with <= 2:1 LOD ratio everywhere',()=>{
  const raw=fs.readFileSync('public/terrain/massif.bin')
  const heights=new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2)
  const {clusters,boxes}=mountainGrid(heights,false,1)
  const links=clusterLinks(heights,false)
  assert.equal(links.length,clusters*8)

  // Verify at 5 diverse stations around the 32.4 km route (Harbour, Quay, Pass, Forest, Coast)
  const stations=[
    {x:550,s:6100},
    {x:420,s:5650},
    {x:3150,s:14500},
    {x:3150,s:16600},
    {x:0,s:28000},
  ]
  for(const {x:ex,s:es} of stations){
    const eff=new Uint32Array(clusters)
    const stride=new Uint32Array(clusters)
    for(let i=0;i<clusters;i++){
      const q=links[i*8+4]
      assert.ok(q>0,'every glacier-valley cluster must have positive qStep')
      const cx=boxes[i*8],cz=boxes[i*8+2]
      const exz=Math.hypot(boxes[i*8+4],boxes[i*8+6])
      let dz=cz+es
      dz-=Math.floor(dz/LENGTH+.5)*LENGTH
      const d=Math.max(0,Math.hypot(cx-ex,dz)-exz)
      eff[i]=Math.min(q*4,Math.max(q,targetQuarterStep(d)))
      stride[i]=eff[i]/q
      assert.ok(stride[i]===1||stride[i]===2||stride[i]===4,`invalid stride ${stride[i]}`)
    }
    let checkedEdges=0,stitchedEdges=0
    for(let i=0;i<clusters;i++){
      for(let s=0;s<4;s++){
        const pair=links[i*8+s]
        for(const n of [pair&0xffff,pair>>>16]){
          if(n===0xffff)continue
          checkedEdges++
          const hi=Math.max(eff[i],eff[n]),lo=Math.min(eff[i],eff[n])
          assert.ok(hi/lo<=2,`4:1 LOD jump between cluster ${i} (eff=${eff[i]}) and ${n} (eff=${eff[n]}) at s=${es}`)
          if(eff[n]>eff[i])stitchedEdges++
        }
      }
    }
    assert.ok(checkedEdges>3000,'expected thousands of shared massif edges')
    assert.ok(stitchedEdges>100,'expected dynamic LOD stitching across distance rings')
  }
})

test('clusterLinks disables dynamic LOD cleanly on detail cirque',()=>{
  const dummy=new Uint16Array(448*448*3)
  const links=clusterLinks(dummy,true)
  assert.equal(links.length,(448*448/(32*64))*8)
  for(let i=0;i<links.length;i+=8)assert.equal(links[i+4],0)
})
