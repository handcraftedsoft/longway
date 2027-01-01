import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three/webgpu'
import {float} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {read} from 'three/addons/libs/ktx-parse.module.js'
import {cabin} from '../src/cabin.js'
import * as coach from '../src/spyder.js'
import {fitPanels,dressPanel} from '../src/cabin-trim.js'
import {cabinPaths,cabinSupport,cabinTexture,cabinLibrary,placeCut,unpackCuts} from '../src/cabin-maps.js'
import {webGLCar} from '../tools/compact-model.mjs'
import {bakeVertexColorsToTexture,targa} from '../src/webgl/targa.js'
import {daylight} from '../src/webgl/surfaces.js'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'

const bytes=file=>readFileSync(new URL('../public/'+file,import.meta.url))
const gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
function documentForCabin(t){
  const doc=globalThis.document,path=globalThis.Path2D
  globalThis.Path2D=class {}
  const context=new Proxy({},{
    get:(_,key)=>key==='measureText'?()=>({width:30}):
      /^create.*Gradient$/.test(String(key))?()=>({addColorStop(){}}):()=>{}
  })
  globalThis.document={createElement:()=>({getContext:()=>context})}
  t.after(()=>{
    if(doc)globalThis.document=doc
    else delete globalThis.document
    if(path)globalThis.Path2D=path
    else delete globalThis.Path2D
  })
}

