import {focusSelector} from './platform.js'
import {touchButton} from './input.js'
import {ribbon,routeTemplate} from './ribbon.js'
import {junctionAhead} from './turnoffs.js'
import {canPreselectFirst,canPreselectReverse} from './gearbox.js'
import {lenses} from './director.js'
import {garage} from './garage.js'
import {swatches,available} from './paint.js'
import {icon} from './icons.js'
import {mobile} from './picture.js'
import {webgl,enhancedWebGL} from './render-path.js'
import './style.css'
import './ribbon.css'
import './driving.css'

const shortcutList=[
  ['Steer','A D', '← →'],['Accelerate / brake','W S','↑ ↓'],['Scenic Cruise','R'],
  ['Handbrake','Z'],['Reset on road','Backspace'],['Automatic gearbox','V'],
  ['Shift down / up','Q','E'],['Select gear / neutral','1–5','0'],['Hold clutch','X'],
  ['Change camera','C'],['Targa top','G'],['Pause drive','Space'],
  ['Signal for the turn','T'],['Previous / next chapter','[ ]'],['Sound','M'],['Radio / next song','J','N'],
  ['Previous song','Shift N'],['Flash headlights','L'],['Horn','B'],
  ['Signal left / right',',','.'],['Wipe windscreen','U'],['Wave','Y'],['Point right / left','K','Shift K'],
  ['Replay intro','I'],['Full screen','F'],['Show or hide controls','H'],['Performance','`']
]
const shortcutText=shortcutList.map(([title,...keys])=>`<div><span>${title}</span>${keys.map(k=>`<kbd>${k}</kbd>`).join('')}</div>`).join('')
const button=(id,label,symbol,body='',extra='')=>`<button type="button" id="${id}" aria-label="${label}" title="${label}" ${extra}>${icon(symbol)}${body}</button>`
const views=lenses.map((lens,i)=>`<button type="button" data-view="${i}">${lens}<small hidden></small>${icon('check')}</button>`).join('')
const colours=palette=>palette.map(({name,code,rgb,chip=rgb,wishes},i)=>`<button type="button" data-colour="${i}" aria-label="${name}, paint code ${code}"${wishes?' class="special" hidden':''}>
  <i style="--swatch:#${chip.toString(16)}">${icon('check')}</i><span>${name}<small>${code}</small></span></button>`).join('')
const volume=(name,label)=>`<label>${label}<input type="range" id="${name}" min="0" max="100" step="1" aria-label="${label} volume"></label>`
const options=['low','medium','high'].map(n=>`<button type="button" data-quality="${n}">${n}</button>`).join('')
const profileLink='href="https://x.com/NekDenis" target="_blank" rel="noopener noreferrer"'
const qualityCaption={
  low:'Lower resolution to save power',
  medium:'Balanced resolution and shadows',
  high:'Finer detail, shadows and reflections'
}
const gestures=`<div class="gestures">
  <span>${icon('sideways')}Steer</span>
  <span>${icon('up')}Accelerate</span>
  <span>${icon('down')}Brake</span>
</div>`
const touchHelp=allowPresets=>`
  <section class="touch-help">
    <p>Steer in the lower half</p>
    ${gestures}
    <ul>
      <li>${icon('steering')}<span>Slide the wheel left or right. Hold GAS or BRAKE with your other thumb and slide up for more pressure. Off the wheel, one diagonal drag can also steer and work the pedals. Hold Ⓟ for the handbrake.</span></li>
      <li>${icon('up')}<span>Tap − or + to shift. At rest, shift down past neutral for reverse. Tap the gear to switch between manual and automatic.</span></li>
      <li>${icon('speed')}<span>For a fast start, tap − from first to select N. Drag up beside the wheel with your left thumb. Hold at full revs and tap + with your right.</span></li>
      <li>${icon('camera')}<span>Drag in the upper half to look around. Lift to centre the view while driving. When paused, tap the same camera view to reset it.</span></li>
      <li>${icon('blink')}<span>Tap an arrow to signal. Tap again to cancel. Steer through the fork to take a side road.</span></li>
      <li>${icon('wipe')}<span>Wipers run in spray and snow. Tap the windscreen icon or the right stalk for an extra sweep.</span></li>
      <li>${icon('horn')}<span>Tap the horn or the steering wheel centre to honk. Use the circular arrow to reset the car.</span></li>
      <li>${icon('sound')}<span>Turn all sound on or off.</span></li>
      <li>${icon('radio')}<span>Tap the waves to pause the radio. In Driver view, turn your phone sideways and tap either end of the radio scale to tune.</span></li>
      <li>${icon('settings')}<span>Skip a song, adjust volume, ${allowPresets?'change picture quality ':''}or open the roof.</span></li>
      <li>${icon('pin')}<span>Drag along the route or tap a dot to travel. Tap the anchor or flag to preview a side road. Tap the steering icon to let Scenic Cruise drive, then tap a sign to take a turn.</span></li>
    </ul>
  </section>`
