import {MACH_FLASH} from './constants.js'

// Scripted mission-control lines. Audio files are pre-generated fallbacks.
export const CALLOUTS = Object.freeze([
  {id: 'dest', event: 'capsule', text: 'Drop Zone control. Choose a landing site.', file: 'sound/dz-hud-voice-dest.mp3'},
  {id: 'hatch', event: 'hatch-open', text: 'Hatch open. You are clear to step off.', file: 'sound/dz-hud-voice-hatch.mp3'},
  {id: 'step', event: 'step-off', text: 'Step off. Steer toward the landing ring.', file: 'sound/dz-hud-voice-step.mp3'},
  {id: 'alt', event: 'altitude-30k', text: 'Altitude three zero kilometres.', file: 'sound/dz-hud-voice-alt.mp3'},
  {id: 'spin', event: 'spin-start', text: 'Flat spin. Counter steer to recover.', file: 'sound/dz-hud-voice-spin.mp3'},
  {id: 'mach', event: 'mach-peak', text: 'Mach one point two five.', file: 'sound/dz-hud-voice-mach.mp3'},
  {id: 'clouds', event: 'cloud-enter', text: 'Entering the cloud deck.', file: 'sound/dz-hud-voice-clouds.mp3'},
  {id: 'chute', event: 'chute-open', text: 'Canopy open. Steer to a car.', file: 'sound/dz-hud-voice-chute.mp3'},
  {id: 'land', event: 'landed', text: 'Touchdown. Cut away and drive.', file: 'sound/dz-hud-voice-land.mp3'},
  {id: 'drive', event: 'drive-away', text: 'You are rolling. Nice landing.', file: 'sound/dz-hud-voice-drive.mp3'}
])

const BY_ID = new Map(CALLOUTS.map(line => [line.id, line]))
const BY_EVENT = new Map(CALLOUTS.map(line => [line.event, line]))

export function calloutById(id) {
  return BY_ID.get(id) || null
}

export function calloutForEvent(eventName, payload = {}) {
  if (eventName === 'phase' && payload.to === 'capsule') return BY_EVENT.get('capsule')
  if (eventName === 'chute' && payload.state === 'open') return BY_EVENT.get('chute-open')
  return BY_EVENT.get(eventName) || null
}

export function createCalloutDirector() {
  const spoken = new Set()
  let altitudeCalled = false
  return {
    spoken,
    reset() {
      spoken.clear()
      altitudeCalled = false
    },
    fromEvent(eventName, payload) {
      const line = calloutForEvent(eventName, payload)
      if (!line || spoken.has(line.id)) return null
      spoken.add(line.id)
      return line
    },
    sync(state = {}) {
      const alt = state.altitudeAGL ?? state.altitude ?? 0
      if (alt < 30000) altitudeCalled = true
      if ((state.mach ?? 0) >= MACH_FLASH) spoken.add('mach')
      if (state.destination) spoken.add('dest')
      if (state.phase && state.phase !== 'capsule' && state.phase !== 'loading') spoken.add('hatch')
      if (['freefall', 'clouds', 'canopy', 'cutaway', 'handoff', 'driving'].includes(state.phase)) spoken.add('step')
      if (state.spin?.active || (state.time ?? 0) >= 27) spoken.add('spin')
      if (state.phase === 'clouds' || state.cloud?.passed) spoken.add('clouds')
      if (state.chute?.state === 'open' || state.chute?.state === 'landed' || state.chute?.state === 'cutaway') spoken.add('chute')
      if (state.phase === 'cutaway' || state.phase === 'handoff' || state.phase === 'driving') spoken.add('land')
      if (state.phase === 'driving') spoken.add('drive')
    },
    fromState(state, previous) {
      const previousAlt = previous?.altitudeAGL ?? previous?.altitude
      const currentAlt = state.altitudeAGL ?? state.altitude
      if (!altitudeCalled && previous && previousAlt >= 30000 && currentAlt < 30000) {
        altitudeCalled = true
        const line = BY_ID.get('alt')
        if (!spoken.has(line.id)) {
          spoken.add(line.id)
          return line
        }
      }
      if (state.mach >= MACH_FLASH && previous && previous.mach < MACH_FLASH) {
        const line = BY_ID.get('mach')
        if (!spoken.has(line.id)) {
          spoken.add(line.id)
          return line
        }
      }
      return null
    }
  }
}
