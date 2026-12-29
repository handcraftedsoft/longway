import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive,STEP} from '../src/drive.js'
import {cataracts,frame,LENGTH} from '../src/route.js'
import {path} from '../src/turnoffs.js'
import {flurry,mist,Screen,sweep,stroke,deflection} from '../src/weather.js'
import {contact,coupe,roadster} from '../src/windscreen.js'
import {rate,strokeSound,wiperSound} from '../src/blade-sound.js'

test('The three cascades and the two summit roads have distinct, repeating weather',()=>{
  for(const {s} of cataracts)for(const lap of [0,1,28]){
    const r=frame(lap*LENGTH+s+9)
    assert.equal(mist(r),1)
    assert.equal(flurry(r),0)
    assert.equal(mist(frame(lap*LENGTH+s+66)),0)
  }
  assert.equal(flurry(frame(12105)),0)
  assert.equal(flurry(frame(14200)),1)
  const pass=path('pass',13500)
  assert.equal(flurry(pass.at(10)),0)
  assert.equal(flurry(pass.at(1350)),1)
  assert.equal(flurry(path('harbour',5560).at(100)),0)
})

test('Spray collects, triggers two intermittent sweeps and evaporates on driving time',()=>{
  const profiles=[24,30,60,120].map(fps=>{
    const d=new Drive(6880),pane=d.state.screen
    let water=0,reverse=0
    for(let i=0;i<20*fps;i++){
      d.tick(1/fps)
      water=Math.max(water,pane.wet)
      reverse=Math.max(reverse,pane.angle)
    }
    assert.equal(pane.count,2)
    assert.ok(water>.8&&reverse>sweep*.99)
    assert.equal(pane.angle,0)
    assert.equal(pane.wet,0)
    d.seek(14120)
    assert.notEqual(pane,d.state.screen)
    assert.equal(d.state.screen.count,0)
    for(let i=0;i<6*fps;i++)d.tick(1/fps)
    assert.equal(d.state.screen.count,1)
    return [pane,d.state.screen]
  })
  for(const p of profiles)assert.deepEqual(p,profiles[0])
})

test('A single press cannot restart a stroke, skip the return or leave a blade up',()=>{
  const pane=new Screen(),r=frame(30)
  assert.equal(pane.wipe(),true)
  for(let i=0;i<2*stroke/STEP;i++){
    assert.equal(pane.wipe(),false)
    pane.step(r,STEP)
    assert.equal(pane.angle,sweep*deflection(pane.age))
  }
  assert.equal(pane.angle,0)
  assert.equal(pane.tug,0)
  assert.equal(pane.count,1)
  assert.equal(pane.wipe(),true)
  assert.ok(pane.previous>=2)
  assert.equal(pane.count,2)
})

test('Both bows stay inside the curved seals at every angle on both cars',()=>{
  for(const d of [coupe,roadster])for(let i=0;i<=96;i++){
    const angle=deflection(i/96)*sweep
    let left=-1,right=1
    for(let j=0;j<=28;j++)for(const side of [0,1]){
      const {x,v}=contact(d,side,j/28,angle)
      const u=x/(1-v*d.narrow/d.half)
      assert.ok(Math.abs(u)<.91&&v>=.051&&v<=.85)
      if(side)right=Math.min(right,x)
      else left=Math.max(left,x)
    }
    assert.ok(right-left>.08,'tips may not cross')
  }
})

test('The wiper sounds once on each reversal and respects mute, stop and replay',()=>{
  for(const back of [0,1]){
    const x=strokeSound(back)
    assert.equal(x.length,Math.round(rate*stroke))
    const peak=Math.max(...x.map(Math.abs))
    assert.ok(peak>.1&&peak<1)
    assert.ok(Math.abs(x.at(-1))<.001)
  }
  const starts=[],sources=new Map()
  const sound={enabled:true,nature:1,ctx:{
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)}),
    createBufferSource:()=>({connect(){},start:(...a)=>starts.push(a)})
  }}
  const wipe=wiperSound(sound,sources),v={cockpit:true,screen:new Screen()}
  const run=()=>{
    assert.ok(v.screen.wipe())
    for(let i=0;i<32;i++){
      wipe(v,i/24)
      wipe(v,i/24)
      v.screen.step({d:2},1/24)
    }
  }
  for(const option of [{enabled:false},{enabled:true,stopped:true},{stopped:false,screening:true}]){
    Object.assign(sound,option)
    run()
    assert.equal(starts.length,0)
  }
  sound.screening=false
  run()
  assert.equal(starts.length,2)
  assert.ok(Math.abs(starts[1][0]-stroke)<.04)
  for(const [s] of sources)s.onended()
  assert.equal(sources.size,0)
})
