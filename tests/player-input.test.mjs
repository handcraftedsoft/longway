import test from 'node:test'
import assert from 'node:assert/strict'
import {input} from '../src/input.js'
import {PlayerDrive} from '../src/player-drive.js'
import {Look} from '../src/camera-rig.js'

function setup(t){
  globalThis.window=Object.assign(new EventTarget(),{innerWidth:950,innerHeight:450})
  const pads=['throttle','brake','handbrake'].map(pedal=>Object.assign(new EventTarget(),{
    dataset:{pedal},setAttribute(k,v){this[k]=String(v)},setPointerCapture(){},style:{setProperty(){}},classList:{toggle(){}}
  }))
  const canvas=Object.assign(new EventTarget(),{setPointerCapture(){}})
  globalThis.document=Object.assign(new EventTarget(),{querySelectorAll:()=>pads})
  const gamepads=[]
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>gamepads})
  const actions=[],look=new Look()
  const driver=input(canvas,key=>actions.push(key),null,look)
  t.after(()=>{
    driver.dispose()
    delete globalThis.document
    delete globalThis.window
    delete navigator.getGamepads
  })
  return {driver,actions,look,gamepads,canvas,pads}
}

test('Keyboard steering, throttle, braking and handbrake ramp and release on loss of focus',t=>{
  const {driver}=setup(t),d=new PlayerDrive()
  const tap=(type,code)=>{
    const ev=Object.assign(new Event(type,{cancelable:true}),{code})
    window.dispatchEvent(ev)
    assert.ok(ev.defaultPrevented||type==='keyup')
  }
  window.matches=()=>false
  for(const key of ['KeyW','KeyA','KeyZ'])tap('keydown',key)
  const v=d.tick(.05,driver.read())
  assert.ok(v.throttle>.1&&v.throttle<.8)
  assert.ok(v.steering<-.1&&v.steering>-.8)
  assert.ok(v.handbrake>.15&&v.handbrake<.9)
  for(const key of ['KeyW','KeyA','KeyZ'])tap('keyup',key)
  tap('keydown','ArrowDown')
  tap('keydown','ArrowRight')
  d.tick(.1,driver.read())
  assert.ok(v.steering>0&&v.brake>.5)
  window.dispatchEvent(new Event('blur'))
  const sample=driver.read()
  assert.equal(sample.throttle+sample.brake+sample.steering,0)
  assert.ok(!sample.handbrake)
})

test('Two thumbs can meter a pedal while steering and a new camera drag cannot steal either axis',t=>{
  const {driver,canvas,pads,look}=setup(t)
  const send=(el,type,pointerId,clientX,clientY)=>el.dispatchEvent(Object.assign(new Event(type),{
    button:0,pointerType:'touch',pointerId,clientX,clientY
  }))
  send(canvas,'pointerdown',1,200,330)
  send(canvas,'pointermove',1,263,330)
  send(pads[0],'pointerdown',2,880,286)
  send(pads[0],'pointermove',2,880,306)
  const steer=driver.read().steering
  assert.ok(steer>0&&steer<1)
  assert.equal(driver.read().throttle,.5)
  send(canvas,'pointermove',1,263,433)
  assert.equal(driver.read().brake,0)
  send(canvas,'pointerdown',3,310,161)
  send(canvas,'pointermove',3,640,177)
  assert.ok(look.held&&look.x>1)
  assert.equal(driver.read().steering,steer)
  assert.equal(driver.read().throttle,.5)
  send(pads[0],'pointercancel',2)
  send(canvas,'pointermove',1,263,199)
  assert.equal(driver.read().throttle,0)
  send(pads[1],'pointerdown',4,801,300)
  send(pads[1],'pointermove',4,801,259)
  assert.equal(driver.read().brake,1)
  send(pads[2],'pointerdown',5,120,310)
  assert.equal(driver.read().handbrake,1)
  send(pads[2],'lostpointercapture',5)
  assert.ok(!driver.read().handbrake)
  send(canvas,'pointerup',1,263,199)
  send(canvas,'pointerdown',6,200,330)
  send(canvas,'pointermove',6,145,186)
  assert.equal(driver.read().throttle,0)
  assert.ok(driver.read().steering<0)
  document.dispatchEvent(new Event('visibilitychange'))
  assert.ok(!look.held)
  const sample=driver.read()
  assert.equal(sample.steering+sample.brake+sample.throttle,0)
  send(canvas,'pointerdown',7,200,330)
  send(canvas,'pointermove',7,200,186)
  assert.equal(driver.read().throttle,1)
})

