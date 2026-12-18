import { rate, testTone, toneHz } from './analysis.js'

export const titles = {
  frequency: 'Frequency', impulse: 'Impulse', waveform: 'Waveform', spectrum: 'Spectrum', samples: 'Samples',
  tone: toneHz + ' Hz tone', level: toneHz + ' Hz level', burst: 'Tone burst',
  transfer: 'Input/Output', step: 'Step', envelope: 'Envelope', graph: 'Graph', code: 'C code'
}

export function plotOptions({ inputs, memoryless }, plot = 'frequency', studio = false) {
  if (!inputs) return studio ? ['waveform', 'spectrum'] : ['waveform', 'spectrum', 'graph', 'code']
  const plots = ['frequency', 'impulse']
  if (plot === 'waveform' || plot === 'spectrum' || (plot === 'transfer' && !memoryless)) plot = 'frequency'
  if (studio) {
    if (memoryless) plots.push('transfer')
    if (plot !== 'graph' && plot !== 'code' && !plots.includes(plot)) plots.unshift(plot)
    return plots
  }
  const extra = ['frequency', 'impulse', 'graph', 'code'].includes(plot) ? plots : []
  return [...new Set([plot, ...extra, 'graph', 'code'])]
}

let worker
let next = 0
const waiting = new Map()

export function measure(program, view, values) {
  if (!worker) {
    // A worker URL must share the host page's origin, even for an embedded demo.
    const script = new URL('./measure-worker.js', import.meta.url)
    const url = URL.createObjectURL(new Blob(['import ' + JSON.stringify(script.href)], { type: 'text/javascript' }))
    worker = new Worker(url, { type: 'module' })
    URL.revokeObjectURL(url)
    worker.onmessage = ({ data }) => {
      waiting.get(data.id)?.(data)
      waiting.delete(data.id)
    }
    worker.onerror = () => {
      waiting.forEach(done => done({ error: 'Could not load the analysis worker.' }))
      waiting.clear()
      worker.terminate()
      worker = null
    }
  }
  return new Promise(done => {
    const id = ++next
    waiting.set(id, done)
    worker.postMessage({ id, program, view, values })
  })
}

const clamp = (x, min, max) => Math.max(min, Math.min(max, x))

// Horizontal coordinates are indices into the measured series.
export function bounds(view, series) {
  const end = series[0].length - 1
  const max = Math.max(...series.map(s => Math.max(...s)))
  if (view === 'spectrum') {
    const low = Math.min(-96, max - 6)
    let last = end
    while (last > 128 && series.every(s => s[last] < low)) --last
    return [0, Math.min(end, Math.ceil(last * 1.1)), low, Math.max(0, max)]
  }
  const min = Math.min(0, ...series.map(s => Math.min(...s)))
  if (view === 'level' || view === 'burst') return [0, end, Math.min(-30, min - 2), Math.max(0, max + 2)]
  if (view === 'frequency') {
    // Keep quiet signals and the measurement floor inside the 72 dB window.
    const high = max < 0.01 ? Math.min(0, max + 60) : max * 1.05
    const low = Math.max(high - 72, Math.min(-12, min * 1.05))
    return [0, end, low, high]
  }
  const peak = Math.max(max, -min) || 1
  let last = end
  if (view === 'impulse') {
    while (last > 32 && series.every(s => Math.abs(s[last]) < peak * 0.02)) --last
  }
  const wave = view === 'waveform' || view === 'tone'
  const high = wave ? Math.max(1, peak) : peak
  const low = wave ? -high : min
  return [0, last, low, high]
}

function label(n) {
  return Math.abs(n) > 0 && Math.abs(n) < 0.001 ? n.toExponential(1) : +n.toPrecision(4)
}

function ticks(start, end, count, minStep = 0) {
  const step = Math.max(minStep, (end - start) / Math.max(1, count))
  const base = 10 ** Math.floor(Math.log10(step))
  const interval = base * [1, 2, 5, 10].find(n => n * base >= step)
  const values = []
  const first = Math.ceil(start / interval)
  for (let i = 0; i <= count + 1; ++i) {
    const value = (first + i) * interval
    if (value > end) break
    values.push(value)
  }
  return values
}

function axis(view, n) {
  const log = view === 'frequency'
  const frequency = log || view === 'spectrum'
  const samples = view === 'impulse' || view === 'samples'
  const start = view === 'transfer' ? -1 : 0
  const ms = n * 1000 / (view === 'level' || view === 'burst' ? toneHz : rate)
  const end = { transfer: 1, envelope: 1000, samples: n, impulse: n, spectrum: rate / 2 }[view] ?? ms
  return {
    unit: frequency ? ' Hz' : samples || view === 'transfer' ? '' : ' ms',
    minStep: samples ? 1 : view === 'spectrum' ? end / n : 0,
    value: i => log ? 20 * 1000 ** (i / n) : start + (end - start) * i / n,
    index: x => log ? n * Math.log10(x / 20) / 3 : n * (x - start) / (end - start)
  }
}

