import {createServer} from 'vite'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

// Bake 64-view (8x8) depth-correct octahedral impostor atlases from
// TreeGen Studio (ProcThreeTree, MIT) into 2x2 quadrant 2048x2048 WebP sheets
// (each quadrant is 1024x1024 = 8x8 x 128px cells) with straight-alpha RGB
// and 4-pass per-cell dilation so bilinear filtering & WebP never halo edges.
function unpremultiplyAndDilate(aRaw,sRaw,quadSize,tile){
  const mask=new Uint8Array(quadSize*quadSize)
  const nextMask=new Uint8Array(quadSize*quadSize)
  const aWork=Buffer.from(aRaw)
  const sWork=Buffer.from(sRaw)
  const cells=quadSize/tile
  for(let cy=0;cy<cells;cy++)for(let cx=0;cx<cells;cx++){
    const x0=cx*tile,y0=cy*tile,x1=x0+tile,y1=y0+tile
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const p=y*quadSize+x,i=p*4,a=aRaw[i+3]
      if(a>0){
        const inv=255/a
        aRaw[i]=Math.min(255,Math.round(aRaw[i]*inv))
        aRaw[i+1]=Math.min(255,Math.round(aRaw[i+1]*inv))
        aRaw[i+2]=Math.min(255,Math.round(aRaw[i+2]*inv))
        sRaw[i]=Math.min(255,Math.round(sRaw[i]*inv))
        sRaw[i+1]=Math.min(255,Math.round(sRaw[i+1]*inv))
        sRaw[i+2]=Math.min(255,Math.round(sRaw[i+2]*inv))
        sRaw[i+3]=Math.min(255,Math.round(sRaw[i+3]*inv))
        mask[p]=1
      }else{
        aRaw[i]=aRaw[i+1]=aRaw[i+2]=0
        sRaw[i]=sRaw[i+1]=sRaw[i+2]=sRaw[i+3]=0
      }
    }
    for(let pass=0;pass<4;pass++){
      aRaw.copy(aWork,y0*quadSize*4,y0*quadSize*4,y1*quadSize*4)
      sRaw.copy(sWork,y0*quadSize*4,y0*quadSize*4,y1*quadSize*4)
      for(let y=y0;y<y1;y++){
        const off=y*quadSize
        nextMask.set(mask.subarray(off+x0,off+x1),off+x0)
      }
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        const p=y*quadSize+x
        if(mask[p])continue
        let ar=0,ag=0,ab=0,sr=0,sg=0,sb=0,sa=0,n=0
        const ny0=Math.max(y0,y-1),ny1=Math.min(y1-1,y+1)
        const nx0=Math.max(x0,x-1),nx1=Math.min(x1-1,x+1)
        for(let ny=ny0;ny<=ny1;ny++)for(let nx=nx0;nx<=nx1;nx++){
          if(nx===x&&ny===y)continue
          const np=ny*quadSize+nx
          if(!mask[np])continue
          const ni=np*4
          ar+=aRaw[ni];ag+=aRaw[ni+1];ab+=aRaw[ni+2]
          sr+=sRaw[ni];sg+=sRaw[ni+1];sb+=sRaw[ni+2];sa+=sRaw[ni+3]
          n++
        }
        if(n){
          const i=p*4
          aWork[i]=Math.round(ar/n);aWork[i+1]=Math.round(ag/n);aWork[i+2]=Math.round(ab/n)
          sWork[i]=Math.round(sr/n);sWork[i+1]=Math.round(sg/n);sWork[i+2]=Math.round(sb/n);sWork[i+3]=Math.round(sa/n)
          nextMask[p]=1
        }
      }
      for(let y=y0;y<y1;y++){
        const start=(y*quadSize+x0)*4,end=(y*quadSize+x1)*4
        aWork.copy(aRaw,start,start,end)
        sWork.copy(sRaw,start,start,end)
        const mOff=y*quadSize
        mask.set(nextMask.subarray(mOff+x0,mOff+x1),mOff+x0)
      }
    }
  }
}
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
      unpremultiplyAndDilate(aRaw,sRaw,quadSize,tile)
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
