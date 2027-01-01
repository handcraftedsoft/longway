import {clampMarkerToEdge, projectWorldToScreen, viewProjFromCamera} from './project.js'

function asArray(position) {
  if (!position) return null
  if (Array.isArray(position)) return position
  return [position.x, position.y, position.z]
}

export function ringIsProjectable(ring) {
  const position = asArray(ring)
  if (!position) return false
  return Math.hypot(position[0] || 0, position[1] || 0, position[2] || 0) > 1
}

export function landingMarker(state, context, width, height) {
  const ring = state.landingRing
  // CORE publishes [0,0,0] until the cloud swap. That origin is not a ring.
  if (!ringIsProjectable(ring) || !context?.getCamera) return null
  const camera = context.getCamera()
  if (!camera) return null
  const rendered = asArray(context.toRender ? context.toRender(ring) : ring)
  const viewProj = viewProjFromCamera(camera)
  if (!viewProj) return null
  const projected = projectWorldToScreen(rendered, viewProj, width, height)
  return clampMarkerToEdge(projected, width, height)
}

export function carMarkers(state, context, width, height) {
  if (!state.carRings?.length || state.phase !== 'canopy') return []
  const camera = context.getCamera?.()
  const viewProj = camera && viewProjFromCamera(camera)
  if (!viewProj) return []
  return state.carRings.map(ring => {
    const rendered = asArray(context.toRender ? context.toRender(ring.position) : ring.position)
    const projected = projectWorldToScreen(rendered, viewProj, width, height)
    return {car: ring.car, ...clampMarkerToEdge(projected, width, height)}
  })
}