const gamepadHelp=`
  <p>Gamepad</p>
  <div class="copy">Steer with the left stick. Use RT for gas, LT for the brake, A for the handbrake and B for the clutch. Tap X for the camera or Y for Scenic Cruise.</div>
  <div class="copy">Shift up or down with the D-pad. From first, tap Down for N, hold RT to full revs and tap Up to spin the rear wheels. Tap Left for automatic shifting or Right to signal for a fork.</div>
  <div class="copy">LB and RB signal. Click the left stick to flash the lights or the right stick to honk. Press Menu to pause or View to reset the car.</div>`
const buildTemplate=allowPresets=>`
  <header>
    <h1 class="signature">Endless Road</h1>
    <nav aria-label="Drive settings">
      <div id="now" hidden>
        ${button('music','Pause radio (J)','radio','<span></span>')}
        ${button('skip','Next song (N)','next')}
      </div>
      ${button('sound','Sound on (M)','mute')}
      ${button('settings','Settings','settings','','aria-expanded="false" aria-controls="panel"')}
      ${button('guide','Touch controls','help','','aria-expanded="false" aria-controls="panel" hidden')}
      ${button('full','Full screen (F)','full')}
    </nav>
  </header>
  <aside id="touch-hint" hidden role="status">
    <span>${icon('camera')}Drag above the line to look</span>
    <span>${icon('sideways')}Steer below · Hold a pedal to drive</span>
  </aside>
  <div id="zones" hidden aria-hidden="true">
    <span id="look-zone">${icon('camera')} Drag to look</span>
    <span id="steer-pad">${icon('forward')}<i>${icon('steering')}</i>${icon('forward')}<b>Steer</b></span>
  </div>
  <div id="touch-point" aria-hidden="true"><i></i></div>
  <aside id="follow" class="glass" aria-labelledby="follow-title" hidden>
    <h2 id="follow-title">Love the game?</h2>
    ${button('dismiss-follow','Dismiss follow suggestion','close')}
    <a ${profileLink} aria-label="Follow @NekDenis on X (opens in a new tab)">Follow @NekDenis on X ${icon('up')}</a>
  </aside>
  <div id="controls">
    <aside id="lesson" hidden>
      <span><kbd>W</kbd> Gas</span><span><kbd>S</kbd> Brake</span>
      <span><kbd>A</kbd><kbd>D</kbd> Steer</span>
      <span><kbd>Q</kbd><kbd>E</kbd> Shift</span>
      <span><kbd>Z</kbd> Handbrake</span><span><kbd>?</kbd> Help</span>
    </aside>
    <div id="pedals" role="group" aria-label="Foot pedals" hidden>
      <button type="button" data-pedal="brake" aria-label="Brake">Brake</button>
      <button type="button" data-pedal="throttle" aria-label="Accelerate">Gas</button>
    </div>
    <div id="stalks" role="group" aria-label="Steering column">
      ${button('leftLamp','Signal left (,)','blink','','aria-pressed="false"')}
      ${button('wipe','Wipe windscreen (U)','wipe')}
      ${button('rightLamp','Signal right (.)','blink','','aria-pressed="false"')}
      ${button('honk','Horn (B)','horn')}
      ${button('handbrake','Hold handbrake (Z)','handbrake','','data-pedal="handbrake"')}
      ${button('rescue','Reset on road (Backspace)','restart')}
    </div>
    <section aria-label="Location"  id="place">
      <div id="part"><b>01</b><i></i>05</div>
      <h2>Tasman Valley</h2>
    </section>
    <div id="middle" role="group" aria-label="Driving controls">
      ${button('playing','Pause drive (Space)','pause')}
      ${button('pilot','Toggle Scenic Cruise (R)','steering','<span>Scenic Cruise</span>')}
      <div class="divider"></div>
      ${button('lens','Camera (C)','camera','<span>Cinema</span>'+icon('arrow'),'aria-expanded="false" aria-controls="views"')}
    </div>
    <section id="speed" aria-label="Speed and gear">
      <div id="gears" role="group" aria-label="Five-speed gearbox">
        <button type="button" id="lower" title="Shift down (Q)" aria-label="Shift down (Q)">−</button>
        <button type="button" id="gearbox" title="Automatic gearbox (V)" aria-label="Automatic gearbox (V)" aria-pressed="false">
          <span id="gearType"></span><output id="gear" aria-label="Gear"></output>
        </button>
        <button type="button" id="higher" title="Shift up (E)" aria-label="Shift up (E)">+</button>
      </div>
      <b>0</b><small>km/h</small>
      <i id="revs" aria-hidden="true"></i>
    </section>
  </div>
  ${routeTemplate}
  <section id="views" class="glass" aria-label="Camera" hidden>${views}
    <div>${mobile?'Drag in the upper half':'Drag to look around'}<br><span id="centre"></span></div>
  </section>
  <section class="glass" id="panel" aria-labelledby="panel-title" hidden>
    <div class="title"><h2 id="panel-title">Settings</h2>${button('close','Close','close')}</div>
    <div id="setup">
      ${button('replay','Replay intro','play','<span>Replay intro</span>')}
      <button id="automatic" type="button" role="switch" aria-checked="false">Automatic gearbox<span class="toggle"></span></button>
      <button id="visitors" type="button" role="switch" aria-checked="true">Roadside encounters<span class="toggle"></span></button>
      <button id="wishes" type="button" role="switch" aria-checked="false">Denis's Daughter's Wishes<span class="toggle"></span></button>
      <hr>
      <p>Realism Experiment</p>
      <button id="sim-physics" type="button" role="switch" aria-checked="true">480 Hz tire &amp; suspension physics<span class="toggle"></span></button>
      <button id="sim-audio" type="button" role="switch" aria-checked="true">Physics-driven engine sound<span class="toggle"></span></button>
      <button id="sim-particles" type="button" role="switch" aria-checked="true">Dust, wet spray &amp; gravel<span class="toggle"></span></button>
      <button id="sim-wet" type="button" role="switch" aria-checked="false">Wet road test<span class="toggle"></span></button>
      <hr>
      <p>Garage <small>1969</small></p>
      <div class="presets garage" role="group" aria-label="Change car">${garage.map(({id,label,engine})=>`<button type="button" data-car="${id}">${label}<small>${engine}</small></button>`).join('')}</div>
      <div class="swatches"></div>
      <button id="top" type="button" role="switch" aria-checked="false">Open roof<span class="toggle"></span></button>
      <label>Vibration<input type="range" id="shake" min="0" max="100" step="1" aria-label="Chassis vibration"></label>
      <hr>
      <p>Sound</p>
      <div id="song">
        ${button('radio','Play radio','play')}<span>First Light</span>
        ${button('next','Next song','next')}
      </div>
      ${volume('gain','Master')}${volume('level','Radio')}${volume('nature','Road')}
      <hr>
      <p>Picture quality</p>
      <div class="presets">${options}</div>
      <div id="quality-caption" aria-live="polite"></div>
      <hr>
      ${button('keys','Driving controls',mobile?'help':'key','<span>Controls</span>'+icon('forward'))}
      <details id="about">
        <summary>About Endless Road</summary>
        <div>Endless Road is a fan-made, non-commercial tribute to nature and classic cars.</div>
        <div>This independent project has no affiliation, sponsorship, or business relationship with any vehicle manufacturer.</div>
      </details>
    </div>
    <a id="subscribe" ${profileLink} title="Open @NekDenis on X in a new tab">Subscribe for updates ${icon('up')}</a>
    <div id="help" hidden>
      ${mobile?touchHelp(allowPresets):shortcutText+`
      <p>Five-speed manual</p>
      <div class="copy">Start in first. Press Q to shift down, E to shift up. Stop and shift down past neutral for reverse. To spin the rear wheels, select 0, hold W to full revs and press 1. The driver works the clutch unless you hold X. Press V for automatic shifting. Steer through forks yourself, or press R for Scenic Cruise.</div>
      <p>Look around</p>
      <div class="copy">Drag to orbit the car or turn your head. Release to centre the view. Pause to hold a view and press Esc to reset it.</div>
      <p>Drive with the mouse</p>
      <div class="copy">Hold Shift and drag sideways to steer, up to accelerate and down to brake. Let go to coast.</div>`}
      ${gamepadHelp}
      <button type="button" id="back">${mobile?'Open settings':'Back to settings'}</button>
      <footer>
        <a href="./CREDITS.txt" target="_blank" rel="noopener">Credits</a>
        <a href="./THIRD-PARTY.txt" target="_blank" rel="noopener">Software licences</a>
      </footer>
    </div>
  </section>
`
function glyph(b,id,label){
  const svg=b.querySelector('svg')
  if(svg.dataset.icon===id)return
  svg.outerHTML=icon(id)
  b.querySelector('svg').dataset.icon=id
  b.title=label;b.setAttribute('aria-label',label)
}
export function hud(app,claimFollow){
  const {drive,director,sound}=app
  const allowPresets=!webgl||enhancedWebGL
  const bar=document.createElement('div'),note=document.createElement('div'),debug=document.createElement('output')
  bar.id='ui';bar.innerHTML=buildTemplate(allowPresets)
  const car=drive.state.chassis
  bar.querySelector('.swatches').innerHTML=colours(car?.palette??swatches)
  bar.querySelector('#top').hidden=!!car
  for(const b of bar.querySelectorAll('[data-car]')){
    b.setAttribute('aria-pressed',b.dataset.car===(car?'spyder':'targa'))
    b.onclick=()=>app.action('garage',b.dataset.car)
  }
  debug.id='performance';debug.hidden=true
  note.id='notice';note.setAttribute('role','status')
  // The loader covers the buttons, but keyboard focus would otherwise
  // reach them while the scene and preset controls are being created.
  bar.inert=!app.started
  const whisper=document.createElement('div')
  whisper.id='missed-wave'
  whisper.setAttribute('role','status')
  const signal=document.createElement('button')
  signal.id='signal'
  signal.hidden=true
  // Signal on contact. A second finger while steering doesn't generate
  // a click, and waiting for a release can miss an oncoming car. Keep
  // keyboard and assistive clicks without sending a second signal.
  signal.onclick=event=>{if(!event.detail)app.action(signal.dataset.key)}
  signal.onpointerdown=event=>{
    if(event.button!==0)return
    event.preventDefault()
    app.action(signal.dataset.key)
  }
  document.body.append(bar,note,debug,whisper,signal)
  const get=selector=>bar.querySelector(selector)
  const e=Object.fromEntries([...bar.querySelectorAll('[id]')].map(o=>[o.id,o]))
  const {views,panel}=e
  if(webgl){
    e.wishes.hidden=e.visitors.hidden=true
    if(!enhancedWebGL)get('.presets:not(.garage)').hidden=true
  }
  const hint=e['touch-hint'],point=e['touch-point']
  if(mobile){
    bar.classList.add('touch')
    e.guide.hidden=false
    e.pedals.hidden=false
    e.full.hidden=!document.fullscreenEnabled
    e.full.append(document.createElement('span'))
    e.setup.append(e.full)
  }
  const map=ribbon(app,bar,e,{wake,open,close})
  const speed=get('#speed b')
  const mode=get('#pilot span'),lens=get('#lens span')
  let visible=false,locked=false,hideTimer,noteTimer,hovered=false,tabFocus=false
  let active=null,displayed='',muted=false
  let missed=false
  function encounters(v){
    const events=v.visits
    const show=!!events&&!locked&&!bar.inert&&!active
    const since=v.time-events?.missed
    const visible=show&&since>.46&&since<3.61
    if(visible)whisper.classList.toggle('inside',!!v.cockpit)
    if(missed!==visible){
      missed=visible
      if(visible)whisper.textContent='You ignored a fellow air-cooled driver.'
      whisper.classList.toggle('show',visible)
    }
    // On phones, bring the one relevant control into thumb reach
    // without revealing the whole HUD or naming the encounter.
    let key
    if(show&&mobile&&!app.paused){
      if(events.other?.gap>3&&events.other.reply===null)key='KeyL'
      if(events.flock?.walking&&events.flock.yielding&&!events.flock.watched)key='KeyB'
    }
    if(!key){signal.hidden=true;return}
    if(signal.hidden||signal.dataset.key!==key){
      signal.dataset.key=key
      signal.innerHTML=icon(key==='KeyB'?'horn':'headlamp')
      signal.setAttribute('aria-label',key==='KeyB'?'Honk':'Flash headlights')
      signal.hidden=false
    }
  }
  let launched=false
  let taught=false,hintTimer,arrival,steering=false,needsFirst=false
  function dismissHint(){
    if(hint.hidden||hint.hasAttribute('aria-hidden'))return
    clearTimeout(hintTimer)
    hint.classList.remove('show')
    hint.setAttribute('aria-hidden','true')
    hintTimer=setTimeout(()=>{hint.hidden=true},420)
    autoHide()
  }
  function teach(){
    if(!mobile||taught||locked||app.paused||note.classList.contains('show')||junctionAhead(drive.state))return
    taught=true
    // Leave an always-visible boundary and controls after the one-time
    // guide fades. Private browsing may deny storage.
    try{
      if(localStorage.getItem('longway.touchZones'))return
      localStorage.setItem('longway.touchZones','1')
    }catch{}
    if(drive.state.assistance)hint.lastElementChild.lastChild.textContent='Drag below to steer and change speed'
    hint.hidden=false
    requestAnimationFrame(()=>{if(!hint.hasAttribute('aria-hidden'))hint.classList.add('show')})
    hintTimer=setTimeout(()=>{dismissHint();autoHide(1200)},5200)
  }
  // Only the road captures driving drags. Map the dot to the exact
  // dead zones and limits used by the simulation, including diagonals.
  function gesture(pointer){
    if(!pointer||app.paused||locked){
      if(steering){
        steering=false
        point.classList.remove('show')
        e['steer-pad'].style.removeProperty('--angle')
        e['steer-pad'].classList.remove('held')
        autoHide()
      }
      return
    }
    if(!steering){
      if(!pointer.x&&!pointer.speed)return
      dismissHint()
      steering=true
      clearTimeout(hideTimer)
      point.style.left=pointer.start+'px'
      point.style.top=pointer.y+'px'
      point.classList.toggle('show',!pointer.pad)
      e['steer-pad'].classList.add('held')
    }
    e['steer-pad'].style.setProperty('--angle',pointer.x*110+'deg')
    if(pointer.pad)return
    point.firstChild.style.transform='translate('+pointer.x*29+'px,'+(-pointer.speed*29)+'px)'
  }
  const notice=(text,symbol='')=>{
    if(locked||arrival&&symbol==='radio')return
    // A controller can trigger a notice without a touch on the HUD.
    // The hint and notice share screen space on a narrow phone.
    if(!hint.hidden){
      dismissHint()
      hint.hidden=true
    }
    note.replaceChildren()
    if(symbol)note.innerHTML=icon(symbol)
    note.append(document.createTextNode(text))
    note.classList.add('show')
    clearTimeout(noteTimer)
    noteTimer=setTimeout(()=>note.classList.remove('show'),2200)
  }
  function setVisible(on){
    if(on!==visible)map.update(on,!locked&&!bar.inert&&!active)
    visible=on
    bar.classList.toggle('visible',on)
    document.body.classList.toggle('free',!on)
  }
  function autoHide(delay=3200){
    clearTimeout(hideTimer)
    // Keep the shift buttons reachable while the other thumb steers.
    if(!drive.state.assistance)return
    if(!active&&!app.paused&&!hovered&&!map.dragging&&!steering&&!tabFocus&&
      (hint.hidden||hint.hasAttribute('aria-hidden')))hideTimer=setTimeout(()=>setVisible(false),delay)
  }
  function wake(delay=3200){
    if(locked||!app.started)return
    if(arrival){
      clearTimeout(arrival)
      arrival=null
      teach()
    }
    setVisible(true)
    autoHide(delay)
  }
  function toggleLock(){
    locked=!locked
    if(locked){
      close()
      note.classList.remove('show')
      setVisible(false)
    }else wake()
    encounters(drive.state)
    map.update(visible,!locked&&!bar.inert&&!active)
  }
  function dismissFollow(){e.follow.hidden=true}
  e['dismiss-follow'].onclick=dismissFollow
  e.follow.querySelector('a').onclick=dismissFollow
  function offerFollow(settings){
    if(!claimFollow())return
    dismissHint()
    if(settings)e.setup.prepend(e.follow)
    e.follow.hidden=false
  }
  function close(){
    dismissFollow()
    if(active){
      if(active===e.turnNote)map.release()
      active.hidden=true
      active=null
    }
    e.settings.setAttribute('aria-expanded','false')
    e.guide.setAttribute('aria-expanded','false')
    e.lens.setAttribute('aria-expanded','false')
    autoHide()
  }
  function open(box,help=false){
    dismissHint()
    note.classList.remove('show')
    const hide=box===active&&!help&&(box!==panel||e.help.hidden)
    close()
    if(hide)return
    locked=false
    active=box;box.hidden=false
    if(box===panel){
      e.setup.hidden=help;e.help.hidden=!help
      get('#panel h2').textContent=help?(mobile?'Touch controls':'Controls'):'Settings'
      const trigger=help&&mobile?e.guide:e.settings
      trigger.setAttribute('aria-expanded','true')
      if(!help)offerFollow(true)
      panel.scrollTop=e.setup.scrollTop=0
    }else if(box===views)e.lens.setAttribute('aria-expanded','true')
    map.update(visible,false)
    wake()
  }
  function select(nodes,property,key) {
    for(const b of bar.querySelectorAll(nodes)){
      const value=b.dataset[property]===String(key)
      b.setAttribute('aria-pressed',value)
    }
  }
  function update(){
    const v=drive.state
    launched||=v.speed>1||drive.inputsHeld
    const lesson=!mobile&&!launched&&!v.assistance&&!app.paused&&!active&&v.parked
    if(e.lesson.hidden===lesson)e.lesson.hidden=!lesson
    if(visible){
      const rev=Math.round(100*v.rpm/(v.chassis?.redline??5800))
      if(e.revs.value!==rev){
        e.revs.value=rev
        e.revs.style.setProperty('--rev',rev+'%')
        e.revs.classList.toggle('shift',rev>=90)
      }
      e.handbrake.classList.toggle('engaged',v.handbrake>.05)
      e.rescue.classList.toggle('offroad',v.loose>.4||Math.cos(v.steer)<Math.cos(.56))
    }
    const stopped=!v.assistance&&!v.firstPending&&!v.reversePending&&v.speed<.3&&v.shift===1&&v.pedal<.1&&v.throttle>.24
    const wrongGear=stopped&&(!v.gear||v.gear>2)
    if(wrongGear&&!needsFirst)notice(v.gear?'Shift down to first':'Select first gear')
    needsFirst=wrongGear
    encounters(v)
    const {lamp=0,want=0}=v.hands||{}
    if(visible){
      e.leftLamp.classList.toggle('lit',lamp<0)
      e.rightLamp.classList.toggle('lit',lamp>0)
      e.wipe.classList.toggle('wiping',v.screen?.age<2)
    }
    map.update(visible,!locked&&!bar.inert&&!active)
    if(visible){
      const kmh=String(Math.round(v.speed*3.6))
      if(speed.textContent!==kmh)speed.textContent=kmh
    }
    const openRoof=app.requestedRoof??v.open
    const ready=v.shift===1&&!v.firstPending&&!v.reversePending
    const canRaise=ready||canPreselectFirst(v)
    const canLower=ready||canPreselectReverse(v)
    const id=[app.paused,app.quality,director.mode,openRoof,v.cruise,v.assistance,v.automatic,v.color,v.wishes,v.visits?.enabled,!!v.visits?.look,v.gear,v.shift<1,canRaise,canLower,want,
      sound.enabled,sound.radio,sound.title,!!document.fullscreenElement,
      !!app.realism?.physics,!!app.realism?.audio,!!app.realism?.particles,!!app.realism?.wet].join('/')
    if(id===displayed)return
    displayed=id
    e.leftLamp.setAttribute('aria-pressed',want<0)
    e.rightLamp.setAttribute('aria-pressed',want>0)
    e.honk.disabled=e.wipe.disabled=e.leftLamp.disabled=e.rightLamp.disabled=app.paused
    glyph(e.playing,app.paused?'play':'pause',(app.paused?'Resume':'Pause')+' drive (Space)')
    e.pilot.setAttribute('aria-pressed',v.assistance)
    const held=v.assistance&&!v.cruise
    const label=held?'Scenic Cruise on hold. Switch off to keep driving manually (R)':'Toggle Scenic Cruise (R)'
    e.pilot.setAttribute('aria-label',label)
    e.pilot.title=label
    mode.textContent=v.cruise?'Scenic Cruise':held?'Cruise on hold':'Manual'
    const gear=v.gear===-1?'R':String(v.gear||'N')
    e.gearType.textContent=v.assistance?'':v.automatic?'A':'M'
    e.gearbox.setAttribute('aria-pressed',v.automatic)
    e.gearbox.disabled=v.assistance
    e.automatic.setAttribute('aria-checked',v.automatic)
    e.zones.hidden=e.pedals.hidden=!mobile||v.assistance
    e.handbrake.hidden=v.assistance
    e.rescue.hidden=v.assistance
    if(e.gear.textContent!==gear)e.gear.textContent=gear
    e.lower.hidden=e.higher.hidden=v.assistance
    e.lower.disabled=app.paused||!canLower||v.gear===-1
    e.higher.disabled=app.paused||!canRaise||v.gear===5
    const view=director.active(v)
    lens.textContent=lenses[view]
    e.centre.textContent=app.paused?(mobile?'Reselect to centre':'Esc to centre'):'Release to centre'
    e.top.setAttribute('aria-checked',openRoof)
    e.visitors.setAttribute('aria-checked',v.visits?.enabled!==false)
    e.wishes.setAttribute('aria-checked',v.wishes)
    if(app.realism){
      e['sim-physics'].setAttribute('aria-checked',!!app.realism.physics)
      e['sim-audio'].setAttribute('aria-checked',!!app.realism.audio)
      e['sim-particles'].setAttribute('aria-checked',!!app.realism.particles)
      e['sim-wet'].setAttribute('aria-checked',!!app.realism.wet)
    }
    for(const b of bar.querySelectorAll('[data-colour]'))b.hidden=!available(+b.dataset.colour,v.wishes)
    select('[data-colour]','colour',v.color)
    for(const b of views.querySelectorAll('[data-view]')){
      const i=+b.dataset.view,tag=b.querySelector('small')
      b.setAttribute('aria-pressed',i===view)
      tag.hidden=director.active(v,i)===i
      tag.textContent=tag.hidden?'':i===director.mode?'Next cruise':'Cruise'
    }
    select('[data-quality]','quality',app.quality)
    e['quality-caption'].textContent=webgl?
      (enhancedWebGL?'WebGL 2 · '+qualityCaption[app.quality]:'WebGL 2 · Low quality for this browser'):
      qualityCaption[app.quality]
    glyph(e.sound,sound.enabled?'sound':'mute',(sound.enabled?'Mute':'Sound on')+' (M)')
    e.now.hidden=!sound.enabled
    get('#song span').textContent=sound.title
    get('#music span').textContent=sound.radio?sound.title:'Radio off'
    glyph(e.music,sound.radio?'radio':'play',(sound.radio?'Pause':'Play')+' radio (J)')
    glyph(e.radio,sound.radio&&sound.enabled?'pause':'play',sound.radio&&sound.enabled?'Pause radio':'Play radio')
    glyph(e.full,document.fullscreenElement?'exit':'full',document.fullscreenElement?'Exit full screen (F)':'Full screen (F)')
    if(mobile)e.full.lastChild.textContent=document.fullscreenElement?'Exit full screen':'Full screen'
  }
  const click={
    honk:()=>app.action('KeyB'),rescue:()=>app.action('Backspace'),
    automatic:()=>app.action('KeyV'),gearbox:()=>app.action('KeyV'),
    lower:()=>app.action('KeyQ'),higher:()=>app.action('KeyE'),
    wipe:()=>app.action('KeyU'),leftLamp:()=>app.action('Comma'),rightLamp:()=>app.action('Period'),
    full:()=>app.action('KeyF'),pilot:()=>app.action('KeyR'),playing:()=>app.action('Space'),
    sound:()=>app.action('KeyM'),top:()=>app.action('KeyG'),radio:()=>app.action('KeyJ'),
    music:()=>app.action('KeyJ'),next:()=>app.action('KeyN'),skip:()=>app.action('KeyN'),
    visitors:()=>app.action('encounters'),wishes:()=>app.action('wishes'),
    'sim-physics':()=>app.action('sim-physics'),
    'sim-audio':()=>app.action('sim-audio'),
    'sim-particles':()=>app.action('sim-particles'),
    'sim-wet':()=>app.action('sim-wet'),
    replay:()=>{close();app.action('KeyI')},
    close,keys:()=>open(panel,true),back:()=>{close();open(panel)},
    lens:()=>open(views),settings:()=>open(panel),
    guide:()=>active===panel&&!e.help.hidden?close():open(panel,true)
  }
  for(const [key,fn] of Object.entries(click))e[key].onclick=fn
  for(const key of ['lower','higher','leftLamp','rightLamp','wipe','honk','rescue','gearbox','playing','pilot','lens']){
    touchButton(e[key],click[key])
  }
  for(const b of bar.querySelectorAll('[data-view]'))touchButton(b,()=>{app.camera(+b.dataset.view);close()},true)
  for(const b of bar.querySelectorAll('[data-colour]'))b.onclick=()=>app.action('paint',+b.dataset.colour)
  e.about.ontoggle=()=>{if(e.about.open)e.about.scrollIntoView({block:'nearest'})}
  for(const b of bar.querySelectorAll('[data-quality]'))b.onclick=()=>app.preset(b.dataset.quality)
  const levels=['gain','level','nature']
  e.shake.oninput=()=>{
    drive.state.shake=Number(e.shake.value)/100
    e.shake.style.setProperty('--fill',e.shake.value+'%')
  }
  e.shake.onchange=()=>app.redraw()
  for(const key of levels){
    const control=e[key]
    control.oninput=()=>{
      if(!sound.enabled)sound.toggle(true)
      sound[key]=Number(control.value)/100
      control.style.setProperty('--fill',control.value+'%')
      sound.adjust();update()
    }
  }
  for(const zone of bar.querySelectorAll('nav,#track,#middle,#gears,#stalks,.glass')){
    zone.addEventListener('pointerenter',ev=>{if(ev.pointerType==='mouse'){hovered=true;wake()}})
    zone.addEventListener('pointerleave',()=>{hovered=false;autoHide()})
  }
  window.addEventListener('pointermove',ev=>{if(ev.pointerType==='mouse')wake()},{passive:true})
  window.addEventListener('pointerdown',ev=>{
    tabFocus=false
    if(ev.target.closest('button'))dismissHint()
    if(active&&!active.contains(ev.target)&&!ev.target.closest('#lens,#settings,#guide,[data-spur]'))close()
    if(ev.target!==signal)wake()
  })
  bar.addEventListener('focusin',ev=>{
    if(ev.target.matches(focusSelector)){
      tabFocus=true;locked=false;wake()
    }
  })
  bar.addEventListener('click',ev=>{
    const b=ev.target.closest('button')
    if(b&&ev.detail)b.blur()
    wake();update()
  })
  function resumeHud(){
    if(app.paused){
      locked=false
      if(!active)offerFollow(false)
    }else{
      dismissFollow()
      teach()
    }
    wake();update()
  }
  function diagnostics(p,stats) {
    if(debug.hidden)return
    debug.textContent=[
      stats.fps.toFixed(1)+' fps   '+(p.gpu?'GPU ':'')+(p.gpu||p.ms).toFixed(1)+' ms   CPU '+p.cpu.toFixed(1),
      p.w+'×'+p.h+' → '+p.width+'×'+p.height,
      (p.w*p.h/1e6).toFixed(2)+'M drawn   '+(p.width*p.height/1e6).toFixed(2)+'M shown',
      p.draws+' draws   bake '+p.paving.toFixed(2)+' ms'
    ].join('\n')
  }
  return {notice,wake,toggleLock,close,update,resumeHud,diagnostics,gesture,dismissHint,
    dispose(){
      clearTimeout(arrival)
      clearTimeout(hideTimer)
      clearTimeout(noteTimer)
      clearTimeout(hintTimer)
      for(const el of [bar,note,debug,whisper,signal])el.remove()
    },
    cover(){
      clearTimeout(arrival)
      arrival=null
      close()
      dismissHint()
      clearTimeout(hideTimer)
      note.classList.remove('show')
      setVisible(false)
      bar.inert=true
      map.update(false,false)
      encounters(drive.state)
      hovered=tabFocus=false
    },
    enable(clearView=0){
      e.shake.value=Math.round(drive.state.shake*100)
      e.shake.style.setProperty('--fill',e.shake.value+'%')
      for(const key of levels){
        e[key].value=Math.round(sound[key]*100)
        e[key].style.setProperty('--fill',e[key].value+'%')
      }
      bar.inert=false
      // Leave the windscreen clear for the first few metres after the
      // key turn. Keyboard, focus and pointer input wake it immediately.
      if(clearView)arrival=setTimeout(()=>wake(5400),clearView)
      else teach()
    },
    debug:()=>{debug.hidden=!debug.hidden},help:()=>open(panel,true),get active(){return !!active||!e.follow.hidden}}
}
