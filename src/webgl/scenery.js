import {bridges} from '../bridge.js'
import {bridgeCentre,columnOffset} from '../bridge-profile.js'
import {makeTile} from '../tiles.js'
import {normals} from '../normals.js'
import {placements} from '../placement.js'
import {streamRocks,riverFlow} from '../current.js'
import {lakes,deltaBounds,deltaCurrent} from '../water-bounds.js'
import {boreRoof} from '../bore-roof.js'
import {bend,route,section,tunnels,LENGTH,TILE,crossings} from '../route.js'

// Concentrate the fallback river grid near the road. Flow uses the same
// curved survey and pier footprints as the WebGPU current field.
function water({water,lap,key}){
  const [from,to,sign,size,height,flow]=lakes[water]
  const positions=[],indices=[],current=[]
  const river=crossings.find(c=>c.water===height)
  function ribbon(start,end,steps,pitch,delta){
    const rows=Math.ceil((end-start)/pitch),cols=steps.length
    const first=current.length
    const depths=delta?new Float32Array(cols*(rows+1)):null
    for(let i=0;i<=rows;i++){
      const s=start+(end-start)*i/rows
      const row=sign&&route(s+lap*LENGTH)
      for(let j=0;j<cols;j++){
        const a=positions.length/3,b=a+cols
        const off=steps[j],course=off*(sign||flow)
        const station=sign?s:s+bend(course,river.from)
        const land=row||route(station+lap*LENGTH)
        positions.push(land.x+off,height,-station)
        if(delta&&Math.abs(off)<=river.span){
          const bed=section(land,off)
          const depth=height-bed.y
          depths[i*cols+j]=depth
          const strength=sign?deltaCurrent(river,station,course,bed.river):1
          current.push(course,s,Math.max(0,depth),strength-1)
        }else current.push(course,s,0,-1)
        if(i<rows&&j+1<cols)indices.push(a,a+1,b,b,a+1,b+1)
      }
    }
    if(delta){
      // Reuse the stream solver at the phone grid spacing. Negative W
      // fades to the lake, positive W carries wake energy past rocks
      // and cutwaters. No extra texture or vertex channel is needed.
      const field=riverFlow(start,end,lap*LENGTH,steps,rows,sign,flow,0,depths,height)
      for(let i=2;i<field.length;i+=4){
        const w=first+i+1
        if(current[w]===0)current[w]=field[i]
      }
    }
  }
  const channel=Array.from({length:65},(_,i)=>{
    const x=(i-32)/32
    return river.span*x*(.18+.82*Math.abs(x))
  })
  // Coarse columns several metres apart can straddle an entire
  // support. Sample at the two actual shafts and on their lee side.
  const supports=[bridgeCentre-columnOffset,bridgeCentre+columnOffset]
  if(!river.arches){
    for(const x of supports)channel.push(x,x+.81*river.flow)
    channel.sort((a,b)=>a-b)
  }
  if(sign){
    // Use the existing coarse strips offshore. Both the incoming
    // channel and its mouth share the same edge at the centreline.
    const [start,end]=deltaBounds(river)
    const mouth=[...new Set([...channel,-7,-5,-4,-3,-2,0,2,3,4,5,7,size])]
      .sort((a,b)=>a-b).map(x=>x*sign)
    ribbon(from,start,[0,size*sign],16,false)
    ribbon(start,end,mouth,2,true)
    ribbon(end,to,[0,size*sign],16,false)
  }else ribbon(from,to,channel,2,true)
  return {water,lap,key,p:new Float32Array(positions),index:new Uint16Array(indices),flow:new Float32Array(current)}
}

function strip({p,uv,idx,state,n=normals({p,idx})}){return {p,uv,idx,state,n}}
function sample(rows,max){
  const count=rows.length/8
  if(count<=max)return rows
  const result=new Float32Array(8*max)
  for(let i=0;i<max;i++){
    const at=Math.floor(count*i/max)*8
    result.set(rows.subarray(at,at+8),8*i)
  }
  return result
}
const enamel={post:[.91,.88,.79],red:[.86,.16,.052],black:[.08,.073,.061],
  wood:[.48,.39,.29],wire:[.32,.31,.28],zinc:[.66,.66,.62],rock:[.46,.41,.37]}

// Feed a few instanced attributes directly to the vertex shader. All
// roadside hardware shares one box draw, including mirrored guardrails.
function props(tile,grade){
  const rock=[],rail=[],shoal=[]
  const level=route((tile.id+.5)*TILE).crossing?.water
  const stream=level===undefined?[]:streamRocks(tile.id)
  // Rank protrusions that also deflect the current before decorative
  // bank scatter. Match the single-precision easting after placement.
  const wet=new Set()
  for(const [x,y,z,,h] of stream){
    if(h>.46&&y<level+.09&&y+.88*h>level+.18&&Math.abs(x-route(-z).x)<96)wet.add(Math.fround(x))
  }
  for(const [name,rows] of Object.entries(placements(tile,grade,stream))){
    const stone=name.startsWith('stone'),ink=stone?[.54,.51,.46]:enamel[name.split('/')[0]]
    if(!ink)continue
    for(let j=0;j<rows.length;j+=20){
      let out=rail
      if(stone){
        if(rows[j+5]<.22)continue
        // The first mesh batches can exhaust the draw with dry
        // gravel. Reserve space for silhouettes breaking the water.
        out=shoal.length<336*16&&wet.has(rows[j+12])?shoal:rock
        if(out.length>=512*16){
          if(!wet.size||shoal.length>=336*16)break
          continue
        }
      }
      const m=rows.subarray(j,j+20)
      const side=m[0]*m[10]-m[2]*m[8]<0?-1:1
      out.push(side*m[0],0,side*m[2],ink[0]*m[16],m[4],m[5],m[6],ink[1]*m[17],
        m[8],m[9],m[10],ink[2]*m[18],m[12],m[13]+(stone?.41*m[5]:0),m[14],1)
    }
  }
  if(shoal.length){
    rock.length=Math.min(rock.length,512*16-shoal.length)
    rock.push(...shoal)
  }
  return {rock:new Float32Array(rock),rail:new Float32Array(rail)}
}
export function scenery(job,delta,grade,italy){
  if(job.water!==undefined)return water(job)
  if(job.bore!==undefined)return {...job,roof:strip(boreRoof(...tunnels[job.bore]))}
  const tile=makeTile(job,true,delta,true,grade,true)
  const out={id:job,bridges:bridges(job,true),sod:tile.sod,road:strip(tile.road),ground:strip(tile.ground),...props(tile,grade),
    grass:sample(tile.grass,1800),shrubs:sample(tile.shrubs,2700),conifers:sample(tile.conifers,3500)}
  if(grade&&italy){
    // Scene construction paints the shared seam on both road meshes.
    tile.slip=italy.slip(grade)
    out.italy=italy.scene(grade,true,tile)
    if(tile.slip)out.slip=strip(tile.slip)
  }
  return out
}
