const FEET = 3.280839895
const MPH = 2.236936292
const KMH = 3.6

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function formatAltitude(metres) {
  const m = Math.max(0, metres || 0)
  return {
    metres: Math.round(m),
    feet: Math.round(m * FEET),
    label: Math.round(m).toLocaleString('en-US')
  }
}

export function formatAirspeed(metresPerSecond) {
  const v = Math.max(0, metresPerSecond || 0)
  return {
    kmh: Math.round(v * KMH),
    mph: Math.round(v * MPH),
    ms: v
  }
}

export function formatMach(mach) {
  return (Math.max(0, mach || 0)).toFixed(2)
}

export function formatG(gForce) {
  return (Number.isFinite(gForce) ? gForce : 1).toFixed(2)
}

export function formatHeartRate(bpm) {
  return String(Math.round(clamp(bpm || 0, 0, 240)))
}

export function formatTimer(seconds) {
  const t = Math.max(0, seconds || 0)
  const m = Math.floor(t / 60)
  const s = t - m * 60
  const whole = Math.floor(s)
  const ms = Math.floor((s - whole) * 1000)
  return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`
}

export function formatLandingError(metres) {
  if (metres == null || !Number.isFinite(metres)) return '—'
  return `${metres.toFixed(1)} m`
}
