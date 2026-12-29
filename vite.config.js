import {defineConfig} from 'vite'
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,statSync} from 'node:fs'
import sharp from 'sharp'
import {gzipSync} from 'node:zlib'
import {packPosts} from './src/elevation.js'
import {compactPassenger} from './tools/wishes/compact.mjs'

// Isolate the local, entirely self-hosted game for the dedicated high-
// resolution simulation clock. Static hosts can also use timer mode.
const headers={
  'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Embedder-Policy':'require-corp'
}
// Vite fingerprints its bundles, but copies public/ unchanged. Version
// each master separately so changing a song never expires the terrain.
function fingerprint(data){
  return {bytes:data.length,version:createHash('sha256').update(data).digest('hex').slice(0,16)}
}
// Reduce before download and decode. A full-size survey plus its resized
// copy would otherwise coexist in Safari's image cache. Halving both axes
// preserves the atlas layout and keeps compression blocks aligned.
async function compactImage(path,bytes){
  const image=sharp(bytes)
  const {width,height,channels}=await image.metadata()
  // iPhone WebGPU often has no BC texture support. Cap repeatable detail
  // before decode. Keep the survey, leaf cutouts and road markings sharp.
  const detail=/^textures\/(?:grass|meadow|pasture|rock|shale|scree|powder|beds|splits|ground|talus|foam|clouds|cirrus|hide)(?:-n)?\./.test(path)
  const limit=path.startsWith('terrain/')?1536:detail?512:1024
  let divisor=1
  while(Math.max(width,height)/divisor>limit)divisor*=2
  if(divisor===1)return
  image.resize(width/divisor,height/divisor)
  // Preserve independent channels (normal maps and masks) at full
  // chroma resolution. Alpha-tested foliage needs its exact edges.
  if(channels===3&&path.startsWith('textures/')){
    return [path.replace(/\.webp$/,'.jpg'),await image.jpeg({quality:96,chromaSubsampling:'4:4:4'}).toBuffer()]
  }
  if(path.endsWith('.jpg'))return [path,await image.jpeg({quality:94,chromaSubsampling:'4:4:4'}).toBuffer()]
  return [path,await image.webp({lossless:true,effort:2}).toBuffer()]
}
export default defineConfig(async({command,isPreview})=>{
  if(isPreview)return {
    plugins:[{
      // The static preview middleware normally omits headers on a 304.
      // WebKit checks worker isolation even when reusing its cached body.
      name:'preview-worker-isolation',
      configurePreviewServer(server){
        server.middlewares.use((req,res,next)=>{
          for(const [key,value] of Object.entries(headers))res.setHeader(key,value)
          next()
        })
      }
    }]
  }
  const media={},variants=new Map()
  for(const folder of ['terrain','models','textures','sound']){
    for(const name of readdirSync('public/'+folder)){
      if(name.startsWith('.'))continue
      const path=folder+'/'+name,data=readFileSync('public/'+path)
      media[path]=fingerprint(data)
      if(path==='terrain/massif.bin'||path==='terrain/needles.bin'){
        const posts=new Uint16Array(data.buffer,data.byteOffset,data.byteLength/2)
        const packed=gzipSync(packPosts(posts,name==='massif.bin'?1:3))
        const variant='terrain/packed/'+name
        variants.set(variant,packed)
        media[variant]=fingerprint(packed)
        continue
      }
      const passenger=path==='models/sofia.glb'||path==='models/labradoodle.glb'
      if(!passenger&&!/\.(jpg|webp)$/.test(path))continue
      const small=passenger?[path,await compactPassenger(data)]:await compactImage(path,data)
      if(!small)continue
      const [file,bytes]=small
      const variant=file.replace('/','/mobile/')
      variants.set(variant,bytes)
      media[variant]=fingerprint(bytes)
      media[path].compact=variant
    }
  }
  const cover=fingerprint(readFileSync('public/cover.webp'))
  const artwork=readdirSync('src/intro').filter(file=>/\.(jpg|bin)$/.test(file))
    .reduce((n,file)=>n+statSync('src/intro/'+file).size,0)
  return {
    server:{headers},
    preview:{headers},
    define:{__LONGWAY_MEDIA__:JSON.stringify(media),__LONGWAY_TITLE_BYTES__:artwork},
    plugins:[{
      name:'versioned-media',
      buildStart(){
        if(command==='build')for(const [fileName,source] of variants){
          this.emitFile({type:'asset',fileName,source})
        }
      },
      configureServer(server){
        server.middlewares.use((req,res,next)=>{
          const path=req.url.slice(1).split('?')[0]
          if(!variants.has(path))return next()
          res.setHeader('Content-Type',path.endsWith('.bin')?'application/octet-stream':path.endsWith('.jpg')?'image/jpeg':'image/webp')
          res.setHeader('Cache-Control','no-cache')
          res.end(variants.get(path))
        })
      },
      transformIndexHtml(html){
        return command==='build'?html.replaceAll('/cover.webp','/cover.webp?v='+cover.version):html
      }
    }],
    build:{
      chunkSizeWarningLimit:1150,
      // Optional chunks share the media cache with the running entry
      // module. WebKit can fetch that entry again for a late preload.
      modulePreload:{
        resolveDependencies(_file,deps,{hostType}){
          return hostType==='js'?deps.filter(file=>!/^assets\/index-.*\.js$/.test(file)):deps
        }
      },
      rolldownOptions:{output:{
        codeSplitting:{groups:[{name:'three',test:/[\\/]node_modules[\\/]three[\\/]/}]}
      }}
    }
  }
})
