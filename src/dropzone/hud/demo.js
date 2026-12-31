/**
 * Standalone HUD demo. Runs against the documented mock chapter so this
 * stream can be verified before CORE merges. Not used by the driving game.
 */
import * as THREE from 'three/webgpu'
import {createHud} from './index.js'
import {createMockChapter} from './mock-contract.js'
import {parseShareParams} from './share.js'
import {takeFixedSteps} from './cadence.js'
import {waitForRenderer} from './capture-frame.js'
import {EXPORT_DT} from './constants.js'

const canvas = document.querySelector('#view')
const stage = document.querySelector('#stage')
const boot = document.querySelector('#boot')

async function createRenderer() {
  try {
    const renderer = new THREE.WebGPURenderer({canvas, antialias: true, preserveDrawingBuffer: true})
    await renderer.init()
    return renderer
  } catch (error) {
    console.warn('WebGPU unavailable for the HUD demo, using WebGL.', error)
    const {WebGLRenderer} = await import('three')
    return new WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true})
  }
}

const renderer = await createRenderer()
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1))
renderer.setSize(stage.clientWidth, stage.clientHeight, false)

const scene = new THREE.Scene()
scene.background = new THREE.Color('#050814')
const camera = new THREE.PerspectiveCamera(68, stage.clientWidth / stage.clientHeight, 1, 12_000_000)
camera.position.set(0, 39000, 8)

const earth = new THREE.Mesh(
  new THREE.SphereGeometry(6371000, 64, 48),
  new THREE.MeshStandardMaterial({color: '#1d4f86', roughness: 0.92, metalness: 0.02})
)
earth.position.set(0, -6371000 + 720, 0)
scene.add(earth)

const sun = new THREE.DirectionalLight('#fff4d8', 3.2)
sun.position.set(0.35, 0.82, 0.45)
scene.add(sun)
scene.add(new THREE.AmbientLight('#8fb4d8', 0.18))

const ring = new THREE.Mesh(
  new THREE.TorusGeometry(18, 0.6, 10, 48),
  new THREE.MeshBasicMaterial({color: '#ffe08a'})
)
ring.rotation.x = Math.PI / 2
scene.add(ring)

const share = parseShareParams(location.search)
const chapter = createMockChapter({share})
if (share.destination) chapter.input({type: 'select-destination', destination: share.destination})

let captureActive = false
let hud = null

async function present() {
  const state = chapter.getState()
  drawWorld(state)
  hud?.update(0, state)
  renderer.render(scene, camera)
  hud?.render()
  await waitForRenderer(renderer)
}

const context = {
  bus: chapter.bus,
  renderer,
  scene,
  camera,
  container: stage,
  input(command) { chapter.input(command) },
  toRender(position) {
    const p = chapter.toRender(position)
    return new THREE.Vector3(p[0], p[1], p[2])
  },
  getScene: () => scene,
  getCamera: () => camera,
  beginCapture() { captureActive = true },
  endCapture() { captureActive = false },
  async seek(time) {
    captureActive = true
    await chapter.seek(time)
    hud?.seek(time, chapter.getState())
    await present()
  },
  async step(dt) {
    captureActive = true
    chapter.step(dt)
    await present()
  },
  audio: {context: null, effects: null, voice: null, capture: null, muted: false}
}

function drawWorld(state) {
  const [px, py, pz] = state.playerPosition
  camera.position.set(px, py, pz + 8)
  const target = state.landingRing || [px, Math.max(0, py - 12000), pz - 4000]
  const rendered = chapter.toRender(target)
  camera.lookAt(rendered[0], rendered[1], rendered[2])
  camera.rotateY(state.look[0])
  camera.rotateX(state.look[1])
  if (state.landingRing) {
    const p = chapter.toRender(state.landingRing)
    ring.position.set(p[0], p[1], p[2])
    ring.visible = py < 4000
  } else ring.visible = false
  const navy = Math.min(1, Math.max(0, (12000 - state.altitude) / 12000))
  scene.background = new THREE.Color().setRGB(0.02 + navy * 0.18, 0.03 + navy * 0.28, 0.08 + navy * 0.45)
}

hud = await createHud(context)
boot?.remove()

let last = performance.now()
let accumulator = 0
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  const capturing = captureActive
  if (!capturing) {
    const cadence = takeFixedSteps(accumulator, dt, EXPORT_DT)
    accumulator = cadence.accumulator
    for (let i = 0; i < cadence.steps; i++) {
      if (!chapter.getState().paused) chapter.step(EXPORT_DT)
    }
  }
  const state = chapter.getState()
  drawWorld(state)
  try {
    hud.update(state.paused || capturing ? 0 : EXPORT_DT, state)
  } catch (error) {
    console.error('HUD update failed', error)
  }
  renderer.render(scene, camera)
  try {
    hud.render()
  } catch (error) {
    console.error('HUD render failed', error)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

addEventListener('resize', () => {
  const w = stage.clientWidth, h = stage.clientHeight
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h, false)
})

window.dropZoneHudDemo = {chapter, hud, context}
