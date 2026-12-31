// Reconstruct the exact district for the indirect light on pavement and
// façades. Both passes use the same triangles and the same ray tracer.
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {TILE} from '../src/route.js'
import {makeTile} from '../src/tiles.js'
import {earthworks,scene} from '../src/italy/scene.js'
import {pattern as P} from '../src/italy/patterns.js'
import {berths,pavement} from '../src/italy/berths.js'

export const paving=(width,height)=>illuminate(width,height,false)
export const facades=()=>illuminate(2048,2048,true)

function illuminate(width,height,walls){
  const {from,to,pitch,across,inshore,outshore}=pavement
  const columns=walls?1:pavement.columns,pad=walls?0:pavement.pad
  const long=(height-2*pad)*columns/(to-from)
  const header=[],targets=[],streams=[]
  function write(a){streams.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength))}
  const min=Math.floor(berths.s/TILE),max=Math.ceil((berths.s+berths.h)/TILE)
  for(let id=min;id<max;id++){
    const grade=earthworks(id,false)
    const tile=makeTile(id,true,undefined,false,grade)
    for(const {layer,data} of scene(grade,false,tile)){
      if(layer==='canopy'||layer==='watercraft'||layer==='shrubs')continue
      const {p,idx,uv,ink}=data
      for(let j=2;j<p.length;j+=3)p[j]+=berths.s-id*TILE
      for(let i=0;i<idx.length;i+=3){
        const id=ink[4*idx[i]+3]
        if(walls?id!==P.lime:id!==P.lido&&id!==P.corte)continue
        for(let k=i;k<i+3;k++){
          const j=idx[k]
          if(walls){
            targets.push(uv[j*2]*width,uv[j*2+1]*height,p[j*3],p[j*3+1],p[j*3+2])
            continue
          }
          const d=uv[j*2+1]*pitch*across
          targets.push(id===P.lido?outshore+d:inshore-d,(uv[j*2]*pitch-from)*long,
            p[j*3],p[j*3+1],p[j*3+2])
        }
      }
      header.push([p.length/3,idx.length/3])
      write(p);write(idx)
    }
  }
  if(!targets.length)throw Error('No light receivers in the district')
  write(new Float32Array(targets))
  const script=fileURLToPath(new URL('./italian-light.py',import.meta.url))
  const trace=spawnSync(process.env.PYTHON||'python3',[script],{
    input:Buffer.concat([Buffer.from(JSON.stringify({header,width,height,pad,columns,walls})+'\n'),...streams]),
    maxBuffer:width*height+1024,
    stdio:['pipe','pipe','inherit']
  })
  if(trace.status||trace.stdout?.length!==width*height)throw trace.error||Error('Could not trace the waterfront')
  return trace.stdout
}