// Several FFT bins can share a pixel. Read the strongest one under the pointer.
function peakBin(series, index, first, last) {
  let peak = Math.max(...series.map(s => s[index]))
  for (const s of series) {
    for (let i = first; i <= last; i++) {
      if (s[i] <= peak) continue
      peak = s[i]
      index = i
    }
  }
  return index
}

export function draw(svg, view, series, [first, last, low, high]) {
  const spectrum = view === 'spectrum'
  const frequency = view === 'frequency' || spectrum
  const db = frequency || view === 'level' || view === 'burst'
  const unit = spectrum ? ' dBFS' : db ? ' dB' : ''
  const n = series[0].length - 1
  const scale = axis(view, n)
  const left = 49, top = 11
  const width = svg.clientWidth - left - 25
  const height = svg.clientHeight - top - 26
  if (width <= 0 || height <= 0) return
  const x = i => (i - first) * width / (last - first)
  const y = v => (high - v) * height / (high - low)
  let html = `<g transform="translate(${left},${top})">`
  const rows = ticks(low, high, height / 26)
  for (const v of rows) {
    html += `<path class="grid" d="M0 ${y(v)}H${width}"/>`
    html += `<text x="-8" y="${y(v) + 4}" text-anchor="end">${label(v)}${v === rows.at(-1) ? unit : ''}</text>`
  }

  const from = scale.value(first), to = scale.value(last)
  const cols = view === 'frequency' && to / from >= 10
    ? [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter(v => v >= from && v <= to)
    : ticks(from, to, width / 48, scale.minStep)
  let previous = -Infinity
  const right = x(scale.index(cols.at(-1)))
  for (const v of cols) {
    const pos = x(scale.index(v))
    html += `<path class="grid" d="M${pos} 0V${height}"/>`
    if (pos !== right && (pos - previous < 34 || right - pos < 46)) continue
    const name = frequency && v >= 1000 ? label(v / 1000) + 'k' : label(v)
    html += `<text x="${pos}" y="${height + 20}" text-anchor="middle">${name}${pos === right ? scale.unit : ''}</text>`
    previous = pos
  }

  html += `<svg y="-2" width="${width}" height="${height + 4}" viewBox="0 -2 ${width} ${height + 4}" overflow="hidden">`
  function line(sample) {
    let path = ''
    for (let i = Math.floor(first); i <= Math.ceil(last); i++)
      path += (path ? 'L' : 'M') + x(i).toFixed(2) + ',' + y(sample(i)).toFixed(2)
    return path
  }
  if (view === 'tone')
    html += `<path fill="none" stroke="var(--muted)" stroke-dasharray="4 4" d="${line(testTone)}"/>`
  series.forEach((s, channel) => {
    const path = line(i => s[i])
    const color = ['var(--accent)', 'var(--second)', 'var(--third)'][channel % 3]
    if (series.length === 1 && db)
      html += `<path fill="${color}" opacity=".07" d="${path} V${height} H${x(Math.floor(first))}Z"/>`
    html += `<path class="trace${spectrum ? ' spectrum' : ''}" stroke="${color}" d="${path}"/>`
  })
  svg.innerHTML = html + '</svg><g class="cursor"></g></g>'
  const cursor = svg.querySelector('.cursor')
  function inspect(t) {
    if (t == null) return cursor.replaceChildren()
    const lo = Math.ceil(first), hi = Math.floor(last)
    let index = clamp(Math.round(first + (last - first) * t), lo, hi)
    const radius = spectrum ? Math.round((last - first) / width) : 0
    if (radius) index = peakBin(series, index, Math.max(lo, index - radius), Math.min(hi, index + radius))
    const pos = x(index)
    const prefix = view === 'samples' || view === 'impulse' ? 'n = ' : view === 'transfer' ? 'x = ' : ''
    const value = prefix + (spectrum ? Math.round(scale.value(index)) : label(scale.value(index))) + scale.unit
    const names = [value, ...series.map((s, i) => {
      const prefix = series.length > 1 ? i + 1 + ' · ' : ''
      return prefix + label(s[index]) + unit
    })]
    const right = pos < width / 2
    const tx = pos + (right ? 9 : -9)
    cursor.innerHTML = `<path stroke="var(--muted)" d="M${pos} 0V${height}"/>` +
      names.map((s, i) => `<text x="${tx}" y="${12 + i * 16}" text-anchor="${right ? 'start' : 'end'}">${s}</text>`).join('')
  }
  return { left, top, width, height, inspect }
}
