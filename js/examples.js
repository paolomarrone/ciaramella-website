import { examples, groups, exampleId, fillExamples } from './catalog.js'
import { revision } from './vendor/examples.js'
import { icon } from './icons.js'

const notes = {
  tremolo: 'Set rate to 1 Hz. Turn enabled off and on to pause and resume the volume sweep.',
  sample_hold: 'Set period to 1 for the original drums. Turn it up to 16 and listen to the cymbals.',
  eq3: 'Cut the mids and boost the bass. Change 1000 in the code to move the middle band to another frequency.',
  saw: 'In Spectrum, set frequency to 0.8. Toggle antialiasing and watch the peak near 1.74 kHz.',
  buchla: 'Turn on dry to hear the two continuous oscillators. Switch it off and shorten decay to hear the gate shape each note.',
  synth_mono: 'Keep gate on and change key for legato. Turn up wheel to add vibrato to the detuned oscillators.',
  guitar_rig: 'Switch pedal between overdrive (1), distortion (2) and fuzz (3). Toggle cabinet to hear the speaker filter.',
  auto_wah: 'The harder the pick attack, the higher the filter sweeps. Set sensitivity to zero to control it by hand with position.',
  clipper: 'Switch diodes off to replace the RC circuit and diode pair with tanh. Increase drive and compare the peaks.',
  fx_phaser: 'Mix four allpass stages with the dry signal. Watch the level dip as each notch crosses the 300 Hz test tone.',
  fx_comp: 'Lower threshold to compress the drum peaks. Use attack to let the first few milliseconds through.',
  sidechain: 'A silent pulse ducks the bass on each beat. Shorten release to bring the bass back sooner.',
  fx_eq_3band: 'Sweep peak_cutoff to find a resonance. Cut it with peak_gain and adjust the width in octaves with peak_bw.',
  guitar_pickup: 'The coil and cable form a resonant circuit. Sweep tone from 0 to 0.1 and watch the peak move.',
  spring: 'Each hit sets the pitch of two springs. Lower damping for a longer ring. Change 2.71 in the code to tune the second spring.'
}

const nav = document.querySelector('.chooser')
const select = document.querySelector('.selection select')
const demo = document.querySelector('ciaramella-example')
const ids = Object.values(groups).flat()
fillExamples(select)
select.onchange = () => navigate(path(select.value))
for (const [title, ids] of Object.entries(groups)) {
  const section = document.createElement('h3')
  section.textContent = title
  nav.append(section)
  for (const id of ids) {
    const link = document.createElement('a')
    link.href = path(id)
    link.textContent = examples[id].title
    nav.append(link)
  }
}

function path(id) {
  return '/examples/' + id + '/'
}

function navigate(url) {
  if (location.pathname === url) return
  history.pushState(null, '', url)
  show()
}

// Keep normal link behaviour for opening a demo in another tab.
document.querySelector('.docs').onclick = event => {
  const link = event.target.closest('.chooser a, a.next')
  if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(link.pathname)
}

function show() {
  const hash = exampleId(location.hash.slice(1))
  if (Object.hasOwn(examples, hash) && !ids.includes(hash))
    return location.replace('webide.html#example=' + hash)
  if (ids.includes(hash)) history.replaceState(null, '', path(hash))

  const id = ids.find(id => location.pathname.startsWith(path(id))) || ids[0]
  const example = examples[id]
  document.title = (location.pathname === '/examples.html' ? 'Examples' : example.title) + ' · Ciaramella'
  const next = ids[(ids.indexOf(id) + 1) % ids.length]
  for (const link of nav.querySelectorAll('a'))
    link.setAttribute('aria-current', link.pathname === path(id) ? 'location' : 'false')
  select.value = id
  document.querySelector('.selection h2').textContent = example.title
  document.querySelector('.description').textContent = notes[id]
  const source = document.querySelector('.source')
  source.hidden = !revision
  if (revision) source.href = `https://github.com/paolomarrone/Zampogna/blob/${revision}/examples/${example.filename}`
  for (const note of document.querySelectorAll('[data-examples]'))
    note.hidden = !note.dataset.examples.split(' ').includes(id)
  const link = document.querySelector('.next')
  link.href = path(next)
  link.innerHTML = examples[next].title + icon('arrow')
  demo.load(example)
}
window.addEventListener('popstate', show)
show()
