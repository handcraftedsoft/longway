import {gpuAttribute,directVertex} from './gpu.js'

// A caster can enter the sun frustum several tiles before it enters the
// view frustum. Initialise the geometry through the same owner as a
// colour draw, and borrow its position and index buffers. In particular,
// don't duplicate the car (including mirror subsets) for the near shadow.
export function shadowStreams(renderer){
  const {device}=renderer.backend
  const records=new WeakMap(),topologies=new WeakMap()
  function upload(data,usage){
    const buffer=device.createBuffer({size:(data.byteLength+3)&~3,usage,mappedAtCreation:true,label:'Sun / stream'})
    new data.constructor(buffer.getMappedRange(),0,data.length).set(data)
    buffer.unmap()
    return buffer
  }
  function prepare(geo){
    if(!renderer._geometries.has(geo))renderer._geometries.initGeometry(geo)
    const {position,uv}=geo.attributes
    const {shadowIndices,armPose,joints,fullCount}=geo.userData
    const info={size:shadowIndices?.length||fullCount||geo.index?.count||position.count,generation:-1}
    const owned=[]
    function vertex(data){
      const buffer=upload(data,GPUBufferUsage.VERTEX)
      owned.push(buffer)
      return buffer
    }
    // Some imported shapes use an interleaved stride, or a normalised
    // compact UV. Convert just that stream. An opaque caster needs no UV.
    if(!directVertex(position,3)){
      const data=new Float32Array(position.count*3)
      for(let i=0;i<position.count;i++){
        data[i*3]=position.getX(i);data[i*3+1]=position.getY(i);data[i*3+2]=position.getZ(i)
      }
      info.base=vertex(data)
    }else info.position=position
    info.getUV=()=>{
      if(directVertex(uv,2)){
        info.coords=uv
        return gpuAttribute(renderer,uv,'VERTEX')
      }
      const data=new Float32Array(position.count*2)
      if(uv)for(let i=0;i<position.count;i++){data[i*2]=uv.getX(i);data[i*2+1]=uv.getY(i)}
      return vertex(data)
    }
    // The view culler rewrites the terrain index buffer each frame.
    // Keep a complete immutable topology for the light, shared across
    // any number of strips of the same shape, including at lap seams.
    let topology
    if(shadowIndices){
      topology=topologies.get(shadowIndices)
      if(!topology){
        topology={index:upload(shadowIndices,GPUBufferUsage.INDEX),users:0}
        topologies.set(shadowIndices,topology)
      }
      topology.users++
      info.index=topology.index
      info.format=shadowIndices.BYTES_PER_ELEMENT===4?'uint32':'uint16'
    }else if(geo.index){
      info.elements=geo.index
      info.format=geo.index.array.BYTES_PER_ELEMENT===4?'uint32':'uint16'
    }
    if(armPose){
      const w=geo.attributes._arm,v=new Uint8Array(w.count*4)
      for(let i=0;i<w.count;i++)for(let j=0;j<4;j++)v[i*4+j]=Math.round(w.getComponent(i,j)*255)
      info.arm=vertex(v)
      info.fingers=vertex(geo.attributes._hold.data.array)
    }
    if(joints){
      const words=({array:a})=>new Uint32Array(a.buffer,a.byteOffset,a.byteLength/4)
      const bones=words(geo.attributes._bone),weights=words(geo.attributes._weight)
      const packed=new Uint32Array(bones.length*2)
      for(let i=0;i<bones.length;i++){
        packed[i*2]=bones[i]
        packed[i*2+1]=weights[i]
      }
      info.skin=vertex(packed)
    }
    function remove(){
      geo.removeEventListener('dispose',remove)
      for(const buffer of owned)buffer.destroy()
      if(topology&&--topology.users===0){
        topology.index.destroy()
        topologies.delete(shadowIndices)
      }
      records.delete(geo)
    }
    geo.addEventListener('dispose',remove)
    records.set(geo,info)
    return info
  }
  return function bind(geo,alpha=false){
    const state=records.get(geo)??prepare(geo)
    // Disposing a sibling geometry can retire shared attributes. Check
    // Three's own counter before reusing a handle. A kea pulling a strap
    // also changes the position version between two shadow exposures.
    const generation=renderer._attributes.disposeVersion
    if(generation!==state.generation||state.version!==state.position?.version){
      if(state.position)state.base=gpuAttribute(renderer,state.position,'VERTEX')
      if(state.coords)state.uv=gpuAttribute(renderer,state.coords,'VERTEX')
      if(state.elements)state.index=gpuAttribute(renderer,state.elements,'INDEX')
      state.generation=generation
      state.version=state.position?.version
    }
    if(alpha&&!state.uv)state.uv=state.getUV()
    return state
  }
}
