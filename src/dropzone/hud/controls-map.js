import {LOOK_SENSITIVITY, STEER_TOUCH_RADIUS} from './constants.js'
import {clamp} from './format.js'

const STEER_LEFT = ['KeyA', 'ArrowLeft']
const STEER_RIGHT = ['KeyD', 'ArrowRight']
const STEER_FWD = ['KeyW', 'ArrowUp']
const STEER_BACK = ['KeyS', 'ArrowDown']

export function steerFromKeys(down) {
  const held = down instanceof Set ? down : new Set(down)
  let x = 0, y = 0
  if (STEER_LEFT.some(code => held.has(code))) x -= 1
  if (STEER_RIGHT.some(code => held.has(code))) x += 1
  if (STEER_FWD.some(code => held.has(code))) y += 1
  if (STEER_BACK.some(code => held.has(code))) y -= 1
  return [clamp(x, -1, 1), clamp(y, -1, 1)]
}

// Pointer motion: +dx looks right, +dy (screen down) looks down, so pitch delta is negated.
export function lookDeltaFromPointer(dx, dy, sensitivity = LOOK_SENSITIVITY) {
  return {dx: dx * sensitivity, dy: -dy * sensitivity}
}

// Touch layout keeps steer and look on opposite sides with a labelled centre gap.
export function touchRole(x, width) {
  if (x < width * 0.42) return 'steer'
  if (x > width * 0.58) return 'look'
  return 'none'
}

export function steerFromTouch(originX, originY, x, y, radiusPx) {
  const radius = Math.max(24, radiusPx || 1)
  const nx = clamp((x - originX) / radius, -1, 1)
  const ny = clamp((originY - y) / radius, -1, 1)
  const mag = Math.hypot(nx, ny)
  if (mag < 0.08) return [0, 0]
  if (mag <= 1) return [nx, ny]
  return [nx / mag, ny / mag]
}

export function touchSteerRadius(width, height) {
  return Math.min(width, height) * STEER_TOUCH_RADIUS
}

export function destinationFromKey(code) {
  if (code === 'Digit1' || code === 'Numpad1') return 'nz'
  if (code === 'Digit2' || code === 'Numpad2') return 'lakes'
  if (code === 'Digit3' || code === 'Numpad3') return 'dolomites'
  return null
}

export function gamepadAxes(pad) {
  if (!pad) return {steer: [0, 0], look: [0, 0], pause: false}
  const dead = v => Math.abs(v) < 0.12 ? 0 : v
  const steer = [dead(pad.axes[0] || 0), dead(-(pad.axes[1] || 0))]
  const look = [dead(pad.axes[2] || 0), dead(-(pad.axes[3] || 0))]
  const pause = !!(pad.buttons[9]?.pressed || pad.buttons[8]?.pressed)
  return {steer, look, pause}
}

export function isHudUiTarget(target) {
  return !!target?.closest?.('button, a, input, textarea, .dz-hud-end, .dz-hud-globe')
}

export function isPauseKey(code) {
  return code === 'Escape' || code === 'KeyP'
}

export function isRetryKey(code) {
  return code === 'KeyR'
}
