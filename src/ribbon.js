import {chapters,chapterAt,LENGTH,clamp,mod} from './route.js'
import {path,junctionAhead,turnById,turns} from './turnoffs.js'
import {icon} from './icons.js'
import {still} from './route-notes.js'

const km=n=>(n/1000).toFixed(1)+' km'
const metres=n=>Math.max(0,Math.round(n))+' m'
const two=n=>String(n).padStart(2,'0')
const mark=t=>t.id==='pass'?'flag':'anchor'

// Keep the junction anchored to its true station even on a tiny screen.
// Give the two return curves a minimum width so the thumb targets don't
// collapse onto an adjacent chapter marker.
const spurs=turns.map(t=>`
  <div class="spur ${t.id}" style="--entry:${100*t.from/LENGTH}%;--span:${100*(t.to-t.from)/LENGTH}%">
    <svg aria-hidden="true" viewBox="0 0 100 22" preserveAspectRatio="none">
      <path d="M0 22 C16 22 19 1 40 1 H60 C81 1 84 22 100 22"/>
    </svg>
    <button type="button" data-spur="${t.id}" aria-expanded="false" aria-controls="turnNote" aria-label="Route note for ${t.name}">
      ${icon(mark(t))}<span>${t.name}</span>
    </button>
  </div>`).join('')
const stops=chapters.map((c,i)=>`<button type="button" aria-label="Travel to ${c.name}" data-chapter="${i}" style="left:${c.start*100/LENGTH}%"><span>${c.name}</span></button>`).join('')

export const routeTemplate=`
  <div id="track" role="group" aria-label="Route">
    <div id="highway"><div id="rail"><div id="played"></div><i></i></div>${stops}${spurs}</div>
    <div id="section" hidden>
      <svg id="elevation" viewBox="0 0 1000 48" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="relief" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#ffe3af" stop-opacity=".32"/><stop offset="1" stop-color="#ffe3af" stop-opacity=".01"/></linearGradient>
          <clipPath id="driven"><rect id="travelled" width="0" height="48"/></clipPath></defs>
        <path id="fillProfile" fill="url(#relief)"/>
        <path id="ridge"/><path id="highlight" clip-path="url(#driven)"/>
      </svg>
      <button type="button" id="returnRoad" aria-label="Return to the main road">${icon('merge')}<span>Main road</span></button>
    </div>
    <div id="pinCar" aria-hidden="true"></div>
    <em id="marker" hidden></em>
    <div id="hint" hidden></div>
  </div>
  <aside class="glass" id="turnNote" aria-labelledby="turnTitle" hidden>
    <img alt="" id="turnPhoto">
    <button id="turnClose" type="button" aria-label="Close route note">${icon('close')}</button>
    <div>
      <small id="turnCaption"></small>
      <h2 id="turnTitle"></h2>
      <p id="turnCopy"></p>
      <button type="button" id="turnDrive"><span></span>${icon('forward')}</button>
    </div>
  </aside>`

const carSymbol=spyder=>`<svg viewBox="0 0 38 20" fill="currentColor" aria-hidden="true">
  <path d="${spyder?'M2 13 3 9l9-1 3 1h6l-3-5 1-.4 5 5 11 1.9 1.5 2v2h-5a4 4 0 0 0-8 0H13a4 4 0 0 0-8 0l-3-.4Z':
  'M1 13l2-4 9-5h8.7l6 5 5 1 1-1 2 .3 2 5.1-5.5.1a4 4 0 0 0-8 0H13a4 4 0 0 0-8 0H1Zm13-7v3h9.3L20 6Z'}" fill-rule="evenodd"/>
  <circle cx="9" cy="14.8" r="2.95"/><circle cx="27.5" cy="14.8" r="2.95"/>
  </svg>`

// Survey in driving order. A station graph would run backwards on the
// two southbound lengths. The very same transform locates the car.
export function profile(line){
  let lo=Infinity,hi=-Infinity
  for(const p of line.points){lo=Math.min(lo,p.h);hi=Math.max(hi,p.h)}
  const y=h=>37-23*(h-lo)/Math.max(1,hi-lo)
  const dots=[]
  for(let i=0;i<=100;i++){
    const p=line.at(i*.01*line.length)
    dots.push(i*10+','+y(p.h).toFixed(2))
  }
  return {curve:'M'+dots.join('L'),y}
}
export function currentRoute(v){
  const line=v.branch&&path(v.branch,v.s)
  return {line,unit:line?clamp(v.u/line.length):mod(v.s,LENGTH)/LENGTH}
}
// At zero the two ribbons share one centre line. Put the manual
// driver on the chosen exit after the right lane has actually split.
export const turnEntry=v=>v.assistance?0:35
export function cursor(s,line,unit){
  if(line){
    const u=clamp(unit)*line.length
    const p=line.at(u)
    const datum=line.turn.id==='pass'?2000:518
    return {s:line.from,branch:line.turn.id,u,label:metres(p.h+datum)+'  ·  '+km(u)}
  }
  const distance=clamp(unit,0,.999999)*LENGTH
  return {s:Math.floor(s/LENGTH)*LENGTH+distance,
    label:chapters[chapterAt(distance)].name+'  ·  '+km(distance)}
}

