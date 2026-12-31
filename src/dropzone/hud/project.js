// World-to-screen projection for the landing-ring marker.
// Positions are render-space metres, Y-up. Camera looks down local -Z.

export function multiplyPoint(matrix, x, y, z) {
  const e = matrix
  const w = e[3] * x + e[7] * y + e[11] * z + e[15]
  return {
    x: e[0] * x + e[4] * y + e[8] * z + e[12],
    y: e[1] * x + e[5] * y + e[9] * z + e[13],
    z: e[2] * x + e[6] * y + e[10] * z + e[14],
    w
  }
}

export function projectWorldToScreen(world, viewProj, width, height) {
  const clip = multiplyPoint(viewProj, world[0], world[1], world[2])
  if (clip.w <= 1e-6) {
    return {visible: false, x: 0, y: 0, behind: true, ndcZ: clip.z}
  }
  const ndcX = clip.x / clip.w
  const ndcY = clip.y / clip.w
  const ndcZ = clip.z / clip.w
  const x = (ndcX * 0.5 + 0.5) * width
  const y = (-ndcY * 0.5 + 0.5) * height
  // Reversed-Z WebGPU cameras map depth outside the OpenGL [-1, 1] clip.
  // A point in front of the camera is on screen when its NDC xy is inside.
  const onScreen = ndcX >= -1.05 && ndcX <= 1.05 && ndcY >= -1.05 && ndcY <= 1.05
  return {visible: onScreen, x, y, behind: false, ndcX, ndcY, ndcZ}
}

function applyMatrix4(elements, x, y, z) {
  return {
    x: elements[0] * x + elements[4] * y + elements[8] * z + elements[12],
    y: elements[1] * x + elements[5] * y + elements[9] * z + elements[13],
    z: elements[2] * x + elements[6] * y + elements[10] * z + elements[14]
  }
}

// CORE's globeScreen.projectDestination returns a mesh-local Vector3.
// Pixel {x,y} pairs from older mocks still pass through unchanged.
export function projectGlobeDestination(globeScreen, camera, id, width, height) {
  const projected = globeScreen?.projectDestination?.(id)
  if (!projected) return null
  const hasDepth = Number.isFinite(projected.z)
  if (!hasDepth && Number.isFinite(projected.x) && Number.isFinite(projected.y)) {
    return {x: projected.x, y: projected.y, visible: true}
  }
  if (!camera || !Number.isFinite(projected.x) || !Number.isFinite(projected.y) || !hasDepth) return null
  let x = projected.x, y = projected.y, z = projected.z
  const mesh = globeScreen.mesh
  if (mesh?.matrixWorld?.elements) {
    mesh.updateMatrixWorld?.()
    const world = applyMatrix4(mesh.matrixWorld.elements, x, y, z)
    x = world.x
    y = world.y
    z = world.z
  }
  const viewProj = viewProjFromCamera(camera)
  if (!viewProj) return null
  return projectWorldToScreen([x, y, z], viewProj, width, height)
}

export function clampMarkerToEdge(projected, width, height, margin = 36) {
  if (projected.behind) {
    return {x: width * 0.5, y: height - margin, clamped: true, visible: false}
  }
  if (projected.visible) return {...projected, clamped: false}
  const cx = width * 0.5, cy = height * 0.5
  let dx = projected.x - cx, dy = projected.y - cy
  if (projected.behind) dy = Math.abs(dy) || 1
  const ax = (width * 0.5 - margin) / Math.max(1e-6, Math.abs(dx))
  const ay = (height * 0.5 - margin) / Math.max(1e-6, Math.abs(dy))
  const t = Math.min(ax, ay)
  return {
    x: cx + dx * t,
    y: cy + dy * t,
    clamped: true,
    visible: false
  }
}

export function viewProjFromCamera(camera) {
  camera.updateMatrixWorld?.()
  camera.matrixWorldInverse?.copy?.(camera.matrixWorld)?.invert?.()
  const view = camera.matrixWorldInverse?.elements
  const proj = camera.projectionMatrix?.elements
  if (!view || !proj) return null
  const out = new Array(16)
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        proj[row] * view[col * 4] +
        proj[4 + row] * view[col * 4 + 1] +
        proj[8 + row] * view[col * 4 + 2] +
        proj[12 + row] * view[col * 4 + 3]
    }
  }
  return out
}
