import {test} from 'node:test'
import assert from 'node:assert/strict'
import {formatAirspeed, formatAltitude, formatMach, formatTimer} from '../src/dropzone/hud/format.js'
import {createHistory, graphPath, graphY} from '../src/dropzone/hud/history.js'
import {calloutForEvent, createCalloutDirector, CALLOUTS} from '../src/dropzone/hud/callouts.js'
import {cameraLookDirection, machFlashActive, visorEffects} from '../src/dropzone/hud/visor-state.js'
import {createVoicePlayer, subtitleHoldMs} from '../src/dropzone/hud/voice.js'
import {exportFrameCount, exportFrameTimes, pickExportMime} from '../src/dropzone/hud/export-plan.js'
import {projectGlobeDestination, projectWorldToScreen} from '../src/dropzone/hud/project.js'
import {landingMarker, ringIsProjectable} from '../src/dropzone/hud/marker.js'
import {endCardShouldShow} from '../src/dropzone/hud/end-card.js'
import {hudMediaUrl} from '../src/dropzone/hud/assets.js'
import {requestLiveVoice} from '../src/dropzone/hud/voice.js'
import {takeFixedSteps} from '../src/dropzone/hud/cadence.js'
import {pixelsAreBlank} from '../src/dropzone/hud/capture-frame.js'
import {muxAvcMp4, mp4HasBoxes} from '../src/dropzone/hud/mp4-mux.js'
import {exportDeterministicClip} from '../src/dropzone/hud/clip-export.js'
import {CAR_LABELS} from '../src/dropzone/hud/constants.js'

test('Telemetry formatters read altitude, airspeed, Mach and the chapter timer', () => {
  const alt = formatAltitude(31338)
  assert.equal(alt.metres, 31338)
  assert.ok(alt.feet > 100000)
  assert.equal(formatAirspeed(100).kmh, 360)
  assert.equal(formatMach(1.25), '1.25')
  assert.equal(formatTimer(65.5), '01:05.500')
})

test('Graph history records altitude, G and Mach from chapter state', () => {
  const history = createHistory(10)
  history.push({time: 0, altitude: 39000, gForce: 1, mach: 0, speed: 0})
  history.push({time: 1, altitude: 36000, gForce: 1.2, mach: 0.4, speed: 120})
  history.push({time: 8, altitude: 20000, gForce: 1.1, mach: 1.1, speed: 300})
  assert.equal(history.samples[0].time, 0)
  history.push({time: 12, altitude: 18000, gForce: 1.0, mach: 0.9, speed: 240})
  assert.equal(history.samples[0].time, 8)
  const path = graphPath(history.samples, 'mach', 100, 40, 0, 1.4)
  assert.match(path, /^M/)
  assert.match(path, /L/)
  const seeded = createHistory(10)
  seeded.seed({time: 20, altitude: 31509, gForce: 1.18, mach: 0.7, speed: 200})
  assert.equal(seeded.samples.length, 1)
  assert.match(graphPath(seeded.samples, 'altitude', 100, 40, 0, 40000), /^M/)
  assert.equal(graphY(50000, 40, 0, 40000), 0)
  assert.equal(graphY(-2, 40, 0, 6), 40)
})

test('Callouts cover destination, spin, Mach, chute and landing with fallback files', () => {
  assert.ok(CALLOUTS.length >= 8)
  assert.equal(calloutForEvent('mach-peak').id, 'mach')
  assert.equal(calloutForEvent('chute', {state: 'open'}).id, 'chute')
  assert.equal(calloutForEvent('phase', {to: 'capsule'}).id, 'dest')
  const director = createCalloutDirector()
  assert.equal(director.fromEvent('mach-peak').text.includes('Mach'), true)
  assert.equal(director.fromEvent('mach-peak'), null)
  const line = director.fromState({altitude: 29900, mach: 0.8}, {altitude: 30100, mach: 0.7})
  assert.equal(line.id, 'alt')
  const aglDirector = createCalloutDirector()
  const aglLine = aglDirector.fromState(
    {altitude: 30618, altitudeAGL: 29900, mach: 0.8},
    {altitude: 30718, altitudeAGL: 30100, mach: 0.7}
  )
  assert.equal(aglLine.id, 'alt')
  const synced = createCalloutDirector()
  synced.sync({destination: 'nz', phase: 'freefall', time: 32.2, altitudeAGL: 27833, mach: 1.25})
  assert.equal(synced.fromEvent('mach-peak'), null)
  assert.equal(synced.fromState({altitudeAGL: 27000, mach: 1.2}, {altitudeAGL: 27833, mach: 1.25}), null)
  for (const call of CALLOUTS) assert.match(call.file, /^sound\/dz-hud-voice-/)
})

