import {GRAPH_WINDOW_S} from './constants.js'

// Rolling telemetry history for the altitude, G and Mach graphs.
export function createHistory(windowSeconds = GRAPH_WINDOW_S) {
  const samples = []
  return {
    samples,
    windowSeconds,
    reset() {
      samples.length = 0
    },
    push(state) {
      const time = state.time || 0
      const last = samples[samples.length - 1]
      if (last && time < last.time) samples.length = 0
      if (last && time === last.time) {
        last.altitude = state.altitude
        last.gForce = state.gForce
        last.mach = state.mach
        last.speed = state.speed
        return samples
      }
      samples.push({
        time,
        altitude: state.altitude || 0,
        gForce: state.gForce ?? 1,
        mach: state.mach || 0,
        speed: state.speed || 0
      })
      const cutoff = time - windowSeconds
      while (samples.length && samples[0].time < cutoff) samples.shift()
      return samples
    },
    series(key) {
      return samples.map(sample => sample[key])
    },
    seed(state) {
      samples.length = 0
      return this.push(state)
    }
  }
}

export function graphY(value, height, min, max) {
  const span = Math.max(1e-6, max - min)
  const y = height - ((value - min) / span) * height
  return Math.max(0, Math.min(height, y))
}

export function graphPath(samples, key, width, height, min, max) {
  if (!samples.length) return ''
  const t0 = samples[0].time
  const t1 = Math.max(t0 + 1e-6, samples[samples.length - 1].time)
  return samples.map((sample, i) => {
    const x = samples.length === 1 ? width : ((sample.time - t0) / (t1 - t0)) * width
    const y = graphY(sample[key], height, min, max)
    return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`
  }).join(' ')
}