function checkUnwrap(g,key){
  const {uv,position}=g.attributes
  assert.equal(uv.count,position.count,key)
  assert.equal(uv.normalized,true,key)
  const st=uv.array
  for(let k=0;k<st.length;k++)assert.ok(st[k]>0&&st[k]<65535,key+' gutter')
  const idx=g.index?.array
  const count=idx?.length??uv.count
  for(let i=0;i<count;i+=3){
    const a=(idx?.[i]??i)*2,b=(idx?.[i+1]??i+1)*2,c=(idx?.[i+2]??i+2)*2
    const area=(st[b]-st[a])*(st[c+1]-st[a+1])-(st[b+1]-st[a+1])*(st[c]-st[a])
    if(!area)assert.fail('Collapsed '+key+' triangle '+i/3)
  }
}
for(const spyder of [false,true]){
  const name=spyder?'GT':'Targa'
  const file=spyder?'models/valdora.glb':'models/targa.glb'
  test(name+' fits the printed UVs to the moving wheel, gaiter and consolidated interior',t=>{
    documentForCabin(t)
    const body=new T.Group(),original=new T.Group(),cell=spyder?new T.Group():body
    body.add(original)
    if(spyder)body.add(cell)
    const cuts=unpackCuts(bytes(cabinPaths(spyder,false).cabinUV))
    const a={cabinUV:cuts,cabinDye:new T.Texture(),cabinNap:new T.Texture(),
      cabinDials:new T.Texture(),hide:new T.Texture(),grass:new T.Texture()}
    const rig=cabin(a,body,original,new T.CubeTexture(),{},null,float(0),
      {target:(w,h)=>new T.RenderTarget(w,h)},spyder?coach:undefined,cell)
    fitPanels(body,a)
    const attached=new Set()
    body.traverse(m=>{
      const key=m.geometry?.userData.cabinUV
      if(!key)return
      checkUnwrap(m.geometry,key)
      assert.equal(m.material.map,a.cabinDye)
      assert.ok(m.material.normalNode&&m.material.roughnessNode&&m.material.aoNode)
      assert.ok(!attached.has(key))
      attached.add(key)
    })
    assert.deepEqual(attached,new Set([...cuts.keys()].filter(k=>!k.includes('_'))))
    for(const part of ['rim','horn','spokes','dashboard','carpet','fascia','gaiter','knob',
      ...spyder?['pouch','glovebox']:['lining','coir','heel','pockets','cards','insert']])
      assert.ok(attached.has(part),part)
    const before=rig.wheel.children.map(m=>m.geometry.getAttribute('uv'))
    rig.wheel.rotation.z=.55
    rig.wheel.updateMatrixWorld()
    rig.wheel.children.forEach((m,i)=>assert.equal(m.geometry.getAttribute('uv'),before[i]))
    assert.throws(()=>placeCut(new T.Mesh(new T.PlaneGeometry()),cuts,'rim'),/topology/)
    assert.equal(dressPanel(new T.MeshStandardNodeMaterial(),a).map,a.cabinDye)
  })

  test(name+' WebGL fits the steering parts, uses the dial print and keeps the shadow path colour-free',async t=>{
    documentForCabin(t)
    const scene=new T.Scene()
    const light=daylight(scene,{enhanced:true,shadows:true,carShadow:1024,valleyShadow:2048,cube:256})
    const packed=await webGLCar(bytes(file))
    const shell=(await gltf.parseAsync(new Uint8Array(packed).buffer,'')).scene
    const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
    const coat=(await io.readBinary(bytes('models/coat.glb'))).getRoot().listNodes().find(o=>o.getName()==='Coat')
    const dummy=()=>new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
    const cloth=dummy()
    cloth.name='Coat'
    cloth.userData=coat.getExtras()
    const prim=coat.getMesh().listPrimitives()[0]
    cloth.geometry=new T.BufferGeometry()
    for(const attr of ['POSITION','NORMAL','_ARM']){
      const a=prim.getAttribute(attr)
      cloth.geometry.setAttribute(attr.toLowerCase(),new T.BufferAttribute(Float32Array.from(a.getArray()),a.getElementSize()))
    }
    const cuts=unpackCuts(bytes(cabinPaths(spyder,true,true).cabinUV))
    const a={cabinUV:cuts,cabinDye:new T.Texture(),cabinNap:new T.Texture(),cabinDials:new T.Texture(),
      coat:new T.Group().add(cloth),portrait:dummy(),claret:dummy(),honey:dummy(),
      [spyder?'valdora':'targa']:shell}
    const rig=targa(scene,a,light,spyder?coach:undefined)
    let wheel=0,dials=0,exterior=0
    rig.car.traverse(m=>{
      if(!m.isMesh)return
      assert.ok(!m.geometry.hasAttribute('color'))
      if(m.material.userData.cabinUV&&m.parent.parent===rig.dash.mount){
        if(m.geometry.userData.cabinUV==='steering_leather')exterior++
        else wheel++
        checkUnwrap(m.geometry,'compact wheel')
      }
      if(m.material.fragmentNode?.value===a.cabinDials)dials++
    })
    assert.equal(wheel,1)
    assert.equal(exterior,spyder?0:1)
    assert.ok(dials>=1)
    assert.doesNotThrow(()=>rig.dash.update({rpm:3500,speed:12,time:17,wheel:0}))
    rig.dispose()
    light.dispose?.()
  })

  for(const lite of [false,true])test(name+' original '+(lite?'Pixel':'WebGPU')+' shell matches the cut stream',async()=>{
    const cuts=unpackCuts(bytes(cabinPaths(spyder,lite,lite).cabinUV))
    const source=bytes(file)
    const packed=lite?await webGLCar(source):source
    const {scene}=await gltf.parseAsync(new Uint8Array(packed).buffer,'')
    let applied=0
    scene.traverse(mesh=>{
      if(!mesh.isMesh)return
      const {position,normal,color,uv}=mesh.geometry.attributes
      if(placeCut(mesh,cuts,mesh.name)){
        checkUnwrap(mesh.geometry,mesh.name)
        applied++
      }else assert.equal(mesh.geometry.attributes.uv,uv)
      assert.equal(mesh.geometry.attributes.position,position)
      assert.equal(mesh.geometry.attributes.normal,normal)
      assert.equal(mesh.geometry.attributes.color,color)
    })
    assert.equal(applied,4)
    assert.ok(scene.getObjectByName(spyder?'shell_tan':'shell_hide').geometry.userData.cabinUV)
    if(lite){
      const baked=bakeVertexColorsToTexture(scene)
      scene.traverse(m=>{if(m.isMesh)assert.ok(!m.geometry.hasAttribute('color'))})
      assert.equal(baked.total,spyder?71220:91562)
      baked.map.dispose()
    }
  })
}
test('Only the selected car is requested, with matching mip levels and linear surface data',()=>{
  let sum=0,textureBytes=0
  for(const spyder of [true,false])for(const compact of [true,false]){
    const paths=cabinPaths(spyder,compact)
    const atlas=read(bytes(paths.cabinDye))
    const detail=read(bytes(paths.cabinNap))
    assert.equal(atlas.pixelWidth,compact?512:2048)
    assert.equal(atlas.pixelHeight,atlas.pixelWidth)
    assert.equal(detail.pixelWidth,atlas.pixelWidth)
    assert.equal(detail.pixelHeight,atlas.pixelHeight)
    assert.equal(atlas.dataFormatDescriptor[0].transferFunction,2)
    assert.equal(detail.dataFormatDescriptor[0].transferFunction,1)
    for(const [name,path] of Object.entries(paths)){
      assert.ok(path.startsWith('textures/'+(spyder?'gt':'targa')+'-'))
      const data=bytes(path)
      if(!compact)sum+=data.length
      if(name==='cabinUV')continue
      const k=read(data)
      assert.equal(k.supercompressionScheme,2)
      assert.equal(k.dataFormatDescriptor[0].colorModel,166)
      assert.equal(k.levels.length,Math.log2(Math.max(k.pixelWidth,k.pixelHeight))+1)
      assert.equal(k.levels.at(-1).uncompressedByteLength,16)
      if(!compact)for(const level of k.levels)textureBytes+=level.uncompressedByteLength
    }
  }
  assert.ok(sum<16_000_000)
  assert.ok(textureBytes<64_000_000)
})
test('WebGL requires an enabled codec for the surface atlas, not just an advertised one',()=>{
  const context={getExtension:key=>key==='WEBGL_compressed_texture_etc'?{}:null}
  const renderer={isWebGPURenderer:true,hasFeature:()=>true,getContext:()=>context}
  assert.equal(cabinSupport(renderer,false),renderer)
  const {extensions}=cabinSupport(renderer,true)
  assert.ok(extensions.has('WEBGL_compressed_texture_etc'))
  assert.equal(extensions.has('WEBGL_compressed_texture_astc'),false)
  assert.equal(extensions.has('EXT_texture_compression_bptc'),false)
  context.getExtension=()=>null
  assert.equal(extensions.has('WEBGL_compressed_texture_etc'),false)
})
test('A GPU without a compressed format uses small RGBA mipmaps, with the correct colour space',()=>{
  const lib=cabinLibrary({isWebGPURenderer:true,hasFeature:()=>false},false,false)
  assert.equal(lib.sources.cabinDye[0],cabinPaths(false,true).cabinDye)
  lib.dispose()
  const levels=[2,1].map(size=>({width:size,height:size,data:new Uint8Array(size*size*4)}))
  const tex=new T.CompressedTexture(levels,2,2,T.RGBAFormat)
  const unpacked=cabinTexture(tex,'cabinDye')
  assert.equal(unpacked.isDataTexture,true)
  assert.equal(unpacked.mipmaps[1].data,levels[1].data)
  assert.equal(unpacked.colorSpace,T.SRGBColorSpace)
  assert.equal(unpacked.flipY,false)
  assert.equal(unpacked.wrapS,T.ClampToEdgeWrapping)
  assert.equal(cabinTexture(tex,'cabinDye',true).colorSpace,T.NoColorSpace)
  assert.equal(cabinTexture(tex,'cabinNap').colorSpace,T.NoColorSpace)
})
