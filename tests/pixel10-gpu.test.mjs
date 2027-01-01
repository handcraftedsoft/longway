import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from 'three/webgpu'
import {
  PowerVRFallbackError,
  adapterInfoOf,
  isPowerVRDSeries,
  readWebGLRenderer,
  selfTestWebGPU
} from '../src/gpu-detect.js'
import {
  configureWebGLPath,
  enhancedWebGL,
  powervrD,
  resetRenderPathState
} from '../src/render-path.js'
import {requestGraphicsDevice} from '../src/graphics.js'
import {createWatchdog,nextLowerQuality,safeWebGLRecoveryURL} from '../src/watchdog.js'
import {browserAdvice,compatibleModeLink,driveLink} from '../src/browser-help.js'
import {glDimensions,glPreset} from '../src/webgl/budget.js'
import {daylight,roadside,surfaces} from '../src/webgl/surfaces.js'
import {bakeVertexColorsToTexture,targa} from '../src/webgl/targa.js'
import * as arcadeShaders from '../src/intro/arcade-shaders.js'
import {picture} from '../src/picture.js'

test('PowerVR D-series detection matches Pixel 10 WebGPU and WebGL identifiers without flagging Pixel 11 C-series or other GPUs',async()=>{
  // Pixel 10 Pro / Pro XL (Tensor G5, PowerVR D-Series DXT-48-1536)
  assert.equal(isPowerVRDSeries({adapterInfo:{vendor:'img-tec',architecture:'d-series'}}),true)
  assert.equal(isPowerVRDSeries({adapterInfo:{vendor:'IMG-TEC',architecture:'D-Series'}}),true)
  assert.equal(isPowerVRDSeries({adapterInfo:{vendor:'imagination',architecture:'d-series'}}),true)
  assert.equal(isPowerVRDSeries({adapterInfo:{vendor:'',architecture:'',description:'PowerVR D-Series DXT-48-1536'}}),true)
  assert.equal(isPowerVRDSeries({
    rendererString:'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2 build 25.3@6908880)'
  }),true)
  assert.equal(isPowerVRDSeries({rendererString:'PowerVR D-Series DXT-48-1536'}),true)

  // Pixel 11 (Tensor G6, PowerVR C-Series CXTP-48-1536) MUST stay on WebGPU
  assert.equal(isPowerVRDSeries({adapterInfo:{vendor:'img-tec',architecture:'c-series'}}),false)
  assert.equal(isPowerVRDSeries({
    adapterInfo:{vendor:'img-tec',architecture:'c-series',description:'PowerVR C-Series CXTP-48-1536'},
    rendererString:'ANGLE (Imagination Technologies, PowerVR C-Series CXTP-48-1536, OpenGL ES 3.2)'
  }),false)

  // Apple, Qualcomm, ARM, desktop GPUs MUST NOT match
  for(const other of [
    {adapterInfo:{vendor:'apple',architecture:'metal-3'}},
    {adapterInfo:{vendor:'qualcomm',architecture:'adreno-8xx'}},
    {adapterInfo:{vendor:'arm',architecture:'valhall'}},
    {rendererString:'Apple GPU'},
    {rendererString:'ANGLE (Apple, Apple M4 Max, OpenGL 4.1)'},
    {rendererString:'ANGLE (Qualcomm, Adreno (TM) 830, OpenGL ES 3.2)'},
    {rendererString:'ANGLE (ARM, Immortalis-G925, OpenGL ES 3.2)'}
  ]){
    assert.equal(isPowerVRDSeries(other),false)
  }

  // Fallback to async requestAdapterInfo when synchronous adapter.info is empty
  const asyncInfo=await adapterInfoOf({
    info:{vendor:'',architecture:''},
    async requestAdapterInfo(){return {vendor:'img-tec',architecture:'d-series',device:'DXT-48-1536'}}
  })
  assert.equal(isPowerVRDSeries({adapterInfo:asyncInfo}),true)

  // WebGL UNMASKED_RENDERER_WEBGL extraction and basic RENDERER fallback
  const unmaskedGL={
    RENDERER:0x1F01,
    isContextLost:()=>false,
    getExtension:name=>name==='WEBGL_debug_renderer_info'?{UNMASKED_RENDERER_WEBGL:0x9246}:null,
    getParameter:p=>p===0x9246?'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)':'WebKit WebGL'
  }
  assert.match(readWebGLRenderer(unmaskedGL),/PowerVR D-Series/)
  const maskedGL={
    RENDERER:0x1F01,
    isContextLost:()=>false,
    getExtension:()=>null,
    getParameter:p=>p===0x1F01?'PowerVR D-Series DXT-48-1536':''
  }
  assert.equal(readWebGLRenderer(maskedGL),'PowerVR D-Series DXT-48-1536')
  assert.equal(readWebGLRenderer({isContextLost:()=>true}),'')
})

