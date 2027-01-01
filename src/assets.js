import {cabinLibrary} from './cabin-maps.js'
import {allocationFailure} from './gpu-allocation.js'
import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {pressSurfaces,surfaceMaps} from './press.js'
import {media,mediaSize,compactPath,previewPath} from './media.js'
import {regional,regionsAt,surveyMaps,streamLead} from './route-assets.js'
import {uploadSurvey,surveyDecoder} from './survey-upload.js'
import {unpackPosts} from './elevation.js'

export function openingModels(spyder){
  const body=spyder?['valdora']:['targa','honey','claret']
  return [...body,'coat','portrait','gravel','basalt','granite']
}
// Source swatches for the GT bake. The game loads only the packed cuts.
export const coachTextures=spyder=>spyder?['valdora-walnut','valdora-saddle']:[]
const textures=['chip','chip-n','seal','foam','powder','scree','scree-n','talus','beds','splits','asphalt','asphalt-n','grass','meadow','pasture','rock','rock-n','ground','shale','shale-n','hide','flora','scrub','contact','clouds','cirrus']
const desktopTextures=['impostor-albedo','impostor-surface']
// Decode scenery in the approach corridor. TextureLoader can leave the
// first full WebP decode until WebGPU copies from an HTMLImageElement.
const townMaps=new Set(['borghi','intonaco','intonaco-n','saloni','fronde','fronde-n','botteghe',
  'ormeggi','lario-impostor-albedo','lario-impostor-surface','albergo'])
const terrain=[...surveyMaps,'bars','soundings','karst','gorge']
const inflate=blob=>new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()

export function releaseMaps(maps){
  for(const map of Object.values(maps))if(map?.isTexture&&map.image){
    map.image.close?.()
    map.dispose()
  }
}

// Immutable bitmaps need no CPU copy after upload. Keep the dimensions
// for subsequent material and mip queries.
export function releaseBitmap(map){
  const {width,height}=map.image
  map.image.close()
  map.image={width,height}
  map.source.dataReady=false
  map.onUpdate=null
}

