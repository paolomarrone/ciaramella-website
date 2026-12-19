import { frequencyAt, rate, toneHz } from './analysis.js'

export const responses = { magnitude: 'Magnitude (dB)', phase: 'Phase (°)', groupDelay: 'Group delay (samples)' }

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
export function bounds(view, series, reference) {
  const a = seriesBounds(view, series)
  if (!reference) return a
  // Fit each measurement independently so a loud peak cannot hide a quiet tail.
  const b = seriesBounds(view, reference)
  return [0, Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3])]
}

function seriesBounds(view, series) {
  const end = series[0].length - 1
  // Comparisons skip NaN gaps in phase and group delay.
  let min = 0, max = -Infinity
  for (const channel of series) {
    for (const v of channel) {
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  if (view === 'phase') {
    if (min < 0 && max <= 0) return [0, end, -180, 0]
    if (max > 0 && min === 0) return [0, end, 0, 180]
    return [0, end, -180, 180]
  }
  if (view === 'groupDelay') {
    const high = Math.max(0, max)
    return [0, end, min * 1.05, min === high ? 1 : high * 1.05]
  }
  if (view === 'spectrum') {
    const low = Math.min(-96, max - 6)
    let last = end
    while (last > 128 && series.every(s => s[last] < low)) --last
    return [0, Math.min(end, Math.ceil(last * 1.1)), low, Math.max(0, max)]
  }
  if (view === 'level' || view === 'burst') return [0, end, Math.min(-30, min - 2), Math.max(0, max + 2)]
  if (view === 'magnitude') {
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

export function axis(view, n) {
  const log = Object.hasOwn(responses, view)
  const frequency = log || view === 'spectrum'
  const samples = view === 'impulse' || view === 'samples'
  const start = view === 'transfer' ? -1 : 0
  const ms = n * 1000 / (view === 'level' || view === 'burst' ? toneHz : rate)
  const end = { transfer: 1, envelope: 1000, samples: n, impulse: n, spectrum: rate / 2 }[view] ?? ms
  return {
    unit: frequency ? ' Hz' : samples || view === 'transfer' ? '' : ' ms',
    minStep: samples ? 1 : view === 'spectrum' ? end / n : 0,
    log,
    value: i => log ? frequencyAt(i / n) : start + (end - start) * i / n
  }
}

// The logarithmic spectrum excludes DC. Keep it in the linear selection.
export function logRange(range) {
  const [first, last, low, high] = range
  if (first >= 1) return range
  return [1, Math.max(5, last), low, high]
}

// Frequency response samples are already log-spaced. Only the FFT needs
// a change of coordinates when switching the frequency axis to log.
export function zoomX(first, last, end, factor, focus, pan, logBins) {
  if (!pan && factor < 1 && last <= first + 4) return [first, last]
  const start = logBins ? Math.log(first) : first
  const limit = logBins ? Math.log(end) : end
  const span = (logBins ? Math.log(last) : last) - start
  const width = Math.min(limit, span * factor)
  const left = clamp(start + focus * (span - width) - pan * span, 0, limit - width)
  const index = x => logBins ? Math.exp(x) : x
  const a = index(left)
  const b = left === limit - width ? end : index(left + width)
  if (b - a >= 4) return [a, b]
  const x = clamp(a + focus * (b - a - 4), logBins ? 1 : 0, end - 4)
  return [x, x + 4]
}

// Several FFT bins can share a pixel. Read the strongest one under the pointer.
export function sampleIndex(view, series, first, last, t, width, logBins) {
  const at = x => logBins ? first * (last / first) ** x : first + (last - first) * x
  const lo = Math.ceil(first), hi = Math.floor(last)
  let index = clamp(Math.round(at(t)), lo, hi)
  if (view !== 'spectrum') return index
  const a = Math.max(lo, Math.round(at(t - 1 / width)))
  const b = Math.min(hi, Math.round(at(t + 1 / width)))
  let peak = Math.max(...series.map(s => s[index]))
  for (const s of series) {
    for (let i = a; i <= b; i++) {
      if (s[i] <= peak) continue
      peak = s[i]
      index = i
    }
  }
  return index
}