test('PowerVR D-series uses WebGPU when self-test passes and throws PowerVRFallbackError when self-test fails or WebGPU is blocklisted',async t=>{
  t.after(()=>resetRenderPathState())
  const liveDevice={name:'dxt-webgpu',lost:new Promise(()=>{})}
  const makeAdapter=(info,textures=16)=>({
    info,
    features:new Set(),
    limits:{maxSampledTexturesPerShaderStage:textures,maxTextureDimension2D:8192},
    async requestDevice(){return liveDevice}
  })

  // 1. Passing self-test on PowerVR D-series keeps WebGPU active (even with 16 sampled texture slots)
  resetRenderPathState()
  let selfTests=0
  const okGPU={async requestAdapter(){return makeAdapter({vendor:'img-tec',architecture:'d-series'},16)}}
  const granted=await requestGraphicsDevice(okGPU,false,undefined,{
    browser:{userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro XL)'},
    rendererString:'',
    selfTest:async()=>{selfTests++;return {ok:true}}
  })
  assert.equal(granted,liveDevice)
  assert.equal(selfTests,1)
  assert.equal(powervrD,true)

  // 2. Failing self-test on PowerVR D-series triggers immediate WebGL 2 fallback signal
  resetRenderPathState()
  let adapterCalls=0
  const buggyGPU={async requestAdapter(){
    adapterCalls++
    return makeAdapter({vendor:'img-tec',architecture:'d-series'})
  }}
  await assert.rejects(
    requestGraphicsDevice(buggyGPU,false,undefined,{
      browser:{userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro XL)'},
      rendererString:'',
      selfTest:async()=>({ok:false,reason:'Workgroup zero-init failed at index 0'})
    }),
    err=>err instanceof PowerVRFallbackError&&/Workgroup zero-init/.test(err.message)
  )
  assert.equal(adapterCalls,1,'must fall back immediately without cycling redundant power hints')
  assert.equal(powervrD,true)

  // 3. Chrome blocklisted WebGPU (requestAdapter -> null) with PowerVR D-Series WebGL renderer string
  resetRenderPathState()
  const blocklistedGPU={async requestAdapter(){return null}}
  await assert.rejects(
    requestGraphicsDevice(blocklistedGPU,false,undefined,{
      browser:{userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro XL)'},
      rendererString:'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)'
    }),
    err=>err instanceof PowerVRFallbackError
  )
  assert.equal(powervrD,true)

  // 4. Pixel 11 (PowerVR C-series) skips PowerVR D-series self-test and uses normal WebGPU path
  resetRenderPathState()
  let cSeriesSelfTests=0
  const pixel11GPU={async requestAdapter(){return makeAdapter({vendor:'img-tec',architecture:'c-series'},24)}}
  const pixel11Device=await requestGraphicsDevice(pixel11GPU,false,undefined,{
    browser:{userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 11)'},
    rendererString:'ANGLE (Imagination Technologies, PowerVR C-Series CXTP-48-1536, OpenGL ES 3.2)',
    selfTest:async()=>{cSeriesSelfTests++;return {ok:false,reason:'should not run'}}
  })
  assert.equal(pixel11Device,liveDevice)
  assert.equal(cSeriesSelfTests,0)
  assert.equal(powervrD,false)
})

