import {smooth,band,relax} from './math.js'

// Fixed-clock cues. The hands, switches, indicators and radio all run on
// driving time. A pause holds the arm where it was, including a pending
// station change. A cut or a replay releases the waiting audio request.
const durations={wave:1.57,point:1.86,tune:1.04,stalk:.72}
export const tunerContact=.484
export const halfFlash=.346
export function reachTime(kind,t){
  switch(kind){
    case 'stalk':return band(0,.30,.4,.72,t)
    case 'wave':return band(0,.476,1.014,1.57,t)
    case 'point':return band(0,.557,1.27,1.86,t)
    case 'tune':return band(0,.465,.594,1.04,t)
    default:return 0
  }
}

export class Gestures {
  constructor(){
    this.indicator=this.want=this.lever=this.lamp=this.age=this.center=0
    this.stalk=this.wave=this.point=this.tune=null
    this.reply=null
    this.waiting=null
    this.atView=null
    this.join=this.split=false
  }
  // Each track must decode successfully before the hand leaves the
  // wheel. Repeated presses replace the request, even during the reach.
  radio(direction){
    this.release()
    if(!this.tune||this.tune.t>=tunerContact)this.pending=direction
    else this.tune.direction=direction
    this.wait=0
    return new Promise(resolve=>{this.waiting=resolve})
  }
  release(){
    this.waiting?.()
    this.waiting=null
    this.pending=undefined
  }
  indicate(side,auto=false){
    if(this.want===side)return
    const from=this.indicator
    this.want=side
    if(auto){
      this.engage(side)
      this.stalk=null
    }else this.stalk={t:0,from,side,press:Math.sign(side-from)||1}
  }
  engage(side){
    this.indicator=side
    this.age=this.center=0
    this.lamp=side
    this.turned=false
  }
  greet(){
    if(!this.wave&&!this.stalk&&!this.tune)this.wave={t:0}
  }
  show(side=1){
    if(!this.tune&&!this.waiting&&!this.point&&!this.wave&&!this.stalk)this.point={t:0,side}
  }
  step(v,dt,remaining){
    const other=v.visits?.other
    if(other?.reply!=null&&other.gap<54&&other.gap>0&&this.reply!==other){
      this.greet()
      this.reply=other
    }
    if(!other)this.reply=null
    const steady=Math.abs(v.wheel)<.35&&v.shift===1&&v.brake<.32
    // Draw the passenger's attention to the harbour, then the high
    // towers. No repeated pointing when stopped in a pull-out.
    const view=v.wishes&&v.cruise&&(v.branch==='pass'&&v.u>1160&&v.u<1210?'pass':
      v.branch==='harbour'&&v.u>405&&v.u<458?'harbour':null)
    if(!view)this.atView=null
    else if(this.atView!==view&&steady){
      this.atView=view
      this.show(view==='pass'?-1:1)
    }
    if(this.waiting&&this.tune&&(v.shift<1||this.stalk)&&this.pending===undefined){
      this.pending=this.tune.direction
    }
    // Let the shift blend draw the right hand out of the radio pose
    // before removing that pose. Cutting it here teleports the wrist.
    if(this.pending!==undefined&&this.tune&&v.shift>=.118&&v.shift<.89)this.tune=null
    if(this.waiting){
      this.wait+=dt
      if(this.pending!==undefined&&!this.tune&&!this.stalk&&!this.wave&&v.shift===1&&!this.point&&
          (Math.abs(v.wheel)<.51||this.wait>1)){
        this.tune={t:0,direction:this.pending}
        this.pending=undefined
      }
      // A long sequence of manual shifts may keep both hands busy.
      // Let the queued station follow the first available free hand.
      if(this.wait>6&&!this.tune)this.release()
    }
    const stalk=this.stalk
    if(stalk){
      if(stalk.t<.335&&stalk.t+dt>=.335)this.engage(stalk.side)
      this.lever=stalk.from+(stalk.side-stalk.from)*smooth(.298,.377,stalk.t)
    }else this.lever=relax(this.lever,this.indicator,32,dt)
    if(this.tune&&this.pending===undefined&&this.tune.t+dt>=tunerContact)this.release()
    if(this.point&&(this.waiting||this.stalk||v.shift<1||v.brake>.5))this.point.t+=dt*2.8
    if(this.wave&&(v.shift<1||this.stalk))this.wave.t+=dt*2.8
    for(const key of animations){
      const action=this[key]
      if(action&&(action.t+=dt)>=durations[key])this[key]=null
    }
    // Signal the left merge once on a cruise. Steering a bend by hand
    // cancels on return to centre. The split has its own longer timer.
    if(!v.branch&&this.join){
      this.join=false
      if(this.want===-1)this.indicate(0,true)
    }
    if(this.split&&!v.choice&&(!v.branch||v.u>32)){
      this.split=false
      if(this.want===1)this.indicate(0,true)
    }
    if(!this.join&&v.branch&&v.cruise&&remaining<58){
      this.join=true
      if(!this.want)this.indicate(-1)
    }
    const dir=this.indicator
    if(!dir)return
    this.age+=dt
    this.lamp=Math.floor(this.age/halfFlash)%2?0:dir
    if(-v.wheel*dir>.32)this.turned=true
    this.center=this.turned&&Math.abs(v.wheel)<.105?this.center+dt:0
    if(this.want===dir&&!this.split&&!this.join&&(this.age>9||this.center>.32)){
      this.indicate(0,true)
    }
  }
}
const animations=Object.keys(durations)
