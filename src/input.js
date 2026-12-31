import {focusSelector,listeners} from './platform.js'
import {clamp} from './route.js'
import {mobile} from './picture.js'
const driving=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS','KeyX','KeyZ'])
const dead=(v,d=.109)=>Math.sign(v)*clamp((Math.abs(v)-d)/(1-d))

// A secondary touch may not result in a click. Wheel buttons need an
// immediate response, but a scroll in the camera menu must stay a scroll.
export function touchButton(button,run,onRelease=false){
  let secondary=false,tap
  button.onpointerdown=e=>{
    secondary=e.pointerType==='touch'&&!e.isPrimary&&!button.disabled
    tap=null
    if(!secondary)return
    e.preventDefault()
    if(onRelease)tap={id:e.pointerId,x:e.clientX,y:e.clientY}
    else run()
  }
  if(onRelease){
    button.onpointermove=e=>{
      if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>9)tap=null
    }
    button.onpointercancel=button.onlostpointercapture=()=>{tap=null}
    button.onpointerup=e=>{
      if(tap?.id!==e.pointerId)return
      const close=Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<=9
      tap=null
      if(close&&!button.disabled)run()
    }
  }
  button.onclick=e=>{
    if(!secondary||!e.detail)run()
    secondary=false
  }
}

export function input(canvas,action,gesture,look){
  const down=new Set(),subs=new AbortController()
  const on=listeners(subs.signal)
  const pointer={id:null,start:0,y:0,x:0,speed:0}
  const wheel=document.getElementById?.('steer-pad')
  const gaze={id:null,x:0,y:0}
  const centre=()=>{
    if(gaze.id===null)return
    gaze.id=null
    look.release()
  }
  const release=()=>{
    if(pointer.touch)gesture?.()
    pointer.touch=false
    pointer.id=null
    pointer.x=pointer.speed=0
  }
  // Keep each captured pedal separate from the steering drag. Pressure
  // follows vertical travel on glass, so a thumb can ease off mid-corner.
  const pedals=[]
  for(const element of document.querySelectorAll?.('[data-pedal]')??[]){
    const axis=element.dataset.pedal
    const pedal={axis,id:null,value:0}
    pedals.push(pedal)
    function set(value){
      pedal.value=value
      element.style.setProperty('--pressure',100*value+'%')
      element.classList.toggle('pressed',value>0)
      element.setAttribute('aria-pressed',value>0)
    }
    pedal.release=()=>{pedal.id=null;set(0)}
    element.setAttribute('aria-pressed','false')
    // Focused buttons use the same press / release semantics as a
    // pointer. Assistive click actions without a hold toggle the pedal.
    const isPress=e=>e.code==='Space'||e.code==='Enter'||e.code==='NumpadEnter'
    on(element,'keydown',e=>{
      if(!isPress(e))return
      e.preventDefault()
      e.stopPropagation()
      if(e.repeat||pedal.id!==null)return
      action('driving')
      pedal.id=e.code
      set(1)
    })
    on(element,'keyup',e=>{
      if(e.code===pedal.id)pedal.release()
    })
    on(element,'blur',()=>{
      if(typeof pedal.id==='string')pedal.release()
    })
    on(element,'click',e=>{
      if(e.detail||e.pointerType||pedal.id!==null&&pedal.id!=='toggle')return
      if(pedal.id==='toggle')return pedal.release()
      action('driving')
      pedal.id='toggle'
      set(axis==='handbrake'?1:.75)
    })
    on(element,'pointerdown',e=>{
      if(e.button!==0||pedal.id!==null)return
      e.preventDefault()
      action('driving')
      element.setPointerCapture(e.pointerId)
      pedal.id=e.pointerId
      pedal.touch=mobile||e.pointerType==='touch'
      pedal.y=e.clientY
      // Once the second thumb takes a pedal, the first thumb only
      // steers for the rest of this drag, even between pedals.
      if(axis!=='handbrake'&&pointer.id!==null){
        pointer.steerOnly=true
        pointer.speed=0
      }
      set(axis==='handbrake'?1:.75)
    })
    on(element,'pointermove',e=>{
      if(e.pointerId===pedal.id&&axis!=='handbrake')set(clamp(.75+(pedal.y-e.clientY)/80))
    })
    for(const event of ['pointerup','pointercancel','lostpointercapture'])on(element,event,e=>{
      if(e.pointerId===pedal.id)pedal.release()
    })
  }
  // Some phones keep delivering captured pointers in rotated screen
  // coordinates. Discard their origins before the next move. A changing
  // address bar in the same orientation shouldn't interrupt a turn.
  let landscape=window.innerWidth>window.innerHeight
  function releaseTouches(){
    if(pointer.touch)release()
    if(gaze.touch)centre()
    for(const p of pedals)if(p.touch&&typeof p.id==='number')p.release()
  }
  on(window,'orientationchange',releaseTouches)
  on(window,'resize',()=>{
    const wide=window.innerWidth>window.innerHeight
    if(wide!==landscape)releaseTouches()
    landscape=wide
  })
  let revision=0
  const clear=()=>{
    revision++
    down.clear();release();centre()
    for(const pedal of pedals)pedal.release()
    // A keyboard or touch reset can happen between gamepad polls.
    // Consume held driving actions too, without swallowing a camera tap.
    const pad=controller()
    if(pad)for(const [i,code] of mapping){
      if(driveActions.has(code))last[i]=pad.buttons[i]?.value>.43
    }
  }
  let focused=document.hasFocus?.()!==false
  on(window,'blur',()=>{focused=false;clear()})
  on(window,'focus',()=>{focused=true;resume(true)})
  on(document,'visibilitychange',()=>{
    clear()
    if(!document.hidden)resume(true)
  })
  on(window,'keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return
    if(e.target.matches('input,select,textarea')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','Backspace'].includes(e.code))return
    if(e.code==='Space'&&e.target.matches('button,summary')&&e.target.matches(focusSelector))return
    if(driving.has(e.code)){
      e.preventDefault()
      if(e.repeat)return
      action('driving')
      down.add(e.code)
    }else if(!e.repeat&&action(e.code.replace(/^Numpad([0-5])$/,'Digit$1'),e))e.preventDefault()
  })
  on(window,'keyup',e=>{
    down.delete(e.code)
    // Resuming from pause can move focus during keydown. The matching
    // release then goes to the page instead of the pedal button.
    for(const pedal of pedals)if(pedal.id===e.code)pedal.release()
  })
  on(canvas,'pointerdown',e=>{
    if(e.button!==0)return
    // Assign the role once. Two thumbs can steer and look independently
    // even when an accelerating finger crosses the middle of the screen.
    const touch=mobile||e.pointerType==='touch'
    const viewing=touch?e.clientY<window.innerHeight*.5:!e.shiftKey
    const drag=viewing?gaze:pointer
    if(drag.id!==null)return
    canvas.setPointerCapture(e.pointerId)
    drag.id=e.pointerId
    drag.touch=touch
    drag.start=e.clientX
    drag.originY=drag.y=e.clientY
    drag.tapped=e.timeStamp
    if(viewing){
      gaze.x=e.clientX
      look.begin()
    }else{
      const rect=touch&&wheel?.getBoundingClientRect()
      // The labelled steering control owns one axis only. Keep the
      // one-finger diagonal gesture on the rest of the lower canvas.
      pointer.pad=!!rect&&rect.width>0&&e.clientX>=rect.left&&e.clientX<rect.right&&e.clientY>=rect.top&&e.clientY<rect.bottom
      pointer.steerOnly=pointer.pad||pedals.some(p=>p.id!==null&&p.axis!=='handbrake')
    }
  })
  on(canvas,'pointermove',e=>{
    if(e.pointerId===gaze.id){
      if(gaze.tapped!==-Infinity&&Math.hypot(e.clientX-gaze.start,e.clientY-gaze.originY)<=7)return
      gaze.tapped=-Infinity
      // A camera change resets the lens, but the same finger still
      // owns the drag. Continue from the new lens's neutral direction.
      if(look.held===false)look.begin()
      look.drag((e.clientX-gaze.x)/window.innerWidth,(e.clientY-gaze.y)/window.innerHeight)
      gaze.x=e.clientX;gaze.y=e.clientY
      action('look')
      return
    }
    if(e.pointerId!==pointer.id)return
    if(Math.hypot(e.clientX-pointer.start,e.clientY-pointer.y)>7)pointer.tapped=-Infinity
    const dx=e.clientX-pointer.start
    // A thumb often lands on the left chevron. Let it reach lock a
    // few pixels before the bezel, preserving normal travel inboard.
    const edge=dx<0?pointer.start:window.innerWidth-pointer.start
    const travel=Math.min(pointer.pad?72:156,window.innerWidth*.19)
    const w=pointer.touch?Math.max(1,Math.min(travel,edge-4)):travel
    const h=Math.min(135,window.innerHeight*.23)
    pointer.x=dead(dx/w,.045)
    pointer.speed=pointer.steerOnly?0:dead((pointer.y-e.clientY)/h,.17)
    if(pointer.touch)gesture?.(pointer)
  })
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])on(canvas,ev,e=>{
    const drag=e.pointerId===gaze.id?gaze:e.pointerId===pointer.id?pointer:null
    if(!drag)return
    const tap=ev==='pointerup'&&e.timeStamp-drag.tapped<480&&
      Math.hypot(e.clientX-drag.start,e.clientY-drag.originY)<=7
    if(drag===gaze)centre()
    else release()
    if(tap)action('tap',e)
  })
  const has=(a,b)=>+(down.has(a)||down.has(b))
  const buttons={2:'KeyC',3:'KeyR',4:'Comma',5:'Period',8:'Backspace',9:'KeyP',
    10:'KeyL',11:'KeyB',12:'KeyE',13:'KeyQ',14:'KeyV',15:'KeyT'}
  const sample={steering:0,brake:0,throttle:0,clutch:0}
  const last=[]
  const mapping=Object.entries(buttons)
  const driveActions=new Set(['KeyR','Backspace','KeyE','KeyQ','KeyV','KeyT'])
  let gamepads=!!navigator.getGamepads,priorPad,seenPad=false
  on(window,'gamepaddisconnected',e=>{
    if(priorPad&&priorPad.index===e.gamepad.index)prime()
  })
  function controller(){
    if(!focused||document.hidden)return
    // A host app can deny Gamepad access even when touch is allowed.
    if(gamepads)try{
      for(const p of navigator.getGamepads())if(p?.connected)return p
    }catch{gamepads=false}
  }
  const throttle=pad=>dead(pad?.buttons[7]?.value||0,.035)
  // Each displaced axis has to return through its own dead zone.
  // The player can still use the other controls in the meantime.
  const held={}
  function fresh(axis,value){
    if(!held[axis])return value
    if(!value)held[axis]=false
    return 0
  }
  function read(){
    const pad=controller()
    let horizontal=0,accel=0,brake=0,clutch=0,handbrake=+down.has('KeyZ')
    if(pad){
      // A first press can expose a pad to the page. On a subsequent
      // hot-swap, consume held controls from the other controller.
      if(seenPad&&(!priorPad||pad.index!==priorPad.index||pad.id!==priorPad.id))prime(pad,true)
      priorPad=pad
      seenPad=true
      const button=i=>pad.buttons[i]?.value||0
      const poll=revision
      for(const [i,code] of mapping){
        const pressed=button(i)>.43
        // Reset/blur can clear the controls inside action(). Consume
        // simultaneous button edges without shifting the reset car.
        if(pressed&&!last[i]&&poll===revision)action(code)
        last[i]=pressed
      }
      horizontal=fresh('steer',dead(pad.axes[0]||0))
      handbrake=Math.max(handbrake,fresh('handbrake',button(0)))
      accel=fresh('throttle',throttle(pad))
      brake=fresh('brake',dead(button(6),.035))
      clutch=fresh('clutch',button(1))
    }else if(last.length)prime()
    sample.steering=clamp(has('ArrowRight','KeyD')-has('ArrowLeft','KeyA')+horizontal+pointer.x,-1,1)
    sample.throttle=Math.max(has('ArrowUp','KeyW'),pointer.speed,accel)
    sample.brake=Math.max(has('ArrowDown','KeyS'),-pointer.speed,brake)
    sample.clutch=Math.max(+down.has('KeyX'),clutch)
    for(const pedal of pedals){
      if(pedal.axis==='handbrake')handbrake=Math.max(handbrake,pedal.value)
      else sample[pedal.axis]=Math.max(sample[pedal.axis],pedal.value)
    }
    if(handbrake)sample.handbrake=handbrake
    else if(sample.handbrake)delete sample.handbrake
    return sample
  }
  // After a document or controller handoff a held button belongs to
  // the previous session. Only a fresh edge can issue another command.
  function prime(pad,focus){
    priorPad=pad
    if(pad)seenPad=true
    last.length=0
    if(pad)for(const [i] of mapping)last[i]=pad.buttons[i]?.value>.43
    held.steer=!!dead(pad?.axes[0]||0)
    held.handbrake=pad?.buttons[0]?.value>0
    held.clutch=pad?.buttons[1]?.value>0
    held.brake=pad?.buttons[6]?.value>.035
    // On a parked return the drivetrain itself waits for throttle
    // release. On focus changes consume it here, independently.
    held.throttle=!!focus&&throttle(pad)>0
    return throttle(pad)>0
  }
  function resume(focus=false){return prime(controller(),focus)}
  resume(true)
  return {clear,read,resume,
    get accelerating(){
      // Resets can arrive between frames via a different device.
      // Poll the physical trigger without generating more actions.
      return !!(has('ArrowUp','KeyW')||pointer.speed>0||pedals.some(p=>p.axis==='throttle'&&p.value)||throttle(controller()))
    },
    dispose(){focused=false;clear();subs.abort()}
  }
}
