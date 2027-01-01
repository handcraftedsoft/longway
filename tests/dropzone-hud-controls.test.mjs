import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  destinationFromKey, gamepadAxes, isHudUiTarget, lookDeltaFromPointer, steerFromKeys,
  steerFromTouch, touchRole
} from '../src/dropzone/hud/controls-map.js'
import {createHud} from '../src/dropzone/hud/index.js'
import {createMockChapter} from '../src/dropzone/hud/mock-contract.js'

test('Keyboard steer uses +x right and +y forward, independent of look deltas', () => {
  assert.deepEqual(steerFromKeys(['KeyD', 'KeyW']), [1, 1])
  assert.deepEqual(steerFromKeys(['ArrowLeft', 'ArrowDown']), [-1, -1])
  assert.deepEqual(steerFromKeys(['KeyA', 'KeyD']), [0, 0])
  const look = lookDeltaFromPointer(10, 8, 0.1)
  assert.equal(look.dx, 1)
  assert.equal(look.dy, -0.8)
})

test('Touch layout keeps steer on the left and look on the right', () => {
  assert.equal(touchRole(10, 1000), 'steer')
  assert.equal(touchRole(900, 1000), 'look')
  assert.equal(touchRole(500, 1000), 'none')
  const [x, y] = steerFromTouch(100, 100, 140, 60, 80)
  assert.ok(x > 0)
  assert.ok(y > 0)
})

test('HUD buttons are not treated as look or steer surfaces', () => {
  const button = {closest(selector) { return selector.includes('button') ? button : null }}
  const canvas = {closest() { return null }}
  assert.equal(isHudUiTarget(button), true)
  assert.equal(isHudUiTarget(canvas), false)
  assert.equal(isHudUiTarget(null), false)
})

test('Destination hotkeys and gamepad axes stay mapped', () => {
  assert.equal(destinationFromKey('Digit1'), 'nz')
  assert.equal(destinationFromKey('Digit2'), 'lakes')
  assert.equal(destinationFromKey('Digit3'), 'dolomites')
  assert.equal(destinationFromKey('KeyQ'), null)
  const axes = gamepadAxes({axes: [0.5, -0.4, 0.2, 0.3], buttons: [{}, {}, {}, {}, {}, {}, {}, {}, {pressed: false}, {pressed: true}]})
  assert.ok(axes.steer[0] > 0)
  assert.ok(axes.steer[1] > 0)
  assert.equal(axes.pause, true)
})

test('createHud is the module entry and can attach to a mock bus', async () => {
  const chapter = createMockChapter()
  const commands = []
  const container = {
    clientWidth: 1920,
    clientHeight: 1080,
    style: {},
    append() {},
    addEventListener() {},
    getBoundingClientRect() { return {left: 0, top: 0, width: 1920, height: 1080} },
    setPointerCapture() {}
  }
  globalThis.document = {
    createElement(tag) {
      return {
        tag, className: '', style: {}, hidden: false, dataset: {}, innerHTML: '',
        classList: {add() {}, remove() {}, toggle() {}},
        setAttribute() {}, append() {}, remove() {}, addEventListener() {},
        querySelector() { return {textContent: ''} },
        getContext() {
          return {
            setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {},
            arc() {}, stroke() {}, fill() {}, fillText() {}, strokeRect() {},
            save() {}, restore() {}, translate() {}, moveTo() {}, lineTo() {},
            ellipse() {}, createRadialGradient() { return {addColorStop() {}} },
            createLinearGradient() { return {addColorStop() {}} },
            strokeStyle: '', fillStyle: '', lineWidth: 1, font: '', textAlign: '',
            globalCompositeOperation: ''
          }
        }
      }
    },
    body: container,
    head: {append() {}},
    hidden: false,
    getElementById() { return null },
    addEventListener() {}
  }
  globalThis.window = Object.assign(new EventTarget(), {
    addEventListener() {},
    matchMedia: undefined
  })
  globalThis.matchMedia = () => ({matches: false})
  globalThis.getComputedStyle = () => ({position: 'relative'})
  globalThis.performance = globalThis.performance || {now: () => 0}
  try {
    const hud = await createHud({
      bus: chapter.bus,
      container,
      input: command => { commands.push(command); chapter.input(command) },
      getCamera: () => null,
      audio: {muted: false}
    })
    hud.update(1 / 24, chapter.getState())
    hud.seek(0, chapter.getState())
    hud.dispose()
    assert.equal(typeof hud.update, 'function')
    assert.equal(typeof hud.dispose, 'function')
  } finally {
    delete globalThis.document
    delete globalThis.window
    delete globalThis.matchMedia
    delete globalThis.getComputedStyle
  }
})
