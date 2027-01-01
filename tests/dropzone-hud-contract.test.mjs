import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createDropZoneBus, createMockChapter, sampleMockDescent} from '../src/dropzone/hud/mock-contract.js'

test('Mock bus snapshots, subscriptions and events match the CORE contract', () => {
  const bus = createDropZoneBus({heartRate: 90})
  assert.equal(bus.getState().heartRate, 90)
  assert.equal(bus.getState().version, 1)
  const seen = []
  const stop = bus.subscribe((state, previous) => seen.push([state.heartRate, previous.heartRate]))
  bus.publish({...bus.getState(), heartRate: 101})
  assert.deepEqual(seen, [[101, 90]])
  stop()
  bus.publish({...bus.getState(), heartRate: 110})
  assert.equal(seen.length, 1)
  const events = []
  const off = bus.on('mach-peak', payload => events.push(payload.mach))
  bus.emit('mach-peak', {mach: 1.25, time: 36})
  off()
  bus.emit('mach-peak', {mach: 1.25, time: 37})
  assert.deepEqual(events, [1.25])
})

test('Mock chapter waits for a destination, then descends with a Mach 1.25 peak', () => {
  const chapter = createMockChapter()
  assert.equal(chapter.getState().phase, 'capsule')
  chapter.step(1)
  assert.equal(chapter.getState().time, 0)
  chapter.input({type: 'select-destination', destination: 'nz'})
  assert.equal(chapter.getState().destination, 'nz')
  let previousAlt = chapter.getState().altitude
  let peak = 0
  const peaks = []
  chapter.bus.on('mach-peak', payload => peaks.push(payload.mach))
  for (let i = 0; i < 24 * 40; i++) {
    chapter.step(1 / 24)
    const state = chapter.getState()
    if (state.time >= 4) assert.ok(state.altitude <= previousAlt + 1e-6)
    previousAlt = state.altitude
    peak = Math.max(peak, state.mach)
  }
  assert.equal(peak, 1.25)
  assert.deepEqual(peaks, [1.25])
  const sample = sampleMockDescent(36, 'nz')
  assert.equal(sample.mach, 1.25)
})

test('Mock input keeps steer and look on separate channels', () => {
  const chapter = createMockChapter()
  chapter.input({type: 'steer', x: 0.5, y: 1})
  chapter.input({type: 'look', dx: 0.2, dy: -0.1})
  const state = chapter.getState()
  assert.deepEqual(state.steer, [0.5, 1])
  assert.deepEqual(state.look, [0.2, -0.1])
})

test('Share configure restores a destination and starts the mock chapter', () => {
  const chapter = createMockChapter()
  chapter.input({
    type: 'configure',
    destination: 'dolomites',
    car: 'targa',
    timeOfDay: 'sunset',
    weather: 'cloudy'
  })
  const state = chapter.getState()
  assert.equal(state.destination, 'dolomites')
  assert.equal(state.targetCar, 'targa')
  assert.equal(state.timeOfDay, 'sunset')
  assert.equal(state.weather, 'cloudy')
  assert.ok(state.landingRing)
})

test('Seek restores a deterministic mock time for capture', async () => {
  const chapter = createMockChapter()
  chapter.input({type: 'select-destination', destination: 'lakes'})
  await chapter.seek(36)
  const a = chapter.getState()
  await chapter.seek(36)
  const b = chapter.getState()
  assert.equal(a.time, 36)
  assert.equal(a.mach, b.mach)
  assert.equal(a.altitude, b.altitude)
  assert.equal(a.destination, 'lakes')
})