test('selfTestWebGPU catches missing adapters, low limits, device loss, workgroup zero-init corruption and timeouts',async()=>{
  assert.equal((await selfTestWebGPU(null)).ok,false)
  assert.equal((await selfTestWebGPU({limits:{maxSampledTexturesPerShaderStage:8}})).ok,false)
  assert.equal((await selfTestWebGPU({
    limits:{maxSampledTexturesPerShaderStage:16},
    async requestDevice(){return {lost:Promise.resolve({message:'lost immediately'}),destroy(){}}}
  })).ok,false)

  let destroyed=false
  const hung=await selfTestWebGPU({
    limits:{maxSampledTexturesPerShaderStage:16},
    requestDevice:()=>new Promise(()=>{}),
  },{timeoutMs:35})
  assert.equal(hung.ok,false)
  assert.match(hung.reason,/timed out/i)

  const failScope=await selfTestWebGPU({
    limits:{maxSampledTexturesPerShaderStage:16},
    async requestDevice(){
      return {
        lost:new Promise(()=>{}),
        pushErrorScope(){},
        popErrorScope:async()=>({message:'Simulated Dawn pipeline miscompile'}),
        destroy(){destroyed=true}
      }
    }
  })
  assert.equal(failScope.ok,false)
  assert.equal(destroyed,true)
})

test('configureWebGLPath enables enhanced high-end WebGL 2 on PowerVR D-series while keeping legacy WebGL 2 and glSafe bounded',t=>{
  t.after(()=>resetRenderPathState())
  const dxtGL={
    RENDERER:0x1F01,
    isContextLost:()=>false,
    getExtension:()=>({UNMASKED_RENDERER_WEBGL:0x9246}),
    getParameter:p=>p===0x9246?'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)':''
  }
  resetRenderPathState()
  configureWebGLPath(dxtGL,new URLSearchParams())
  assert.equal(powervrD,true)
  assert.equal(enhancedWebGL,true)

  // Watchdog safe reload (?glSafe=1) disables enhanced shadow/cubemap mode
  resetRenderPathState()
  configureWebGLPath(dxtGL,new URLSearchParams('renderer=webgl2&quality=low&glSafe=1'))
  assert.equal(powervrD,true)
  assert.equal(enhancedWebGL,false)

  // Legacy iPad / generic compatible mode without explicit quality stays lean
  const legacyGL={RENDERER:0x1F01,isContextLost:()=>false,getExtension:()=>null,getParameter:()=>'Apple GPU'}
  resetRenderPathState()
  configureWebGLPath(legacyGL,new URLSearchParams('renderer=webgl2'))
  assert.equal(powervrD,false)
  assert.equal(enhancedWebGL,false)
})

