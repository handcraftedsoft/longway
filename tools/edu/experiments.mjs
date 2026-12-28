import fs from 'node:fs/promises'
import {root,shots,take} from './shots.mjs'
import {session} from './browser.mjs'
import {Drive,STEP} from '../../src/drive.js'
import {Director} from '../../src/director.js'
import {knobPosition} from '../../src/selector.js'
import {shaftRPM} from '../../src/gearbox.js'
import {Vector3} from 'three/webgpu'

const want=k=>process.argv.length===2||process.argv.includes(k)
const dir=name=>root+'/motion/'+name
const prepare=name=>fs.mkdir(dir(name),{recursive:true})
const save=(name,i,data)=>fs.writeFile(dir(name)+'/'+String(i).padStart(4,'0')+'.jpg',
  Buffer.from(data.split(',').at(-1),'base64'))
if(want('slow')||want('mount')||want('sliders'))await session(async(page,check)=>{
  for(const name of ['slow','mount'])if(want(name)){
    await prepare(name)
    // Capture the downshift once per 240 Hz simulation step. Slowing it
    // to 30 fps needs no synthetic intermediate images or warped hands.
    const d=new Drive(305),frames=[],p=new Vector3()
    const cockpit=new Director(2)
    for(let i=0;i<1010;i++){
      if(i===720&&!d.shift(-1))throw Error('Downshift refused')
      const v={...d.state,cockpit:true}
      const shot=name==='slow'?shots.hand.lens():cockpit.frame(v,STEP,16/9).shot
      if(i>=680){
        frames.push({v,shot,knob:knobPosition(v,p).toArray(),target:shaftRPM(3,v.speed)})
      }
      d.tick(STEP,{throttle:+(i>=984)})
    }
    const start=frames[0]
    await page.evaluate(async data=>{
      await at(data.v.s)
      for(let i=0;i<16;i++)await expose(data,{save:false,cut:!i,dt:1/240})
    },start)
    for(const [i,f] of frames.entries()){
      const uri=await page.evaluate(async f=>(await expose(f,{dt:1/240})).image,f)
      check()
      await save(name,i,uri)
      if(i%90===0)console.log('Slow motion',name,i,f.v.rpm,f.v.gear)
    }
    await fs.writeFile(dir(name)+'/data.json',JSON.stringify(frames))
  }
  // Each slider position is rendered through the live shader. Only the
  // timeline interpolates. The two endpoint images are never blended.
  if(want('sliders')){
    const air=take('hero').at(-1)
    air.shot={...air.shot,forward:true,side:-.22,back:-2.38,height:1.76,tilt:.11,turn:.105,fov:30}
    for(const [name,uniform,pose] of [['veil','aerial',air],['finish','specular',take('glint')[86]]]){
      await prepare(name)
      await page.evaluate(async data=>{
        await at(data.v.s)
        setLayers()
        for(let k=0;k<12;k++)await expose(data,{save:false,cut:!k})
      },pose)
      for(let i=0;i<=100;i++){
        const uri=await page.evaluate(async({data,layers})=>{
          setLayers(layers)
          let url
          for(let k=1;k<=12;k++)url=(await expose(data,{freeze:k,n:12,save:k===12})).image
          return url
        },{data:pose,layers:{[uniform]:i/100}})
        check()
        await save(name,i,uri)
        if(i%10===0)console.log(name,i)
      }
    }
  }
})
// A matched pan on a stopped camera. Both takes begin with identical
// temporal counters, lighting and pose in fresh lab pages. Flip only
// the temporal reconstruction's cut uniform in the control recording.
if(want('history'))for(const off of [true,false])await session(async(page,check)=>{
  const name=off?'single':'temporal'
  await prepare(name)
  const shot={forward:true,side:-.23,back:-1.2,height:1.23,turn:.112,tilt:.253,fov:36,aperture:0}
  const {v}=take('pines')[100]
  Object.assign(v,{speed:0,wheel:0,rpm:900,gear:0,bob:0,roll:0,nod:0})
  await page.evaluate(async ({v,shot,off})=>{
    await at(v.s)
    window.eduNoHistory=off
    for(let k=0;k<32;k++)await expose({v,shot},{cut:!k,save:false})
  },{v,shot,off})
  for(let i=0;i<300;i++){
    shot.turn=.112+.1*i/299
    const uri=await page.evaluate(async f=>(await expose(f)).image,{v,shot})
    check()
    await save(name,i,uri)
    if(i%100===0)console.log(name,i)
  }
},{historySwitch:true})
