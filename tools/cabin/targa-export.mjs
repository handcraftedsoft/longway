// Offline only. Run in an empty work directory with @napi-rs/canvas.
// Use the shipping shell, pivots and consolidated cockpit, without a
// passenger, luggage, opaque glass, removable roof or stationary second stick.
import * as T from 'three/webgpu'
import {float} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {chassis} from '../../src/automobile.js'
import {fitHeadrests,unpackCuts} from '../../src/cabin-maps.js'
import {cabin} from '../../src/cabin.js'

const pkg=createRequire(resolve('package.json'))('@napi-rs/canvas')
globalThis.Path2D=pkg.Path2D
globalThis.document={createElement:()=>pkg.createCanvas(1,1)}
globalThis.self=globalThis
const bytes=file=>readFileSync(new URL('../../public/'+file,import.meta.url))
const gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const {scene:original}=await gltf.parseAsync(new Uint8Array(bytes('models/targa.glb')).buffer,'')
const {body}=chassis(new T.Scene(),original)
fitHeadrests(original.getObjectByName('shell_hide'))
const uv0=bytes('textures/targa-trim.bin')
const cuts=unpackCuts(uv0)
const trim={},blockers=[]
const a={hide:new T.Texture(),grass:new T.Texture()}
const dash=cabin(a,body,original,new T.CubeTexture(),{},null,float(0),{target:(w,h)=>new T.RenderTarget(w,h)})
dash.handset.group.visible=false
original.getObjectByName('mirrorGlass').visible=false
body.updateMatrixWorld(true)
const v=new T.Vector3(),st=new T.Vector2()
body.traverseVisible(o=>{
  if(!o.isMesh)return
  const m=o.material
  const key=m.name.startsWith('cabin/')?m.name.slice(6):o.name
  const target=cuts.has(key)
  if(!target&&(m.transparent||/glass|mirror|panel_|steering_|window/i.test(key)))return
  const g=o.geometry,{position,normal,uv}=g.attributes
  const transform=new T.Matrix3().getNormalMatrix(o.matrixWorld)
  const P=[],N=[],U=[]
  for(let j=0;j<position.count;j++){
    P.push(...v.fromBufferAttribute(position,j).applyMatrix4(o.matrixWorld))
    if(!target)continue
    N.push(...v.fromBufferAttribute(normal,j).applyNormalMatrix(transform))
    U.push(...st.fromBufferAttribute(uv,j))
  }
  // sightlines() appends two duplicate mirror subsets to each shell.
  const I=g.index?Array.from(g.index.array.slice(0,g.userData.fullCount??g.index.count)):Array.from({length:position.count},(_,i)=>i)
  if(target){
    if(trim[key]||cuts.get(key).length!==2*position.count)throw Error('Invalid cut '+key)
    trim[key]={P,N,U,I}
  }else{
    blockers.push({name:key||m.name||'fitting',P:P.map(f=>Math.round(f*1e6)/1e6),I})
  }
  console.log(target?'chart':'body',key||m.name||'fitting',I.length/3)
})
const ordered=Object.fromEntries(Array.from(cuts.keys(),key=>{
  if(!trim[key])throw Error('Missing part '+key)
  return [key,trim[key]]
}))
mkdirSync('build',{recursive:true})
writeFileSync('build/targa-trim.bin',uv0)
writeFileSync('targa.json',JSON.stringify(ordered))
writeFileSync('occluders.json',JSON.stringify(blockers))
