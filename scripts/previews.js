import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { examples, groups } from '../js/catalog.js'
import { graphs } from '../js/compiler.js'
import { diagram } from '../js/diagram.js'
import { overview } from '../js/layout.js'
import { svg } from '../js/components/graph-svg.js'
import { wavePath } from '../js/wave.js'

const origin = 'https://ciaramella.lallero.dev'
const pages = {
  index: ['Ciaramella', 'A declarative language for audio DSP. Edit a filter and hear it in the browser.'],
  learn: ['A tour of Ciaramella', 'Build a filter, add feedback and listen to each change as you go.'],
  reference: ['Reference', 'Ciaramella syntax, signal rates and Zampogna compiler options.'],
  library: ['DSP library', 'Try Ciaramella filters, oscillators and wave digital circuits in the browser.'],
  examples: ['Examples', 'Play and edit synths, guitar pedals and physical models in Ciaramella.'],
  webide: ['Playground', 'Write Ciaramella, listen to the result and inspect the generated code.'],
  papers: ['Research', 'Papers on the Ciaramella language, its compiler and real-time audio DSP.'],
  music: ['Music credits', 'Meet the artists behind the loops in the Ciaramella Playground.']
}

const descriptions = {
  tremolo: 'Modulate the volume of a loop and hear what happens when you pause the LFO.',
  sample_hold: 'Lower the sample rate of a drum break and listen to the cymbals.',
  eq3: 'Shape the lows, mids and highs of a loop and watch the frequency response.',
  saw: 'Switch antialiasing on and off and spot the difference in the spectrum.',
  buchla: 'Hear two oscillators pulse through a model of the Buchla lowpass-gate.',
  synth_mono: 'Play legato on a bass synth with two detuned oscillators and vibrato.',
  guitar_rig: 'Switch between overdrive, distortion and fuzz on a clean guitar recording.',
  auto_wah: 'Use the attack of each guitar note to sweep a resonant filter.',
  clipper: 'Compare a pair of diodes with a tanh waveshaper on the same guitar riff.',
  fx_phaser: 'Sweep four allpass filters and hear the notches move through a loop.',
  fx_comp: 'Shape a drum break by changing the attack and release of a compressor.',
  sidechain: 'Use a silent kick to duck the bass on every beat.',
  fx_eq_3band: 'Find a resonance with a sweeping peak, then cut it with a parametric EQ.',
  guitar_pickup: 'Tune the resonance of a guitar pickup and cable in a wave digital model.',
  spring: 'Strike two virtual springs. Change their tuning and listen to the decay.'
}

function escape(text) {
  return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
}

function page(html, path, id, title, description) {
  const head = `<meta property="og:type" content="website">
<meta property="og:site_name" content="Ciaramella">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${origin}/${path}">
<meta property="og:image" content="${origin}/assets/previews/${id}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">`
  return html.replace(/<\/title>(?:\n<meta (?:property="og:|name="twitter:card").*>)*/, () => '</title>\n' + head)
}

function graph(example) {
  const scene = overview(diagram(graphs(example)).items)
  for (const n of scene.nodes)
    if (n.control) n.reading = example.values[n.control]
  return `<svg viewBox="-6 -6 ${scene.width + 12} ${scene.height + 12}">${svg(scene)}</svg>`
}

function wave(a) {
  const paths = Array.from({ length: 44 }, (_, i) => `<path d="${wavePath(a, i / 43)}"/>`)
  return `<svg class="wave" viewBox="0 0 600 270" preserveAspectRatio="none">${paths.join('')}</svg>`
}

const tmp = mkdtempSync(tmpdir() + '/ciaramella-')
function image(id, title, art) {
  const html = `<!doctype html>
<html lang="en" data-theme="dark">
<meta charset="utf-8">
<base href="${new URL('../', import.meta.url)}">
<link rel="stylesheet" href="css/main.css">
<link rel="stylesheet" href="css/diagram.css">
<link rel="stylesheet" href="scripts/preview.css">
<body class="${id === 'index' ? 'home' : ''}">
<header class="brand"><img src="assets/images/logo.svg" alt="">Ciaramella</header>
<h1>${id === 'index' ? 'A declarative language for audio DSP.' : escape(title)}</h1>
${art}`
  const file = tmp + '/preview.html'
  writeFileSync(file, html)
  execFileSync(process.env.CHROME || 'chromium', [
    '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
    '--user-data-dir=' + tmp + '/profile', '--window-size=1200,630', '--force-device-scale-factor=1',
    '--screenshot=assets/previews/' + id + '.png', pathToFileURL(file).href
  ], { stdio: 'pipe' })
  console.log(id)
}

try {
  mkdirSync('assets/previews', { recursive: true })
  let a = 0.1
  for (const [id, [title, description]] of Object.entries(pages)) {
    const file = id + '.html'
    const html = readFileSync(file, 'utf8')
    writeFileSync(file, page(html, id === 'index' ? '' : file, id, title, description))
    image(id, title, wave(a))
    a += 0.55
  }

  const template = readFileSync('examples.html', 'utf8')
  for (const id of Object.values(groups).flat()) {
    const example = examples[id]
    const path = 'examples/' + id + '/'
    mkdirSync(path, { recursive: true })
    const html = template.replace('<title>Examples', '<title>' + escape(example.title))
      .replace('example="tremolo"', 'example="' + id + '"')
    writeFileSync(path + 'index.html', page(html, path, id, example.title, descriptions[id]))
    image(id, example.title, graph(example))
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
