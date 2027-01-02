import cuts from './engine-cuts.json' with {type:'json'}
import {gate,rail,idle,inputTeeth,shaftRPM,warm} from './gearbox.js'
import {clamp,mix,smooth,hash} from './math.js'
import {media} from './media.js'
import {band,envelope,fader,loop} from './mixer.js'
import {createRealismAudio} from './engine-synth.js'

// Each cut has its own wrap guards in the FLAC. Slice AFTER device-rate
// conversion, so e.g. the last sample of idle never reads into first gear.
export async function readEngine(c,car){
  const open=car==='spyder'
  const index=open?(await import('./eight-cuts.json')).default:cuts
  return media(open?'sound/otto.flac':'sound/flat-four.flac',async blob=>{
    const bank=await c.decodeAudioData(await blob.arrayBuffer())
    const rate=bank.sampleRate,data=bank.getChannelData(0)
    const parts={}
    for(const [name,[offset,seconds]] of Object.entries(index)){
      const start=Math.round(offset*rate),length=Math.round(seconds*rate)
      if(start+length>data.length)throw Error('Incomplete engine recording')
      const b=parts[name]=c.createBuffer(1,length,rate)
      b.copyToChannel(data.subarray(start,start+length),0)
    }
    Object.defineProperty(parts,'cuts',{value:index})
    return parts
  })
}

function pan(c,out,value){
  const node=c.createStereoPanner()
  node.pan.value=value
  node.connect(out)
  return node
}

// Distinct impulses in the actual travel order. Catch crossings even if a
// presentation is dropped. Only schedule in audio time (also used by film).
function mechanisms(c,samples,linkage,exhaust,useRealism=()=>false){
  let serial=-1,phase=1,pressed=false,armed=false,pops=0,starter,last,lastAge=warm
  function hit(dest,name,t,gain,rate=1,skip=0){
    const source=c.createBufferSource()
    const channel=fader(c,dest,0)
    source.buffer=samples[name]
    source.playbackRate.value=rate
    source.connect(channel)
    channel.gain.setValueAtTime(0,t)
    channel.gain.linearRampToValueAtTime(gain,t+.005)
    source.start(t,skip)
    return {start:t-skip,fade(at){
      envelope(channel.gain,0,at,.009)
      source.stop(at+.08)
    }}
  }
  return (v,t,rejoin)=>{
    const age=v.ignition??warm
    const continuous=!rejoin&&last!==undefined&&Math.abs(v.time-last)<.24
    last=v.time
    // A slow draw can leave the car clock behind the sound card. Let
    // the recording finish and bring in idle on its own clock. Only seek
    // forward when unmuting, or start over for a new turn of the key.
    if(starter&&(age>=warm||age<lastAge||rejoin&&age>t-starter.start+.15)){
      starter.fade(t)
      starter=null
    }
    if(age<warm&&!starter)starter=hit(exhaust,'starter',t,.54,1,age)
    lastAge=age
    const p=v.shift??1,travel=v.throwout
    // Listen to the *actual* pedal. Holding the clutch through a shift
    // must not make it bite or play a second pair of pedal sounds.
    if(!continuous){
      pressed=travel>.5
      armed=false
    }else if(!pressed&&travel>.46){
      pressed=true
      hit(linkage,'pedal',t,.145,.88)
    }else if(pressed&&travel<.35){
      pressed=false
      hit(linkage,'release',t,.165,.89)
    }
    if(p<1){
      const {shiftId:id,shiftTo:to,shiftFrom:from}=v
      if(serial!==id){phase=0;serial=id}
      const rate=(v.chassis?1.105:.94)+.09*hash(59*id+to)
      const until=p+.035/v.shiftDuration
      const event=(at,name,level,pitch=1)=>{
        if(phase>=at||at>until)return
        // Look ahead one exposure. After a stall, join the transient
        // in progress or leave it behind instead of stacking old hits.
        const delay=(at-p)*v.shiftDuration
        if(delay<-.09)return
        hit(linkage,name,t+Math.max(0,delay),level,pitch*rate,Math.max(0,-delay)*pitch*rate)
      }
      if(from)event(gate.grip,'slide',.139,.94)
      const rails=v.chassis?.rail??rail
      const row=n=>n===-1?(v.chassis?1:-1):rails[n]
      if(row(from)!==row(to))event(gate.out,'click',.113,.91)
      if(to)event(gate.in-.115/(rate*v.shiftDuration),'gear'+Math.abs(to),.256,to<0?.82:1)
      phase=until
    }
    // A few uneven, muted exhaust puffs on a loaded lift, never a
    // clocked series of backfires or a pedal hit every frame.
    // When realism engine synth is enabled, its heat-driven overrun
    // crackle scheduler handles lift-off pops instead to avoid doubling.
    if(useRealism()){armed=false}
    else if(p<1||v.rpm<1450||pressed)armed=false
    else if(v.load>.28)armed=true
    if(!useRealism()&&armed&&v.overrun>.55&&v.rpm>1760){
      armed=false
      const u=hash(++pops*41)
      hit(exhaust,u<.47?'puff':'pop',t,.10+.12*u,.81+.3*hash(pops))
      if(u>.62)hit(exhaust,'puff',t+.105+.11*u,.11,.78+.23*u)
    }
    return starter?Math.max(age,t-starter.start):warm
  }
}

