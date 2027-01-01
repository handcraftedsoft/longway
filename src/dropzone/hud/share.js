import {CARS, DESTINATIONS, TIMES_OF_DAY, WEATHERS} from './constants.js'
import {challengeSeed, validChallengeDate} from './challenge.js'

const SPOTS = new Set(DESTINATIONS)
const CAR_SET = new Set(CARS)
const TIME_SET = new Set(TIMES_OF_DAY)
const WEATHER_SET = new Set(WEATHERS)

function paramsOf(search) {
  if (!search) return new URLSearchParams()
  if (search instanceof URLSearchParams) return search
  const text = String(search)
  const q = text.startsWith('?') ? text.slice(1) : text.includes('://')
    ? new URL(text).search.slice(1)
    : text
  return new URLSearchParams(q)
}

// Parse Drop Zone share parameters. Unknown or malformed values are ignored.
export function parseShareParams(search) {
  const p = paramsOf(search)
  const share = {}
  const spot = p.get('dzSpot')
  if (SPOTS.has(spot)) share.destination = spot
  const car = p.get('dzCar')
  if (CAR_SET.has(car)) share.car = car
  const time = p.get('dzTime')
  if (TIME_SET.has(time)) share.timeOfDay = time
  const weather = p.get('dzWeather')
  if (WEATHER_SET.has(weather)) share.weather = weather
  const challenge = p.get('dzChallenge')
  if (validChallengeDate(challenge)) share.challenge = challenge
  return share
}

export function shareSearchParams(config = {}) {
  const p = new URLSearchParams()
  if (SPOTS.has(config.destination)) p.set('dzSpot', config.destination)
  if (CAR_SET.has(config.car)) p.set('dzCar', config.car)
  if (TIME_SET.has(config.timeOfDay)) p.set('dzTime', config.timeOfDay)
  if (WEATHER_SET.has(config.weather)) p.set('dzWeather', config.weather)
  if (validChallengeDate(config.challenge)) p.set('dzChallenge', config.challenge)
  return p
}

export function buildShareUrl(base, config = {}) {
  const url = new URL(base, 'https://endless.local')
  url.searchParams.set('chapter', 'dropzone')
  url.searchParams.set('quality', url.searchParams.get('quality') || 'high')
  for (const key of ['dzSpot', 'dzCar', 'dzTime', 'dzWeather', 'dzChallenge']) {
    url.searchParams.delete(key)
  }
  const extra = shareSearchParams(config)
  for (const [key, value] of extra) url.searchParams.set(key, value)
  if (String(base).startsWith('http') || String(base).startsWith('/')) {
    return url.pathname + url.search
  }
  return url.pathname + url.search
}

export function configureFromShare(share) {
  const command = {type: 'configure'}
  if (share.destination) command.destination = share.destination
  if (share.car) command.car = share.car
  if (share.timeOfDay) command.timeOfDay = share.timeOfDay
  if (share.weather) command.weather = share.weather
  if (share.challenge) {
    command.challenge = share.challenge
    command.seed = challengeSeed(share.challenge)
  }
  return command
}
