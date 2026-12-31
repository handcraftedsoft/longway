import test from 'node:test'
import assert from 'node:assert/strict'
import {TILE,LENGTH} from '../src/route.js'
import {makeTile} from '../src/tiles.js'
import {hillside} from '../src/italy/scene.js'
import {ridge} from '../src/italy/borghi.js'
import {pattern} from '../src/italy/patterns.js'
import {footing} from '../src/footing.js'
import {groundMesh} from '../src/terrain-contact.js'

test('The retaining walls above the new lake bends reach the actual terrain on both sides of the tile seam',()=>{
  for(const lap of [0,1,2,9,15]){
    const tiles=new Map()
    function sample(s){
      const id=Math.floor(s/TILE)
      if(!tiles.has(id)){
        const tile=makeTile(id,true)
        const walls=hillside(tile).filter(q=>q.layer==='structure')
        tiles.set(id,{start:id*TILE,seat:footing(tile.ground,id),ground:groundMesh(id,tile.ground),walls})
      }
      return tiles.get(id)
    }
    for(const [at,offset,yaw,w,d] of ridge){
      const s=at+lap*LENGTH
      const {seat,start,walls}=sample(s)
      const site=seat(s,offset),c=Math.cos(yaw),k=Math.sin(yaw)
      for(const [span,depth,z] of [[w+.78,d+.76,0],[w+2.35,3.24,d*.5+.48]]){
        for(const dx of [-span/2,span/2])for(const dz of [z-depth/2,z+depth/2]){
          const x=site.x+c*dx+k*dz,u=s+k*dx-c*dz
          const terrain=sample(u).ground(x,u)
          let bottom=Infinity
          for(const {data:{p,ink}} of walls)for(let i=0;i<p.length;i+=3){
            if(ink[4*i/3+3]!==pattern.wall)continue
            if(Math.abs(p[i]-x)<.001&&Math.abs(p[i+2]+u-start)<.001)bottom=Math.min(bottom,p[i+1])
          }
          assert.ok(bottom<=terrain-.1,'gap of '+(bottom-terrain)+' m above road station '+s)
        }
      }
    }
  }
})
