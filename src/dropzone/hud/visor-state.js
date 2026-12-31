import {Vector3} from 'three'
import {clamp} from './format.js'

const LOOK_TARGET = new Vector3()

// Visor layer strengths derived from chapter state. Breath drives condensation.
export function visorEffects(state = {}, sunFacing = 0.4) {
  const breath = clamp(state.breath ?? 0, 0, 1)
  const density = clamp((state.airDensity || 0) / 1.225, 0, 1)
  const pressure = clamp((state.dynamicPressure || 0) / 18000, 0, 1)
  const reduced = !!state.reducedMotion
  const coverage = clamp(state.cloud?.coverage || 0, 0, 1)
  const afterClouds = !!state.cloud?.passed
  const condensation = 0.08 + breath * 0.34 + (afterClouds || coverage > 0.2 ? 0.08 : 0)
  const droplets = afterClouds
    ? clamp(0.25 + density * 0.7, 0, 1)
    : coverage > 0.02 ? clamp(0.22 + coverage * 0.65, 0, 1) : 0
  const scratches = 0.18 + clamp(sunFacing, 0, 1) * 0.55
  const shake = reduced ? 0 : pressure * 0.65
  const telemetry = state.phase !== 'capsule' && state.phase !== 'loading' && state.phase !== 'driving'
  return {breath, condensation, droplets, scratches, shake, telemetry, afterClouds}
}

// Three.js Camera.getWorldDirection writes a Vector3, then calls negate().
export function cameraLookDirection(camera) {
  if (!camera?.getWorldDirection) return [0, 0, -1]
  camera.getWorldDirection(LOOK_TARGET)
  return [LOOK_TARGET.x, LOOK_TARGET.y, LOOK_TARGET.z]
}

export function sunFacingAmount(sunDirection, lookDirection) {
  if (!sunDirection || !lookDirection) return 0.35
  const sx = sunDirection[0], sy = sunDirection[1], sz = sunDirection[2]
  const lx = lookDirection[0], ly = lookDirection[1], lz = lookDirection[2]
  const sl = Math.hypot(sx, sy, sz) || 1
  const ll = Math.hypot(lx, ly, lz) || 1
  return clamp((sx * lx + sy * ly + sz * lz) / (sl * ll) * 0.5 + 0.5, 0, 1)
}

// Flash is keyed to chapter time so seek and 24 fps capture stay deterministic.
export function machFlashActive(state, peakTime, duration = 1.8) {
  if (peakTime == null || peakTime < 0) return false
  const time = state?.time ?? 0
  if (time + 1e-6 < peakTime) return false
  const window = state?.reducedMotion ? Math.min(duration, 0.9) : duration
  return time <= peakTime + window
}
