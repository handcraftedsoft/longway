// CC0 plant plates. Pull only the requested colour image from each pinned
// glTF. Decode the KTX2 alpha as well as RGB, in the offline bake only.
import {access,copyFile,mkdir,mkdtemp,readFile,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import sharp from 'sharp'

const sources={
  plane:['plane-tree','plane_leaves_color','c32b9fe0ec875a7adaca31fb5e0b5a7a7afb042d5518515c6de5813c7459f2cc'],
  cypress:['italian-cypress-mature','cypress_leaves_color','f5ae45200909beb774d19f74acdf2453ab8ff74acff766eae54b559929192e7d'],
  flower:['blue-hydrangea','flowers_hydrangea_color','b9d2899e3907b27fa12dec6811ea043d0ffd6a6b829dd35ef98c520fc9b94073']
}
async function transcoder(){
  const path=dirname(fileURLToPath(import.meta.resolve('three/addons/libs/basis/basis_transcoder.js')))
  const tmp=await mkdtemp(join(tmpdir(),'lario-foliage-'))
  try{
    // Three distributes the Emscripten CommonJS wrapper with a .js suffix.
    const cjs=join(tmp,'basis.cjs')
    await copyFile(join(path,'basis_transcoder.js'),cjs)
    const Basis=createRequire(import.meta.url)(cjs)
    const basis=await Basis({wasmBinary:await readFile(join(path,'basis_transcoder.wasm'))})
    basis.initializeBasis()
    return basis
  }finally{await rm(tmp,{recursive:true})}
}
let decoder
export async function plantBytes(name){
  const [slug,,digest]=sources[name]
  const dir='.cache/v3/plates/tevy'
  await mkdir(dir,{recursive:true})
  const file=join(dir,slug+'.glb')
  try{await access(file)}catch{
    execFileSync('curl',['-fsSL','--retry','3','--max-time','180','https://tevy.dev/models/'+slug+'/v1/lod0.glb','-o',file])
  }
  const bytes=await readFile(file)
  if(createHash('sha256').update(bytes).digest('hex')!==digest)throw Error('Unexpected source for '+slug)
  return bytes
}
export async function plate(name,channel='color'){
  const [slug,albedo]=sources[name]
  const image=channel==='bark_color'?'plane_bark_color':albedo.replace(/_color$/,'_'+channel)
  const bytes=await plantBytes(name)
  const end=20+bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.subarray(20,end))
  const {byteOffset,byteLength}=doc.bufferViews[doc.images.find(i=>i.name===image).bufferView]
  const basis=await (decoder??=transcoder())
  const k=new basis.KTX2File(new Uint8Array(bytes.buffer,bytes.byteOffset+end+8+byteOffset,byteLength))
  try{
    if(!k.isValid()||!k.startTranscoding())throw Error('Cannot transcode '+slug)
    const width=k.getWidth(),height=k.getHeight()
    const pixels=Buffer.alloc(width*height*4)
    if(!k.transcodeImage(pixels,0,0,0,13,0,-1,-1))throw Error('Missing RGBA for '+slug)
    return sharp(pixels,{raw:{width,height,channels:4}})
  }finally{k.close();k.delete()}
}