test('Camera look direction accepts a Three.js-style Vector3 target', () => {
  const camera = {
    getWorldDirection(target) {
      return target.set(0.2, -0.4, -0.8).normalize().negate()
    }
  }
  const dir = cameraLookDirection(camera)
  assert.equal(dir.length, 3)
  assert.ok(Math.abs(Math.hypot(...dir) - 1) < 1e-6)
  assert.ok(dir[2] > 0)
  assert.deepEqual(cameraLookDirection(null), [0, 0, -1])
})

test('Mach flash follows chapter time and clears after the peak window', () => {
  assert.equal(machFlashActive({time: 36, reducedMotion: false}, 36, 1.8), true)
  assert.equal(machFlashActive({time: 37.7, reducedMotion: false}, 36, 1.8), true)
  assert.equal(machFlashActive({time: 38, reducedMotion: false}, 36, 1.8), false)
  assert.equal(machFlashActive({time: 91, reducedMotion: false}, 36, 1.8), false)
  assert.equal(machFlashActive({time: 36.95, reducedMotion: true}, 36, 1.8), false)
  assert.equal(machFlashActive({time: 20}, -1, 1.8), false)
})

test('Visor condensation follows breath and droplets wait for the cloud deck', () => {
  const dry = visorEffects({breath: 0.1, cloud: {passed: false, coverage: 0}, airDensity: 0.01})
  const deck = visorEffects({breath: 0.4, cloud: {passed: false, coverage: 0.8}, airDensity: 0.6})
  const wet = visorEffects({breath: 0.9, cloud: {passed: true, coverage: 0}, airDensity: 1.1})
  assert.ok(wet.condensation > dry.condensation)
  assert.equal(dry.droplets, 0)
  assert.ok(deck.droplets > 0)
  assert.ok(wet.droplets > 0)
})

test('Clip export plans 24 fps frames and labels a supported container', () => {
  assert.equal(exportFrameCount(2), 48)
  assert.deepEqual(exportFrameTimes(1 / 24), [0])
  const mime = pickExportMime(type => type.includes('webm'))
  assert.match(mime.label, /WebM/)
})

test('Fixed 24 fps cadence does not run the chapter at display refresh', () => {
  let acc = 0
  let steps = 0
  for (let i = 0; i < 60; i++) {
    const next = takeFixedSteps(acc, 1 / 60)
    acc = next.accumulator
    steps += next.steps
  }
  assert.equal(steps, 24)
})

test('AVC samples mux into a playable MP4 with ftyp, moov and mdat', () => {
  const description = Uint8Array.of(1, 0x42, 0, 0x28, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0, 0x28, 1, 0, 4, 0x68, 0xce, 0x06, 0xe2)
  const bytes = muxAvcMp4({
    description,
    width: 1920,
    height: 1080,
    fps: 24,
    samples: [
      {data: Uint8Array.of(0, 0, 0, 4, 0x65, 0x88, 0x80, 0x10), key: true},
      {data: Uint8Array.of(0, 0, 0, 3, 0x41, 0x9a, 0x00), key: false}
    ]
  })
  assert.equal(mp4HasBoxes(bytes), true)
  assert.equal(String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]), 'ftyp')
  const stcoAt = Buffer.from(bytes).indexOf('stco')
  assert.ok(stcoAt > 0)
  const count = (bytes[stcoAt + 8] << 24) | (bytes[stcoAt + 9] << 16) | (bytes[stcoAt + 10] << 8) | bytes[stcoAt + 11]
  const first = (bytes[stcoAt + 12] << 24) | (bytes[stcoAt + 13] << 16) | (bytes[stcoAt + 14] << 8) | bytes[stcoAt + 15]
  assert.equal(count, 2)
  assert.ok(first > 8)
})

test('Clip export refuses to start without seek, step and capture', async () => {
  await assert.rejects(() => exportDeterministicClip({}), /seek, step and captureFrame/)
})

