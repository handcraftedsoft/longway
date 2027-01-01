import {EXPORT_HEIGHT, EXPORT_WIDTH} from './constants.js'

// Sample a sparse grid so a blank WebGPU readback can be detected cheaply.
export function pixelsAreBlank(data, maxChannel = 8) {
  if (!data?.length) return true
  for (let i = 0; i < data.length; i += 16) {
    if (data[i] > maxChannel || data[i + 1] > maxChannel || data[i + 2] > maxChannel) {
      return false
    }
  }
  return true
}

export async function waitForRenderer(renderer) {
  const queue = renderer?.backend?.device?.queue
  if (queue?.onSubmittedWorkDone) {
    try { await queue.onSubmittedWorkDone() } catch { /* Device may already be lost. */ }
    return
  }
  renderer?.getContext?.()?.finish?.()
}

async function bitmapFromCanvas(canvas) {
  if (!canvas?.toBlob) return null
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return null
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob)
  return null
}

function drawCover(ctx, source, width, height) {
  if (!source) return
  ctx.drawImage(source, 0, 0, width, height)
}

// Composite the world canvas and visor into a 1920×1080 capture frame.
// WebGPU canvases can read back blank if the snapshot lands before the
// submitted work is done, so this waits for the GPU and retries once.
export async function snapshotHudFrame({
  worldCanvas,
  visorCanvas,
  renderer,
  width = EXPORT_WIDTH,
  height = EXPORT_HEIGHT
} = {}) {
  const copy = document.createElement('canvas')
  copy.width = width
  copy.height = height
  const ctx = copy.getContext('2d')

  const paint = async () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    drawCover(ctx, worldCanvas, width, height)
    const probe = ctx.getImageData(0, 0, Math.min(64, width), Math.min(36, height)).data
    if (pixelsAreBlank(probe) && worldCanvas) {
      const bitmap = await bitmapFromCanvas(worldCanvas)
      if (bitmap) {
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, width, height)
        drawCover(ctx, bitmap, width, height)
        bitmap.close?.()
      }
    }
    drawCover(ctx, visorCanvas, width, height)
  }

  await waitForRenderer(renderer)
  await paint()
  const check = ctx.getImageData(0, 0, Math.min(64, width), Math.min(36, height)).data
  if (pixelsAreBlank(check)) {
    await waitForRenderer(renderer)
    await paint()
  }
  return copy
}
