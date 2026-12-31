import {patchAtmosphereSource,patchGeospatialSource} from './patch-takram-r188.mjs'

export function takramR188Plugin(){
  return {
    name:'takram-r188',
    enforce:'pre',
    transform(code,id){
      const file=id.split('?')[0]
      if(file.includes('/@takram/three-atmosphere/')&&/webgpu\.(js|cjs)$/.test(file)){
        const next=patchAtmosphereSource(code)
        if(next!==code)return {code:next,map:null}
      }
      if(file.includes('/@takram/three-geospatial/')&&/webgpu\.(js|cjs)$/.test(file)){
        const next=patchGeospatialSource(code)
        if(next!==code)return {code:next,map:null}
      }
    }
  }
}
