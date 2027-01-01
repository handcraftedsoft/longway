import {CAR_LABELS, DESTINATION_LABELS} from './constants.js'
import {formatLandingError} from './format.js'
import {challengeSummary} from './challenge.js'
import {buildShareUrl} from './share.js'

export const END_CARD_DELAY_MS = 4000

export function endCardShouldShow(state, driveAway = false, elapsedMs = Number.POSITIVE_INFINITY) {
  const ready = !!driveAway || state?.phase === 'driving'
  return ready && elapsedMs >= END_CARD_DELAY_MS
}

export function createEndCard(root, {onReplay, onExport, challengeDate} = {}) {
  const card = document.createElement('aside')
  card.className = 'dz-hud-end'
  card.hidden = true
  card.innerHTML = `
    <h2>DROP COMPLETE</h2>
    <p class="dz-hud-end-copy"></p>
    <div class="row">
      <button type="button" data-act="replay">Replay</button>
      <button type="button" data-act="clip">Download clip</button>
      <button type="button" data-act="link">Copy link</button>
    </div>
  `
  root.append(card)
  const copy = card.querySelector('.dz-hud-end-copy')
  let lastState = null

  card.addEventListener('click', async event => {
    const act = event.target?.dataset?.act
    if (!act || !lastState) return
    if (act === 'replay') onReplay?.()
    if (act === 'clip') onExport?.()
    if (act === 'link') {
      const url = location.origin + buildShareUrl(location.href, {
        destination: lastState.destination,
        car: lastState.chosenCar || lastState.targetCar,
        timeOfDay: lastState.timeOfDay,
        weather: lastState.weather,
        challenge: challengeDate
      })
      try { await navigator.clipboard.writeText(url) } catch { prompt('Copy this link', url) }
    }
  })

  return {
    card,
    update(state, visible) {
      lastState = state
      card.hidden = !visible
      if (!visible) return
      const dest = DESTINATION_LABELS[state.destination] || 'Unknown site'
      const car = CAR_LABELS[state.chosenCar] || 'car'
      const challenge = challengeSummary(challengeDate, state.landingError)
      copy.textContent = `${dest} · ${car} · landing error ${formatLandingError(state.landingError)}`
        + (challenge ? ` · daily score ${challenge.score}` : '')
        + '. Driving stays live.'
    },
    dispose() { card.remove() }
  }
}
