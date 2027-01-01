// Resolve HUD-owned public assets through the same fingerprint table as media.js.
// CORE owns media.js; this helper stays additive and does not edit that file.

export function hudMediaUrl(path, {
  prod = typeof import.meta !== 'undefined' && !!import.meta.env?.PROD,
  base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/',
  files = typeof __LONGWAY_MEDIA__ === 'undefined' ? {} : __LONGWAY_MEDIA__
} = {}) {
  const prefix = base.endsWith('/') ? base : base + '/'
  if (prod && files[path]?.version) return prefix + 'media/' + files[path].version + '/' + path
  return prefix + path
}

export const CAPSULE_STILL = 'textures/dz-hud-capsule-still.webp'

export function capsuleStillUrl(options) {
  return hudMediaUrl(CAPSULE_STILL, options)
}
