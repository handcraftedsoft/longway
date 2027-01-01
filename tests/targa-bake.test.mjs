import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three/webgpu'
import {float,uniform,vec3} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {read} from 'three/addons/libs/ktx-parse.module.js'
import {chassis} from '../src/automobile.js'
import {Drive} from '../src/drive.js'
import {cabin} from '../src/cabin.js'
import {fitPanels} from '../src/cabin-trim.js'
import {cabinLibrary,cabinTexture,placeCut} from '../src/cabin-maps.js'
import {fitTargaWell} from '../src/targa-fit.js'
import {targaBake} from '../src/targa-bake.js'

const readAsset=file=>readFileSync(new URL('../public/'+file,import.meta.url))
const adapter={isWebGPURenderer:true,hasFeature:k=>k==='texture-compression-bc'}
const original=async()=>{
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return (await loader.parseAsync(new Uint8Array(readAsset('models/targa.glb')).buffer,'')).scene
}

test('Only a full-size compressed Targa requests baked transfers and bolster detail',()=>{
  const rgba={...adapter,hasFeature:()=>false}
  const gl={getContext:()=>({getExtension:()=>null})}
  const more=['trimTransfer','trimUV1','seatGrain']
  for(const args of [[adapter,true,false],[adapter,false,true],[rgba,false,false],[gl,false,true,true]]){
    const lib=cabinLibrary(...args)
    for(const key of more)assert.ok(!(key in lib.sources))
    assert.equal(targaBake(lib.sources),null)
    lib.dispose()
  }
  let fileBytes=0,textureBytes=0
  for(const spyder of [false,true]){
    const lib=cabinLibrary(adapter,spyder,false)
    for(const key of more)assert.equal(key in lib.sources,!spyder)
    for(const [key,[path]] of Object.entries(lib.sources)){
      const data=readAsset(path)
      fileBytes+=data.length
      if(!path.endsWith('.ktx2'))continue
      const map=read(data)
      for(const mip of map.levels)textureBytes+=mip.uncompressedByteLength
      if(!more.includes(key))continue
      assert.equal(map.pixelWidth,1024)
      assert.equal(map.pixelHeight,1024)
      assert.equal(map.levels.length,11)
      assert.equal(map.dataFormatDescriptor[0].transferFunction,1)
      assert.equal(map.dataFormatDescriptor[0].colorModel,166)
      assert.equal(cabinTexture(new T.Texture(),key).colorSpace,T.NoColorSpace)
    }
    lib.dispose()
  }
  assert.ok(fileBytes<16_000_000,fileBytes+' bytes')
  assert.ok(textureBytes<64_000_000,textureBytes+' bytes')
})

function vertices(m){
  const p=m.geometry.attributes.position
  m.updateMatrix()
  return Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(m.matrix))
}

test('Both cushions clear the inner door and the outer paint is undisturbed',async()=>{
  const shell=await original()
  const leather=shell.getObjectByName('shell_leather')
  const ivory=shell.getObjectByName('shell_ivory')
  const before=vertices(ivory)
  const shoulder=({x,y,z})=>Math.abs(x)>.38&&Math.abs(x)<.61&&y>.58&&y<1&&z>.23&&z<.455
  assert.ok(vertices(leather).some(p=>shoulder(p)&&p.x>.60))
  fitTargaWell(shell)
  const back=vertices(leather).filter(shoulder)
  const after=vertices(ivory)
  for(const side of [-1,1]){
    const outer=Math.max(...back.map(p=>p.x*side))
    assert.ok(outer>.56&&outer<.568)
    const returns=after.filter(p=>p.x*side>.55&&p.x*side<.70&&p.z>.10&&p.z<.51&&p.y>.80)
    assert.ok(returns.length>10)
    assert.ok(returns.every(p=>p.x*side>outer+.065||p.y>.924))
  }
  for(const [i,p] of before.entries())if(Math.abs(p.x)>.695||p.z<-.412||p.z>.709)
    assert.ok(p.equals(after[i]))
  fitTargaWell(shell)
  assert.deepEqual(vertices(leather).filter(shoulder),back)
})