export async function assets({progress,film,compact,renderer,compression,manager,onSurvey,start,spyder=false}){
  const models=openingModels(spyder)
  const trim=cabinLibrary(renderer,spyder,compact)
  const {signal:lifetime}=manager.abortController
  const loader=new T.TextureLoader(manager),gltf=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  const streaming=start!==undefined
  let strips=typeof OffscreenCanvas!=='undefined'
  const decoder=strips&&surveyDecoder(lifetime)
  async function texture(blob,bitmap){
    if(bitmap){
      const t=new T.Texture(await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'}))
      t.needsUpdate=true
      return t
    }
    const src=URL.createObjectURL(blob)
    try{return await loader.loadAsync(src)}
    finally{URL.revokeObjectURL(src)}
  }
  async function terrainTexture(blob,name,signal){
    const map=new T.Texture()
    map.name=name
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.flipY=false
    try{
      await uploadSurvey(renderer,map,blob,signal,decoder)
      return map
    }catch(error){
      signal.throwIfAborted()
      if(allocationFailure(error))throw error
      // A browser can expose OffscreenCanvas but lack a worker-side
      // 2D context. Reuse this download with its normal image decoder.
      strips=false
      return texture(blob,false)
    }
  }
  function source(name,upgrade,background,signal){
    if(Object.hasOwn(trim.sources,name))return trim.sources[name]
    if(name==='massif'||name==='needles')return ['terrain/packed/'+name+'.bin',async blob=>
      unpackPosts(new Uint8Array(await inflate(blob)),name==='massif'?1:3)]
    if(name==='sight')return ['terrain/sight.bin',inflate]
    if(models.includes(name)){
      const file='models/'+name+'.glb'
      return [compact?compactPath(file):file,async blob=>(await gltf.parseAsync(await blob.arrayBuffer(),'')).scene]
    }
    const relief=terrain.includes(name)
    const asset=spyder&&name==='contact'?'valdora-contact':name
    const path=(relief?'terrain/':'textures/')+asset+(relief&&name!=='horizon'&&name!=='soundings'?'.jpg':'.webp')
    const file=compact?compactPath(path):streaming&&!upgrade?previewPath(path):path
    return [file,async blob=>{
      const district=background&&townMaps.has(name)
      const t=background&&relief&&strips?await terrainTexture(blob,name,signal):
        await texture(blob,district||compact&&relief||!relief&&surfaceMaps.includes(name))
      t.wrapS=t.wrapT=T.RepeatWrapping
      const paving=name.startsWith('asphalt')||name.startsWith('chip')||name==='seal'
      const crowns=['flora','scrub','sprays'].includes(name)||name.includes('impostor-')
      t.anisotropy=paving?12:crowns?4:film?(relief?2:4):1
      t.flipY=!relief&&name!=='contact'&&!name.includes('impostor-')
      if(name==='contact'||name.includes('impostor-'))t.wrapS=t.wrapT=T.ClampToEdgeWrapping
      t.name=name
      if((district||compact||upgrade)&&t.image.close)t.onUpdate=releaseBitmap
      return t
    }]
  }
  async function batch(names,notify,upgrade=false,background=false){
    const maps={},jobs=new Map()
    const cancel=new AbortController()
    const signal=AbortSignal.any([lifetime,cancel.signal])
    const packing=compression&&names.some(name=>surfaceMaps.includes(name))
    let loaded=0,decoded=0,cached=0,next=0
    const queue=names.map(name=>{
      const [path,decode]=source(name,upgrade,background,signal)
      let job
      if(packing&&surfaceMaps.includes(name)){
        job=Promise.withResolvers()
        // The reader and the encoder both observe failures. The encoder
        // may still be waiting on a different file in this batch.
        job.promise.catch(()=>{})
        jobs.set(name,job.promise)
      }
      return {name,path,decode,job,size:mediaSize(path)}
    })
    const total=queue.reduce((n,b)=>n+b.size,0)
    const count=names.length+jobs.size
    const report=()=>notify?.({loaded,total,decoded,count,cached,lakeBytes})
    const step=(n=1)=>{decoded+=n;report()}
    async function read(){
      while(next<queue.length){
        signal.throwIfAborted()
        const {name,path,decode,job,size}=queue[next++]
        let previous=0,fromCache=0
        const value=await media(path,decode,notify?(current,hit)=>{
          const bytes=Math.min(size,current)
          loaded+=bytes-previous
          cached-=fromCache
          fromCache=hit?bytes:0
          cached+=fromCache
          previous=bytes
          report()
        }:null,signal)
        maps[name]=value
        signal.throwIfAborted()
        if(name==='massif')onSurvey(value)
        job?.resolve(value)
        step()
      }
    }
    report()
    const packed=packing&&pressSurfaces(renderer,jobs,step,signal,background)
    const readers=Array.from({length:Math.min(names.length,background?1:compact?4:12)},read)
    try{
      const [compressed]=await Promise.all([packed,...readers])
      return Object.assign(maps,compressed)
    }catch(error){
      next=queue.length
      cancel.abort()
      for(const item of queue)item.job?.reject(error)
      const [result]=await Promise.allSettled([packed,...readers])
      releaseMaps(maps)
      if(result.value)releaseMaps(result.value)
      throw error
    }
  }
  const early=streaming?regionsAt(start,compact?0:streamLead):Object.keys(regional)
  // The occlusion table is valid only at the full survey pitch.
  const opening=['massif',...models,...textures,...Object.keys(trim.sources),...surveyMaps,'bars','soundings',...early.flatMap(k=>regional[k])]
  if(!compact)opening.push('sight',...desktopTextures)
  // The live title uses a second survey. Quote the size of the exact
  // variant it will request without adding it to the first-frame meter.
  const lakeBytes=early.includes('cirque')?0:regional.cirque.reduce((sum,name)=>
    sum+mediaSize(source(name,false,true,lifetime)[0]),0)
  const maps=await batch(opening,progress).finally(trim.dispose)
  return {maps,load:(names,notify)=>batch(names,notify,false,streaming),
    upgrade:streaming&&!compact?names=>batch(names,null,true,true):null}
}