test('Vertex colours are baked into an exact gl_VertexID DataTexture and stripped from every shadow-receiving WebGL 2 mesh and shader',async t=>{
  const prevDoc=globalThis.document,prevPath=globalThis.Path2D
  globalThis.Path2D=class Path2D{constructor(){}}
  globalThis.document={
    createElement:()=>({
      width:0,height:0,
      getContext:()=>new Proxy({},{
        get:(_target,prop)=>prop==='measureText'?()=>({width:10}):
          /^create(Linear|Radial|Conic)Gradient$/.test(String(prop))?()=>({addColorStop(){}}):()=>{}
      })
    })
  }
  t.after(()=>{
    if(prevDoc===undefined)delete globalThis.document;else globalThis.document=prevDoc
    if(prevPath===undefined)delete globalThis.Path2D;else globalThis.Path2D=prevPath
  })
  // 1. Verify baking accuracy and complete removal of color attributes
  const group=new T.Group()
  const g1=new T.BoxGeometry()
  const c1=new Float32Array(g1.attributes.position.count*4)
  for(let i=0;i<g1.attributes.position.count;i++){
    c1[i*4]=(i%7)/6;c1[i*4+1]=((i+2)%7)/6;c1[i*4+2]=((i+4)%7)/6;c1[i*4+3]=1
  }
  g1.setAttribute('color',new T.BufferAttribute(c1,4))
  const m1=new T.Mesh(g1,new T.MeshBasicMaterial({name:'ivory'}))
  const m1Shared=new T.Mesh(g1,new T.MeshBasicMaterial({name:'ivory'}))
  const g2=new T.BoxGeometry()
  const m2NoColor=new T.Mesh(g2,new T.MeshBasicMaterial({name:'chrome'}))
  group.add(m1,m1Shared,m2NoColor)

  const baked=bakeVertexColorsToTexture(group)
  assert.equal(baked.meshes,1)
  assert.equal(baked.total,g1.attributes.position.count)
  assert.equal(g1.hasAttribute('color'),false)
  assert.equal(g2.hasAttribute('color'),false)
  assert.equal(m1.userData.aoOffset,0)
  assert.equal(m1Shared.userData.aoOffset,0)
  assert.equal(m2NoColor.userData.aoOffset,-1)
  for(let i=0;i<baked.total;i++){
    assert.equal(baked.map.image.data[i*4],Math.round(c1[i*4]*255))
    assert.equal(baked.map.image.data[i*4+1],Math.round(c1[i*4+1]*255))
    assert.equal(baked.map.image.data[i*4+2],Math.round(c1[i*4+2]*255))
  }

  // 2. Compile actual GLSL ES 3.00 shaders for enhanced WebGL 2 with PCF shadows enabled:
  //    every shadow-receiving material must sample sampler2DShadow and declare ZERO vertex colour attributes.
  const r=new T.WebGPURenderer({forceWebGL:true,logarithmicDepthBuffer:true,canvas:{width:320,height:180}})
  r.shadowMap.enabled=true
  r.shadowMap.type=T.PCFShadowMap
  r._initialized=true
  r._bindings={getSharedBindGroup:g=>g}
  r.backend.renderer=r
  r.backend.gl={getExtension(){return null}}

  const scene=new T.Scene()
  const light=daylight(scene,{enhanced:true,shadows:true,carShadow:1024,valleyShadow:2048,cube:256})
  const dummyTex=()=>new T.DataTexture(new Uint8Array(16),2,2,T.RGBAFormat)
  const assetSet={
    clouds:dummyTex(),slopes:dummyTex(),ice:dummyTex(),horizon:dummyTex(),
    rock:dummyTex(),grass:dummyTex(),meadow:dummyTex(),asphalt:dummyTex(),
    contact:dummyTex(),flora:dummyTex(),scrub:dummyTex()
  }
  const soil=new T.DataTexture(new Uint8Array(16),2,2,T.RGFormat)
  const mats={...surfaces(assetSet,light,soil),...roadside(assetSet,light)}

  const {webGLCar}=await import('../tools/compact-model.mjs')
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
  const {NodeIO}=await import('@gltf-transform/core')
  const {ALL_EXTENSIONS}=await import('@gltf-transform/extensions')
  const {MeshoptDecoder}=await import('meshoptimizer')
  await MeshoptDecoder.ready
  const gltfLoader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const carBytes=await webGLCar(await readFile('public/models/targa.glb'))
  const toArrayBuf=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
  const shell=(await gltfLoader.parseAsync(toArrayBuf(carBytes),'')).scene

  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
  const coatNode=(await io.read('public/models/coat.glb')).getRoot().listNodes().find(n=>n.getName()==='Coat')
  const coatPrim=coatNode.getMesh().listPrimitives()[0]
  const coatGeo=new T.BufferGeometry()
  coatGeo.setAttribute('position',new T.BufferAttribute(new Float32Array(coatPrim.getAttribute('POSITION').getArray()),3))
  coatGeo.setAttribute('normal',new T.BufferAttribute(new Float32Array(coatPrim.getAttribute('NORMAL').getArray()),3))
  coatGeo.setAttribute('_arm',new T.BufferAttribute(new Float32Array(coatPrim.getAttribute('_ARM').getArray()),4))
  const coatMesh=new T.Mesh(coatGeo,new T.MeshStandardMaterial({color:0x554433}))
  coatMesh.name='Coat'
  coatMesh.userData=coatNode.getExtras()
  const coatGroup=new T.Group()
  coatGroup.add(coatMesh)
  const carRig=targa(scene,{
    ...assetSet,
    targa:shell,
    coat:coatGroup,
    portrait:new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0xc89d7c})),
    claret:new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0x602020})),
    honey:new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0x9a6b32}))
  },light)

  let bodySampleMesh=null
  carRig.car.traverse(o=>{
    if(o.isMesh){
      assert.equal(o.geometry.hasAttribute('color'),false,'car mesh '+o.name+' retained a vertex color attribute')
      if(!bodySampleMesh&&o.userData.aoOffset>=0)bodySampleMesh=o
    }
  })
  assert.ok(bodySampleMesh,'expected baked cavity mesh on real Targa shell')

  const groundGeo=new T.BoxGeometry()
  groundGeo.setAttribute('state',new T.BufferAttribute(new Float32Array(groundGeo.attributes.position.count*4),4))
  const groundMesh=new T.Mesh(groundGeo,mats.ground)
  groundMesh.receiveShadow=true
  const roadMesh=new T.Mesh(groundGeo,mats.road)
  roadMesh.receiveShadow=true
  scene.add(groundMesh,roadMesh)

  const receivers=[groundMesh,roadMesh,bodySampleMesh,coatMesh]
  for(const mesh of receivers){
    const builder=r.backend.createNodeBuilder(mesh,r)
    builder.scene=scene
    builder.camera=new T.PerspectiveCamera()
    builder.build()
    assert.match(builder.fragmentShader,/sampler2DShadow/,'expected real shadow map sampling on '+(mesh.name||'terrain'))
    assert.doesNotMatch(builder.vertexShader,/\bin\s+vec[34]\s+(?:color|vertexColor)\b/i,
      'shadow receiver '+(mesh.name||'terrain')+' must not declare a per-vertex colour attribute')
  }
  const bodyBuilder=r.backend.createNodeBuilder(bodySampleMesh,r)
  bodyBuilder.scene=scene
  bodyBuilder.camera=new T.PerspectiveCamera()
  bodyBuilder.build()
  assert.match(bodyBuilder.vertexShader,/texelFetch/)
  assert.match(bodyBuilder.vertexShader,/gl_VertexID/)
  assert.match(bodyBuilder.fragmentShader,/samplerCube/)

  // 3. Opening intro WebGL 2 Era 6 shader also samples shadowMap without any per-vertex colour attribute
  assert.match(arcadeShaders.material,/sampler2DShadow\s+shadowMap/)
  assert.match(arcadeShaders.shape,/texelFetch\s*\(\s*vertexColors\s*,\s*ivec2\s*\(\s*gl_VertexID/)
  assert.doesNotMatch(arcadeShaders.shape,/in\s+vec[34]\s+color\b/)
  assert.doesNotMatch(arcadeShaders.shape,/location\s*=\s*2/)
})

