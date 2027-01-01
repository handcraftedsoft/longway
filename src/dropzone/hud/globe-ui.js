import {CAR_LABELS, DESTINATION_LABELS, DESTINATIONS} from './constants.js'

export function createGlobeUi(root, {onSelect, liveCore = false} = {}) {
  const panel = document.createElement('div')
  panel.className = 'dz-hud-globe'
  panel.setAttribute('role', 'group')
  panel.setAttribute('aria-label', 'Choose a landing site')
  const screen = document.createElement('div')
  screen.className = 'dz-hud-globe-screen'
  screen.innerHTML = '<div class="dz-hud-globe-disk" aria-hidden="true"></div><p>DESTINATION</p>'
  // Drop Zone integration stub: core globe
  // Live CORE already draws the destination globe in the cabin, so the
  // CSS disk stays off and the pick buttons remain.
  if (liveCore) screen.hidden = true
  panel.append(screen)
  const row = document.createElement('div')
  row.className = 'dz-hud-dest-row'
  const buttons = DESTINATIONS.map((id, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'dz-hud-dest'
    button.dataset.destination = id
    button.innerHTML = `${DESTINATION_LABELS[id]}<small>${index + 1} · ${id}</small>`
    button.addEventListener('click', () => onSelect?.(id))
    row.append(button)
    return button
  })
  panel.append(row)
  root.append(panel)

  return {
    panel,
    update(state) {
      const picking = !state.destination && (state.phase === 'capsule' || state.phase === 'loading')
      panel.hidden = !picking
      for (const button of buttons) {
        button.classList.toggle('is-hot', state.targetCar && button.dataset.destination === state.destination)
        if (state.targetCar) {
          button.title = CAR_LABELS[state.targetCar] || ''
        }
      }
    },
    project() {
      // Keep the destination row in layout. CORE's projectDestination returns
      // a mesh-local Vector3, and the capsule camera is still being tuned, so
      // pinning buttons to that projection would hide the pick targets.
      for (const button of buttons) {
        button.style.position = ''
        button.style.left = ''
        button.style.top = ''
      }
    },
    dispose() {
      panel.remove()
    }
  }
}
