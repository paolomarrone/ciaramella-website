import { spectrum } from './spectrum.js'

// Render the generated processor with a repeatable test signal, independent of playback.
export const rate = 48000
export const toneHz = 300
const period = rate / toneHz

export function testTone(i) {
  return Math.sin(2 * Math.PI * i / period)
}

// One RMS reading per cycle of the 300 Hz probe.
function levels(y) {
  const data = []
  for (let i = 0; i < y.length; i += period) {
    let energy = 0
    for (let j = i; j < i + period; j++) energy += y[j] * y[j]
    data.push(10 * Math.log10(Math.max(1e-14, energy / period)))
  }
  return data
}

export function frequencyAt(t) {
  return 20 * 1000 ** t
}

export function frequencyResponse(h) {
  const bins = 640 // About 64 intervals per octave.
  const magnitude = [], phase = [], groupDelay = []
  // Mask phase and delay below −140 dB relative to the impulse's absolute sum.
  const floor = 1e-7 * h.reduce((sum, v) => sum + Math.abs(v), 0)
  for (let i = 0; i <= bins; ++i) {
    const w = 2 * Math.PI * frequencyAt(i / bins) / rate
    const c = Math.cos(w), s = Math.sin(w)
    // Run Goertzel backwards on h[n] and n*h[n] so phase refers to sample zero.
    let a = 0, b = 0
    let u = 0, v = 0
    for (let j = h.length - 1; j >= 0; --j) {
      const t = h[j] + 2 * c * a - b
      b = a
      a = t
      const r = j * h[j] + 2 * c * u - v
      v = u
      u = r
    }
    const re = a - c * b, im = -s * b
    const gain = Math.hypot(re, im)
    if (!Number.isFinite(gain)) throw new Error('Non-finite response. Check the coefficients.')
    magnitude.push(20 * Math.log10(Math.max(1e-7, gain)))
    if (gain <= floor) {
      phase.push(NaN)
      groupDelay.push(NaN)
      continue
    }
    phase.push(Math.atan2(im, re) * 180 / Math.PI)
    // Group delay = Re{DTFT(n*h[n]) / H}. Normalize before multiplying.
    const nr = (u - c * v) / gain, ni = -s * v / gain
    groupDelay.push(nr * (re / gain) + ni * (im / gain))
  }
  return { magnitude, phase, groupDelay }
}

function impulseLength(h) {
  let peak = 0
  for (const sample of h) peak = Math.max(peak, Math.abs(sample))
  if (!Number.isFinite(peak)) throw new Error('Non-finite samples. Check the coefficients.')
  const threshold = 1e-14 * peak
  let n = h.length
  while (n && Math.abs(h[n - 1]) <= threshold) --n
  return n
}

// A truncated resonance distorts group delay. Continue from the processor's
// current state until every output has been quiet for at least 512 samples.
function measureFrequency(processor, inputs, outputs) {
  let channels = Array.from({ length: outputs }, () => new Float64Array())
  for (let size = 8192; size <= 524288; size *= 2) {
    const offset = channels[0].length
    const x = new Float32Array(size - offset)
    if (!offset) x[0] = 1
    // Keep the impulse in double precision for deep stopbands.
    channels = channels.map(previous => {
      const h = new Float64Array(size)
      h.set(previous)
      return h
    })
    processor.process([Array(inputs).fill(x)], [channels.map(h => h.subarray(offset))], {})
    const lengths = channels.map(impulseLength)
    if (lengths.every(n => n <= size - 512))
      return channels.map((h, i) => frequencyResponse(h.subarray(0, lengths[i])))
  }
  throw new Error('The impulse response did not settle. Try the Impulse view.')
}

export function measure({ source, inputs, outputs }, view, values) {
  let processor
  const load = new Function('AudioWorkletProcessor', 'sampleRate', 'registerProcessor', source)
  load(class { port = {} }, rate, (_, Processor) => { processor = new Processor() })
  for (const [id, value] of Object.entries(values))
    processor.port.onmessage({ data: { type: 'paramChange', id, value } })

  if (view === 'frequency') return measureFrequency(processor, inputs, outputs)
  const size = { spectrum: 8192, impulse: 512, transfer: 321, samples: 128, waveform: 480, tone: 480,
    envelope: rate, step: rate / 40, level: rate, burst: rate }[view]
  const skip = ['waveform', 'spectrum', 'tone'].includes(view) ? rate / 10 : 0
  const x = new Float32Array(skip + size)
  if (view === 'impulse') x[0] = 1
  if (view === 'envelope') x.fill(1)
  if (view === 'step') x.fill(1, size / 10, size / 2)
  if (view === 'transfer' || view === 'samples')
    for (let i = 0; i < size; i++) x[i] = 2 * i / (size - 1) - 1
  const level = view === 'level' || view === 'burst'
  if (view === 'tone' || level) {
    for (let i = 0; i < x.length; i++) {
      x[i] = testTone(i - skip)
      if (view === 'burst') x[i] *= i >= 0.2 * rate && i < 0.6 * rate ? 0.5 : 0.01
    }
  }

  const channels = Array.from({ length: outputs }, () => new Float32Array(x.length))
  processor.process([Array(inputs).fill(x)], [channels], {})
  return channels.map(channel => {
    if (!channel.every(Number.isFinite)) throw new Error('Non-finite samples. Check the coefficients.')
    const y = channel.subarray(skip)
    if (view === 'spectrum') return spectrum(y)
    if (level) return levels(y)
    if (view !== 'envelope') return y
    const bins = 320
    return Array.from({ length: bins + 1 }, (_, i) => y[Math.round(i * (size - 1) / bins)])
  })
}