test('Gamepad sticks, progressive triggers and button edges drive the same control stream',t=>{
  const {driver,actions,gamepads}=setup(t)
  const pad={connected:true,axes:[.05],buttons:Array.from({length:16},()=>({value:0}))}
  gamepads.push(pad)
  assert.equal(driver.read().steering,0)
  pad.axes[0]=-.65
  pad.buttons[7].value=.64
  pad.buttons[6].value=.33
  pad.buttons[0].value=.92
  for(const i of [4,8,11,12,14])pad.buttons[i].value=1
  const sample=driver.read()
  assert.ok(sample.steering<-.55&&sample.steering>-.68)
  assert.ok(sample.throttle>.55&&sample.throttle<.65)
  assert.ok(sample.brake>.25&&sample.brake<.35)
  assert.equal(sample.handbrake,.92)
  driver.read()
  assert.deepEqual(actions,['Comma','Backspace','KeyB','KeyE','KeyV'])
  pad.connected=false
  assert.ok(!driver.read().handbrake)
  assert.equal(sample.steering+sample.brake+sample.throttle,0)
})

test('A reset cannot relaunch on held triggers or repeated keydown after clearing the controls',t=>{
  const {driver,gamepads,actions}=setup(t)
  window.matches=()=>false
  const w=repeat=>window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW',repeat}))
  w(false)
  assert.ok(driver.accelerating)
  driver.clear()
  w(true)
  assert.equal(driver.read().throttle,0)
  const pad={connected:true,axes:[],buttons:Array.from({length:16},()=>({value:0}))}
  gamepads.push(pad)
  pad.buttons[7].value=pad.buttons[8].value=1
  driver.read()
  assert.equal(actions.at(-1),'Backspace')
  const d=new PlayerDrive(52)
  d.recover(driver.accelerating)
  driver.clear()
  for(let i=0;i<36;i++)d.tick(1/24,driver.read())
  assert.equal(d.state.s,52)
  assert.equal(d.state.speed,0)
  assert.ok(d.state.awaitRelease)
  pad.buttons[7].value=pad.buttons[8].value=0
  d.tick(1/24,driver.read())
  assert.ok(!d.state.awaitRelease)
  pad.buttons[7].value=1
  for(let i=0;i<36;i++)d.tick(1/24,driver.read())
  assert.ok(d.state.speed>1)
})

test('Pedals release on keyup or focus loss and assistive clicks can toggle them',t=>{
  const {driver,pads}=setup(t)
  const key=(type,code)=>pads[2].dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{code}))
  for(const code of ['Space','Enter']){
    assert.equal(key('keydown',code),false)
    assert.equal(driver.read().handbrake,1)
    assert.equal(pads[2]['aria-pressed'],'true')
    key('keyup',code)
    assert.ok(!driver.read().handbrake)
    assert.equal(pads[2]['aria-pressed'],'false')
  }
  key('keydown','Space')
  pads[2].dispatchEvent(new Event('blur'))
  assert.ok(!driver.read().handbrake)
  pads[1].dispatchEvent(new Event('click'))
  assert.ok(driver.read().brake>.5)
  pads[1].dispatchEvent(new Event('click'))
  assert.equal(driver.read().brake,0)
})

test('A release routed to the window after resuming a focused pedal clears only that key',t=>{
  const {driver,pads}=setup(t)
  for(const code of ['Space','Enter','NumpadEnter']){
    pads[0].dispatchEvent(Object.assign(new Event('keydown'),{code}))
    assert.equal(driver.read().throttle,1)
    window.dispatchEvent(Object.assign(new Event('keyup'),{code:'KeyW'}))
    assert.equal(driver.read().throttle,1)
    window.dispatchEvent(Object.assign(new Event('keyup'),{code}))
    assert.equal(driver.read().throttle,0)
  }
})

test('A reset between gamepad polls sees the current trigger without dispatching other pad actions',t=>{
  const {driver,gamepads,actions}=setup(t)
  const pad={connected:true,axes:[],buttons:Array.from({length:16},()=>({value:0}))}
  gamepads.push(pad)
  assert.equal(driver.read().throttle,0)
  // A player picks up the controller and hits Backspace before
  // the next animation frame. The new trigger value must count.
  pad.buttons[7].value=pad.buttons[2].value=1
  const d=new PlayerDrive(40)
  d.recover(driver.accelerating)
  assert.deepEqual(actions,[])
  driver.clear()
  for(let i=0;i<48;i++)d.tick(1/24,driver.read())
  assert.deepEqual(actions,['KeyC'])
  assert.equal(d.state.s,40)
  assert.equal(d.state.speed,0)
  pad.connected=false
  assert.equal(driver.accelerating,false)
  d.tick(1/24,driver.read())
  assert.equal(d.state.awaitRelease,false)
})