test('Watchdog steps down shadows on stalls, ignores paused/hidden intervals and bounds hard context-loss recovery',()=>{
  const steps=[],hard=[]
  const dog=createWatchdog({
    initialQuality:'high',
    shadowsEnabled:true,
    stallMs:2500,
    slowFrameMs:400,
    slowStreakLimit:4,
    heavyAvgMs:110,
    heavyWindow:5,
    onStepDown:info=>steps.push(info),
    onHardRecover:info=>hard.push(info)
  })

  // Inactive (loading / paused / background tab) never fires
  assert.equal(dog.heartbeat(0,40),null)
  assert.equal(dog.poll(10000),null)
  assert.equal(steps.length,0)

  // Sustained heavy load steps High -> Medium while keeping shadows
  dog.setActive(true,1000)
  for(let i=1;i<=5;i++)dog.heartbeat(1000+i*130,130)
  assert.equal(steps.length,1)
  assert.deepEqual({quality:steps[0].quality,shadows:steps[0].shadows,severe:steps[0].severe},
    {quality:'medium',shadows:true,severe:false})

  // Multi-second GPU stall (like PowerVR D-series hang before lockup) immediately sheds shadows -> Low
  assert.equal(dog.poll(6000),'stepped-down')
  assert.equal(steps.length,2)
  assert.deepEqual({quality:steps[1].quality,shadows:steps[1].shadows,severe:steps[1].severe},
    {quality:'low',shadows:false,severe:true})

  // Pausing for 30 seconds causes no false recovery
  dog.setActive(false,6100)
  assert.equal(dog.poll(36100),null)
  dog.setActive(true,36200)
  assert.equal(dog.heartbeat(36240,35),null)
  assert.equal(hard.length,0)

  // If the driver wedges again even after shedding shadows, trigger one bounded safe reload
  assert.equal(dog.poll(40000),'hard-recover')
  assert.equal(hard.length,1)
  assert.equal(dog.poll(45000),null)
  assert.equal(hard.length,1)

  // Context loss while shadows are active recovers automatically once
  const ctxHard=[]
  const dog2=createWatchdog({
    initialQuality:'high',
    shadowsEnabled:true,
    onHardRecover:info=>ctxHard.push(info)
  })
  assert.equal(dog2.contextLost('webglcontextlost'),'hard-recover')
  assert.equal(ctxHard.length,1)
  assert.equal(dog2.contextLost('second-loss'),'manual-recover')

  const url=safeWebGLRecoveryURL('https://endless.nekdenis.dev/?quality=high&gpuCut=skip#pass',12450.4)
  assert.equal(url.searchParams.get('renderer'),'webgl2')
  assert.equal(url.searchParams.get('quality'),'low')
  assert.equal(url.searchParams.get('glSafe'),'1')
  assert.equal(url.searchParams.get('gpuRetry'),'1')
  assert.equal(url.searchParams.get('s'),'12450')
  assert.equal(url.searchParams.has('gpuCut'),false)
  assert.equal(url.hash,'#pass')
  assert.equal(nextLowerQuality('high'),'medium')
  assert.equal(nextLowerQuality('medium'),'low')
  assert.equal(nextLowerQuality('low'),'low')
})

