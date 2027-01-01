import * as T from 'three/webgpu'
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js'
import {gunzipSync} from 'three/addons/libs/fflate.module.js'

// This is a vertex stream, not a replacement car. Rolled faces and
// drilled edges have their own cuts. The phone shell is re-indexed by
// the model simplifier, so it gets its own, much smaller, stream.
export function unpackCuts(compressed){
  const bytes=gunzipSync(compressed)
  const end=4+new DataView(bytes.buffer,bytes.byteOffset).getUint32(0,true)
  if(end%4||end>bytes.length)throw Error('Invalid trim header')
  const lengths=JSON.parse(new TextDecoder().decode(bytes.subarray(4,end)))
  const cuts=new Map()
  let offset=end
  for(const [key,count] of Object.entries(lengths)){
    if(!Number.isSafeInteger(count)||count<3||offset+count*4>bytes.length)throw Error('Invalid trim cut '+key)
    cuts.set(key,new Uint16Array(bytes.buffer,bytes.byteOffset+offset,count*2))
    offset+=count*4
  }
  if(offset!==bytes.length)throw Error('Unexpected trim data')
  return cuts
}

// The old dark headrest cords run up to 19 mm above the rounded backs.
// Press each cord onto the sewn shoulder, keeping its circular section.
// Offsets in mm at tenths of a half-width along the original stitch line.
const seam=[17.4,17,16,14.4,12.3,9.6,7,4,.98,1.67,6.55]
export function fitHeadrests(mesh){
  const g=mesh.geometry
  if(g.userData.fitted)return
  const p=g.getAttribute('position'),s=mesh.scale,o=mesh.position
  for(let i=0;i<p.count;i++){
    if(p.getY(i)*s.y+o.y<1.1)continue
    const x=Math.abs(p.getX(i)*s.x+o.x)
    const station=Math.min(10,Math.abs(x-.337)/.0136)
    const j=Math.min(9,Math.floor(station))
    const tuck=T.MathUtils.lerp(seam[j],seam[j+1],station-j)*.001
    p.setY(i,p.getY(i)-.78*tuck/s.y)
    p.setZ(i,p.getZ(i)-.63*tuck/s.z)
  }
  p.needsUpdate=true
  g.userData.fitted=true
}

export function placeCut(mesh,cuts,key){
  const st=cuts?.get(key)
  if(!st)return false
  const g=mesh.geometry
  if(st.length!==2*g.getAttribute('position').count)throw Error('Trim topology changed for '+key)
  if(key==='shell_hide'&&cuts.has('steering_leather'))fitHeadrests(mesh)
  g.setAttribute('uv',new T.BufferAttribute(st,2,true))
  g.userData.cabinUV=key
  return true
}

// No supported compressed GPU format? Basis returns RGBA32. In that
// case upload the supplied mip chain as ordinary pixels on either API.
export function cabinTexture(input,name,webgl=false){
  let map=input
  if(input.isCompressedTexture&&input.format===T.RGBAFormat){
    const [base]=input.mipmaps
    map=new T.DataTexture(base.data,base.width,base.height)
    map.mipmaps=input.mipmaps
    map.minFilter=T.LinearMipmapLinearFilter
    map.magFilter=T.LinearFilter
    map.generateMipmaps=false
  }
  map.flipY=false
  map.name=name
  const transfer=name==='trimTransfer'
  map.colorSpace=webgl||transfer||name==='seatGrain'||name==='cabinNap'?T.NoColorSpace:T.SRGBColorSpace
  map.anisotropy=webgl||transfer?1:4
  map.needsUpdate=true
  return map
}

export function cabinPaths(spyder,small,webgl=false){
  const base='textures/'+(spyder?'gt':'targa')+'-'
  const suffix=small||webgl?'-small.ktx2':'.ktx2'
  const files={cabinUV:base+(webgl?'trim-gl.bin':'trim.bin'),cabinDye:base+'dye'+suffix,
    cabinNap:base+'nap'+suffix,cabinDials:base+'dials'+suffix}
  return files
}

// Three's WebGL backend advertises the extension list, which can include
// codecs that getExtension() refuses to enable. Probe the existing context
// before the Basis worker chooses its output. The surface atlas needs alpha.
export function cabinSupport(renderer,webgl){
  if(!webgl)return renderer
  const gl=renderer.getContext()
  const get=key=>gl.getExtension(key)
  const enabled=new Set(['EXT_texture_compression_bptc','WEBGL_compressed_texture_astc',
    'WEBGL_compressed_texture_etc','WEBGL_compressed_texture_s3tc'])
  return {extensions:{get,has:key=>enabled.has(key)&&!!get(key)}}
}

export function cabinLibrary(renderer,spyder,compact,webgl=false){
  const support=cabinSupport(renderer,webgl)
  const loader=new KTX2Loader().setWorkerLimit(compact?1:2).detectSupport(support)
  const native=Object.values(loader.workerConfig).some(Boolean)
  const paths=cabinPaths(spyder,compact||!native,webgl)
  // Only the unsimplified open car on a native compression path needs
  // the extra vertex stream. The 512px surface plate carries a compact
  // reduction on UV0 for both phone backends and RGBA-only adapters.
  if(!spyder&&!compact&&!webgl&&native){
    paths.trimUV1='textures/targa-light.bin'
    paths.trimTransfer='textures/targa-light.ktx2'
    paths.seatGrain='textures/targa-grain.ktx2'
  }
  const sources={}
  for(const [name,path] of Object.entries(paths)){
    sources[name]=[path,async blob=>{
      const buffer=await blob.arrayBuffer()
      if(name==='cabinUV'||name==='trimUV1')return unpackCuts(new Uint8Array(buffer))
      const texture=await new Promise((resolve,reject)=>loader.parse(buffer,resolve,reject))
      return cabinTexture(texture,name,webgl)
    }]
  }
  return {sources,dispose:()=>loader.dispose()}
}