test('Clearing the pad at reset consumes a simultaneous downshift until it is pressed anew',t=>{
  const {gamepads,canvas,look}=setup(t)
  const pad={connected:true,axes:[],buttons:Array.from({length:16},()=>({value:0}))}
  gamepads.push(pad)
  const d=new PlayerDrive(40)
  const driver=input(canvas,key=>{
    if(key==='Backspace'){
      d.recover(driver.accelerating)
      driver.clear()
    }else if(key==='KeyQ')d.shift(-1)
  },null,look)
  t.after(()=>driver.dispose())
  pad.buttons[7].value=pad.buttons[8].value=pad.buttons[13].value=1
  for(let i=0;i<40;i++)d.tick(1/24,driver.read())
  assert.equal(d.state.gear,1)
  assert.equal(d.state.s,40)
  pad.buttons[7].value=pad.buttons[8].value=pad.buttons[13].value=0
  d.tick(1/24,driver.read())
  pad.buttons[13].value=1
  for(let i=0;i<40;i++)d.tick(1/24,driver.read())
  assert.equal(d.state.gear,0)
})

test('Continuing here consumes held controller actions until the driver releases each button',t=>{
  const {driver,gamepads,actions}=setup(t)
  const d=new PlayerDrive(40)
  d.parkHere({offset:125,steer:.95})
  const pad={connected:true,axes:[0],buttons:Array.from({length:16},()=>({value:0}))}
  gamepads.push(pad)
  for(const i of [3,7,8,12])pad.buttons[i].value=1
  d.state.awaitRelease=driver.resume()
  assert.equal(d.state.awaitRelease,true)
  for(let i=0;i<48;i++)d.tick(1/24,driver.read())
  assert.deepEqual(actions,[])
  assert.equal(d.state.offset,125)
  assert.equal(d.state.speed,0)
  for(const i of [3,7,8,12])pad.buttons[i].value=0
  d.tick(1/24,driver.read())
  assert.equal(d.state.awaitRelease,false)
  for(const i of [3,7,8,12])pad.buttons[i].value=1
  driver.read()
  assert.deepEqual(actions,['KeyR','Backspace','KeyE'])
  assert.equal(driver.read().throttle,1)
})

test('Startup, focus and tab visibility never promote a held controller input to a fresh command',t=>{
  const {gamepads,canvas,look}=setup(t)
  const pad={connected:true,axes:[.79],buttons:Array.from({length:16},()=>({value:0}))}
  const hold=on=>{
    pad.axes[0]=on?.79:0
    for(const i of [0,1,3,6,7,8,11,12])pad.buttons[i].value=Number(on)
  }
  const idle={steering:0,throttle:0,brake:0,clutch:0}
  gamepads.push(pad)
  hold(true)
  const actions=[]
  const d=new PlayerDrive(40)
  const driver=input(canvas,key=>{
    actions.push(key)
    if(key==='KeyR')d.pilot()
    if(key==='Backspace')d.recover()
  },null,look)
  t.after(()=>driver.dispose())
  for(const cause of ['load','blur','visibility','both']){
    if(cause!=='load'){
      if(cause!=='visibility')window.dispatchEvent(new Event('blur'))
      if(cause!=='blur'){
        document.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
      }
      hold(true)
      assert.deepEqual(driver.read(),idle)
      if(cause!=='blur'){
        document.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
      }
      if(cause!=='visibility')window.dispatchEvent(new Event('focus'))
    }
    for(let i=0;i<48;i++){
      const sample=driver.read()
      assert.deepEqual(sample,idle,cause)
      d.tick(1/24,sample)
    }
    assert.equal(d.state.s,40)
    assert.equal(d.state.recoveries,0)
    assert.equal(d.state.assistance,false)
    assert.deepEqual(actions,[])
    // Releasing just the right trigger allows acceleration even
    // while the other axes are waiting for their own neutral point.
    pad.buttons[7].value=0
    driver.read()
    pad.buttons[7].value=.67
    const sample=driver.read()
    assert.ok(sample.throttle>.6&&sample.throttle<.7)
    assert.equal(sample.steering+sample.brake+sample.clutch,0)
    hold(false)
    driver.read()
  }
  hold(true)
  const sample=driver.read()
  assert.ok(sample.steering>.6&&sample.brake===1&&sample.throttle===1&&sample.clutch===1&&sample.handbrake===1)
  assert.deepEqual(actions,['KeyR','Backspace','KeyB','KeyE'])
  driver.read()
  assert.equal(actions.length,4)
})