test('Enhanced WebGL 2 presets match iPhone pixel budgets without lowering Desktop High baselines, and error links offer compatible mode',()=>{
  // Desktop High locked baseline invariant (Astra hard rule #2)
  const desktopHigh=picture('high',false)
  assert.ok(desktopHigh.cube>=512)
  assert.ok(desktopHigh.sun>=4096)
  assert.ok(desktopHigh.sky>=5120)

  // Enhanced WebGL 2 scales cleanly across Low -> Medium -> High on Pixel 10 Pro XL viewport (956x440 @ DPR 3)
  const low=glDimensions(956,440,3,'low')
  const med=glDimensions(956,440,3,'medium')
  const high=glDimensions(956,440,3,'high')
  assert.ok(low.width*low.height<=420000)
  assert.ok(med.width*med.height>low.width*low.height*1.8&&med.width*med.height<=910000)
  assert.ok(high.width*high.height>med.width*med.height*1.4&&high.width*high.height<=1450000)
  assert.equal(glPreset('high',true).shadows,true)
  assert.equal(glPreset('high',true).valleyShadow,2048)
  assert.equal(glPreset('medium',true).shadows,true)
  assert.equal(glPreset('low',true).shadows,false)
  assert.equal(glPreset('high',false).shadows,false)

  // Honest error copy and compatible mode URL helpers
  const compat=compatibleModeLink('https://endless.nekdenis.dev/?s=512&gpuRetry=1&gpuCut=skip#valley')
  assert.equal(compat,'https://endless.nekdenis.dev/?s=512&renderer=webgl2#valley')
  assert.equal(driveLink('https://endless.nekdenis.dev/?s=512&renderer=webgl2&glSafe=1&gpuRetry=1'),
    'https://endless.nekdenis.dev/?s=512')

  const runtimeAdvice=browserAdvice({userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro XL) Chrome/139.0'},true,
    {reason:'Context lost during shader link',triedCompatible:false})
  assert.match(runtimeAdvice.detail,/Context lost during shader link/)
  assert.match(runtimeAdvice.detail,/compatible mode/i)
})

