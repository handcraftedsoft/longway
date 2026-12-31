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
