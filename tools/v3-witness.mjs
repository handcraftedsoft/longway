// Exercise the public game. A single document per car avoids 17 device
// startups and keeps route changes on the real streaming / camera path.
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {LENGTH} from '../src/route.js'
import {path} from '../src/turnoffs.js'

export const viewport={width:1920,height:1080}
export const views=[{id:'chase',view:1},{id:'cinema',view:0},{id:'driver',view:2}]

export function stops(){
  // Preserve the original twelve stations and IDs, including Denis's
  // complaint position. Fill both gaps between them and the entire lap.
  const harbour=path('harbour',0)
  const at=u=>({label:'Harbour u='+u,branch:'harbour',u,s:harbour.at(u).s})
  const main=s=>({label:'Main s='+s,s})
  const original=[4950,5250,5550,5850]
  const result=[...[110,260,410,520,640,758,890,1020].map(at),...original.map(main)]
  for(let s=0;s<LENGTH;s+=150)if(!original.includes(s))result.push(main(s))
  return result
}

export function checkExposure(expected,actual){
  const {width,height}=viewport
  assert.deepEqual([actual.quality,actual.compact,actual.width,actual.height,actual.w,actual.h,actual.scale],
    ['high',false,width,height,width,height,1],JSON.stringify(actual))
  assert.ok(actual.cube>=512)
  assert.ok(actual.frame>=16&&actual.draws>0,'Missing High exposure')
  assert.ok(Number.isFinite(actual.fov)&&actual.fov>0&&actual.fov<130,'Invalid lens')
  if(expected.override)assert.equal(actual.fov,expected.override.fov)
  if(expected.view===2)assert.ok(actual.cockpit,'Missing Driver rig')
  if(expected.view===1)assert.equal(actual.cockpit,false)
  if(expected.view===0&&!expected.kea)assert.notEqual(actual.cut,'Hands','Cinema fell back to Chase')
  assert.equal(actual.car,expected.car)
  assert.equal(actual.color,expected.color)
  assert.equal(actual.open,expected.open)
  assert.equal(actual.mode,expected.view)
  assert.equal(actual.branch,expected.branch??null)
  if(expected.branch)assert.ok(Math.abs(actual.u-expected.u)<.01)
  assert.ok(Math.abs(actual.s-expected.s)<.01)
  assert.equal(actual.override,!!expected.override)
  if(expected.kea)assert.equal(actual.kea,expected.kea)
}

export function pose({query,open=false,color=0,...rest}){
  const params=new URLSearchParams(query)
  const car=params.get('car'),branch=params.get('branch'),u=Number(params.get('u'))
  const s=branch?path(branch,0).at(u).s:Number(params.get('s'))
  return {...rest,query,car,open:open||car==='spyder',color,branch,u,s,view:Number(params.get('view'))}
}

export const browserForWorld=()=>chromium.launch({channel:'chrome',args:[
  '--mute-audio','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding'
]})

export async function openCar(browser,url,first){
  const page=await browser.newPage({viewport,deviceScaleFactor:1})
  page.setDefaultTimeout(180000)
  const errors=[]
  await watchGPU(page)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('crash',()=>errors.push('Page crashed'))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.on('console',m=>{
    if(m.type()==='error'||/WebGPU error|Could not load|Keeping the current/.test(m.text())){
      errors.push(m.text().slice(0,540))
      console.error(errors.at(-1))
    }
  })
  await page.addInitScript(p=>localStorage.setItem('longway.prefs',JSON.stringify(p)),{
    muted:true,open:first.open,color:first.color
  })
  await page.goto(url+'?'+first.query+'&quality=high&intro=0&paused&clean&rolling',{waitUntil:'domcontentloaded'})
  async function settle(){
    await page.waitForFunction(()=>window.endlessRoad?.settled&&!document.querySelector('#loader')||
      document.querySelector('#recover[open],#retry:not([hidden])')||document.querySelector('#problem')?.textContent)
    assert.ok(await page.evaluate(()=>window.endlessRoad?.settled),await page.evaluate(()=>document.body.innerText.slice(0,460)))
    assert.deepEqual(errors,[])
  }
  await settle()
  await page.addStyleTag({content:'#notice { display:none !important }'})
  console.log(first.car,'ready',Math.round(await page.evaluate(()=>endlessRoad.loadingMs))+'ms')
  async function expose(shot,file,quality=95){
    const now=Date.now()
    await page.evaluate(async p=>{
      const a=window.endlessRoad,v=a.drive.state
      const jump=Math.abs(v.s-p.s)>.001||v.branch!==(p.branch??null)||p.branch&&Math.abs(v.u-p.u)>.001
      a.director.override=p.override??null
      if(p.view===0&&!v.cruise)a.action('KeyR')
      if(v.color!==p.color)a.action('paint',p.color)
      if(v.open!==p.open)a.action('KeyG')
      if(a.director.mode!==p.view)a.camera(p.view)
      if(jump)await a.seek(p.s,p.branch,p.u)
      else a.redraw()
    },shot)
    await settle()
    if(shot.kea){
      await page.waitForFunction(()=>window.endlessRoad.drive.state.visits.ready('kea')===true)
      await page.evaluate(age=>{
        const v=window.endlessRoad.drive.state
        v.speed=0
        v.visits.kea={age,leaving:null}
        v.visits.look=1
        window.endlessRoad.redraw()
      },shot.kea)
      await settle()
    }
    const info=await page.evaluate(()=>{
      const {drive,director,quality,rt}=window.endlessRoad
      const {width,height,w,h,scale,frame,draws}=rt.profile
      const {u,s,branch,open,color,chassis,cockpit,visits}=drive.state
      const {camera,views,cube}=rt.world
      return {width,height,w,h,scale,frame,draws,quality,compact:views.compact,cube:cube.width,
        u,s,branch,open,color,car:chassis?'spyder':'targa',mode:director.mode,cut:director.previous,
        override:!!director.override,cockpit,kea:visits.kea?.age,fov:camera.fov,
        position:camera.position.toArray(),orientation:camera.quaternion.toArray()}
    })
    checkExposure(shot,info)
    await page.screenshot({path:file,type:'jpeg',quality})
    assert.deepEqual(errors,[])
    info.elapsed=Date.now()-now
    return info
  }
  return {page,expose,errors,close:()=>page.close()}
}

export async function captureSet(shots,url,out){
  const browser=await browserForWorld()
  const results={}
  try{
    for(const car of ['targa','spyder']){
      const group=shots.map(pose).filter(s=>s.car===car).sort((a,b)=>Number(!!a.kea)-Number(!!b.kea)||Number(b.open)-Number(a.open)||a.s-b.s)
      if(!group.length)continue
      const camera=await openCar(browser,url,group[0])
      for(const shot of group){
        const info=await camera.expose(shot,out+'/'+shot.id+'.jpg')
        results[shot.id]=info
        await writeFile(out+'/cameras.json',JSON.stringify(results,null,2)+'\n')
        console.log('captured',shot.id,info.w,info.h,info.elapsed+'ms')
      }
      await camera.close()
    }
  }finally{await browser.close()}
}
