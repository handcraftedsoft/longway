import {EXPORT_DT} from './constants.js'

// Convert a variable display delta into a whole number of 24 fps steps.
// The HUD demo uses this so a 60 Hz screen cannot run the chapter fast.
export function takeFixedSteps(accumulator, dt, stepDt = EXPORT_DT, maxSteps = 6) {
  let acc = Math.max(0, accumulator || 0) + Math.max(0, dt || 0)
  let steps = 0
  const step = stepDt > 0 ? stepDt : EXPORT_DT
  while (acc + 1e-9 >= step && steps < maxSteps) {
    acc -= step
    steps += 1
  }
  if (steps >= maxSteps) acc = 0
  return {accumulator: acc, steps}
}
