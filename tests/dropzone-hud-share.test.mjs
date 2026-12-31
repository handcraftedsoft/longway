import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildShareUrl, configureFromShare, parseShareParams, shareSearchParams} from '../src/dropzone/hud/share.js'
import {challengeSeed, landingScore, validChallengeDate} from '../src/dropzone/hud/challenge.js'

test('Share parser accepts listed values and ignores malformed ones', () => {
  assert.deepEqual(parseShareParams('?dzSpot=nz&dzCar=targa&dzTime=sunset&dzWeather=rain'), {
    destination: 'nz', car: 'targa', timeOfDay: 'sunset', weather: 'rain'
  })
  assert.deepEqual(parseShareParams('dzSpot=mars&dzCar=coupe&dzTime=noon&dzWeather=hail&dzChallenge=2026-13-40'), {})
  assert.equal(parseShareParams('?dzChallenge=2026-12-31').challenge, '2026-12-31')
  assert.equal(parseShareParams('?dzSpot=dolomites').destination, 'dolomites')
})

test('Share links round-trip destination, car, time of day and weather', () => {
  const params = shareSearchParams({
    destination: 'lakes', car: 'spyder', timeOfDay: 'night', weather: 'snow', challenge: '2026-01-02'
  })
  assert.equal(params.get('dzSpot'), 'lakes')
  assert.equal(params.get('dzCar'), 'spyder')
  assert.equal(params.get('dzTime'), 'night')
  assert.equal(params.get('dzWeather'), 'snow')
  assert.equal(params.get('dzChallenge'), '2026-01-02')
  const url = buildShareUrl('/?quality=high', {
    destination: 'nz', car: 'targa', timeOfDay: 'day', weather: 'clear'
  })
  assert.match(url, /chapter=dropzone/)
  assert.match(url, /dzSpot=nz/)
  assert.match(url, /dzCar=targa/)
  const command = configureFromShare(parseShareParams(url))
  assert.equal(command.type, 'configure')
  assert.equal(command.destination, 'nz')
  assert.equal(command.car, 'targa')
})

test('Daily challenge dates, seeds and landing scores stay deterministic', () => {
  assert.equal(validChallengeDate('2026-12-31'), true)
  assert.equal(validChallengeDate('2026-02-29'), false)
  assert.equal(validChallengeDate('31-12-2026'), false)
  assert.equal(challengeSeed('2026-12-31'), challengeSeed('2026-12-31'))
  assert.notEqual(challengeSeed('2026-12-31'), challengeSeed('2026-12-30'))
  assert.equal(landingScore(0), 100)
  assert.equal(landingScore(80), 0)
  assert.ok(landingScore(10) > landingScore(40))
})
