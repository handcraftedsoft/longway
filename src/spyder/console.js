// Raked centre stack below the auxiliary gauges. The radio's controls
// stay in the same frame as the driver's fingertip throughout a reach.
import * as T from 'three/webgpu'
import {block,piece,sweep} from '../automobile.js'
import {turned,artwork} from '../trim.js'
import {radio} from '../fascia.js'

const angle=-.286
const seat=new T.Vector3(0,.613,-.266)
const axis=new T.Vector3(1,0,0)
export const tunerKnob=new T.Vector3(-.028,.001,.0235).applyAxisAngle(axis,angle).add(seat)
const centre=.039

function fan(parent,x,trim){
  const {bakelite,metal,pad,black}=trim
  const y=.074,z=.0013
  turned(parent,black,x,y,z,[[0,-15],[46,-13],[48,-3],[47,-1],[46,1],[0,1]])
  turned(parent,bakelite,x,y,z,[[35,1],[44,1],[46,3],[46,7],[44.2,9],[40.2,9],
    [39.1,8.4],[38.6,7],[37.4,7],[36.3,5],[36.3,-1]],64)
  turned(parent,pad,x,y,z,[[43.6,8.7],[42.7,9.3],[42.2,9.3],[41,8.7]],64)
  const register=new T.Group()
  register.position.set(x,y,z)
  register.rotation.z=x>0?-.037:.019
  parent.add(register)
  for(let i=-5;i<=5;i++){
    const w=Math.sqrt(.0369**2-(i*.0064)**2)
    block(register,bakelite,0,i*.0064,.0042,2*w,.00234,.0076,.00082).rotation.x=.32
  }
  for(const side of [-1,1])block(register,black,side*.022,0,.0025,.0021,.057,.003,.00063)
  turned(parent,bakelite,x,y,z,[[0,4.7],[9.9,5],[9.7,10.4],[8.8,11.5],[0,11]],32)
  turned(parent,metal,x,y,z,[[0,9.5],[6.1,10],[6.3,11.8],[5,12.6],[0,12.7]],32)
}

function rockers(dash,trim){
  // Chrome switch surrounds, recessed black paddles and fine inlaid
  // white window symbols on the two halves of each rocker.
  const {metal,bakelite,black,thread}=trim
  const white=new T.MeshBasicMaterial({color:0x999380})
  for(const side of [-1,1]){
    const x=centre+.031*side,y=.76,z=-.307
    block(dash,black,x,y,z-.005,.0256,.043,.011,.0034)
    block(dash,metal,x,y,z,.024,.041,.004,.0017)
    block(dash,black,x,y,z+.0019,.0198,.036,.0023,.0013)
    for(const s of [-1,1]){
      const button=new T.Group()
      button.position.set(x,y+s*.0085,z+.0042)
      button.rotation.x=.196*s
      dash.add(button)
      block(button,bakelite,0,0,0,.018,.0167,.005,.00125)
      block(button,white,0,0,.00256,.001,.008,.00027,0)
      for(const k of [-1,1])block(button,white,.0015*k,.0027*s,.00256,.0049,.001,.0003,0).rotation.z=-k*s*.757
    }
    const a=centre+.097*side
    turned(dash,black,a,y,z-.006,[[0,-8],[17,-6],[17,2],[0,2]],32)
    turned(dash,metal,a,y,z,[[0,-6],[16,-6],[15.6,0],[14.8,3],[9.6,6],[8,7],[8,11],[0,11]])
    turned(dash,bakelite,a,y,z,[[0,8],[11,10],[12,11],[12,22],[11,23],[0,23]],32)
    turned(dash,metal,a,y,z,[[10,21],[10.8,22],[10.6,22.8],[10,23],[9.6,22.6]],32)
    if(side<0)turned(dash,thread,a,y,z,[[2,23],[2.9,23.2],[0,23.3]],24)
  }
}

function speaker(stack,side,trim,cloth){
  const {bakelite,black,metal}=trim
  const grille=new T.Group()
  grille.position.set(centre+side*.151,.017,-.067)
  grille.rotation.y=side*Math.PI*.5
  stack.add(grille)
  turned(grille,black,0,0,0,[[0,-17],[52,-13],[55,-2],[54,1],[49,2],[0,2]])
  turned(grille,bakelite,0,0,0,[[46,1],[53,.3],[54,2],[54,6],[52,7],[49,7],[47,5],[46,1]])
  // One plane of perforations in each loudspeaker.
  piece(grille,new T.CircleGeometry(.047,42),cloth,0,0,.0041)
  for(let i=0;i<4;i++){
    const a=(i+.5)*Math.PI/2
    turned(grille,metal,.051*Math.cos(a),.051*Math.sin(a),.007,[[0,0],[1.7,0],[1.48,.81],[0,1]],10)
  }
}

export function consoleStack(dash,trim,light){
  const {saddle,cord,metal,black,bakelite}=trim
  const mesh=artwork(192,192,c=>{
    c.fillStyle='#101011';c.fillRect(0,0,192,192)
    for(let j=0;j<32;j++)for(let k=0;k<32;k++){
      const x=j*6+3*(k%2),y=k*6
      c.fillStyle='#383636';c.fillRect(x,y,4,4)
      c.fillStyle='#090808';c.fillRect(x,y,4,3)
    }
  })
  const cloth=new T.MeshStandardMaterial({map:mesh,roughness:.97})
  const stack=new T.Group()
  stack.position.copy(seat)
  stack.rotation.x=angle
  dash.add(stack)
  block(stack,saddle,centre,.066,-.070,.278,.233,.14,.017)
  block(stack,black,centre,.127,.00023,.251,.0016,.00096,.00036)
  for(const side of [-1,1]){
    const x=centre+.13*side
    // Thin strips of bright metal along the folded edge of the leather.
    block(stack,saddle,x,.049,-.051,.029,.239,.126,.014)
    sweep(stack,metal,[[x,.122,.012],[x,.11,.012],[x,-.012,.012],[x,-.031,.005],[x,-.048,-.013]],.00247,18)
    sweep(stack,cord,[[x+.0062*side,.131,.01],[x+.0062*side,.112,.01],[x+.0062*side,-.046,.009]],.00097,10)
    speaker(stack,side,trim,cloth)
    fan(stack,centre+side*.064,trim)
  }
  block(stack,cord,.045,.002,-.002,.204,.063,.008,.0041)
  block(stack,metal,.045,.002,.0018,.195,.058,.006,.0024)
  block(stack,bakelite,.045,.002,.005,.189,.053,.003,.002)
  const receiver=new T.Group()
  receiver.position.set(0,-.655,.294)
  stack.add(receiver)
  const needle=radio(receiver,trim,light,false)
  // The tuning pointer is animated in the cabin's own frame, while
  // the radio and switches are consolidated with the fixed panel.
  dash.attach(needle)
  needle.removeFromParent()
  rockers(dash,trim)
  return needle
}
