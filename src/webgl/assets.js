import {cabinLibrary} from '../cabin-maps.js'
import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {media,mediaSize,compactPath,previewPath} from '../media.js'

// Use the existing content-addressed cache, including the small mobile
// atlases on compatible Low and 1536px mountain survey previews on enhanced
// WebGL 2 (Pixel 10 PowerVR D-series). The unpacked survey works without DecompressionStream.
export async function assets(loading,enhanced=false,renderer){
  const gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const spyder=loading.car?.id==='spyder'
  const files=[]
  function add(name,path,decode){files.push({name,path,decode,bytes:0})}
  add('heights','terrain/massif.bin',async blob=>new Uint16Array(await blob.arrayBuffer()))
  const trim=cabinLibrary(renderer,spyder,true,true)
  for(const [name,[path,decode]] of Object.entries(trim.sources))add(name,path,decode)
  const models=spyder?['valdora','coat','portrait']:['targa','coat','portrait','claret','honey']
  for(const name of models){
    const path=name==='targa'||name==='valdora'?'models/webgl/'+name+'.glb':compactPath('models/'+name+'.glb')
    add(name,path,async blob=>(await gltf.parseAsync(await blob.arrayBuffer(),'')).scene)
  }
  const maps=['asphalt','rock','grass','meadow','clouds','flora','scrub','contact']
  for(const file of ['slopes.jpg','ice.jpg','horizon.webp',...maps.map(name=>name+'.webp')]){
    const name=file.split('.')[0],terrain=!maps.includes(name)
    const rawPath=(terrain?'terrain/':'textures/')+file
    const assetPath=enhanced&&terrain?previewPath(rawPath):compactPath(rawPath)
    add(name,assetPath,async blob=>{
      const url=URL.createObjectURL(blob)
      try{
        const map=await new T.TextureLoader().loadAsync(url)
        map.flipY=!terrain
        if(name!=='contact')map.wrapS=map.wrapT=T.RepeatWrapping
        map.anisotropy=name==='asphalt'?(enhanced?8:4):(enhanced?4:2)
        return map
      }finally{URL.revokeObjectURL(url)}
    })
  }
  const progress={loaded:0,cached:0,decoded:0,count:files.length,lakeBytes:0,
    total:files.reduce((n,file)=>n+mediaSize(file.path),0)}
  const result={hide:null}
  async function next(){
    for(let f; (f=files.shift());){
      result[f.name]=await media(f.path,f.decode,(bytes,cached)=>{
        progress.loaded+=bytes-f.bytes
        progress.cached+=(cached?bytes:0)-(f.cached||0)
        f.bytes=bytes
        f.cached=cached?bytes:0
        loading.download(progress)
      },loading.signal)
      progress.decoded++
      loading.download(progress)
    }
  }
  await Promise.all([next(),next(),next()]).finally(trim.dispose)
  return result
}
