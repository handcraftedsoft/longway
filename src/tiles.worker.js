import {bridges} from './bridge.js'
import {quads} from './quads.js'
import {normals} from './normals.js'
import {extent} from './extent.js'
import {placements} from './placement.js'
import {makeTile} from './tiles.js'
import {highCrowns} from './plant-pages.js'
import {basinData} from './basin.js'
import {swardData} from './sward-data.js'
import {atDelta,deltaSurface} from './floodplain.js'
import {boreRoof} from './bore-roof.js'
import {cataracts,tunnels,LENGTH,TILE,mod} from './route.js'
import {turnForTile} from './turnoffs.js'
const waiting=[]
let delta,compact=false
self.onmessage=({data})=>{
  if(data.compact){compact=true;return}
  if(data.delta){
    delta=deltaSurface(data.delta)
    for(const id of waiting)prepare(id)
    waiting.length=0
    return
  }
  if(data.backdrop!==undefined)return produce(data.backdrop,null,null,true)
  if(data.cascades){
    import('./cascade-grid.js').then(({cascadeGrid})=>{
      const grids=cataracts.map(cascadeGrid)
      const buffers=grids.flatMap(({water,bed})=>[...Object.values(water),...Object.values(bed)])
      self.postMessage({key:data.key,grids},buffers.map(a=>a.buffer))
    }).catch(error=>setTimeout(()=>{throw error}))
    return
  }
  if(data.torri){
    const survey=import('./italy/giau.js').then(({giau})=>giau(compact))
    survey.then(mesh=>{
      self.postMessage({...data,mesh},Object.values(mesh).map(a=>a.buffer))
    }).catch(error=>setTimeout(()=>{throw error}))
    return
  }
  if(data.bore!==undefined){
    const roof=boreRoof(...tunnels[data.bore])
    self.postMessage({...data,roof},Object.values(roof).map(a=>a.buffer))
    return
  }
  if(typeof data!=='number'){
    const result=basinData(data.water,data.lap,compact)
    result.bounds=extent(result.p)
    self.postMessage({...result,key:data.key},[result.cells.buffer,result.p.buffer,result.uv.buffer,result.depth.buffer,result.index.buffer,result.current.buffer,result.shore.buffer,result.bounds.buffer])
    return
  }
  // The starting corridor can arrive before the survey decodes.
  if(!delta&&atDelta(data)){waiting.push(data);return}
  prepare(data)
}
function prepare(data){
  const id=mod(data,LENGTH/TILE)
  if(!turnForTile(data)&&(compact||id!==37&&id!==40&&id!==41))return produce(data)
  import('./italy/scene.js')
    .then(m=>produce(data,m.earthworks(data,compact),m))
    .catch(error=>setTimeout(()=>{throw error}))
}
function produce(data,grade,italy,backdrop=false){
  const tile=makeTile(data,true,delta,compact,grade)
  if(grade){
    tile.slip=italy.slip(grade)
    tile.italy=italy.scene(grade,compact,tile)
  }else if(italy)tile.italy=italy.hillside(tile)
  const {scrub,pine,boulders,posts,fences,rails,debris,fallen,blocks,...output}=tile
  output.bridges=bridges(data,compact)
  output.backdrop=backdrop
  output.placements=placements(tile,grade)
  output.highCrowns=highCrowns(output.shrubs)
  output.sward=swardData(data,tile.ground,compact?null:grade?.line)
  const {uv,p}=output.ground
  let cols=1
  while(uv[2*cols+1]===uv[1])cols++
  output.ground.cells=new Float32Array(quads(p,0,cols,p.length/(3*cols)-1))
  output.ground.n=normals(output.ground)
  output.road.n=normals(output.road)
  output.ground.bounds=extent(output.ground.p)
  output.road.bounds=extent(output.road.p)
  const buffers=[...Object.values(output.road),...Object.values(output.ground),...Object.values(output.placements),output.sod,output.points,output.grass,output.shrubs,output.conifers]
  if(output.slip)buffers.push(...Object.values(output.slip))
  for(const part of output.italy||[])buffers.push(...Object.values(part.data))
  for(const part of output.bridges)buffers.push(...Object.values(part.data))
  self.postMessage(output,[...buffers,output.sward,output.highCrowns].map(x=>x.buffer))
}
