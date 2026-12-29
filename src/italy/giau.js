// Kept out of the opening worker. Decode after the first cirque is
// requested, including on direct jumps to the winter road.
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {media} from '../media.js'
import {extent} from '../extent.js'
import {normals} from '../normals.js'

export async function unpack(data,small=false){
  const fail=()=>{throw Error('Incomplete pass survey')}
  if(data.byteLength<20)fail()
  const head=new DataView(data.buffer,data.byteOffset,20)
  const [count,len,vertices,tri]=[4,8,12,16].map(i=>head.getUint32(i,true))
  if(head.getUint32(0,false)!==0x47494131||20+vertices+tri!==data.byteLength||
    !count||count>(small?20000:400000)||!len||len%3||len>6*count)fail()
  await MeshoptDecoder.ready
  const raw=new Uint8Array(count*12)
  const idx=count<65536?new Uint16Array(len):new Uint32Array(len)
  MeshoptDecoder.decodeVertexBuffer(raw,count,12,data.subarray(20,20+vertices))
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer),len,idx.BYTES_PER_ELEMENT,data.subarray(20+vertices))
  const xyz=new Uint16Array(raw.buffer)
  const p=new Float32Array(count*3),uv=new Float32Array(count*2),stone=new Uint8Array(4*count)
  for(let i=0;i<count;i++){
    p[i*3]=2300+xyz[i*6]*.032
    p[i*3+1]=xyz[i*6+1]*.016-20
    p[i*3+2]=xyz[i*6+2]*.0375-16490
    uv[i*2]=raw[i*12+6]/255
    uv[i*2+1]=raw[i*12+7]/255
    for(let j=0;j<4;j++)stone[i*4+j]=raw[i*12+8+j]
  }
  for(let i=0;i<len;i++)if(idx[i]>=count)fail()
  return {p,idx,uv,stone,n:normals({p,idx}),bounds:extent(p)}
}
export function giau(small=false){
  const path=small?'terrain/gusela-small.bin':'terrain/gusela.bin'
  return media(path,async blob=>unpack(new Uint8Array(await blob.arrayBuffer()),small))
}