test('Blank capture detection ignores near-black frames and keeps lit pixels', () => {
  const blank = new Uint8ClampedArray(64 * 4)
  assert.equal(pixelsAreBlank(blank), true)
  const lit = new Uint8ClampedArray(64 * 4)
  lit[0] = 40
  lit[1] = 70
  lit[2] = 110
  lit[3] = 255
  assert.equal(pixelsAreBlank(lit), false)
})

test('Car labels use the existing in-game names', () => {
  assert.equal(CAR_LABELS.targa, '912 Targa')
  assert.equal(CAR_LABELS.spyder, 'Valdora Spyder')
})

test('Landing marker projection puts a camera-forward point near screen centre', () => {
  // Identity view-projection: clip = (x, y, z, 1) is not realistic, so use a
  // simple OpenGL-style matrix that maps (0,0,-10) toward the middle.
  const proj = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, -1, -1,
    0, 0, -0.2, 0
  ]
  const hit = projectWorldToScreen([0, 0, -10], proj, 1920, 1080)
  assert.equal(hit.behind, false)
  assert.ok(Math.abs(hit.x - 960) < 1)
  assert.ok(Math.abs(hit.y - 540) < 1)
})

test('Landing marker hides when the chapter has no primary ring', () => {
  assert.equal(landingMarker({landingRing: null, carRings: [{car: 'targa', position: [0, 0, 0], reachable: true}]}, {
    getCamera: () => ({})
  }, 1920, 1080), null)
  assert.equal(ringIsProjectable([0, 0, 0]), false)
  assert.equal(landingMarker({landingRing: [0, 0, 0]}, {getCamera: () => ({})}, 1920, 1080), null)
  assert.equal(ringIsProjectable([120, 640, -40]), true)
})

test('Globe destination projection maps a CORE local Vector3 through the camera', () => {
  const camera = {
    updateMatrixWorld() {},
    matrixWorld: {elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]},
    matrixWorldInverse: {
      elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      copy() { return this },
      invert() { return this }
    },
    projectionMatrix: {elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -0.2, 0]}
  }
  const globeScreen = {
    mesh: {
      updateMatrixWorld() {},
      matrixWorld: {elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]}
    },
    projectDestination() { return {x: 0, y: 0, z: -10} }
  }
  const hit = projectGlobeDestination(globeScreen, camera, 'nz', 1920, 1080)
  assert.equal(hit.behind, false)
  assert.ok(Math.abs(hit.x - 960) < 1)
  assert.ok(Math.abs(hit.y - 540) < 1)
  assert.deepEqual(projectGlobeDestination({
    projectDestination() { return {x: 400, y: 220} }
  }, camera, 'nz', 1920, 1080), {x: 400, y: 220, visible: true})
})

test('End card waits until the player has driven off', () => {
  assert.equal(endCardShouldShow({phase: 'canopy', time: 95}, false, 8000), false)
  assert.equal(endCardShouldShow({phase: 'driving', time: 110}, false, 0), false)
  assert.equal(endCardShouldShow({phase: 'driving', time: 110}, false, 4000), true)
  assert.equal(endCardShouldShow({phase: 'handoff', time: 108}, true, 4000), true)
})

test('Muted callouts keep a readable subtitle hold', async () => {
  assert.ok(subtitleHoldMs('Hatch open. You are clear to step off.') >= 2400)
  const voice = createVoicePlayer({muted: () => true, holdMs: 40})
  const pending = voice.speak({id: 'hatch', text: 'Hatch open. You are clear to step off.', file: 'sound/dz-hud-voice-hatch.mp3'})
  assert.equal(voice.subtitle, 'Hatch open. You are clear to step off.')
  await pending
  assert.equal(voice.subtitle, '')
})

test('HUD asset URLs stay on the fingerprinted media path in production', () => {
  assert.equal(hudMediaUrl('textures/dz-hud-capsule-still.webp', {
    prod: false, base: '/', files: {}
  }), '/textures/dz-hud-capsule-still.webp')
  assert.equal(hudMediaUrl('sound/dz-hud-voice-mach.mp3', {
    prod: true, base: '/', files: {'sound/dz-hud-voice-mach.mp3': {version: 'abc123'}}
  }), '/media/abc123/sound/dz-hud-voice-mach.mp3')
})

test('Live voice hook returns null when the server is missing, with no client key', async () => {
  const result = await requestLiveVoice({id: 'mach', text: 'Mach one point two five.'}, {
    fetchImpl: async () => { throw new Error('offline') },
    timeoutMs: 20
  })
  assert.equal(result, null)
})
