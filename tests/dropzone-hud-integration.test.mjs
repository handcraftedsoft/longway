import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createDropZoneSimulation, SIM_DT} from '../src/dropzone/core/simulation.js'
import {createHud} from '../src/dropzone/hud/index.js'

function installDom() {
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
        classList: {add() {}, remove() {}, toggle() {}, contains() { return false }},
        setAttribute() {}, append() {}, remove() {}, addEventListener() {},
        querySelector() { return {textContent: '', addEventListener() {}} },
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
  return container
}

test('createHud reads live CORE simulation state from capsule through hatch', async () => {
  const container = installDom()
  const sim = createDropZoneSimulation({destination: null, car: 'targa'})
  const commands = []
  try {
    const hud = await createHud({
      bus: sim.bus,
      container,
      input: command => { commands.push(command); sim.input(command) },
      getCamera: () => null,
      globeScreen: {mesh: null, projectDestination() { return {x: 0, y: 0, z: 0.1} }},
      audio: {muted: false}
    })
    sim.markReady('capsule')
    hud.update(SIM_DT, sim.getState())
    assert.equal(sim.getState().phase, 'capsule')
    assert.equal(sim.getState().destination, null)
    sim.input({type: 'select-destination', destination: 'nz'})
    hud.update(SIM_DT, sim.getState())
    hud.render({state: sim.getState()})
    assert.equal(sim.getState().destination, 'nz')
    assert.equal(sim.getState().phase, 'hatch')
    assert.ok(sim.getState().altitude > 30000)
    hud.seek(sim.getState().time, sim.getState())
    hud.dispose()
    assert.equal(commands.some(command => command.type === 'configure'), false)
  } finally {
    delete globalThis.document
    delete globalThis.window
    delete globalThis.matchMedia
    delete globalThis.getComputedStyle
  }
})

test('createHud skips the destination callout when the site is already chosen', async () => {
  const container = installDom()
  const sim = createDropZoneSimulation({destination: 'nz', car: 'targa'})
  const lines = []
  const stop = sim.bus.on('voice', payload => {
    if (payload?.active && payload.text) lines.push(payload.text)
  })
  try {
    const hud = await createHud({
      bus: sim.bus,
      container,
      input: command => sim.input(command),
      getCamera: () => null,
      globeScreen: {mesh: null, projectDestination() { return {x: 0, y: 0, z: 0.1} }},
      audio: {muted: true}
    })
    sim.markReady('capsule')
    hud.update(SIM_DT, sim.getState())
    await Promise.resolve()
    assert.equal(sim.getState().destination, 'nz')
    assert.equal(sim.getState().phase, 'hatch')
    assert.equal(lines.some(text => /choose a landing site/i.test(text)), false)
    hud.dispose()
  } finally {
    stop?.()
    delete globalThis.document
    delete globalThis.window
    delete globalThis.matchMedia
    delete globalThis.getComputedStyle
  }
})