export function ribbon(app,bar,e,{wake,open,close}){
  const v=app.drive.state
  const get=sel=>bar.querySelector(sel)
  const name=get('#place h2'),tag=get('#part'),action=get('#turnDrive span')
  const stops=bar.querySelectorAll('[data-chapter]'),pins=bar.querySelectorAll('[data-spur]')
  const prompt=document.createElement('button')
  prompt.id='junction'
  prompt.hidden=true
  prompt.type='button'
  prompt.innerHTML=icon('junction')+'<span></span><b></b><kbd>T</kbd>'
  const destination=prompt.querySelector('span'),distance=prompt.querySelector('b')
  document.body.append(prompt)
  prompt.onclick=()=>app.action('KeyT')
  prompt.onpointerdown=ev=>{
    if(!ev.isPrimary&&ev.pointerType==='touch'){ev.preventDefault();prompt.onclick()}
  }
  e.pinCar.innerHTML=carSymbol(!!v.chassis)
  let on,plot,last,notice,drag
  const lap=()=>Math.floor(v.s/LENGTH)*LENGTH
  function actionText(){
    const near=junctionAhead(v)?.id===notice?.id
    if(near&&!v.assistance)return v.choice?'Cancel signal':'Signal right'
    return near?(v.choice?'Stay on the main road':'Take the next right'):'Drive from the junction'
  }
  function release(){
    e.turnPhoto.removeAttribute('src')
    for(const b of pins)b.setAttribute('aria-expanded','false')
    notice=null
  }
  for(const b of pins)b.onclick=()=>{
    const t=turnById(b.dataset.spur)
    const same=notice===t
    if(notice)close()
    if(same)return
    open(e.turnNote)
    notice=t
    b.setAttribute('aria-expanded','true')
    const box=b.getBoundingClientRect()
    e.turnNote.style.setProperty('--card-x',clamp(box.left+box.width/2-168,16,Math.max(16,window.innerWidth-352))+'px')
    e.turnPhoto.src=still(t.id)
    e.turnCaption.innerHTML=icon(mark(t))+'<span>'+t.kind+' road &nbsp;·&nbsp; '+km(path(t.id,v.s).length)+'</span>'
    e.turnTitle.textContent=t.name
    e.turnCopy.textContent=t.copy
    action.textContent=actionText()
  }
  e.turnClose.onclick=close
  e.turnDrive.onclick=()=>{
    if(!notice)return
    const turn=notice
    close()
    if(junctionAhead(v)===turn)app.action('KeyT')
    else app.seek(lap()+turn.from,turn.id,turnEntry(v))
  }
  e.returnRoad.onclick=()=>{if(on)app.seek(on.to)}
  for(const b of stops)b.onclick=()=>app.seek(lap()+chapters[+b.dataset.chapter].start)
  function read(event){
    const rect=e.track.getBoundingClientRect()
    const u=clamp((event.clientX-rect.left)/rect.width)
    const p=cursor(v.s,drag?drag.line:on,u)
    e.hint.hidden=!!event.target.closest('button')&&!drag
    e.hint.textContent=p.label
    e.hint.style.left=clamp(u*rect.width,76,rect.width-76)+'px'
    e.marker.hidden=e.hint.hidden;e.marker.style.left=u*100+'%'
    return p
  }
  function clear(){
    drag=null;e.hint.hidden=true;e.marker.hidden=true
  }
  e.track.onpointerdown=ev=>{
    if(ev.button!==0||ev.target.closest('button')||drag)return
    drag={id:ev.pointerId,line:on}
    e.track.setPointerCapture(ev.pointerId)
    read(ev);wake()
  }
  e.track.onpointermove=ev=>{if(!drag||ev.pointerId===drag.id)read(ev)}
  e.track.onpointerleave=()=>{if(!drag)clear()}
  e.track.onpointerup=ev=>{
    if(!drag||ev.pointerId!==drag.id)return
    const {s,branch,u}=read(ev)
    clear();app.seek(s,branch,u);wake()
  }
  e.track.onpointercancel=()=>{clear();wake()}
  function update(visible,canTurn){
    const {unit,line}=currentRoute(v)
    const active=canTurn&&junctionAhead(v)
    if(prompt.hidden===!!active)prompt.hidden=!active
    if(active){
      const turn=!!v.choice
      const label=turn?(v.assistance?'Turning to ':'Steer right · ')+active.name:active.name
      if(destination.textContent!==label){
        destination.textContent=label
        prompt.setAttribute('aria-pressed',turn)
        prompt.title=v.assistance?(turn?'Stay on the main road':'Take the next right'):(turn?'Cancel signal':'Signal right')
      }
      const dist=metres(active.from-mod(v.s,LENGTH))
      if(distance.textContent!==dist)distance.textContent=dist
    }
    if(notice&&action.textContent!==actionText())action.textContent=actionText()
    if(!visible)return
    const id=line||chapterAt(v.s)
    if(last!==id){
      last=id;on=line
      e.highway.hidden=!!line
      e.section.hidden=!line
      if(line){
        plot=profile(line)
        e.section.style.setProperty('--end',plot.y(line.points.at(-1).h)*100/48+'%')
        e.ridge.setAttribute('d',plot.curve)
        e.highlight.setAttribute('d',plot.curve)
        e.fillProfile.setAttribute('d',plot.curve+'V48H0Z')
        name.textContent=line.turn.name
        tag.innerHTML='<b>'+line.turn.kind+'</b><i></i><span></span>'
      }else{
        tag.innerHTML='<b>'+two(id+1)+'</b><i></i>'+two(chapters.length)
        name.textContent=chapters[id].name
        for(const b of stops)b.classList.toggle('past',+b.dataset.chapter<=id)
      }
    }
    if(line){
      const distance=km(v.u)+' / '+km(line.length)
      if(tag.lastChild.textContent!==distance)tag.lastChild.textContent=distance
      e.travelled.setAttribute('width',(unit*1000).toFixed(2))
      e.pinCar.style.top=(plot.y(app.drive.road.h)/48*100).toFixed(3)+'%'
    }else{
      e.played.style.width=unit*100+'%'
      e.pinCar.style.top='50%'
    }
    e.pinCar.style.left=unit*100+'%'
  }
  return {update,release,get dragging(){return !!drag}}
}