export function engine(c,samples,env,noise,options={}){
  const useRealism=typeof options.realism==='function'?options.realism:()=>!!options.realism
  const isSpyder=options.car==='spyder'||!!samples.cuts?.idle&&samples.cuts.idle[2]<850
  // The rear flat-four reaches the driver through the firewall and the
  // Targa opening. The rod linkage and pedal are on this side of the glass.
  const dry=fader(c,env,0)
  const top=band(c,dry,'lowpass',8400,-3)
  const wall=band(c,top,'highshelf',530)
  const exhaust=band(c,wall,'highpass',31,-3)
  const echo=fader(c,env,0)
  const tunnel=c.createDelay(.2)
  tunnel.delayTime.value=.108
  dry.connect(tunnel)
  tunnel.connect(band(c,echo,'lowpass',1730,-3))
  const linkage=fader(c,pan(c,env,.18),0)
  const act=mechanisms(c,samples,linkage,exhaust,useRealism)
  const realismSynth=createRealismAudio(c,samples,exhaust,dry,env,noise,isSpyder)

  // The takes run continuously in crank angle, with different
  // numbers of complete four-stroke cycles. No restarts on gear changes.
  const layers={}
  const start=c.currentTime+.012
  const index=samples.cuts??cuts
  for(const [name,[,,rpm]] of Object.entries(index)){
    if(!rpm)continue
    const level=fader(c,exhaust,0)
    const source=loop(c,samples[name],level,0,(index.idle?.[2]??idle)/rpm,start)
    layers[name]={rate:source.playbackRate,gain:level.gain,rpm}
  }
  // The loaded tooth contact frequency follows the gearbox input shaft,
  // independent of flywheel speed during a blip. Excite a narrow band
  // with the noise floor rather than a pure, unmodulated whistle.
  const whine=fader(c,env,0)
  const mesh=band(c,whine,'bandpass',850,32)
  loop(c,noise,mesh,2.62)
  const rubber=fader(c,env,0)
  const asphalt=band(c,rubber,'lowpass',4400,-3)
  const left=loop(c,samples.road,pan(c,asphalt,-.71))
  const right=loop(c,samples.road,pan(c,asphalt,.71),4.297)

  return (v,r,t,rejoin)=>{
    const speed=v.speed/18,load=v.load??v.throttle,coast=v.overrun||0
    const out=v.cockpit?(v.open?.56:0):1
    const set=(p,n,tau=.075)=>envelope(p,n,t,tau)
    const rpm=Math.max(750,v.rpm)
    const running=smooth(3.22,4.48,act(v,t,rejoin))
    const gt=!!v.chassis
    const low=gt?smooth(813,1370,rpm):smooth(970,1680,rpm)
    const mid=gt?smooth(1260,2120,rpm):smooth(1420,2570,rpm)
    const high=gt?smooth(2970,4900,rpm):smooth(2750,4410,rpm)
    const base=(.57+.27*load+.10*high)*(1-.29*coast)*running
    const rate=rpm*(1+.0014*Math.sin(7*t)+.0009*Math.sin(12.4*t))
    function voice(name,volume){
      const layer=layers[name]
      set(layer.rate,rate/layer.rpm,.029)
      set(layer.gain,volume*base,.044)
    }
    voice('idle',Math.sqrt(1-low))
    voice('valves',(.151-.084*low)*(1-.72*mid))
    voice('low',Math.sqrt(low*(1-mid))*.92)
    voice('cruise',Math.sqrt(mid)*(.71-.29*load-.34*high)*(1-.56*coast))
    voice('pulling',Math.sqrt(mid*(1-high))*(.55+.22*load))
    voice('high',Math.sqrt(high)*.96)
    voice('inlet',(.10*mid+(gt?.79:.62)*load)*smooth(875,2150,rpm))
    voice('coast',coast*.85)

    set(dry.gain,mix(.86,1.18,out))
    set(wall.gain,(gt?-3.4:-8.5)*(1-out))
    set(top.frequency,2150+6050*out+1570*load)
    const enhanced=useRealism()
    set(echo.gain,r.tunnel*(enhanced?.12:.42))
    set(linkage.gain,v.cockpit?1:.32)
    const teeth=(v.chassis?.inputTeeth??inputTeeth)[Math.abs(v.gear)]
    const axle=v.player&&!v.assistance?Math.abs(v.rearSpeed):v.speed
    if(teeth)set(mesh.frequency,Math.max(90,shaftRPM(v.gear,axle,v.chassis)*teeth/60),.033)
    const gearBoost=enhanced?(Math.abs(v.gear)<=2?1.25:1):1
    set(whine.gain,(.025+.11*load+.04*coast)*v.clutch*clamp(axle/9)*(1-.52*out)*gearBoost,.032)
    set(asphalt.frequency,1380+2100*out+710*speed+1240*smooth(1,6,v.wheelspin||0))
    const spin=smooth(.42,6.6,v.wheelspin||0)
    set(rubber.gain,(.18+.11*out+.17*v.brake+.19*r.falls)*speed**.92+spin*(.29-.14*(v.loose||0)))
    set(left.playbackRate,.37+.63*speed)
    set(right.playbackRate,.39+.615*speed)
    realismSynth.update(v,r,t,rejoin,enhanced,running)
  }
}
export {acousticEnvironment,buildImpulseResponse,summarizeSurfaceAudio} from './engine-synth.js'
