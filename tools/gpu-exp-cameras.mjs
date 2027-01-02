// Lossless 20-camera pixel capture and exact MAD pixel comparator for GPU-driven experiment.
// Usage:
//   Capture: URL_BASE=http://127.0.0.1:4321/ node tools/gpu-exp-cameras.mjs capture <out-dir>
//   Compare: node tools/gpu-exp-cameras.mjs compare <baseline-dir> <candidate-dir> [report-json]
import {browserForWorld,openCar,pose} from './v3-witness.mjs'
import sharp from 'sharp'
import fs from 'node:fs'
import path from 'node:path'

export const FIXED_20_CAMERAS=[
  {id:'porto-lario-turnoff',color:0,open:false,query:'car=targa&color=0&branch=harbour&u=22&view=1'},
  {id:'lake-vista',    query:'car=spyder&branch=harbour&u=565&view=6', override:{side:350,height:15,back:24,target:[-55,82,0],fov:48}},
  {id:'quay-drone',    query:'car=spyder&branch=harbour&u=565&view=6', override:{side:-46,height:82,back:22,target:[16,2,-4],fov:50}},
  {id:'hillside',      query:'car=spyder&branch=harbour&u=540&view=6', override:{side:220,height:375,back:-420,target:[-24,146,-40],fov:30}},
  {id:'quay-street',   query:'car=spyder&branch=harbour&u=462&view=1', override:{side:4.5,height:3.55,back:10.6,target:[3.2,-0.15,-22],fov:48}},
  {id:'harbour-water', query:'car=spyder&branch=harbour&u=555&view=6', override:{side:70,height:.6,back:24,target:[-6,15.5,-24],fov:46}},
  {id:'hairpin',       query:'car=spyder&branch=pass&u=1150&view=1'},
  {id:'summit-refuge', query:'car=spyder&branch=pass&u=1302&view=1'},
  {id:'tower-closeup', query:'car=spyder&branch=pass&u=1240&view=3'},
  {id:'forest',        query:'car=targa&s=16600&view=1'},
  {id:'spyder-cabin',  query:'car=spyder&branch=harbour&u=525&view=2'},
  {id:'targa-cabin',   query:'car=targa&s=5400&view=2'},
  {id:'glove-closeup', query:'car=spyder&branch=harbour&u=525&view=2', override:{cockpit:true,side:-.322,height:1.087,back:.253,tilt:-.545,turn:.238,fov:29}},
  {id:'wood-closeup',  query:'car=spyder&branch=harbour&u=525&view=2', override:{cockpit:true,side:-.322,height:1.087,back:.253,tilt:-.492,turn:-.277,fov:29}},
  {id:'porto-lario-chase', color:1, open:true, query:'car=targa&color=1&branch=harbour&u=758&view=1'},
  {id:'quay-street-chase', color:1, open:true, query:'car=targa&color=1&branch=harbour&u=475&view=1'},
  {id:'quay-drone-target', color:1, query:'car=targa&color=1&branch=harbour&u=466&view=6', override:{side:18,height:19.5,back:28,target:[-4.5,5.6,-32],fov:47}},
  {id:'dolomites-pass-target', color:1, query:'car=spyder&color=1&branch=pass&u=1332&view=6', override:{side:-4.6,height:1.70,back:5.8,target:[6.2,1.8,-10.0],fov:38}},
  {id:'dolomites-road-chase-target', color:1, open:true, query:'car=targa&color=1&branch=pass&u=1150&view=1'},
  {id:'kea-rack-target', color:1, open:true, kea:2.15, query:'car=targa&color=1&branch=pass&u=1150&view=0'},
]

const mode=process.argv[2]
const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4321/'

