// Reduce runtime transfer without losing the measured irregular grid.
import {readFileSync,writeFileSync} from 'node:fs'
import {MeshoptEncoder} from 'meshoptimizer'
const data=readFileSync(0)
const count=data.readUInt32LE(),n=data.readUInt32LE(4)
const idx=new Uint32Array(data.buffer,data.byteOffset+8+12*count,n)
const src=data.subarray(8,8+12*count)
await MeshoptEncoder.ready
const [map,used]=MeshoptEncoder.reorderMesh(idx,true,false)
const buf=new Uint8Array(used*12)
for(let i=0;i<count;i++)if(map[i]<used)buf.set(src.subarray(i*12,i*12+12),12*map[i])
const tri=MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer,idx.byteOffset,4*n),n,4)
const v=MeshoptEncoder.encodeVertexBuffer(buf,used,12)
const head=Buffer.alloc(20)
head.write('GIA1')
head.writeUInt32LE(used,4)
head.writeUInt32LE(n,8)
head.writeUInt32LE(v.length,12)
head.writeUInt32LE(tri.length,16)
writeFileSync(process.argv[2],Buffer.concat([head,v,tri]))
