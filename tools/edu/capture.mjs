import fs from 'node:fs/promises'
import {session} from './browser.mjs'
import {shots,take,root} from './shots.mjs'

const scout=process.argv.includes('--scout')
const names=process.argv.slice(2).filter(x=>!x.startsWith('--'))
const src=scout?'scout':'motion'
const write=(name,s)=>fs.writeFile(name,Buffer.from(s.split(',').at(-1),'base64'))
await fs.mkdir(root+'/'+src,{recursive:true})
await session(async(page,check)=>{
  for(const name of names.length?names:Object.keys(shots)){
    const started=performance.now()
    const frames=take(name)
    const {solar,sound,mirrors}=shots[name]
    const path=root+'/'+src+'/'+name
    if(!scout){
      await fs.mkdir(path,{recursive:true})
      if(sound){
        const pcm=await page.evaluate(data=>audio(data),frames)
        await write(path+'/game.f32',pcm)
      }
    }
    const pick=scout?[0,Math.floor(frames.length*.5),frames.length-1]:frames.map((_,i)=>i)
    if(scout&&name==='hand')pick.splice(1,0,104)
    console.log('Capture',name,frames.length)
    for(const [j,i] of pick.entries()){
      const record=await page.evaluate(async ({data,begin,scout,solar,rear})=>{
        if(begin){
          await at(data.v.s)
          for(let k=0;k<(scout?4:15);k++)await expose(data,{cut:k===0,save:false})
        }
        return expose(data,{solar,rear})
      },{data:frames[i],begin:!j||scout,scout,solar,rear:mirrors&&(!scout||!j)})
      check()
      const {image,reading,aux,distance}=record
      frames[i].distance=distance
      if(solar)frames[i].sun=reading
      const target=path+(scout?'-':'/')+String(i).padStart(4,'0')
      await write(target+'.jpg',image)
      if(aux)for(const [p,s] of aux.entries())await write(target+(p?'-wing':'-rear')+'.png',s)
      if(scout||i%90===0)console.log(name,i,((performance.now()-started)/1000).toFixed(1)+' s',reading||'')
    }
    if(!scout)await fs.writeFile(path+'/data.json',JSON.stringify(frames))
  }
},{w:scout?1024:1920})
