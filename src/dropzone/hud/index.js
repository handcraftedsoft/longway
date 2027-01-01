import {HUD_CSS} from './styles.js'
import {createCalloutDirector} from './callouts.js'
import {createControls} from './controls.js'
import {createEndCard, END_CARD_DELAY_MS, endCardShouldShow} from './end-card.js'
import {createGlobeUi} from './globe-ui.js'
import {createHistory} from './history.js'
import {landingMarker} from './marker.js'
import {configureFromShare, parseShareParams} from './share.js'
import {createStill} from './still.js'
import {createVisor} from './visor.js'
import {createVoicePlayer} from './voice.js'
import {exportDeterministicClip} from './clip-export.js'
import {snapshotHudFrame} from './capture-frame.js'
import {challengeSeed} from './challenge.js'
import {cameraLookDirection, machFlashActive, visorEffects} from './visor-state.js'

function ensureRoot(container) {
  const root = document.createElement('div')
  root.className = 'dz-hud-root'
  if (matchMedia('(pointer: coarse)').matches) root.classList.add('is-touch')
  container.append(root)
  const pads = document.createElement('div')
  pads.className = 'dz-hud-touch'
  pads.innerHTML = '<div class="dz-hud-pad steer">STEER</div><div class="dz-hud-pad look">LOOK</div>'
  root.append(pads)
  const hint = document.createElement('div')
  hint.className = 'dz-hud-hint'
  hint.hidden = true
  root.append(hint)
  const sub = document.createElement('div')
  sub.className = 'dz-hud-sub'
  sub.hidden = true
  root.append(sub)
  return {root, hint, sub}
}

