// A visibility blocker must stay above this height during the *whole*
// transition to the lake skyline. Targets keep the higher survey height.
// Round down to the next sixteenth, including a guard for shader rounding.
import {readFileSync,writeFileSync} from 'node:fs'
import {preAlpineHeight} from '../src/massif.js'
import {mountainGrid,BLOCK} from '../src/mountain-grid.js'
import {LENGTH,mod} from '../src/route.js'

const bytes=readFileSync(process.argv[2])
const data=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2)
const {xyz,posts}=mountainGrid(data,false)
for(let i=0;i<xyz.length;i+=3){
  const y=xyz[i+1]
  if(y<=220)continue
  const h=preAlpineHeight(xyz[i],y,mod(-xyz[i+2],LENGTH))
  const k=i/3
  data[Math.floor(k/posts)*BLOCK+4+k%posts]=Math.floor((h+128)*16)-2
}
writeFileSync(1,bytes)
