/**
 * Documented HUD mock of CORE's `src/dropzone/contract.js`.
 *
 * CORE owns the real bus. This file exists so the HUD stream can run end to
 * end before the three branches merge. Do not create `src/dropzone/contract.js`
 * from this stream. After CORE lands, `createHud` keeps consuming the same
 * `getState` / `subscribe` / `on` / `emit` surface.
 *
 * Mock-only extensions, all additive:
 * - `createDropZoneBus` matches the shared contract.
 * - `createMockChapter` advances a compressed ~90 s descent, applies HUD
 *   `input` commands, and exposes `seek` / `step` for deterministic capture.
 *
 * Coordinates are metres, Y-up, chapter-space absolute. `toRender` subtracts
 * a floating origin so consumers never rebase themselves.
 */

import {CARS, DESTINATIONS, TIMES_OF_DAY, WEATHERS} from './constants.js'
import {challengeSeed, validChallengeDate} from './challenge.js'

const JUMP_ALTITUDE = 39000
const DEST_SITES = Object.freeze({
  nz: {ground: 720, origin: [0, 0, 0]},
  lakes: {ground: 210, origin: [4200, 0, -1800]},
  dolomites: {ground: 1860, origin: [-3600, 0, 2400]}
})

export function defaultState(overrides = {}) {
  return {
    version: 1,
    phase: 'capsule',
    paused: false,
    time: 0,
    frame: 0,
    altitude: JUMP_ALTITUDE,
    altitudeAGL: JUMP_ALTITUDE - 720,
    speed: 0,
    verticalSpeed: 0,
    mach: 0,
    airDensity: 0.004,
    dynamicPressure: 0,
    gForce: 1,
    heartRate: 78,
    breath: 0,
    spin: {active: false, rate: 0, angle: 0, recoveryHint: ''},
    chute: {state: 'stowed', progress: 0, position: null},
    destination: null,
    chosenCar: null,
    targetCar: null,
    playerPosition: [0, JUMP_ALTITUDE, 0],
    playerVelocity: [0, 0, 0],
    playerOrientation: [0, 0, 0, 1],
    steer: [0, 0],
    look: [0, 0],
    landingRing: null,
    carRings: [],
    cloud: {coverage: 0, passed: false},
    sceneMode: 'planet',
    loading: {stage: 'capsule', progress: 1, error: null},
    dateTime: '2026-12-31T22:00:00.000Z',
    timeOfDay: 'day',
    weather: 'clear',
    sunDirection: [0.35, 0.82, 0.45],
    moonDirection: [-0.2, 0.4, -0.89],
    fade: 0,
    landingError: null,
    seed: 1,
    reducedMotion: false,
    ...overrides
  }
}

function snapshot(state) {
  return structuredClone(state)
}

