import {
  destinationFromKey, gamepadAxes, isHudUiTarget, isPauseKey, isRetryKey,
  lookDeltaFromPointer, steerFromKeys, steerFromTouch, touchRole, touchSteerRadius
} from './controls-map.js'

export function createControls(container, {input, getPhase} = {}) {
  const down = new Set()
  const pointers = new Map()
  let paused = false
  let lastPadPause = false
  let lastPadSteer = false
  let hiddenPause = false
  const abort = new AbortController()
  const on = (target, type, handle, opts) => target.addEventListener(type, handle, {signal: abort.signal, ...opts})

  const sendSteer = (x, y) => input?.({type: 'steer', x, y})
  const sendLook = (dx, dy) => input?.({type: 'look', dx, dy})
  const chapterLive = () => getPhase?.() !== 'driving'

  on(window, 'keydown', event => {
    if (!chapterLive()) return
    if (event.repeat) return
    down.add(event.code)
    const dest = destinationFromKey(event.code)
    if (dest && (getPhase?.() === 'capsule' || getPhase?.() === 'loading')) {
      input?.({type: 'select-destination', destination: dest})
    }
    if (isPauseKey(event.code)) {
      paused = !paused
      input?.({type: 'pause', paused})
    }
    if (isRetryKey(event.code)) input?.({type: 'retry'})
    const [x, y] = steerFromKeys(down)
    sendSteer(x, y)
  })
  on(window, 'keyup', event => {
    down.delete(event.code)
    if (!chapterLive()) return
    const [x, y] = steerFromKeys(down)
    sendSteer(x, y)
  })
  on(window, 'blur', () => {
    down.clear()
    sendSteer(0, 0)
  })

  on(container, 'pointerdown', event => {
    if (!chapterLive()) return
    if (isHudUiTarget(event.target)) return
    container.setPointerCapture?.(event.pointerId)
    const rect = container.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const role = event.pointerType === 'touch' ? touchRole(x, rect.width) : 'look'
    pointers.set(event.pointerId, {role, x: event.clientX, y: event.clientY, ox: event.clientX, oy: event.clientY})
  })
  on(container, 'pointermove', event => {
    const pointer = pointers.get(event.pointerId)
    if (!pointer) return
    if (pointer.role === 'look') {
      const delta = lookDeltaFromPointer(event.clientX - pointer.x, event.clientY - pointer.y)
      sendLook(delta.dx, delta.dy)
    } else if (pointer.role === 'steer') {
      const rect = container.getBoundingClientRect()
      const [x, y] = steerFromTouch(pointer.ox, pointer.oy, event.clientX, event.clientY, touchSteerRadius(rect.width, rect.height))
      sendSteer(x, y)
    }
    pointer.x = event.clientX
    pointer.y = event.clientY
  })
  const release = event => {
    const pointer = pointers.get(event.pointerId)
    pointers.delete(event.pointerId)
    if (pointer?.role === 'steer') sendSteer(0, 0)
  }
  on(container, 'pointerup', release)
  on(container, 'pointercancel', release)

  on(document, 'visibilitychange', () => {
    if (!chapterLive()) return
    if (document.hidden) {
      paused = true
      hiddenPause = true
      input?.({type: 'pause', paused: true})
    } else if (hiddenPause) {
      hiddenPause = false
      paused = false
      input?.({type: 'pause', paused: false})
    }
  })

  return {
    pollGamepad() {
      if (!chapterLive()) return
      const pad = navigator.getGamepads?.()?.[0]
      if (!pad) return
      const axes = gamepadAxes(pad)
      const steering = !!(axes.steer[0] || axes.steer[1])
      if (steering || lastPadSteer) sendSteer(axes.steer[0], axes.steer[1])
      lastPadSteer = steering
      if (axes.look[0] || axes.look[1]) sendLook(axes.look[0] * 0.04, axes.look[1] * 0.04)
      if (axes.pause && !lastPadPause) {
        paused = !paused
        input?.({type: 'pause', paused})
      }
      lastPadPause = axes.pause
    },
    dispose() { abort.abort() }
  }
}
