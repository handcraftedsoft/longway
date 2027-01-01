import * as Astronomy from 'astronomy-engine'
import {destinationById} from './destinations.js'

const DEG=Math.PI/180

export function horizonVector(azimuthDeg,altitudeDeg){
  const az=azimuthDeg*DEG,alt=altitudeDeg*DEG
  const c=Math.cos(alt)
  return [Math.sin(az)*c,Math.sin(alt),Math.cos(az)*c]
}

export function sunMoonAt(date,destinationId,height=0){
  const dest=destinationById(destinationId)||{lat:0,lon:0}
  const observer=new Astronomy.Observer(dest.lat,dest.lon,height)
  const time=Astronomy.MakeTime(date)
  const sunEq=Astronomy.Equator(Astronomy.Body.Sun,time,observer,true,true)
  const moonEq=Astronomy.Equator(Astronomy.Body.Moon,time,observer,true,true)
  const sun=Astronomy.Horizon(time,observer,sunEq.ra,sunEq.dec,'normal')
  const moon=Astronomy.Horizon(time,observer,moonEq.ra,moonEq.dec,'normal')
  return {
    sun:horizonVector(sun.azimuth,sun.altitude),
    moon:horizonVector(moon.azimuth,moon.altitude),
    sunAltitude:sun.altitude,
    moonAltitude:moon.altitude
  }
}

const TARGET_ALT={dawn:-1,day:42,sunset:-0.8,night:-18}

export function dateTimeFor(destinationId,timeOfDay='day',base=new Date('2026-12-31T00:00:00Z')){
  const dest=destinationById(destinationId)||{lat:0,lon:0}
  const target=TARGET_ALT[timeOfDay]??42
  let best=base,bestErr=Infinity
  for(let hour=0;hour<24;hour+=0.25){
    const date=new Date(base.getTime()+hour*3600000)
    const sky=sunMoonAt(date,destinationId,dest.elevation||0)
    const {sunAltitude,moonAltitude}=sky
    // Day jumps keep the Sun high and, when the date allows, the Moon
    // above the orbital horizon so the hatch view can show both.
    let err=Math.abs(sunAltitude-target)+(timeOfDay==='day'&&sunAltitude<15?20:0)
    if(timeOfDay==='day'){
      if(moonAltitude<6)err+=24+(6-moonAltitude)
      else err-=Math.min(8,moonAltitude)*.15
    }
    if(err<bestErr){bestErr=err;best=date}
  }
  return best
}

export function isoTime(date){
  return new Date(date).toISOString()
}