export function createDropZoneBus(initialState = {}) {
  let state = snapshot(defaultState(initialState))
  const listeners = new Set()
  const events = new Map()
  return {
    getState() {
      return state
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    on(eventName, listener) {
      if (!events.has(eventName)) events.set(eventName, new Set())
      events.get(eventName).add(listener)
      return () => events.get(eventName)?.delete(listener)
    },
    emit(eventName, payload) {
      const set = events.get(eventName)
      if (!set) return
      for (const listener of [...set]) listener(payload)
    },
    // Mock publisher used by createMockChapter. CORE's real bus updates
    // internally once per simulation step.
    publish(next) {
      const previous = state
      state = snapshot(next)
      for (const listener of [...listeners]) listener(state, previous)
    }
  }
}

export function speedOfSound(altitude) {
  // ISA troposphere / lower stratosphere approximation.
  const h = Math.max(0, altitude)
  let temp = 288.15 - 0.0065 * Math.min(h, 11000)
  if (h > 11000) temp = 216.65
  if (h > 20000) temp = 216.65 + 0.001 * (h - 20000)
  return 20.0468 * Math.sqrt(temp)
}

export function airDensityAt(altitude) {
  const h = Math.max(0, altitude)
  if (h < 11000) return 1.225 * (1 - 2.25577e-5 * h) ** 4.25588
  return 0.3639 * Math.exp(-(h - 11000) / 6341.6)
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function siteOf(destination) {
  return DEST_SITES[destination] || DEST_SITES.nz
}

function ringsFor(destination) {
  const site = siteOf(destination)
  const [ox, , oz] = site.origin
  const y = site.ground
  return {
    landingRing: [ox, y + 40, oz],
    carRings: [
      {car: 'targa', position: [ox - 6, y, oz + 4], reachable: true},
      {car: 'spyder', position: [ox + 6, y, oz + 4], reachable: true}
    ]
  }
}

// Compressed descent keyed by chapter time after the destination is chosen.
export function sampleMockDescent(time, destination = 'nz') {
  const site = siteOf(destination)
  const t = Math.max(0, time)
  let phase = 'capsule'
  if (t >= 86) phase = 'driving'
  else if (t >= 82) phase = 'handoff'
  else if (t >= 80) phase = 'cutaway'
  else if (t >= 74) phase = 'canopy'
  else if (t >= 70) phase = 'clouds'
  else if (t >= 4) phase = 'freefall'
  else if (t >= 2) phase = 'hatch'

  let altitude = JUMP_ALTITUDE
  if (t >= 4 && t < 74) {
    const u = (t - 4) / 70
    altitude = lerp(JUMP_ALTITUDE, site.ground + 1400, u ** 1.08)
  } else if (t >= 74 && t < 82) {
    const u = (t - 74) / 8
    altitude = lerp(site.ground + 1400, site.ground + 2, u)
  } else if (t >= 82) {
    altitude = site.ground + 1.2
  }

  let speed = 0
  if (t >= 4 && t < 36) speed = lerp(8, 377, ((t - 4) / 32) ** 0.85)
  else if (t >= 36 && t < 74) speed = lerp(377, 55, (t - 36) / 38)
  else if (t >= 74 && t < 82) speed = lerp(55, 8, (t - 74) / 8)
  else if (t >= 86) speed = Math.min(28, (t - 86) * 6)

  const sos = speedOfSound(altitude)
  let mach = Math.min(1.25, speed / sos)
  // Pin the broadcast peak so the visor flash and callout stay honest.
  if (t >= 35.4 && t <= 36.6) mach = 1.25
  const density = airDensityAt(altitude)
  const verticalSpeed = t < 4 ? 0 : t < 82 ? -(speed * 0.92) : 0
  const gForce = t >= 74 && t < 76 ? 3.4 : t >= 35 && t < 40 ? 1.8 : 1 + Math.min(0.4, speed / 1200)
  const heartRate = 78 + Math.round(smoothstep(4, 36, t) * 70 - smoothstep(50, 82, t) * 40)
  const breath = 0.5 + 0.5 * Math.sin(t * Math.PI * 0.55)
  const spinActive = t >= 28 && t < 40
  const cloudCoverage = t < 68 ? 0 : t < 70 ? (t - 68) / 2 : t < 73 ? 1 : t < 74.5 ? 1 - (t - 73) / 1.5 : 0
  const rings = destination ? ringsFor(destination) : {landingRing: null, carRings: []}
  const [ox, , oz] = site.origin
  const drift = Math.sin(t * 0.35) * 18
  const playerPosition = [
    ox + drift,
    altitude,
    oz + Math.cos(t * 0.22) * 12
  ]
  let chuteState = 'stowed'
  let chuteProgress = 0
  if (t >= 73.2 && t < 74) {
    chuteState = 'deploying'
    chuteProgress = (t - 73.2) / 0.8
  } else if (t >= 74 && t < 80) {
    chuteState = 'open'
    chuteProgress = 1
  } else if (t >= 80 && t < 82) {
    chuteState = 'cutaway'
    chuteProgress = (t - 80) / 2
  } else if (t >= 82) {
    chuteState = 'landed'
    chuteProgress = 1
  }

  return {
    phase,
    altitude,
    altitudeAGL: Math.max(0, altitude - site.ground),
    speed,
    verticalSpeed,
    mach,
    airDensity: density,
    dynamicPressure: 0.5 * density * speed * speed,
    gForce,
    heartRate,
    breath,
    spin: {
      active: spinActive,
      rate: spinActive ? 2.4 : 0,
      angle: spinActive ? (t - 28) * 2.4 : 0,
      recoveryHint: spinActive ? 'Counter-steer to recover' : ''
    },
    chute: {
      state: chuteState,
      progress: chuteProgress,
      position: chuteState === 'cutaway' || chuteState === 'landed'
        ? [ox - 10, site.ground + 0.4, oz - 8]
        : null
    },
    playerPosition,
    playerVelocity: [0, verticalSpeed, 0],
    landingRing: phase === 'driving' || phase === 'handoff' ? null : rings.landingRing,
    carRings: rings.carRings,
    cloud: {coverage: cloudCoverage, passed: t >= 73},
    sceneMode: t >= 73 ? 'terrain' : 'planet',
    fade: t >= 82 && t < 84 ? (t - 82) / 2 : t >= 84 && t < 86 ? 1 - (t - 84) / 2 : 0,
    landingError: t >= 82 ? 4.6 : null
  }
}

function applyConfigure(state, command) {
  if (DESTINATIONS.includes(command.destination)) state.destination = command.destination
  if (CARS.includes(command.car)) state.targetCar = command.car
  if (TIMES_OF_DAY.includes(command.timeOfDay)) state.timeOfDay = command.timeOfDay
  if (WEATHERS.includes(command.weather)) state.weather = command.weather
  if (Number.isFinite(command.seed)) state.seed = command.seed >>> 0 || 1
  if (validChallengeDate(command.challenge)) state.seed = challengeSeed(command.challenge)
}

export function createMockChapter(options = {}) {
  const bus = options.bus || createDropZoneBus(options.initialState)
  let state = snapshot(bus.getState())
  let origin = [0, 0, 0]
  const eventsFired = new Set()

  const publish = () => bus.publish(state)

  const fire = (name, payload) => {
    const key = name + ':' + JSON.stringify(payload ?? {})
    if (eventsFired.has(key) && name !== 'pause' && name !== 'seek') return
    eventsFired.add(key)
    bus.emit(name, payload)
  }

  const syncPhaseEvents = (previous) => {
    if (previous.phase !== state.phase) {
      fire('phase', {from: previous.phase, to: state.phase, time: state.time})
    }
    if (previous.phase !== 'hatch' && state.phase === 'hatch') fire('hatch-open', {time: state.time})
    if (previous.phase !== 'freefall' && state.phase === 'freefall') fire('step-off', {time: state.time})
    if (!previous.spin.active && state.spin.active) fire('spin-start', {time: state.time})
    if (previous.spin.active && !state.spin.active) fire('spin-end', {time: state.time})
    if (previous.mach < 1.25 && state.mach >= 1.25) fire('mach-peak', {mach: 1.25, time: state.time})
    if (previous.cloud.coverage < 0.5 && state.cloud.coverage >= 0.5) fire('cloud-enter', {time: state.time})
    if (!previous.cloud.passed && state.cloud.passed) {
      fire('cloud-exit', {time: state.time})
      fire('scene-swap', {time: state.time})
    }
    if (previous.chute.state !== state.chute.state) fire('chute', {state: state.chute.state, time: state.time})
    if (previous.phase !== 'cutaway' && state.phase === 'cutaway') {
      fire('landed', {car: state.chosenCar, landingError: state.landingError, time: state.time})
      fire('cutaway', {car: state.chosenCar, time: state.time})
    }
    if (previous.phase !== 'driving' && state.phase === 'driving') {
      fire('driving-start', {car: state.chosenCar, time: state.time})
    }
    if (previous.time < 90 && state.time >= 90) fire('drive-away', {car: state.chosenCar, time: state.time})
  }

  const applySample = (time) => {
    if (!state.destination) {
      state.time = 0
      state.phase = 'capsule'
      state.altitude = JUMP_ALTITUDE
      return
    }
    const sample = sampleMockDescent(time, state.destination)
    Object.assign(state, sample, {time, frame: Math.round(time * 24)})
    if (time >= 82 && !state.chosenCar) {
      state.chosenCar = state.steer[0] < 0 ? 'targa' : (state.targetCar || 'spyder')
    }
    const site = siteOf(state.destination)
    origin = [site.origin[0], 0, site.origin[2]]
  }

  const api = {
    bus,
    getState: () => bus.getState(),
    toRender(position) {
      return [position[0] - origin[0], position[1] - origin[1], position[2] - origin[2]]
    },
    input(command = {}) {
      const previous = snapshot(state)
      if (command.type === 'select-destination' && DESTINATIONS.includes(command.destination)) {
        state.destination = command.destination
        fire('destination', {destination: command.destination})
        applySample(0)
      } else if (command.type === 'steer') {
        state.steer = [
          Math.max(-1, Math.min(1, command.x || 0)),
          Math.max(-1, Math.min(1, command.y || 0))
        ]
        if (state.spin.active && Math.abs(state.steer[0]) > 0.4) {
          state.spin.rate *= 0.5
        }
      } else if (command.type === 'look') {
        state.look = [state.look[0] + (command.dx || 0), state.look[1] + (command.dy || 0)]
      } else if (command.type === 'pause') {
        state.paused = !!command.paused
        fire('pause', {paused: state.paused})
      } else if (command.type === 'configure') {
        applyConfigure(state, command)
        if (state.destination) applySample(state.time)
      } else if (command.type === 'retry' || command.type === 'replay') {
        eventsFired.clear()
        state = snapshot(defaultState({
          destination: command.type === 'replay' ? state.destination : null,
          timeOfDay: state.timeOfDay,
          weather: state.weather,
          seed: state.seed,
          reducedMotion: state.reducedMotion,
          targetCar: state.targetCar
        }))
        fire('retry', {})
        if (state.destination) applySample(0)
      }
      publish()
      syncPhaseEvents(previous)
      return bus.getState()
    },
    step(dt) {
      if (state.paused) {
        publish()
        return bus.getState()
      }
      const previous = snapshot(state)
      if (!state.destination) {
        state.breath = 0.5 + 0.5 * Math.sin((state.frame / 24) * Math.PI * 0.55)
        state.frame += 1
        publish()
        return bus.getState()
      }
      applySample(state.time + Math.max(0, dt))
      publish()
      syncPhaseEvents(previous)
      return bus.getState()
    },
    seek(time) {
      const previous = snapshot(state)
      eventsFired.clear()
      applySample(Math.max(0, time))
      publish()
      bus.emit('seek', {time: state.time, reset: true})
      syncPhaseEvents(previous)
      return Promise.resolve(bus.getState())
    },
    resetEvents() {
      eventsFired.clear()
    }
  }

  if (options.share) api.input({type: 'configure', ...options.share})
  publish()
  bus.emit('ready', {what: 'capsule'})
  return api
}
