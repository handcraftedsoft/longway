import {CAR_LABELS, DESTINATION_LABELS, DESTINATIONS} from './constants.js'

export function createGlobeUi(root, {onSelect} = {}) {
  const panel = document.createElement('div')
  panel.className = 'dz-hud-globe'
  panel.setAttribute('role', 'group')
  panel.setAttribute('aria-label', 'Choose a landing site')
  const screen = document.createElement('div')
  screen.className = 'dz-hud-globe-screen'
  screen.innerHTML = '<div class="dz-hud-globe-disk" aria-hidden="true"></div><p>DESTINATION</p>'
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
    project(globeScreen, camera, width, height) {
      if (!globeScreen?.projectDestination || !camera) return
      for (const button of buttons) {
        const projected = globeScreen.projectDestination(button.dataset.destination)
        if (!projected) continue
        button.style.position = 'absolute'
        button.style.left = `${projected.x ?? width / 2}px`
        button.style.top = `${projected.y ?? height / 2}px`
      }
    },
    dispose() {
      panel.remove()
    }
  }
}
