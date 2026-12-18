import { icon } from './icons.js'
import { loopGroups } from './loops.js'

const player = new Audio()
player.loop = true
const error = document.createElement('p')
error.setAttribute('role', 'alert')
let current

function stop() {
  player.pause()
  current?.setAttribute('aria-pressed', 'false')
  current = null
}

async function preview(button, track) {
  const playing = button === current
  stop()
  if (playing) return
  error.remove()
  current = button
  button.setAttribute('aria-pressed', 'true')
  player.src = track.url
  try {
    await player.play()
  } catch (e) {
    if (e.name === 'AbortError' || button !== current) return
    stop()
    error.textContent = 'Could not play ' + track.title + '.'
    button.closest('.track').after(error)
  }
}

for (const [label, tracks] of Object.entries(loopGroups)) {
  const section = document.createElement('article')
  section.id = label.toLowerCase().replace(/[^a-z]+/g, '-')
  section.innerHTML = `<h2>${label}</h2>`
  for (const track of tracks) {
    const [license, url] = track.license
    const row = document.createElement('div')
    row.className = 'track'
    row.innerHTML = `
      <button aria-label="Preview ${track.title}" aria-pressed="false">${icon('play')}${icon('stop')}</button>
      <a href="${track.source}">${track.title}</a>
      <span>${track.artist}</span>
      <a href="${url}">${license}</a>`
    const button = row.querySelector('button')
    button.onclick = () => preview(button, track)
    section.append(row)
  }
  document.querySelector('.tracks').append(section)
}
window.addEventListener('pagehide', stop)
