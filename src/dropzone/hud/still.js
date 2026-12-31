import {capsuleStillUrl} from './assets.js'

export function createStill(root) {
  const image = document.createElement('img')
  image.className = 'dz-hud-still'
  image.alt = ''
  image.decoding = 'async'
  image.src = capsuleStillUrl()
  root.append(image)
  let hidden = false
  return {
    image,
    show() {
      hidden = false
      image.classList.remove('is-gone')
    },
    crossfade() {
      if (hidden) return
      hidden = true
      image.classList.add('is-gone')
    },
    dispose() { image.remove() }
  }
}
