// Minimal CORE fallback HUD and controls. Disabled when the HUD module loads.
export function fallbackHint(state){
  if(state.phase==='error')return state.loading?.error||'Drop Zone failed'
  if(state.phase==='capsule')return 'Choose a destination'
  if(state.spin?.active)return state.spin.recoveryHint||''
  if(state.phase==='canopy')return 'Steer into a landing ring'
  if(state.phase==='driving')return 'Drive'
  if(state.mach>=1.2)return 'MACH '+Number(state.mach).toFixed(2)
  return ''
}

export function createFallbackOverlay(container,input,{hudAttached=false}={}){
  const root=document.createElement('div')
  root.id='dz-core-fallback'
  root.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:8;font:600 13px/1.35 ui-sans-serif,system-ui;color:#eef3ea;text-shadow:0 1px 2px #000'
  root.innerHTML=`
    <div data-telemetry style="position:absolute;left:18px;top:18px;background:#07110bcc;padding:10px 12px;border:1px solid #9dffb055;min-width:180px"></div>
    <div data-hint hidden style="position:absolute;left:50%;bottom:28px;transform:translateX(-50%);background:#07110bcc;padding:8px 12px;border:1px solid #9dffb055;display:none"></div>
    <div data-pick style="position:absolute;right:18px;top:18px;display:flex;flex-direction:column;gap:8px;pointer-events:auto"></div>
    <div data-steer style="position:absolute;left:18px;bottom:18px;pointer-events:auto;background:#07110bcc;padding:8px 10px;min-width:120px;min-height:72px">Steer<br>WASD / arrows / left stick</div>
    <div data-look style="position:absolute;right:18px;bottom:18px;pointer-events:auto;background:#07110bcc;padding:8px 10px;min-width:120px;min-height:72px">Look<br>drag right side / right stick</div>
  `
  container.append(root)
  const telemetry=root.querySelector('[data-telemetry]')
  const hint=root.querySelector('[data-hint]')
  const pick=root.querySelector('[data-pick]')
  const fade=document.createElement('div')
  fade.style.cssText='position:absolute;inset:0;background:#000;opacity:0;pointer-events:none'
  root.append(fade)
  let paused=false
  const destinations=[
    ['nz','1  Tasman Valley'],
    ['lakes','2  Italian lakes'],
    ['dolomites','3  Dolomites pass']
  ]
  for(const [id,label] of destinations){
    const button=document.createElement('button')
    button.type='button'
    button.textContent=label
    button.style.cssText='pointer-events:auto;background:#102016;color:#eef3ea;border:1px solid #9dffb0;padding:8px 10px;cursor:pointer'
    button.onclick=()=>input({type:'select-destination',destination:id})
    pick.append(button)
  }

  const keys=new Set()
  function steerFromKeys(){
    const x=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)
    const y=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)
    input({type:'steer',x,y})
  }
  function onKey(event,down){
    if(root.hidden)return
    if(['Digit1','Digit2','Digit3'].includes(event.code)&&down){
      input({type:'select-destination',destination:event.code==='Digit1'?'nz':event.code==='Digit2'?'lakes':'dolomites'})
    }
    if(event.code==='Escape'&&down)input({type:'pause',paused:!paused})
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code)){
      if(down)keys.add(event.code)
      else keys.delete(event.code)
      steerFromKeys()
      event.preventDefault()
    }
  }
  const down=e=>onKey(e,true),up=e=>onKey(e,false)
  window.addEventListener('keydown',down)
  window.addEventListener('keyup',up)

  let looking=false,lx=0,ly=0
  const steerPad=root.querySelector('[data-steer]')
  const lookPad=root.querySelector('[data-look]')
  function pointerDown(event){
    if(root.hidden)return
    if(event.target.closest('button'))return
    const rect=container.getBoundingClientRect?.()||{left:0,width:innerWidth}
    const x=event.clientX-(rect.left||0)
    if(x<(rect.width||innerWidth)*0.42){
      const nx=((x/(rect.width||innerWidth))-0.21)/0.21
      input({type:'steer',x:Math.max(-1,Math.min(1,nx)),y:event.clientY>innerHeight*.7?-0.4:0.4})
      return
    }
    looking=true
    lx=event.clientX
    ly=event.clientY
  }
  function pointerMove(event){
    if(!looking||root.hidden)return
    input({type:'look',dx:(event.clientX-lx)*.005,dy:(ly-event.clientY)*.005})
    lx=event.clientX
    ly=event.clientY
  }
  function pointerUp(){looking=false}
  container.addEventListener('pointerdown',pointerDown)
  window.addEventListener('pointermove',pointerMove)
  window.addEventListener('pointerup',pointerUp)

  return {
    root,
    setHudAttached(attached){
      root.hidden=!!attached
      pick.style.display=attached?'none':'flex'
    },
    update(state){
      paused=!!state.paused
      if(root.hidden)return
      fade.style.opacity=String(state.fade||0)
      telemetry.innerHTML=`ALT ${Math.round(state.altitude)} m<br>SPD ${Math.round(state.speed*3.6)} km/h<br>MACH ${state.mach.toFixed(2)}<br>G ${state.gForce.toFixed(2)}${state.paused?'<br>PAUSED':''}`
      pick.style.display=state.phase==='capsule'?'flex':'none'
      const text=fallbackHint(state)
      hint.textContent=text
      // An empty padded chip still paints a dark square at the bottom center.
      hint.hidden=!text
      hint.style.display=text?'block':'none'
    },
    pollGamepad(){
      if(root.hidden)return
      const pad=navigator.getGamepads?.()[0]
      if(!pad)return
      const x=Math.abs(pad.axes[0])>.12?pad.axes[0]:0
      const y=Math.abs(pad.axes[1])>.12?-pad.axes[1]:0
      if(x||y)input({type:'steer',x,y})
      const lookX=Math.abs(pad.axes[2])>.12?pad.axes[2]:0
      const lookY=Math.abs(pad.axes[3])>.12?pad.axes[3]:0
      if(lookX||lookY)input({type:'look',dx:lookX*.04,dy:-lookY*.04})
      if(pad.buttons[0]?.pressed)input({type:'select-destination',destination:'nz'})
      if(pad.buttons[1]?.pressed)input({type:'select-destination',destination:'lakes'})
      if(pad.buttons[2]?.pressed)input({type:'select-destination',destination:'dolomites'})
    },
    dispose(){
      window.removeEventListener('keydown',down)
      window.removeEventListener('keyup',up)
      container.removeEventListener('pointerdown',pointerDown)
      window.removeEventListener('pointermove',pointerMove)
      window.removeEventListener('pointerup',pointerUp)
      root.remove()
    }
  }
}