for(const [model,primitives,vertices] of [['targa',70,91562],['valdora',75,71220]])
test(`Compact ${model} bakes all ${primitives} COLOR_0 primitives with zero remaining vertex colour attributes`,async()=>{
  const {webGLCar}=await import('../tools/compact-model.mjs')
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
  const {MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js')
  const bytes=await webGLCar(await readFile(`public/models/${model}.glb`))
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  let beforeColored=0
  gltf.scene.traverse(o=>{if(o.isMesh&&o.geometry.hasAttribute('color'))beforeColored++})
  assert.equal(beforeColored,primitives)

  const baked=bakeVertexColorsToTexture(gltf.scene)
  assert.equal(baked.meshes,primitives)
  assert.equal(baked.total,vertices)
  assert.ok(baked.total>40000)
  let afterColored=0
  gltf.scene.traverse(o=>{if(o.isMesh&&o.geometry.hasAttribute('color'))afterColored++})
  assert.equal(afterColored,0)
})

test('The intro screen cannot reuse a body lamp shader while its chase view is rendering',async()=>{
  const {phone}=await import('../src/intro/phone.js')
  const {cameraTarget}=await import('../src/develop.js')
  const {vec3,uniform}=await import('three/tsl')
  const {Group,Mesh,MeshBasicNodeMaterial}=await import('three/webgpu')
  const {coachLight}=await import('../src/coach-light.js')
  const lamp=new MeshBasicNodeMaterial()
  lamp.colorNode=vec3(1,.946,.837).mul(uniform(0).mul(12).add(.434))
  for(const compact of [true,false]){
    const light={polish:()=>vec3(.1)}
    const handset=phone(light,{compact,target:cameraTarget})
    try{
      const screens=[]
      handset.group.traverse(o=>{
        if(o.isMesh&&o.material.isMeshBasicNodeMaterial&&o.material.colorNode)screens.push(o.material)
      })
      assert.equal(screens.length,1)
      const panel=screens[0],original=panel.colorNode,car=new Group()
      const dial=new MeshBasicNodeMaterial()
      dial.colorNode=vec3(.5)
      car.add(new Mesh(undefined,lamp),handset.group,new Mesh(undefined,dial))
      coachLight(car,light)
      assert.equal(lamp.colorNode,dial.colorNode)
      assert.equal(panel.colorNode,original)
      assert.notEqual(panel.colorNode,lamp.colorNode)
    }finally{handset.dispose()}
  }
})

test('safe reload replaces stale branch and parking data with the live driving pose',async()=>{
  const {garageLink,startingPoint}=await import('../src/garage.js')
  const {path}=await import('../src/turnoffs.js')
  const stale='https://example.com/?paused&branch=harbour&u=401&park=4,1&intro=1&gpuCut=foo'
  const v={player:true,assistance:true,s:1263.417,branch:null,u:0,offset:1.5,steer:.09,automatic:true}
  const home={s:1262.09,branch:null,u:0}
  const retry=()=>safeWebGLRecoveryURL(garageLink(stale,'targa',v,1,'medium',false,home)).searchParams
  const p=retry()
  for(const k of ['paused','branch','u','park','gpuCut','intro'])assert.equal(p.has(k),false,k)
  assert.equal(p.get('quality'),'low')
  assert.equal(startingPoint(p).start,v.s)
  const turn=path('harbour',5800).at(452.812)
  Object.assign(v,{s:turn.s,u:turn.u,branch:'harbour'})
  const active=startingPoint(retry())
  assert.equal(active.start,v.s)
  assert.equal(active.point.u,452.812)
  Object.assign(v,{assistance:false,ground:{base:82,pitch:.1,bank:.15}})
  assert.deepEqual(startingPoint(retry()).parked,{offset:1.5,steer:.09,level:82,home,pitch:.1,bank:.15})
})

test('the GL watchdog really suspends both light passes and re-enables them on High',()=>{
  const scene=new T.Scene()
  const light=daylight(scene,{enhanced:true,shadows:false,cube:0})
  const lamps=scene.children.filter(o=>o.isDirectionalLight&&o.castShadow)
  assert.equal(lamps.length,2)
  const passes=()=>lamps.map(o=>o.shadow.autoUpdate||o.shadow.needsUpdate)
  const renderer={shadowMap:{enabled:true}}
  assert.deepEqual(passes(),[false,false])
  light.applyPreset(renderer,{shadows:true,cube:256,carShadow:1024,valleyShadow:2048})
  assert.deepEqual(passes(),[true,true])
  for(const o of lamps)o.shadow.needsUpdate=true
  light.disableShadows(renderer)
  assert.deepEqual(passes(),[false,false])
  assert.equal(renderer.shadowMap.enabled,true)
  light.dispose()
})
