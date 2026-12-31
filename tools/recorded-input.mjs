// Browser test fixture. A take is a sequence of sampled analogue inputs
// at a fixed rate, in [steer, gas, brake, handbrake] order. Play it
// through the standard Gamepad API. No feedback from the car or route.
export function playInputs({hz,frames}){
  if(!Array.isArray(frames)||!frames.length||!Number.isFinite(hz)||hz<=0)throw Error('Invalid driving take')
  const buttons=Array.from({length:16},()=>({value:0}))
  const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons}
  const start=performance.now()
  const axis=(x,d)=>Math.sign(x)*(d+Math.abs(x)*(1-d))
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value(){
    const t=(performance.now()-start)*.001*hz
    const i=Math.min(frames.length-1,Math.floor(t)),f=t-i
    const a=frames[i],b=frames[i+1]??a
    const v=k=>(a[k]||0)+f*((b[k]||0)-(a[k]||0))
    pad.axes[0]=axis(v(0),.109)
    buttons[7].value=axis(v(1),.035)
    buttons[6].value=axis(v(2),.035)
    buttons[0].value=v(3)
    return [pad]
  }})
}
