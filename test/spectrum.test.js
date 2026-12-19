import test from 'node:test'
import assert from 'node:assert/strict'
import { spectrum } from '../js/spectrum.js'
import { measure, rate } from '../js/analysis.js'
import { axis, bounds, logRange, sampleIndex, zoomX } from '../js/plot.js'
import { graphs } from '../js/compiler.js'
import { examples } from '../js/catalog.js'

test('live plots use the playback rate for both frequency and time', () => {
  for (const fs of [44100, 48000, 96000]) {
    assert.equal(axis('spectrum', 4096, fs).value(4096), fs / 2)
    assert.equal(axis('waveform', 1023, fs).value(1023), 1023000 / fs)
    assert.equal(axis('spectrum', 4096, fs).value(64), fs / 128)
  }
})

test('a bin-centred sine reads its peak amplitude in dBFS', () => {
  const n = 8192
  const sine = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 75 * i / n))
  const db = spectrum(sine)
  assert.equal(db.length, n / 2 + 1)
  assert.equal(db.indexOf(Math.max(...db)), 75)
  assert.ok(Math.abs(db[75] - 20 * Math.log10(0.5)) < 1e-5)
  assert.ok(db[73] < -120 && db[77] < -120)
})

test('DC and Nyquist have no mirrored bin to add', () => {
  const signal = new Float32Array(1024).fill(1)
  assert.equal(spectrum(signal)[0], 0)
  for (let i = 1; i < signal.length; i += 2) signal[i] = -1
  assert.equal(spectrum(signal).at(-1), 0)
})

test('spectrum fit keeps the highest visible peak across all outputs', () => {
  const left = new Float32Array(4097).fill(-120)
  const right = left.slice()
  left[20] = -12
  right[500] = -35
  const [, last, low, high] = bounds('spectrum', [left, right])
  assert.ok(last >= 500 && last < 1000)
  assert.ok(low <= -35 && high >= 0)
  right[4096] = -20
  assert.equal(bounds('spectrum', [left, right])[1], 4096)
})

test('the saw spectrum follows tuning, PolyBLEP and enable', () => {
  const saw = graphs(examples.saw).processor()
  const values = { ...examples.saw.values, frequency: 0.8 }
  const run = overrides => measure(saw, 'spectrum', { ...values, ...overrides })[0]
  const clean = run({})
  const plain = run({ antialias: 0 })
  const bin = hz => Math.round(hz * 2 * (clean.length - 1) / rate)
  const hz = 5140
  assert.equal(clean.indexOf(Math.max(...clean)), bin(hz))
  const alias = bin(rate - 9 * hz)
  assert.ok(plain[alias] > -30 && clean[alias] < -96)
  assert.ok(run({ enable: 0 }).every(db => Number.isFinite(db) && db < -120))
})

test('log scale starts after DC and keeps the bin under the zoom focus', () => {
  const bins = new Float32Array(4097)
  const linear = bounds('spectrum', [bins])
  const log = logRange(linear)
  assert.equal(linear[0], 0)
  assert.equal(log[0], 1)
  assert.deepEqual(linear.slice(1), log.slice(1))
  assert.deepEqual(logRange([0, 4, -96, 0]), [1, 5, -96, 0])
  assert.deepEqual(logRange([20, 200, -96, 0]), [20, 200, -96, 0])
  const center = (a, b) => sampleIndex('spectrum', [bins], a, b, 0.5, 800, true)
  assert.equal(center(1, 4096), 64)
  const [a, b] = zoomX(1, 4096, 4096, 0.5, 0.5, 0, true)
  assert.equal(center(a, b), 64)
  assert.deepEqual(zoomX(a, b, 4096, 3, 0.5, 0, true), [1, 4096])
})

test('the spectrum cursor finds peaks on either channel without crossing zoom bounds', () => {
  const left = new Float32Array(4097).fill(-120)
  const right = left.slice()
  left[2048] = -12
  right[2050] = -3
  const peak = (t, first, last, log) => sampleIndex('spectrum', [left, right], first, last, t, 500, log)
  assert.equal(peak(0.5, 0, 4096, false), 2050)
  assert.equal(peak(11 / 12, 1, 4096, true), 2050)
  assert.equal(peak(1, 1, 2048, true), 2048)
})

test('at maximum zoom the visible bins stay put, even on a logarithmic axis', () => {
  for (const log of [false, true]) {
    const start = log ? 1 : 0
    const zoom = ([a, b], pan = 0) => zoomX(a, b, 4096, 0.5, 0.5, pan, log)
    let range = [start, 4096]
    for (let i = 0; i < 20; ++i) range = zoom(range)
    assert.equal(range[1], range[0] + 4)
    assert.deepEqual(zoom(range), range)
    assert.equal(zoom(range, 1000)[0], start)
    assert.equal(zoom(range, -1000)[1], 4096)
  }
})

test('Hold keeps a quiet high harmonic in the fitted spectrum', () => {
  const live = new Float32Array(4097).fill(-140)
  const held = live.slice()
  live[50] = -6
  held[3000] = -110
  const [, end, low, high] = bounds('spectrum', [live], [held])
  assert.ok(end >= 3000 && low <= -110 && high >= -6)
})
