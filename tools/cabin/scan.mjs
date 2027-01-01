import {slottedSpoke} from '../../src/rim.js'
import {fitHeadrests} from '../../src/cabin-maps.js'
import {coachTextures} from '../../src/assets.js'
import * as T from 'three/webgpu'
import {float} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {webGLCar} from '../compact-model.mjs'
import {cabin} from '../../src/cabin.js'
import * as gt from '../../src/spyder.js'
import {dialFaces} from '../../src/instruments.js'
import {letterpress} from '../../src/spyder/instruments.js'

// Run in an offline work directory containing the source plates and
// the optional authoring dependencies. Leave the public build untouched.
const source=file=>fileURLToPath(new URL('../../public/'+file,import.meta.url))
writeFileSync('source-grain.json',JSON.stringify(coachTextures(true).map(id=>source('textures/'+id+'.webp'))))
const pkg=createRequire(resolve('package.json'))('@napi-rs/canvas')
globalThis.Path2D=pkg.Path2D
globalThis.document={createElement:()=>pkg.createCanvas(1,1)}
globalThis.self=globalThis
function dump(o,key,object){
  if(object[key])throw Error('Duplicated '+key)
  const {position,normal,uv}=o.geometry.attributes
  const P=[],N=[],U=[],point=new T.Vector3(),st=new T.Vector2()
  for(let i=0;i<position.count;i++){
    P.push(...point.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld).toArray())
    N.push(...point.fromBufferAttribute(normal,i).transformDirection(o.matrixWorld).toArray())
    if(uv)U.push(...st.fromBufferAttribute(uv,i).toArray())
  }
  const I=o.geometry.index?Array.from(o.geometry.index.array):Array.from({length:position.count},(_,i)=>i)
  object[key]={P,N,U,I}
  console.log(key,P.length/3,U.length/2,I.length/3)
}
const gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
for(const coach of [undefined,gt]){
  const name=coach?'gt':'targa',src=coach?'valdora':'targa'
  const bytes=readFileSync(source('models/'+src+'.glb'))
  const object={},lite={}
  for(const small of [false,true]){
    const data=small?await webGLCar(bytes):bytes
    const {scene}=await gltf.parseAsync(new Uint8Array(data).buffer,'')
    scene.updateMatrixWorld(true)
    scene.traverse(o=>{
      if(!o.isMesh)return
      if(!coach&&o.name==='shell_hide')fitHeadrests(o)
      if((coach?['shell_tan','shell_welt','shell_hide','shell_leather']:['shell_hide','shell_leather','panel_leather','steering_leather']).includes(o.name))
        dump(o,o.name,small?lite:object)
    })
  }
  const body=new T.Group(),original=new T.Group()
  const cell=coach?new T.Group():body
  body.add(original)
  if(coach){body.add(cell);cell.position.fromArray(coach.spec.cell)}
  const a=Object.fromEntries(['hide','grass'].map(k=>[k,new T.Texture()]))
  cabin(a,body,original,new T.CubeTexture(),{},null,float(0),{target:(w,h)=>new T.RenderTarget(w,h)},coach,cell)
  body.updateMatrixWorld(true)
  body.traverse(o=>{
    if(!o.isMesh)return
    const key=o.material.name
    if(key.startsWith('cabin/'))dump(o,key.slice(6),object)
  })
  const phone={}
  const add=(key,geometry)=>dump(new T.Mesh(geometry),key,phone)
  for(let i=0;i<3;i++)add('blade'+i,new T.ShapeGeometry(coach?gt.spokeProfile():slottedSpoke(),5))
  add('front',new T.BoxGeometry(1,1,1))
  add('rim',new T.TorusGeometry(.184,coach?.01255:.01124,12,56))
  const cap=coach?[[32,20],[35,23],[35,37],[33,42],[30,44],[25,45.4],[18,46.6],[10,47.3],[0,47.6]]:
    [[36,22],[38,25],[38,33],[36,38],[31,40],[16,41.6],[0,42]]
  add('horn',new T.LatheGeometry(cap.map(([r,h])=>new T.Vector2(r/1000,h/1000)),24))
  if(!coach){phone.knob=object.knob;phone.gaiter=object.gaiter}
  writeFileSync(name+'-phone.json',JSON.stringify(phone))
  writeFileSync(name+'.json',JSON.stringify(object))
  writeFileSync(name+'-lite.json',JSON.stringify(lite))
  if(coach)writeFileSync('gt-print.png',letterpress().image.toBuffer('image/png'))
  if(!coach)writeFileSync('targa-print.png',dialFaces().image.toBuffer('image/png'))
}
