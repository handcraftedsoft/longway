// Fixed-camera experiments on the live renderer. Run once normally,
// then once with --prior for the historic sun comparison.
import fs from 'node:fs/promises'
import {session} from './browser.mjs'
import {take,root} from './shots.mjs'
import {initial} from '../../src/drive.js'
import {Director} from '../../src/director.js'
const dir=root+'/plates'
await fs.mkdir(dir,{recursive:true})
const old=process.argv.includes('--prior')
const options=process.argv.slice(2).filter(a=>!a.startsWith('--'))
const want=k=>old?k==='solar':!options.length||options.includes(k)
const write=(name,uri)=>fs.writeFile(dir+'/'+name+'.png',Buffer.from(uri.split(',')[1],'base64'))
const record=(name,obj)=>fs.writeFile(dir+'/'+name+'.json',JSON.stringify(obj,null,2))
await session(async(page,check)=>{
  async function meter(){
    const {bytes,near,far}=await page.evaluate(()=>depth())
    await fs.writeFile(dir+'/depth.f32',Buffer.from(bytes,'base64'))
    await record('lens',{near,far})
  }
  async function still(name,data,{layers={},keep=[16],n=16,solar=false}={}){
    const result=await page.evaluate(async({data,layers,n,keep,solar})=>{
      await at(data.v.s)
      setLayers(layers)
      // Populate all planting buffers before exposing the still.
      for(let i=0;i<6;i++)await expose(data,{cut:i===0,save:false})
      const shots=[]
      for(let i=1;i<=n;i++){
        const save=keep.includes(i)
        const q=await expose(data,{n,freeze:i,save,png:true,solar:solar&&i===n})
        if(save)shots.push({...q,i})
      }
      return shots
    },{data,layers,n,keep,solar})
    check()
    for(const {image,i} of result)await write(name+(keep.length===1?'':i),image)
    const {distance,reading}=result.at(-1)
    console.log(name,Math.round(data.v.s),distance.toFixed(3),reading||'')
    return reading
  }
  if(want('solar')){
    const samples=[]
    const label=old?'before':'current'
    for(const s of [29440,29500,29680,29700,29840]){
      const v=initial(s),shot=new Director(3).frame(v,1/30).shot
      const reading=await still(label+s,{v,shot},{solar:true})
      if(!reading?.peak)throw Error('Off-screen solar sample')
      samples.push({s,...reading})
    }
    await record(label,samples)
  }
  const hero=take('hero').at(-1)
  if(want('hero')){
    await still('hero',hero)
    await meter()
    await write('faces',await page.evaluate(()=>dials()))
    check()
  }
  if(want('mesh')){
    if(!want('hero'))await still('hero',hero)
    const art=await page.evaluate(async()=>(await import('/tools/edu/mesh.js')).diagram(lab))
    check()
    for(const [name,src] of Object.entries(art))await write(name,src)
    console.log('Primary mesh and GPU-generated index buffers saved.')
  }
  if(want('build')){
    const stack=['specular','shadows','aerial','grade']
    for(let n=0;n<=stack.length;n++){
      const layers=Object.fromEntries(stack.map((k,i)=>[k,+(i<n)]))
      await still('build'+n,hero,{layers})
    }
  }
  if(want('air')){
    const shot={...hero.shot,forward:true,side:-.22,back:-2.38,height:1.76,tilt:.11,turn:.105,fov:30}
    for(const aerial of [0,1])await still('haze'+aerial,{...hero,shot},{layers:{aerial}})
  }
  if(want('paint')){
    const car=take('glint')[86]
    for(const specular of [0,1])await still('coat'+specular,car,{layers:{specular}})
    const tiles=await page.evaluate(()=>cubeFaces())
    for(const [i,url] of tiles.entries())await write('cube'+i,url)
    check()
    const broad=take('front')[22]
    for(const specular of [0,1])await still('body'+specular,broad,{layers:{specular}})
  }
  if(want('wheel')){
    // Feed the same speed, lens, poses, time and subpixel sequence to
    // the travelling shutter. Zero strength is a control exposure.
    const data={v:{...initial(1065),speed:18},shot:{side:-2.79,back:-1.134,height:.404,
      target:[-.687,.394,-1.134],fov:26,aperture:0}}
    for(const shutter of [0,1]){
      const result=await page.evaluate(async({data,shutter})=>{
        setLayers()
        await at(data.v.s)
        let url
        for(let i=0;i<32;i++){
          const v={...data.v,s:data.v.s+(i-31)*.6,travel:data.v.travel+(i-31)*.6,time:data.v.time+(i-31)/30}
          url=(await expose({v,shot:data.shot},{shutter,cut:!i,png:true,save:i===31})).image
        }
        return url
      },{data,shutter})
      check()
      await write('wheel'+shutter,result)
    }
    console.log('Wheel shutter pair saved.')
  }
  if(want('forest')){
    const data=take('pines')[100]
    data.shot.aperture=0
    await still('forest',data,{keep:[1,2,4,8,16]})
    const higher={...data,shot:{forward:true,side:-.23,back:-1.2,height:1.23,turn:.162,tilt:.253,fov:36,aperture:0}}
    await still('crown',higher,{keep:[1,2,4,8,16]})
  }
},{old})
