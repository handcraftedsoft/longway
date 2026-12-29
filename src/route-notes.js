import {chapters,chapterAt,mod} from './route.js'
import {turns} from './turnoffs.js'

const highway=[
  ['opening','A 1969 912-style Targa, luggage strapped down and 32.4\u00a0km of open road.'],
  ['lake','Near the seventh kilometre, a waterfall sends a fine spray across the lake road.',38],
  ['snow','Beyond the first tunnel, snow settles in the folds of the limestone.',43],
  ['forest','The pines part for a moment as the road crosses a 144-metre bridge over the gorge.',43],
  ['dusk','Past the estuary, the last light catches the sea stacks along the coast.',42]
]
export const notes=[
  ...highway.map(([id,copy,focus],part)=>({id,copy,focus,part,...chapters[part]})),
  ...turns.map(t=>({...t,start:t.from,focus:t.id==='harbour'?54:47}))
].sort((a,b)=>a.start-b.start)
export const still=name=>new URL(`./stills/${name}.webp`,import.meta.url).href
const arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>'

export function routeNotes(root,start,signal,point,car){
  const part=chapterAt(start)
  const first=notes.findIndex(n=>point?n.id===point.branch:n.part===part)
  const landscape=root.querySelector('#landscape'),cover=root.querySelector('#cover')
  const title=root.querySelector('#journal h2'),copy=root.querySelector('#journal p')
  const index=root.querySelector('#folio b'),strip=root.querySelector('#stills')
  root.querySelector('#folio em').textContent=String(notes.length).padStart(2,'0')
  let current,pending,touch
  const buttons=notes.map(({id,name},i)=>{
    const button=document.createElement('button')
    button.type='button'
    button.setAttribute('aria-label','Preview '+name)
    const image=new Image()
    image.alt=''
    image.src=still(id+'-small')
    button.append(image)
    button.addEventListener('click',()=>select(i),{signal})
    strip.append(button)
    return button
  })
  function select(i){
    if(i===current)return
    current=i
    const {id,name,copy:note,focus}=notes[i]
    index.textContent=String(i+1).padStart(2,'0')
    title.textContent=name
    copy.textContent=i===0&&car==='spyder'?'A 1969 Valdora Spyder, the roof down and 32.4\u00a0km of open road.':note
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
    // Decode just the requested still. Keep the previous photograph visible
    // if a request is slow, superseded or fails during the main download.
    pending?.removeAttribute('src')
    pending=null
    const previous=landscape.lastElementChild
    if(i===0&&previous===cover)return
    const image=pending=new Image()
    image.alt=''
    image.src=i===0?cover.src:still(id)
    if(focus)image.style.setProperty('--focus',focus+'%')
    image.decode().then(()=>{
      if(signal.aborted||pending!==image)return
      pending=null
      landscape.append(image)
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        image.animate([{opacity:0},{opacity:1}],{duration:600,easing:'ease-out'})
      }
      if(previous!==cover)setTimeout(()=>previous.remove(),620)
    }).catch(()=>{})
  }
  function step(inc){select(mod(current+inc,notes.length))}
  for(const [id,inc] of [['previous-note',-1],['next-note',1]]){
    const button=root.querySelector('#'+id)
    button.innerHTML=arrow
    button.addEventListener('click',()=>step(inc),{signal})
  }
  window.addEventListener('keydown',e=>{
    if(e.target.matches('select')||e.ctrlKey||e.metaKey||e.altKey)return
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault()
      step(e.key==='ArrowRight'?1:-1)
      if(strip.contains(e.target))buttons[current].focus({preventScroll:true})
    }
  },{signal})
  root.addEventListener('pointerdown',e=>{
    if(e.isPrimary&&e.pointerType!=='mouse'&&!e.target.closest('button,label'))touch=e
  },{signal})
  root.addEventListener('pointerup',e=>{
    if(touch?.pointerId!==e.pointerId)return
    const dx=e.clientX-touch.clientX,dy=e.clientY-touch.clientY
    if(Math.abs(dx)>45&&Math.abs(dx)>1.5*Math.abs(dy))step(dx<0?1:-1)
    touch=null
  },{signal})
  root.addEventListener('pointercancel',()=>{touch=null},{signal})
  select(Math.max(0,first))
}