function verifyChannel(g,channel,key){
  const a=g.getAttribute(channel),ix=g.index?.array
  assert.equal(a.count,g.attributes.position.count,key)
  assert.equal(a.normalized,true,key)
  const uv=a.array
  for(const x of uv)assert.ok(x>0&&x<65535,key+' bounds')
  const n=g.userData.fullCount??ix?.length??a.count
  for(let i=0;i<n;i+=3){
    const p=2*(ix?.[i]??i),q=2*(ix?.[i+1]??i+1),r=2*(ix?.[i+2]??i+2)
    const area=(uv[q]-uv[p])*(uv[r+1]-uv[p+1])-(uv[q+1]-uv[p+1])*(uv[r]-uv[p])
    if(!area)assert.fail(key+' collapsed face '+i/3)
  }
}

test('The live Targa rig preserves the UV0 cut and lights every baked part on its own UV1',async t=>{
  const doc=globalThis.document,path=globalThis.Path2D
  const context=new Proxy({},{
    get:(_,key)=>key==='measureText'?()=>({width:32}):
      /^create.*Gradient$/.test(String(key))?()=>({addColorStop(){}}):()=>{}
  })
  globalThis.document={createElement:()=>({getContext:()=>context})}
  globalThis.Path2D=class {}
  const lib=cabinLibrary(adapter,false,false)
  t.after(()=>{
    lib.dispose()
    if(doc)globalThis.document=doc
    else delete globalThis.document
    if(path)globalThis.Path2D=path
    else delete globalThis.Path2D
  })
  const a={hide:new T.Texture(),grass:new T.Texture()}
  for(const [key,[file,parse]] of Object.entries(lib.sources)){
    a[key]=file.endsWith('.bin')?await parse(new Blob([readAsset(file)])):new T.Texture()
  }
  const model=await original()
  const {body}=chassis(new T.Scene(),model)
  model.traverse(o=>{if(o.isMesh)placeCut(o,a.cabinUV,o.name)})
  const rig=cabin(a,body,model,new T.CubeTexture(),{inside:uniform(0)},null,float(0),
    {target:(w,h)=>new T.RenderTarget(w,h)})
  const apply=targaBake(a,rig.light,vec3(1))
  fitPanels(body,a,apply)
  const parts=new Map()
  body.traverse(o=>{
    const key=o.geometry?.userData.cabinUV
    if(!key)return
    const g=o.geometry,m=o.material
    assert.equal(g.attributes.uv.array,a.cabinUV.get(key))
    verifyChannel(g,'uv1',key)
    if(key==='shell_leather')verifyChannel(g,'uv2',key)
    assert.ok(m.aoNode&&m.lightMapNode&&m.normalNode&&m.roughnessNode,key)
    assert.equal(m.map,a.cabinDye)
    assert.ok(!parts.has(key))
    parts.set(key,o)
  })
  assert.deepEqual(new Set(parts.keys()),new Set(a.cabinUV.keys()))
  // Car-space lateral separation in the lower rear pocket region,
  // where the original door leather passed through the cushion.
  body.updateMatrixWorld(true)
  const span=(key,side)=>{
    const o=parts.get(key),p=o.geometry.getAttribute('position')
    const xs=[],v=new T.Vector3()
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)
      if(side*v.x>.48&&v.z>.04&&v.z<.37&&v.y>.39&&v.y<.526)xs.push(side*v.x)
    }
    assert.ok(xs.length>10,key+' lacks samples beside the seat')
    return xs
  }
  for(const side of [-1,1]){
    const pocket=Math.min(...span('pockets',side))
    const seat=Math.max(...span('shell_leather',side),...span('shell_hide',side))
    assert.ok(pocket-seat>.02,'Door pocket must clear the cushion by at least 20 mm')
  }
  for(const key of ['coir','shell_leather','shell_hide','cards','carpet']){
    const m=parts.get(key).material
    assert.ok(m.isMeshPhysicalNodeMaterial&&m.sheen>0,key)
  }
  assert.ok(parts.get('rim').material.clearcoat>.6)
  assert.ok(parts.get('spokes').material.anisotropy>0)
  assert.throws(()=>apply(parts.get('horn'),'rim'),/light UVs/)

  const v=new Drive(120).state
  const distant=model.getObjectByName('steering')
  v.open=true
  for(const [side,cockpit,detail] of [[-1,false,true],[5,false,false],[0,true,true]]){
    v.cockpit=cockpit
    rig.frame({side,height:1.48,back:.55})
    rig.update(v)
    assert.equal(rig.group.visible,detail)
    assert.equal(distant.visible,!detail)
    assert.equal(rig.mirror.parent.visible,cockpit)
    assert.equal(rig.left.visible,cockpit)
  }
})
