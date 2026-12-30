import {createServer} from 'vite'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

// Bake 64-view (8x8) depth-correct octahedral impostor atlases from
// TreeGen Studio (ProcThreeTree, MIT) into 2x2 quadrant 1024x1024 WebP sheets.
const PACKS={
  impostor:[
    {q:[0,0], species:'Norway Spruce', seed:101, height:14},
    {q:[1,0], species:'European Larch', seed:207, height:13},
    {q:[0,1], species:'Norway Spruce', seed:313, height:13, habit:'snow'},
    {q:[1,1], species:'Norway Spruce', seed:419, height:15, habit:'moss'},
  ],
  'lario-impostor':[
    {q:[0,0], species:'Sweet Chestnut', seed:501, height:14},
    {q:[1,0], species:'Holm Oak', seed:617, height:13},
    {q:[0,1], species:'Mediterranean Olive', seed:709, height:9},
    {q:[1,1], species:'Italian Cypress', seed:823, height:15},
  ],
}

const root=resolve('.')
mkdirSync('.cache',{recursive:true})
writeFileSync('.cache/bake.html',`<!doctype html><canvas id="bake" width="512" height="512"></canvas><script type="module">
import * as T from 'three'
import {ThreeJSTreeGen,bakeImpostor} from '/.cache/treegen/src/index.js'
window._tg={T,ThreeJSTreeGen,bakeImpostor}
</script>`)
const server=await createServer({
  configFile:false,
  root,
  server:{host:'127.0.0.1',port:4199,strictPort:true,fs:{allow:[root]}},
  logLevel:'error',
})
await server.listen()

const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
const meta={}
try{
  const page=await browser.newPage({viewport:{width:512,height:512}})
  page.on('console',m=>{if(m.type()==='error')console.error('PAGE:',m.text())})
  page.on('pageerror',e=>console.error('PAGEERR:',e.message))
  await page.goto('http://127.0.0.1:4199/.cache/bake.html',{waitUntil:'networkidle'})
  await page.waitForFunction(()=>!!window._tg,null,{timeout:30000})

  for(const [packName,specs] of Object.entries(PACKS)){
    const tile=128,quadSize=tile*8,sheetSize=quadSize*2
    const albedoBuf=Buffer.alloc(sheetSize*sheetSize*4)
    const surfaceBuf=Buffer.alloc(sheetSize*sheetSize*4)
    meta[packName]=[]

    for(const spec of specs){
      const res=await page.evaluate(async(s)=>{
        const {T,ThreeJSTreeGen,bakeImpostor}=window._tg
        const canvas=document.getElementById('bake')
        if(!window._bakeRenderer){
          window._bakeRenderer=new T.WebGLRenderer({canvas,antialias:false,alpha:true,preserveDrawingBuffer:true})
        }
        const renderer=window._bakeRenderer
        const tree=new ThreeJSTreeGen(s)
        const atlas=bakeImpostor(renderer,tree,{system:'depth',grid:8,tile:128,supersample:2})
        const size=atlas.size
        const read=(idx)=>{
          const data=new Uint8Array(size*size*4)
          renderer.readRenderTargetPixels(atlas.target,0,0,size,size,data,undefined,idx)
          // Flip Y because WebGL readPixels is bottom-up, whereas image files are top-down.
          const flipped=new Uint8Array(size*size*4)
          const row=size*4
          for(let y=0;y<size;y++)flipped.set(data.subarray((size-1-y)*row,(size-y)*row),y*row)
          // Encode as base64 in chunks
          let bin=''
          for(let i=0;i<flipped.length;i+=8192)bin+=String.fromCharCode(...flipped.subarray(i,i+8192))
          return btoa(bin)
        }
        const out={
          size,
          center:[atlas.center.x,atlas.center.y,atlas.center.z],
          radius:atlas.radius,
          height:tree.bounds.max.y-tree.bounds.min.y,
          minY:tree.bounds.min.y,
          albedo:read(0),
          surface:read(1),
        }
        atlas.dispose()
        tree.dispose?.()
        return out
      },spec)

      const aRaw=Buffer.from(res.albedo,'base64')
      const sRaw=Buffer.from(res.surface,'base64')
      const [qx,qy]=spec.q
      const ox=qx*quadSize,oy=qy*quadSize
      for(let y=0;y<quadSize;y++){
        const srcOff=y*quadSize*4
        const dstOff=((oy+y)*sheetSize+ox)*4
        aRaw.copy(albedoBuf,dstOff,srcOff,srcOff+quadSize*4)
        sRaw.copy(surfaceBuf,dstOff,srcOff,srcOff+quadSize*4)
      }
      meta[packName].push({
        species:spec.species,habit:spec.habit||'default',seed:spec.seed,q:spec.q,
        center:res.center,radius:res.radius,height:res.height,minY:res.minY
      })
      console.log('baked',packName,spec.species,spec.habit||'default','radius:',res.radius.toFixed(2),'height:',res.height.toFixed(2))
    }

    mkdirSync('public/textures',{recursive:true})
    await sharp(albedoBuf,{raw:{width:sheetSize,height:sheetSize,channels:4}})
      .webp({quality:90,alphaQuality:95,effort:5})
      .toFile(`public/textures/${packName}-albedo.webp`)
    await sharp(surfaceBuf,{raw:{width:sheetSize,height:sheetSize,channels:4}})
      .webp({quality:94,alphaQuality:96,effort:5})
      .toFile(`public/textures/${packName}-surface.webp`)
    console.log('wrote',`public/textures/${packName}-{albedo,surface}.webp`)
  }
  writeFileSync('src/impostor-meta.json',JSON.stringify(meta,null,2)+'\n')
}finally{
  await browser.close()
  await server.close()
}