if(mode==='capture'){
  const outDir=process.argv[3]
  if(!outDir)throw new Error('Usage: capture <out-dir>')
  fs.mkdirSync(outDir,{recursive:true})
  const filter=process.env.ONLY?new Set(process.env.ONLY.split(',')):null
  const shots=filter?FIXED_20_CAMERAS.filter(s=>filter.has(s.id)):FIXED_20_CAMERAS
  const browser=await browserForWorld()
  const meta={}
  try{
    for(const car of ['targa','spyder']){
      const group=shots.map(pose).filter(s=>s.car===car)
        .sort((a,b)=>Number(!!a.kea)-Number(!!b.kea)||Number(b.open)-Number(a.open)||a.s-b.s)
      if(!group.length)continue
      const camera=await openCar(browser,URL_BASE,group[0])
      for(const shot of group){
        const tmpJpg=path.join(outDir,shot.id+'.jpg')
        const info=await camera.expose(shot,tmpJpg)
        // Save lossless PNG directly from the settled canvas/page right after expose()!
        const outPng=path.join(outDir,shot.id+'.png')
        await camera.page.screenshot({path:outPng,type:'png'})
        meta[shot.id]=info
        console.log('captured PNG',shot.id,info.w+'x'+info.h,info.elapsed+'ms')
      }
      await camera.close()
    }
  }finally{await browser.close()}
  fs.writeFileSync(path.join(outDir,'cameras.json'),JSON.stringify(meta,null,2)+'\n')
}else if(mode==='compare'){
  const dirA=process.argv[3],dirB=process.argv[4],outJson=process.argv[5]
  if(!dirA||!dirB)throw new Error('Usage: compare <dirA> <dirB> [report-json]')
  const results=[]
  let maxMad=0,worstId=''
  for(const cam of FIXED_20_CAMERAS){
    const fA=path.join(dirA,cam.id+'.png')
    const fB=path.join(dirB,cam.id+'.png')
    if(!fs.existsSync(fA)||!fs.existsSync(fB))continue
    const [a,b]=await Promise.all([
      sharp(fA).removeAlpha().raw().toBuffer({resolveWithObject:true}),
      sharp(fB).removeAlpha().raw().toBuffer({resolveWithObject:true})
    ])
    if(a.info.width!==b.info.width||a.info.height!==b.info.height){
      throw new Error(`Dimension mismatch on ${cam.id}`)
    }
    const len=a.data.length
    let sumAbs=0,maxDiff=0,gt1=0,gt4=0,gt16=0
    const pxCount=len/3
    for(let i=0;i<len;i+=3){
      const dr=Math.abs(a.data[i]-b.data[i])
      const dg=Math.abs(a.data[i+1]-b.data[i+1])
      const db=Math.abs(a.data[i+2]-b.data[i+2])
      sumAbs+=dr+dg+db
      const m=Math.max(dr,dg,db)
      if(m>maxDiff)maxDiff=m
      if(m>1)gt1++
      if(m>4)gt4++
      if(m>16)gt16++
    }
    const mad=sumAbs/len // in [0..255]
    if(mad>maxMad){maxMad=mad;worstId=cam.id}
    const row={id:cam.id,mad:+mad.toFixed(4),maxDiff,pctGt1:+(gt1*100/pxCount).toFixed(3),pctGt4:+(gt4*100/pxCount).toFixed(3),pctGt16:+(gt16*100/pxCount).toFixed(4),pass:mad<1.0}
    results.push(row)
    console.log(`${row.pass?'PASS':'FAIL'} ${cam.id.padEnd(28)} MAD=${row.mad.toFixed(4)}/255  max=${String(row.maxDiff).padStart(3)}  >1:${row.pctGt1.toFixed(2)}%  >4:${row.pctGt4.toFixed(2)}%  >16:${row.pctGt16.toFixed(3)}%`)
  }
  const overallMad=results.reduce((s,r)=>s+r.mad,0)/(results.length||1)
  const summary={dirA,dirB,count:results.length,overallMad:+overallMad.toFixed(4),maxMad:+maxMad.toFixed(4),worstId,allPass:results.every(r=>r.pass),cameras:results}
  console.log(`\nOverall across ${results.length} cameras: mean MAD=${summary.overallMad}/255, worst=${worstId} (${summary.maxMad}/255), allPass=${summary.allPass}`)
  if(outJson){
    fs.mkdirSync(path.dirname(outJson),{recursive:true})
    fs.writeFileSync(outJson,JSON.stringify(summary,null,2)+'\n')
  }
  if(!summary.allPass)process.exitCode=1
}else{
  throw new Error('Specify mode: capture | compare')
}
