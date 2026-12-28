// All animation in the game is stepped by the Drive simulation. Lens travel for
// inserts is in the same car-relative coordinate system as tools/angles.mjs.
import {Drive} from '../../src/drive.js'
import {Director} from '../../src/director.js'
import {knobPosition} from '../../src/selector.js'
import {Vector3} from 'three/webgpu'
import {shaftRPM} from '../../src/gearbox.js'

export const fps=30, rate=48000
export const root='.cache/edu'
export const base='http://127.0.0.1:'+(process.env.PORT||4296)+'/'
export const out='recordings/edu_realism'
const mix=(a,b,t)=>a+(b-a)*t
const ease=t=>t*t*(3-2*t)
function move(a,b,t){
  const lens={...a}
  for(const k in b)lens[k]=mix(a[k],b[k],t)
  return lens
}
export const shots={
  hero:{s:71,sec:13,sound:true,lens:t=>move(
    {back:14.1,height:3.55,side:-2.56,aim:-.65,tilt:.091,fov:39},
    {back:9.45,height:1.8,side:1.88,aim:.63,tilt:-.012,fov:36},t)},
  ice:{s:1920,sec:10,lens:t=>move(
    {forward:true,back:-.674,side:-.22,height:1.153,tilt:.243,turn:.464,fov:26},
    {tilt:.294,turn:.582,fov:18},t)},
  survey:{s:9540,sec:11,mode:6,sound:true},
  road:{s:298,sec:11,lens:t=>move(
    {forward:true,side:-.65,back:-2.61,height:1.44,turn:.08,tilt:-.035,fov:54},
    {side:-1.19,height:.29,turn:-.07,tilt:-.38,fov:46},t),crawl:1.4},
  sun:{s:29670,sec:12,mode:3,solar:true,sound:true},
  front:{s:1032,sec:10,sound:true,lens:t=>move(
    {back:-4.48,height:1.24,side:4.29,aim:-.31,tilt:-.08,fov:26.2,tracking:true},
    {back:-6.46,height:1.31,side:1.91,aim:-.12,tilt:-.085},t)},
  glint:{s:1060,sec:10,lens:t=>move(
    {back:-3.56,side:-1.32,aim:.24,height:.91,tilt:-.161,fov:19},
    {back:-3.31,side:-1.76,aim:.835,height:.868,tilt:-.12,fov:19.7},t)},
  cabin:{s:6220,sec:11,mode:2,sound:true,mirrors:true},
  pines:{s:17177,sec:11,mode:1,sound:true},
  side:{s:1010,sec:11,sound:true,lens:t=>move(
    {side:-8.88,back:-1.46,height:.84,aim:0,tilt:0,fov:17.4,aperture:0},
    {side:-8.93,back:1.84,tilt:.018},t)},
  hand:{s:305,sec:11,mode:2,sound:true,manual:true,lens:t=>(
    {cockpit:true,side:-.216,back:.165,height:1.042,turn:-.389,tilt:-.55,fov:48})},
  tach:{s:305,sec:11,mode:2,manual:true,lens:()=>(
    {cockpit:true,side:-.242,back:-.113,height:.937,tilt:-.612,fov:39})},
  drive:{s:305,sec:11,mode:2,manual:true,sound:true},
  mist:{s:6870,sec:10,mode:1,sound:true},
  lake:{s:6160,sec:12,mode:6,sound:true},
  valley:{s:1470,sec:10,mode:2,sound:true},
  coast:{s:26744,sec:11,mode:0,sound:true}
}
export function take(name){
  const {s,sec,mode=1,lens,crawl,manual}=shots[name]
  const drive=new Drive(s),director=new Director(mode)
  const total=sec*fps,frames=[],knob=new Vector3()
  for(let i=0;i<total;i++){
    if(manual&&(i===90||i===210)&&!drive.shift(i===90?-1:1))throw Error('Refused shift')
    const u=i/(total-1),t=.15*u+.85*ease(u)
    const v={...drive.state}
    if(crawl)Object.assign(v,{s:s+i*crawl/fps,travel:s+i*crawl/fps,speed:crawl})
    const shot=lens?lens(t):director.frame(v,1/fps,16/9).shot
    v.cockpit=!!shot.cockpit
    frames.push({v,shot,knob:knobPosition(v,knob).toArray(),target:shaftRPM(3,v.speed)})
    drive.tick(1/fps,manual?{throttle:+(i>=123&&i<210)}:undefined)
  }
  return frames
}
