import {formatAirspeed, formatAltitude, formatG, formatHeartRate, formatMach, formatTimer} from './format.js'
import {visorEffects} from './visor-state.js'
import {graphY} from './history.js'
import {MACH_FLASH} from './constants.js'

function resizeCanvas(canvas, width, height, dpr) {
  const w = Math.max(1, Math.round(width * dpr))
  const h = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
}

function drawDial(ctx, x, y, r, value, max, label, unit) {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = 'rgba(170, 220, 255, 0.35)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, r, Math.PI * 0.75, Math.PI * 2.25)
  ctx.stroke()
  const t = Math.max(0, Math.min(1, value / max))
  ctx.strokeStyle = '#8fe0ff'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(0, 0, r, Math.PI * 0.75, Math.PI * 0.75 + t * Math.PI * 1.5)
  ctx.stroke()
  ctx.fillStyle = '#e8f6ff'
  ctx.font = '600 22px ui-sans-serif, system-ui'
  ctx.textAlign = 'center'
  ctx.fillText(String(unit), 0, 8)
  ctx.font = '11px ui-sans-serif, system-ui'
  ctx.fillStyle = 'rgba(200, 230, 255, 0.75)'
  ctx.fillText(label, 0, r + 18)
  ctx.restore()
}

function drawGraph(ctx, samples, key, x, y, w, h, min, max, label) {
  const labelH = 16
  const plotH = Math.max(8, h - labelH)
  ctx.save()
  ctx.strokeStyle = 'rgba(160, 210, 255, 0.25)'
  ctx.strokeRect(x, y, w, h)
  ctx.fillStyle = 'rgba(4, 10, 18, 0.55)'
  ctx.fillRect(x, y, w, labelH)
  ctx.fillStyle = 'rgba(220, 240, 255, 0.95)'
  ctx.font = '600 12px ui-sans-serif, system-ui'
  ctx.fillText(label, x + 6, y + 12)
  ctx.translate(x, y + labelH)
  ctx.strokeStyle = '#9be7ff'
  ctx.lineWidth = 2
  if (samples.length === 1) {
    const py = graphY(samples[0][key], plotH, min, max)
    ctx.fillStyle = '#9be7ff'
    ctx.beginPath()
    ctx.arc(w - 4, py, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(0, py)
    ctx.lineTo(w, py)
    ctx.stroke()
  } else if (samples.length > 1) {
    const t0 = samples[0].time
    const t1 = Math.max(t0 + 1e-6, samples[samples.length - 1].time)
    ctx.beginPath()
    samples.forEach((sample, i) => {
      const px = ((sample.time - t0) / (t1 - t0)) * w
      const py = graphY(sample[key], plotH, min, max)
      if (i) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
    })
    ctx.stroke()
  }
  ctx.restore()
}

export function createVisor(container) {
  const canvas = document.createElement('canvas')
  canvas.className = 'dz-hud-visor'
  canvas.setAttribute('aria-hidden', 'true')
  container.append(canvas)
  const ctx = canvas.getContext('2d')
  const scratches = Array.from({length: 18}, (_, i) => ({
    x: (i * 97) % 1000 / 1000,
    y: (i * 53) % 1000 / 1000,
    len: 40 + (i * 17) % 90,
    ang: (i * 0.7) % Math.PI
  }))
  const drops = Array.from({length: 22}, (_, i) => ({
    x: ((i * 67) % 100) / 100,
    y: ((i * 41) % 100) / 100,
    r: 2 + (i % 5),
    v: 0.04 + (i % 7) * 0.01
  }))

  return {
    canvas,
    draw({state, history, marker, subtitle, flash, lookDir, dt}) {
      const width = container.clientWidth || globalThis.innerWidth || 1920
      const height = container.clientHeight || globalThis.innerHeight || 1080
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1)
      resizeCanvas(canvas, width, height, dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      const sun = state.sunDirection || [0, 1, 0]
      const facing = lookDir
        ? Math.max(0, sun[0] * lookDir[0] + sun[1] * lookDir[1] + sun[2] * lookDir[2])
        : 0.4
      const fx = visorEffects(state, facing)

      // Curved visor vignette.
      // Drop Zone integration stub: hud
      // The 0.72 edge crush hid the valley walls under the canopy.
      const gradient = ctx.createRadialGradient(width / 2, height / 2, height * 0.34, width / 2, height / 2, height * 0.78)
      gradient.addColorStop(0, 'rgba(0,0,0,0)')
      gradient.addColorStop(0.78, 'rgba(4,8,14,0.10)')
      gradient.addColorStop(1, 'rgba(0,0,0,0.28)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, width, height)

      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = `rgba(255,255,255,${0.05 + fx.scratches * 0.18})`
      ctx.lineWidth = 1
      for (const scratch of scratches) {
        ctx.beginPath()
        const x = scratch.x * width, y = scratch.y * height
        ctx.moveTo(x, y)
        ctx.lineTo(x + Math.cos(scratch.ang) * scratch.len, y + Math.sin(scratch.ang) * scratch.len)
        ctx.stroke()
      }
      ctx.restore()

      if (fx.droplets) {
        ctx.fillStyle = `rgba(190, 220, 255, ${0.18 + fx.droplets * 0.25})`
        for (const drop of drops) {
          drop.y = (drop.y + drop.v * dt) % 1
          ctx.beginPath()
          ctx.ellipse(drop.x * width, drop.y * height, drop.r, drop.r * 1.6, 0, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      const fog = ctx.createLinearGradient(0, height * 0.62, 0, height)
      fog.addColorStop(0, 'rgba(210, 230, 245, 0)')
      fog.addColorStop(1, `rgba(210, 230, 245, ${fx.condensation})`)
      ctx.fillStyle = fog
      ctx.fillRect(0, height * 0.62, width, height * 0.38)

      if (fx.telemetry) {
        const alt = formatAltitude(state.altitude)
        const spd = formatAirspeed(state.speed)
        drawDial(ctx, width - 250, 120, 54, state.altitude, 40000, 'ALTITUDE', alt.label)
        drawDial(ctx, width - 120, 120, 54, spd.kmh, 1400, 'AIRSPEED', String(spd.kmh))
        drawDial(ctx, width - 250, 270, 54, state.heartRate, 200, 'HEART', formatHeartRate(state.heartRate))
        drawDial(ctx, width - 120, 270, 54, state.gForce, 6, 'G', formatG(state.gForce))
        ctx.fillStyle = '#e8f6ff'
        ctx.font = '600 18px ui-sans-serif, system-ui'
        ctx.fillText('MACH ' + formatMach(state.mach), 36, 48)
        ctx.fillText(formatTimer(state.time), 36, 74)
        ctx.font = '12px ui-sans-serif, system-ui'
        ctx.fillStyle = 'rgba(200,230,255,0.8)'
        ctx.fillText(`${alt.feet.toLocaleString('en-US')} FT`, 36, 96)
        drawGraph(ctx, history, 'altitude', width - 310, height - 250, 270, 58, 0, 40000, 'ALTITUDE')
        drawGraph(ctx, history, 'gForce', width - 310, height - 180, 270, 58, 0, 4, 'G')
        drawGraph(ctx, history, 'mach', width - 310, height - 110, 270, 58, 0, 1.4, 'MACH')
      }

      if (marker) {
        ctx.strokeStyle = marker.clamped ? 'rgba(255, 224, 138, 0.7)' : '#ffe08a'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(marker.x, marker.y, marker.clamped ? 10 : 18, 0, Math.PI * 2)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(marker.x - 26, marker.y)
        ctx.lineTo(marker.x + 26, marker.y)
        ctx.moveTo(marker.x, marker.y - 26)
        ctx.lineTo(marker.x, marker.y + 26)
        ctx.stroke()
      }

      if (flash) {
        ctx.fillStyle = state.reducedMotion ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.82)'
        ctx.font = '700 64px ui-sans-serif, system-ui'
        ctx.textAlign = 'center'
        ctx.fillText('MACH ' + MACH_FLASH.toFixed(2), width / 2, height * 0.42)
        ctx.textAlign = 'left'
      }

      if (subtitle) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)'
        ctx.fillRect(width * 0.18, height * 0.86, width * 0.64, 36)
        ctx.fillStyle = '#f4fbff'
        ctx.font = '16px ui-sans-serif, system-ui'
        ctx.textAlign = 'center'
        ctx.fillText(subtitle, width / 2, height * 0.86 + 24)
        ctx.textAlign = 'left'
      }
    },
    dispose() {
      canvas.remove()
    }
  }
}
