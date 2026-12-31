import {
  DESTINATIONS,CARS,TIMES_OF_DAY,WEATHERS,isDropZoneDestination,isDropZoneCar
} from '../contract.js'

const TIME_SET=new Set(TIMES_OF_DAY)
const WEATHER_SET=new Set(WEATHERS)

export function wantsDropZone(params){
  return params?.get?.('chapter')==='dropzone'
}

export function parseDropZoneParams(params){
  const get=key=>params?.get?.(key)
  const destination=isDropZoneDestination(get('dzSpot'))?get('dzSpot'):null
  const car=isDropZoneCar(get('dzCar'))?get('dzCar'):null
  const timeOfDay=TIME_SET.has(get('dzTime'))?get('dzTime'):'day'
  const weather=WEATHER_SET.has(get('dzWeather'))?get('dzWeather'):'clear'
  const challenge=parseChallenge(get('dzChallenge'))
  const seek=parseSeek(get('dzSeek'))
  const debug=params?.has?.('debug')||params?.has?.('dzDebug')
  const quality=get('quality')||'high'
  return {
    chapter:wantsDropZone(params),
    destination,
    car,
    timeOfDay,
    weather,
    challenge,
    seek,
    debug:!!debug,
    quality,
    destinations:DESTINATIONS,
    cars:CARS
  }
}

export function parseChallenge(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null
  const date=new Date(value+'T00:00:00Z')
  if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==value)return null
  return value
}

export function parseSeek(value){
  if(value==null||value==='')return null
  const time=Number(value)
  return Number.isFinite(time)&&time>=0?time:null
}

export function challengeSeed(date){
  if(!date)return 1
  let hash=2166136261
  for(const ch of date){
    hash^=ch.charCodeAt(0)
    hash=Math.imul(hash,16777619)
  }
  return hash>>>0
}

export function dropZoneShareQuery({destination,car,timeOfDay,weather,challenge}={}){
  const params=new URLSearchParams()
  params.set('chapter','dropzone')
  params.set('quality','high')
  if(isDropZoneDestination(destination))params.set('dzSpot',destination)
  if(isDropZoneCar(car))params.set('dzCar',car)
  if(TIME_SET.has(timeOfDay))params.set('dzTime',timeOfDay)
  if(WEATHER_SET.has(weather))params.set('dzWeather',weather)
  if(parseChallenge(challenge))params.set('dzChallenge',challenge)
  return params.toString()
}