test('A camera change during a held look drag keeps the pointer on the new lens',t=>{
  const {canvas,look,driver}=setup(t)
  const move=(type,clientX)=>canvas.dispatchEvent(Object.assign(new Event(type),{
    pointerType:'touch',pointerId:4,button:0,clientX,clientY:118
  }))
  move('pointerdown',150)
  move('pointermove',380)
  assert.ok(look.held&&look.x>1)
  look.reset()
  move('pointermove',501)
  assert.ok(look.held&&look.x>.75&&look.x<.83)
  assert.equal(driver.read().steering,0)
  move('pointerup',501)
  assert.ok(!look.held)
})

test('A second thumb selects a lens once, even without click, but leaves menu scrolling alone',async()=>{
  const {touchButton}=await import('../src/input.js')
  let views=0
  const b={},e={pointerType:'touch',isPrimary:false,pointerId:3,clientX:39,clientY:14,preventDefault(){}}
  touchButton(b,()=>{views++},true)
  b.onpointerdown(e)
  b.onpointermove({...e,clientY:52})
  b.onpointerup(e)
  b.onclick({detail:1})
  assert.equal(views,0)
  b.onpointerdown(e)
  b.onpointercancel(e)
  b.onpointerup(e)
  assert.equal(views,0)
  b.onpointerdown(e)
  b.onpointerup(e)
  assert.equal(views,1)
  b.onclick({detail:1})
  assert.equal(views,1)
  b.onclick({detail:0})
  assert.equal(views,2)
  b.onpointerdown({...e,isPrimary:true})
  b.onpointerup(e)
  assert.equal(views,2)
  b.onclick({detail:1})
  assert.equal(views,3)
})

test('A reconnected or replacement controller cannot launch or enable cruise on an old press',t=>{
  const {driver,gamepads,actions}=setup(t)
  const pad=(index,id)=>({connected:true,index,id,axes:[0],buttons:Array.from({length:16},()=>({value:0}))})
  gamepads[0]=pad(0,'one')
  driver.read()
  for(const change of ['reconnect','sameSlot','otherSlot','event']){
    let next=gamepads.find(p=>p?.connected)
    if(change==='reconnect'){
      next.connected=false
      driver.read()
      next.connected=true
    }
    if(change==='sameSlot')next=gamepads[0]=pad(0,'two')
    if(change==='otherSlot'){
      gamepads[0]=null
      next=gamepads[1]=pad(1,'two')
    }
    if(change==='event')window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'),{gamepad:next}))
    const d=new PlayerDrive(40)
    next.axes[0]=-.8
    for(const i of [3,7,8])next.buttons[i].value=1
    for(let frame=0;frame<48;frame++)d.tick(1/24,driver.read())
    assert.equal(d.state.s,40,change)
    assert.equal(d.state.steering,0,change)
    assert.deepEqual(actions,[],change)
    next.buttons[3].value=0
    driver.read()
    next.buttons[3].value=1
    assert.equal(driver.read().throttle,0)
    assert.deepEqual(actions.splice(0),['KeyR'])
    next.axes[0]=0
    for(const i of [3,7,8])next.buttons[i].value=0
    driver.read()
    next.buttons[7].value=.78
    assert.ok(driver.read().throttle>.7)
  }
})

test('A keyboard reset consumes a pending cruise or shift edge on a held pad but keeps the camera button',t=>{
  const {gamepads,look,canvas}=setup(t)
  const pad={connected:true,axes:[],buttons:Array.from({length:16},()=>({value:0}))}
  gamepads.push(pad)
  const d=new PlayerDrive(40),actions=[]
  const driver=input(canvas,key=>{
    actions.push(key)
    if(key==='KeyR')d.pilot()
    if(key==='KeyQ')d.shift(-1)
  },null,look)
  t.after(()=>driver.dispose())
  driver.read()
  for(const i of [2,3,7,13])pad.buttons[i].value=1
  d.recover(driver.accelerating)
  driver.clear()
  for(let i=0;i<48;i++)d.tick(1/24,driver.read())
  assert.deepEqual(actions,['KeyC'])
  assert.equal(d.state.s,40)
  assert.equal(d.state.gear,1)
  assert.equal(d.state.assistance,false)
  assert.equal(d.state.awaitRelease,true)
  for(const b of pad.buttons)b.value=0
  d.tick(1/24,driver.read())
  assert.equal(d.state.awaitRelease,false)
  pad.buttons[3].value=1
  d.tick(1/24,driver.read())
  assert.equal(d.state.assistance,true)
})

