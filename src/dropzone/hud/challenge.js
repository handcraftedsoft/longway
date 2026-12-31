// Optional daily landing-accuracy challenge. Shared UTC date seed, local score.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function validChallengeDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false
  const [, y, m, d] = value.match(DATE_RE)
  const year = Number(y), month = Number(m), day = Number(d)
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const utc = Date.UTC(year, month - 1, day)
  const check = new Date(utc)
  return check.getUTCFullYear() === year
    && check.getUTCMonth() === month - 1
    && check.getUTCDate() === day
}

export function utcDateStamp(date = new Date()) {
  return date.toISOString().slice(0, 10)
}

// FNV-1a 32-bit over the UTC date stamp. Same seed for every player that day.
export function challengeSeed(stamp) {
  if (!validChallengeDate(stamp)) return 1
  let hash = 0x811c9dc5
  for (let i = 0; i < stamp.length; i++) {
    hash ^= stamp.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0 || 1
}

// 100 at a perfect landing, 0 at 80 m or farther.
export function landingScore(errorMetres) {
  const error = Math.max(0, Number(errorMetres) || 0)
  if (error >= 80) return 0
  return Math.round(100 * (1 - error / 80) ** 1.15)
}

export function challengeSummary(stamp, errorMetres) {
  if (!validChallengeDate(stamp)) return null
  return {
    date: stamp,
    seed: challengeSeed(stamp),
    error: Math.max(0, Number(errorMetres) || 0),
    score: landingScore(errorMetres)
  }
}
