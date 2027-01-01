import {LIVE_VOICE_ENDPOINT, LIVE_VOICE_TIMEOUT_MS} from './constants.js'
import {hudMediaUrl} from './assets.js'

// Live Grok voice stays on the server. The client never holds an API key.
export async function requestLiveVoice(line, {
  fetchImpl = globalThis.fetch,
  endpoint = LIVE_VOICE_ENDPOINT,
  timeoutMs = LIVE_VOICE_TIMEOUT_MS
} = {}) {
  if (!line || typeof fetchImpl !== 'function') return null
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = setTimeout(() => controller?.abort(), timeoutMs)
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({lineId: line.id, text: line.text}),
      signal: controller?.signal
    })
    if (!response?.ok) return null
    const type = response.headers?.get?.('content-type') || ''
    if (type.includes('application/json')) {
      const body = await response.json()
      return body?.audioUrl || null
    }
    return await response.blob()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function subtitleHoldMs(text) {
  return Math.max(2400, Math.min(6500, 900 + String(text || '').length * 55))
}

export function createVoicePlayer({bus, audio, muted = () => false, holdMs} = {}) {
  let current = null
  let subtitle = ''
  let unlocked = false
  let liveAvailable = true
  let speakGen = 0
  const cache = new Map()

  const emit = (active, line) => {
    bus?.emit('voice', {active, lineId: line?.id || null, text: line?.text || ''})
  }

  async function loadFallback(line) {
    if (cache.has(line.file)) return cache.get(line.file)
    const url = hudMediaUrl(line.file)
    cache.set(line.file, url)
    return url
  }

  async function playUrl(url) {
    if (muted() || !url) return
    const AudioCtor = globalThis.Audio
    if (!AudioCtor) return
    const element = new AudioCtor(typeof url === 'string' ? url : URL.createObjectURL(url))
    element.crossOrigin = 'anonymous'
    const voiceGain = audio?.voice
    if (audio?.context && voiceGain && audio.context.createMediaElementSource) {
      try {
        const source = audio.context.createMediaElementSource(element)
        source.connect(voiceGain)
      } catch {
        // Element may already be connected; fall through to default output.
      }
    }
    current = element
    const played = await Promise.race([
      element.play().then(() => true).catch(() => false),
      new Promise(resolve => setTimeout(() => resolve(false), 700))
    ])
    if (!played) return
    await new Promise(resolve => {
      const done = () => resolve()
      element.onended = done
      element.onerror = done
      const durationMs = Number.isFinite(element.duration) && element.duration > 0
        ? Math.min(6000, element.duration * 1000 + 250)
        : 3500
      setTimeout(done, durationMs)
    })
  }

  return {
    get subtitle() { return subtitle },
    unlock() { unlocked = true },
    async speak(line) {
      if (!line) return
      const gen = ++speakGen
      subtitle = line.text
      emit(true, line)
      const started = Date.now()
      const minHold = holdMs ?? subtitleHoldMs(line.text)
      try {
        if (unlocked && !muted()) {
          const live = liveAvailable ? await requestLiveVoice(line) : null
          if (live) await playUrl(live)
          else {
            liveAvailable = false
            await playUrl(await loadFallback(line))
          }
        }
      } finally {
        const remain = minHold - (Date.now() - started)
        if (gen === speakGen && remain > 0) {
          await new Promise(resolve => setTimeout(resolve, remain))
        }
        if (gen !== speakGen) return
        subtitle = ''
        emit(false, line)
        current = null
      }
    },
    stop() {
      speakGen += 1
      current?.pause?.()
      current = null
      subtitle = ''
    },
    dispose() {
      this.stop()
      cache.clear()
    }
  }
}