test('After reset the held accelerator cannot engage Cruise or lock out steering and either brake',()=>{
  const d=new PlayerDrive(40),v=d.state
  const held=Object.freeze({throttle:1,steering:1,brake:1,handbrake:1})
  d.recover(true)
  const start=v.s
  assert.equal(d.pilot(true),false)
  for(let i=0;i<72;i++)d.tick(1/24,held)
  assert.equal(v.assistance,false)
  assert.equal(v.awaitRelease,true)
  assert.equal(v.speed,0)
  assert.equal(v.s,start)
  assert.equal(v.throttle,0)
  assert.ok(Math.min(v.steering,v.brake,v.handbrake)>.99)
  d.tick(1/24,{throttle:0})
  assert.ok(!v.awaitRelease)
  assert.equal(d.pilot(true),true)
})

test('A thumb near either screen edge can meter the whole steering range before leaving the glass',t=>{
  const {driver,canvas,look}=setup(t)
  driver.dispose()
  document.getElementById=id=>id==='steer-pad'?{
    getBoundingClientRect:()=>({left:14,right:134,width:120,top:249,bottom:338})
  }:null
  const wheel=input(canvas,()=>{},null,look)
  t.after(()=>wheel.dispose())
  const point=(type,clientX)=>canvas.dispatchEvent(Object.assign(new Event(type),{
    button:0,pointerType:'touch',pointerId:19,clientX,clientY:305
  }))
  for(const width of [320,375,844]){
    window.innerWidth=width
    for(const sign of [-1,1]){
      const start=sign<0?34:width-38
      point('pointerdown',start)
      assert.equal(wheel.read().steering,0)
      point('pointermove',start+sign*14)
      const half=sign*wheel.read().steering
      assert.ok(half>.2&&half<.75)
      point('pointermove',sign<0?4:width-4)
      const sample=wheel.read()
      assert.equal(sample.steering,sign)
      assert.equal(sample.throttle+sample.brake,0)
      point('pointerup',start)
      assert.equal(wheel.read().steering,0)
    }
  }
})

test('Rotating the glass releases old camera, wheel and pedal coordinates while preserving keys',t=>{
  const {driver,canvas,pads,look}=setup(t)
  const rotate=(innerWidth,innerHeight)=>{
    Object.assign(window,{innerWidth,innerHeight})
    window.dispatchEvent(new Event('resize'))
  }
  const touch=(el,type,pointerId,clientX,clientY)=>el.dispatchEvent(Object.assign(new Event(type),{
    button:0,pointerType:'touch',pointerId,clientX,clientY
  }))
  rotate(390,844)
  touch(canvas,'pointerdown',12,160,600)
  touch(canvas,'pointermove',12,180,572)
  touch(canvas,'pointerdown',13,172,260)
  touch(canvas,'pointermove',13,208,249)
  assert.ok(look.held&&driver.read().steering>.2&&driver.read().throttle>0)
  rotate(390,820) // The address bar moving must not steal the drag.
  assert.ok(look.held&&driver.read().steering>.2)
  rotate(844,390)
  touch(canvas,'pointermove',12,572,210)
  touch(canvas,'pointermove',13,249,182)
  assert.ok(!look.held)
  assert.equal(driver.read().steering,0)
  assert.equal(driver.read().throttle,0)

  touch(pads[0],'pointerdown',14,785,352)
  touch(pads[2],'pointerdown',15,569,354)
  assert.ok(driver.read().throttle>0&&driver.read().handbrake)
  window.matches=()=>false
  window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyD'}))
  rotate(390,844)
  touch(pads[0],'pointermove',14,38,785)
  assert.equal(driver.read().steering,1)
  assert.equal(driver.read().throttle,0)
  assert.ok(!driver.read().handbrake)
  touch(pads[1],'pointerdown',16,245,751)
  assert.ok(driver.read().brake>.6)
})
