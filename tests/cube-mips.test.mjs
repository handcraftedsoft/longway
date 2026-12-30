import test from 'node:test'
import assert from 'node:assert/strict'
import {cubeMipmaps,planarMipmaps} from '../src/cube-mips.js'

test('cubeMipmaps builds a full 512px 10-mip pyramid in one compute pass per face and cleans up on resize/dispose',()=>{
  const prevUsage=globalThis.GPUTextureUsage
  globalThis.GPUTextureUsage={STORAGE_BINDING:16,TEXTURE_BINDING:4,COPY_SRC:1}
  try{
    const created=[],dispatches=[],copies=[],destroyed=[]
    let fallbacks=0
    const device={
      createShaderModule:d=>d,
      createComputePipeline:d=>({label:d.label,getBindGroupLayout:()=>({})}),
      createSampler:d=>d,
      createTexture:d=>{
        const tex={
          ...d,
          createView:v=>({...v,tex}),
          destroy(){destroyed.push(this)}
        }
        created.push(tex)
        return tex
      },
      createBindGroup:d=>d,
      createCommandEncoder:()=>({
        beginComputePass:()=>({
          setPipeline(){},
          setBindGroup(){},
          dispatchWorkgroups(x,y){dispatches.push([x,y])},
          end(){}
        }),
        copyTextureToTexture(src,dst,size){copies.push({srcMip:src.mipLevel,dstMip:dst.mipLevel,layer:dst.origin?.[2]??0,size})},
        finish:()=>({})
      }),
      queue:{submit(){}}
    }
    const makeCubeTex=(size,mips,format='rgba16float')=>({
      width:size,height:size,mipLevelCount:mips,format,
      createView:v=>v
    })
    let gpuTex=makeCubeTex(512,10)
    const listeners=new Map()
    const cube={
      texture:{mipmapsAutoUpdate:true},
      addEventListener(k,fn){listeners.set(k,fn)}
    }
    const renderer={
      backend:{
        device,
        get:()=>({texture:gpuTex}),
        generateMipmaps(){fallbacks++}
      }
    }

    const mips=cubeMipmaps(renderer,cube)
    assert.equal(cube.texture.mipmapsAutoUpdate,false)

    // Single face update: 512 -> (256..32), (16..2), (1) = 3 dispatches + 9 copies
    mips.update(2)
    assert.equal(created.length,1)
    assert.deepEqual(created[0].size,[256,256,1])
    assert.equal(created[0].mipLevelCount,9)
    assert.deepEqual(dispatches,[[32,32],[2,2],[1,1]])
    assert.equal(copies.length,9)
    assert.ok(copies.every(c=>c.layer===2))
    assert.equal(copies[0].dstMip,1)
    assert.deepEqual(copies[0].size,[256,256,1])
    assert.equal(copies[8].dstMip,9)
    assert.deepEqual(copies[8].size,[1,1,1])

    // Full 6-face update reuses scratch texture without reallocation
    dispatches.length=0;copies.length=0
    mips.update(-1)
    assert.equal(created.length,1)
    assert.equal(dispatches.length,18)
    assert.equal(copies.length,54)

    // Resizing cube destroys old scratch and builds new 128px scratch for 256px cube
    dispatches.length=0;copies.length=0
    gpuTex=makeCubeTex(256,9)
    mips.update(0)
    assert.equal(destroyed.length,1)
    assert.equal(created.length,2)
    assert.deepEqual(created[1].size,[128,128,1])
    assert.equal(created[1].mipLevelCount,8)
    assert.deepEqual(dispatches,[[16,16],[1,1]])
    assert.equal(copies.length,8)

    // Non-rgba16float falls back cleanly
    gpuTex=makeCubeTex(256,9,'rgba8unorm')
    mips.update(1)
    assert.equal(fallbacks,1)

    // Cube dispose tears down scratch
    listeners.get('dispose')()
    assert.equal(destroyed.length,2)

    // Planar non-POT 1120x630 Still water target builds 10 mips in one compute pass
    dispatches.length=0;copies.length=0
    const waterListeners=new Map()
    const water={texture:{mipmapsAutoUpdate:true},addEventListener(k,fn){waterListeners.set(k,fn)}}
    gpuTex={width:1120,height:630,mipLevelCount:11,format:'rgba16float',createView:v=>v}
    const waterMips=planarMipmaps(renderer,water)
    assert.equal(water.texture.mipmapsAutoUpdate,false)
    waterMips.update()
    assert.equal(dispatches.length,10)
    assert.equal(copies.length,10)
    assert.deepEqual(copies[0].size,[560,315,1])
    assert.deepEqual(copies[1].size,[280,157,1])
    assert.deepEqual(copies[9].size,[1,1,1])
    waterListeners.get('dispose')()
    assert.equal(destroyed.length,3)
  }finally{
    if(prevUsage!==undefined)globalThis.GPUTextureUsage=prevUsage
    else delete globalThis.GPUTextureUsage
  }
})
