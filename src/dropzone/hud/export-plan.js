import {EXPORT_DT, EXPORT_FPS, EXPORT_HEIGHT, EXPORT_WIDTH} from './constants.js'

export function exportFrameCount(durationSeconds) {
  const duration = Math.max(0, durationSeconds || 0)
  return Math.max(1, Math.round(duration * EXPORT_FPS))
}

export function exportFrameTimes(durationSeconds) {
  const count = exportFrameCount(durationSeconds)
  return Array.from({length: count}, (_, i) => i * EXPORT_DT)
}

export function exportSpec() {
  return {
    fps: EXPORT_FPS,
    dt: EXPORT_DT,
    width: EXPORT_WIDTH,
    height: EXPORT_HEIGHT,
    mimeType: 'video/mp4; codecs="avc1.42E01E"',
    fallbackMimeType: 'video/webm; codecs="vp9"'
  }
}

export function pickExportMime(isTypeSupported) {
  const spec = exportSpec()
  if (typeof isTypeSupported === 'function') {
    if (isTypeSupported(spec.mimeType)) return {mimeType: spec.mimeType, label: 'MP4/H.264'}
    if (isTypeSupported(spec.fallbackMimeType)) return {mimeType: spec.fallbackMimeType, label: 'WebM/VP9'}
    if (isTypeSupported('video/webm')) return {mimeType: 'video/webm', label: 'WebM'}
  }
  return {mimeType: spec.fallbackMimeType, label: 'WebM/VP9'}
}
