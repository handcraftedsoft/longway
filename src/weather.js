import {band,clamp,smooth} from './math.js'

// Only on the exposed crest, above the snowy cut and clear of the
// tunnel and cascades. The higher road climbs into the same flurry.
export function flurry(r){
  if(r.branch==='pass')return smooth(185,224,r.h)
  return r.branch?0:band(13420,13950,14540,15190,r.d)
}
export function mist(r){
  return r.cataract&&!r.branch?band(-35,1,13,48,r.d-r.cataract.s):0
}

// Half a turn of the motor per stroke. Keep elapsed time in integral
// half-strokes so the rubber, shader and audio agree even at 24 fps.
export const stroke=.609
export const sweep=1.512
export function deflection(age){
  return age>=2?0:.5-.5*Math.cos(Math.PI*age)
}
export class Screen {
  constructor(){
    this.snow=this.mist=this.wet=this.deposit=this.tug=this.angle=0
    this.age=this.previous=32
    this.count=0
  }
  wipe(manual=true){
    if(this.age<2)return false
    this.previous=this.age
    this.age=0
    this.count++
    this.deposit=0
    if(manual)this.tug=1
    return true
  }
  step(r,dt){
    this.snow=flurry(r)
    this.mist=mist(r)
    if(!this.snow&&!this.mist&&!this.wet&&this.age>=32)return
    this.age=Math.min(32,this.age+dt/stroke)
    this.previous=Math.min(32,this.previous+dt/stroke)
    this.tug=Math.max(0,this.tug-3.34*dt)
    const feed=1.64*this.mist+.119*this.snow
    // Water still clings outside the two fans after the last wipe.
    this.wet=clamp(this.wet+((1-this.wet)*feed-this.wet*.26-.012)*dt)
    if(this.age>=2){
      this.deposit=this.wet?this.deposit+feed*dt:0
      if(this.deposit>.565)this.wipe(false)
    }
    this.angle=deflection(this.age)*sweep
  }
}
