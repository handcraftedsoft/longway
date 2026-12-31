import {exportFrameTimes, exportSpec, pickExportMime} from './export-plan.js'
import {muxAvcMp4} from './mp4-mux.js'

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function copyChunk(chunk) {
  const data = new Uint8Array(chunk.byteLength)
  chunk.copyTo(data)
  return data
}

async function encodeWithWebCodecs({seek, step, captureFrame, duration}) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null
  const spec = exportSpec()
  const times = exportFrameTimes(duration)
  const codecs = ['avc1.420028', 'avc1.4d0028', 'avc1.640028', 'avc1.42001f']
  let config = null
  for (const codec of codecs) {
    const candidate = {
      codec,
      width: spec.width,
      height: spec.height,
      bitrate: 8_000_000,
      framerate: spec.fps,
      avc: {format: 'avc'}
    }
    try {
      const support = await VideoEncoder.isConfigSupported(candidate)
      if (support?.supported) {
        config = support.config || candidate
        break
      }
    } catch {
      // Try the next AVC profile.
    }
  }
  if (!config) return null

  const samples = []
  let description = null
  let encoderError = null
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      if (meta?.decoderConfig?.description && !description) {
        description = meta.decoderConfig.description
      }
      samples.push({
        data: copyChunk(chunk),
        key: chunk.type === 'key'
      })
    },
    error(error) {
      encoderError = error
    }
  })
  encoder.configure(config)

  try {
    // Seek only after the encoder is ready so the first snapshot is not
    // taken from a stale or discarded WebGPU canvas.
    await seek(0)
    for (let i = 0; i < times.length; i++) {
      if (i) await step(spec.dt)
      const frameSource = await captureFrame(times[i])
      const frame = new VideoFrame(frameSource, {
        timestamp: Math.round(times[i] * 1e6),
        duration: Math.round(spec.dt * 1e6)
      })
      encoder.encode(frame, {keyFrame: i % spec.fps === 0})
      frame.close()
    }
    await encoder.flush()
  } finally {
    encoder.close()
  }
  if (encoderError) throw encoderError
  if (!description || samples.length !== times.length) return null
  const bytes = muxAvcMp4({
    description,
    samples,
    width: spec.width,
    height: spec.height,
    fps: spec.fps
  })
  return {
    blob: new Blob([bytes], {type: 'video/mp4'}),
    label: 'MP4/H.264',
    frames: times.length,
    fps: spec.fps,
    codec: 'webcodecs'
  }
}

async function encodeWithMediaRecorder({seek, step, captureFrame, duration}) {
  if (typeof MediaRecorder !== 'function') {
    throw new Error('This browser cannot encode a clip')
  }
  const spec = exportSpec()
  const times = exportFrameTimes(duration)
  const mime = pickExportMime(type => MediaRecorder.isTypeSupported(type))
  const canvas = document.createElement('canvas')
  canvas.width = spec.width
  canvas.height = spec.height
  const ctx = canvas.getContext('2d')
  const stream = canvas.captureStream(spec.fps)
  const recorder = new MediaRecorder(stream, {mimeType: mime.mimeType})
  const parts = []
  recorder.ondataavailable = event => { if (event.data?.size) parts.push(event.data) }
  const stopped = new Promise(resolve => { recorder.onstop = resolve })
  recorder.start()
  await seek(0)
  for (let i = 0; i < times.length; i++) {
    if (i) await step(spec.dt)
    const frame = await captureFrame(times[i])
    ctx.drawImage(frame, 0, 0, spec.width, spec.height)
    await wait(spec.dt * 1000)
  }
  recorder.stop()
  await stopped
  const blob = new Blob(parts, {type: mime.mimeType})
  return {blob, label: mime.label, frames: times.length, fps: spec.fps, codec: 'mediarecorder'}
}

// Collect frames with seek/step at 1/24 s. Prefer WebCodecs H.264 in an MP4;
// fall back to MediaRecorder when the encoder or mux path is unavailable.
export async function exportDeterministicClip({
  seek,
  step,
  captureFrame,
  duration = 12,
  filename = 'drop-zone-clip'
} = {}) {
  if (typeof seek !== 'function' || typeof step !== 'function' || typeof captureFrame !== 'function') {
    throw new Error('Clip export needs seek, step and captureFrame')
  }
  let result = null
  try {
    result = await encodeWithWebCodecs({seek, step, captureFrame, duration})
  } catch {
    result = null
  }
  if (!result) result = await encodeWithMediaRecorder({seek, step, captureFrame, duration})
  const ext = result.blob.type.includes('mp4') ? 'mp4' : 'webm'
  if (typeof document !== 'undefined') downloadBlob(result.blob, `${filename}.${ext}`)
  return result
}
