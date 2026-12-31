// Build the three waterfall surveys off the animation thread. All
// channels are directly transferable, including the culling volumes.
import {route} from './route.js'
import {streams,fallPoint,waterLevel,impact} from './spill.js'
import {extent} from './extent.js'
import {normals} from './normals.js'

function strip(cols,rows,count=1){
  const length=(cols+1)*(rows+1)*count
  const p=new Float32Array(length*3),uv=new Float32Array(length*2)
  const sheet=new Float32Array(length*4)
  const idx=new Uint16Array(6*cols*rows*count)
  let next=0,edge=0
  return {
    grid(sample){
      for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
        const [a,b,c,d,e,f,g,h,k]=sample(i/cols,j/rows)
        const n=next++
        p[n*3]=a;p[n*3+1]=b;p[n*3+2]=c
        uv[n*2]=d;uv[n*2+1]=e
        sheet[n*4]=f;sheet[n*4+1]=g;sheet[n*4+2]=h;sheet[n*4+3]=k
        if(i&&j){
          idx[edge++]=n-cols-2;idx[edge++]=n-1;idx[edge++]=n-cols-1
          idx[edge++]=n-1;idx[edge++]=n;idx[edge++]=n-cols-1
        }
      }
    },
    geometry(){
      return {p,uv,sheet,idx,n:normals({p,idx}),bounds:extent(p)}
    }
  }
}

// Slices are equidistant in flight time, not height. Each thread has
// its own lip, landing and speed. The material rides with the water
// instead of scrolling at one fixed speed through the whole cascade.
function curtain(site){
  const tiers=[streams(site,0),streams(site,1)]
  const g=strip(17,94,tiers[0].length+tiers[1].length)
  for(const tier of [0,1]){
    for(const flow of tiers[tier]){
      g.grid((u,t)=>{
        const pos=fallPoint(flow,t,u-.5)
        const station=site.s+pos.z,r=route(station)
        const across=(u-.5)*flow.span
        return [r.x-pos.x,r.h+pos.y,-station,u,t,flow.mass,t*flow.duration,flow.phase+across,tier]
      })
    }
  }
  const sheet=g.geometry()
  // Include the side-to-side motion of the jets between the survey
  // line and the pool in the camera and reflection frusta.
  sheet.bounds[6]+=2
  return sheet
}

function pool(site){
  const g=strip(48,312)
  const jets=streams(site,1).map(flow=>({...impact(flow,site),mass:flow.mass,span:flow.span}))
  let r
  g.grid((u,v)=>{
    const reach=4.62+u*3.94,along=(v-.5)*29.
    const s=site.s+along
    if(!u)r=route(s)
    let hit=0,core=0
    for(const flow of jets){
      const distance=(flow.z-along)/(.853*flow.span+.192)
      const d=distance**2+1.749*(reach-flow.x)**2
      hit+=Math.exp(-d)*flow.mass
      core+=Math.exp(-d*4.96)*flow.mass
    }
    const rise=.074*Math.min(1.54,hit)+.174*Math.min(1,core)
    const y=waterLevel(along,reach)+rise
    return [r.x-reach,r.h+y,-s,along,reach,hit,core,site.bend,0]
  })
  return g.geometry()
}

export function cascadeGrid(site){
  return {water:curtain(site),bed:pool(site)}
}