export async function createHud(context = {}) {
  const container = context.container || document.body
  if (typeof document !== 'undefined' && !document.getElementById?.('dz-hud-style')) {
    const style = document.createElement('style')
    style.id = 'dz-hud-style'
    style.textContent = HUD_CSS
    document.head?.append?.(style)
  }
  const bus = context.bus
  const {root, hint, sub} = ensureRoot(container)
  const still = createStill(root)
  const visor = createVisor(root)
  const history = createHistory()
  const director = createCalloutDirector()
  const voice = createVoicePlayer({
    bus,
    audio: context.audio,
    muted: () => !!context.audio?.muted
  })
  const share = parseShareParams(typeof location === 'undefined' ? '' : location.search)
  if (share.challenge) share.seed = challengeSeed(share.challenge)
  if (Object.keys(share).length) {
    const command = configureFromShare(share)
    if (share.seed) command.seed = share.seed
    context.input?.(command)
  }

  let peakTime = -1
  let peakSeen = false
  let driveAway = false
  let drivingSince = 0
  const liveCore = !!context.globeScreen
  let stillUntil = liveCore ? 0 : performance.now() + 700
  if (liveCore) still.crossfade()
  let speaking = Promise.resolve()
  const reduced = () => !!bus?.getState?.().reducedMotion
    || matchMedia('(prefers-reduced-motion: reduce)').matches

  const speak = line => {
    if (!line || seeking) return
    speaking = speaking.then(() => voice.speak(line)).catch(() => {})
  }

  const unsubscribers = []
  if (bus?.on) {
    for (const eventName of ['phase', 'hatch-open', 'step-off', 'spin-start', 'mach-peak', 'cloud-enter', 'chute', 'landed', 'drive-away', 'retry', 'seek']) {
      unsubscribers.push(bus.on(eventName, payload => {
        if (eventName === 'retry' || eventName === 'seek') {
          seeking = eventName === 'seek'
          director.reset()
          history.reset()
          peakSeen = false
          peakTime = -1
          driveAway = false
          drivingSince = 0
          destAsked = false
          voice.stop()
          speaking = Promise.resolve()
          stillUntil = eventName === 'retry' && !liveCore ? performance.now() + 700 : 0
          if (eventName === 'retry' && !liveCore) still.show()
        }
        if (eventName === 'mach-peak') {
          peakSeen = true
          peakTime = payload?.time ?? bus.getState?.().time ?? 0
        }
        if (eventName === 'drive-away') {
          driveAway = true
          if (!drivingSince) drivingSince = performance.now()
        }
        if (!liveCore && eventName === 'phase' && payload?.to && payload.to !== 'loading') still.crossfade()
        // Share links and dzSpot already chose a site. CORE still enters
        // capsule for one tick, and that phase event must not ask again.
        if (eventName === 'phase' && payload?.to === 'capsule' && bus.getState?.().destination) {
          destAsked = true
          return
        }
        speak(director.fromEvent(eventName, payload))
      }))
    }
  }

  const globe = createGlobeUi(root, {
    liveCore,
    onSelect(destination) {
      voice.unlock()
      context.input?.({type: 'select-destination', destination})
    }
  })

  const endCard = createEndCard(root, {
    challengeDate: share.challenge,
    onReplay() { context.input?.({type: 'replay'}) },
    async onExport() {
      const canvas = context.renderer?.domElement || visor.canvas
      const resume = bus?.getState?.().time || 0
      context.beginCapture?.()
      try {
        await exportDeterministicClip({
          seek: time => context.seek?.(time),
          step: dt => context.step?.(dt),
          captureFrame: async () => {
            paint(bus.getState(), 0)
            return snapshotHudFrame({
              worldCanvas: canvas,
              visorCanvas: visor.canvas,
              renderer: context.renderer
            })
          },
          duration: Math.min(90, Math.max(2, resume || 12))
        })
        await context.seek?.(resume)
      } finally {
        context.endCapture?.()
      }
    }
  })

  const controls = createControls(container, {
    input: command => {
      voice.unlock()
      context.input?.(command)
    },
    getPhase: () => bus?.getState?.().phase
  })

  const unlock = () => voice.unlock()
  container.addEventListener('pointerdown', unlock, {once: true})
  window.addEventListener('keydown', unlock, {once: true})

  let previous = bus?.getState?.() || {}
  let painted = false
  let destAsked = false
  let seeking = false
  const maybeAskDestination = state => {
    if (destAsked) return
    if (state?.destination) {
      destAsked = true
      return
    }
    if (state?.phase === 'capsule' || state?.phase === 'loading' || !state?.phase) {
      destAsked = true
      speak(director.fromEvent('phase', {to: 'capsule'}))
    }
  }

  function paint(state, dt) {
    const width = container.clientWidth || globalThis.innerWidth || 1920
    const height = container.clientHeight || globalThis.innerHeight || 1080
    maybeAskDestination(state)
    globe.update(state)
    globe.project(context.globeScreen, context.getCamera?.(), width, height)
    hint.hidden = !state.spin?.recoveryHint
    hint.textContent = state.spin?.recoveryHint || ''
    sub.hidden = !voice.subtitle
    sub.textContent = voice.subtitle
    const marker = landingMarker(state, context, width, height)
    visor.draw({
      state: {...state, reducedMotion: state.reducedMotion || reduced()},
      history: history.samples,
      marker,
      subtitle: '',
      flash: visorEffects(state).telemetry && machFlashActive(
        {...state, reducedMotion: state.reducedMotion || reduced()},
        peakSeen ? peakTime : -1,
        1.8
      ),
      lookDir: cameraLookDirection(context.getCamera?.()),
      dt: dt || 1 / 24
    })
    root.classList.toggle('is-driving', state.phase === 'driving')
    if (state.phase === 'driving' || driveAway) {
      if (!drivingSince) drivingSince = performance.now()
    } else {
      drivingSince = 0
    }
    const drivingElapsed = drivingSince ? performance.now() - drivingSince : 0
    endCard.update(state, endCardShouldShow(state, driveAway, drivingElapsed))
  }

  return {
    update(dt, state) {
      const current = state || bus.getState()
      if (seeking) {
        seeking = false
        director.sync(current)
        previous = current
      }
      history.push(current)
      speak(director.fromState(current, previous))
      previous = current
      if (current.phase !== 'driving') controls.pollGamepad()
      if (!liveCore && (current.phase === 'loading' || performance.now() < stillUntil)) still.show()
      else still.crossfade()
      paint(current, dt)
      painted = true
    },
    render() {
      if (painted) {
        painted = false
        return
      }
      paint(bus.getState(), 0)
    },
    seek(time, state) {
      history.reset()
      director.reset()
      peakSeen = false
      peakTime = -1
      destAsked = false
      seeking = false
      voice.stop()
      speaking = Promise.resolve()
      previous = state || bus.getState()
      driveAway = previous?.phase === 'driving' || (previous?.time ?? time ?? 0) >= 90
      drivingSince = driveAway ? performance.now() - END_CARD_DELAY_MS : 0
      if ((previous?.mach ?? 0) >= 1.24 && (previous?.mach ?? 0) <= 1.26) {
        peakSeen = true
        peakTime = previous.time ?? time ?? 0
      }
      history.seed(previous)
      paint(previous, 0)
    },
    dispose() {
      for (const off of unsubscribers) off?.()
      controls.dispose()
      voice.dispose()
      visor.dispose()
      globe.dispose()
      endCard.dispose()
      still.dispose()
      root.remove()
    }
  }
}
