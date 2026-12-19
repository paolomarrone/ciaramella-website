import test from 'node:test'
import assert from 'node:assert/strict'
import { frequencyResponse, measure, rate } from '../js/analysis.js'
import { examples } from '../js/catalog.js'
import { graphs } from '../js/compiler.js'
import { axis, bounds } from '../js/plot.js'

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-5, actual + ' ≠ ' + expected)
}

test('a pure delay stays constant across phase wraps', () => {
  const h = new Float32Array(38)
  h[37] = 1
  const { magnitude, phase, groupDelay } = frequencyResponse(h)
  const n = phase.length - 1
  for (let i = 0; i <= n; i++) {
    const hz = 20 * 1000 ** (i / n)
    const angle = -2 * Math.PI * hz * 37 / rate
    close(magnitude[i], 0)
    close(phase[i], Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI)
    close(groupDelay[i], 37)
  }
})

test('phase and delay are independent of gain, even below the dB display floor', () => {
  const reference = frequencyResponse([1, 0.5])
  for (const gain of [1e-180, 1e180]) {
    const { phase, groupDelay } = frequencyResponse([gain, gain / 2])
    for (let i = 0; i < phase.length; i++) {
      close(phase[i], reference.phase[i])
      close(groupDelay[i], reference.groupDelay[i])
    }
  }
})

test('the WDF allpass matches its analytical phase and group delay', () => {
  const project = examples.allpass
  assert.equal(project.plot, 'frequency')
  assert.equal(project.response, 'phase')
  const program = graphs(project).processor()
  for (const cutoff of [0, 0.5, 1]) {
    const [{ magnitude, phase, groupDelay }] = measure(program, 'frequency', { cutoff })
    const k = Math.PI * (0.001 + 0.249 * cutoff)
    const scale = axis('phase', phase.length - 1)
    for (let i = 0; i < phase.length; i++) {
      const u = Math.PI * scale.value(i) / rate
      close(magnitude[i], 0)
      close(phase[i], -360 / Math.PI * Math.atan(Math.tan(u) / k))
      close(groupDelay[i], k / ((k * Math.cos(u)) ** 2 + Math.sin(u) ** 2))
    }
  }
})

test('three RC stages triple the delay even deep in the stopband', () => {
  const response = project => measure(graphs(project).processor(), 'frequency', { cutoff: 0.3 })[0]
  const single = response(examples.rc_lowpass)
  const triple = response(examples.rc_lowpass3)
  assert.ok(triple.magnitude.at(-1) < -120)
  close(triple.groupDelay.at(-1), 3 * single.groupDelay.at(-1))
})

test('a slowly decaying series RLC has the same delay on all three outputs', () => {
  const program = graphs(examples.series_rlc).processor()
  const channels = measure(program, 'frequency', { frequency: 0, q: 1 })
  const k = Math.PI * 0.005, q = 10
  for (const { groupDelay } of channels) {
    const scale = axis('groupDelay', groupDelay.length - 1)
    for (let i = 0; i < groupDelay.length; ++i) {
      const u = Math.PI * scale.value(i) / rate
      const x = Math.tan(u) / k
      const delay = (1 + x * x) / (q * ((1 - x * x) ** 2 + (x / q) ** 2))
      close(groupDelay[i], delay / (2 * k * Math.cos(u) ** 2))
    }
  }
})

test('an integrator has no settled impulse response', () => {
  const code = 'y = sum(x) { y = x + delay1(y); @y = 0; }'
  const program = graphs({ code, entry: 'sum', values: {} }).processor()
  assert.throws(() => measure(program, 'frequency', {}), /did not settle/)
  assert.ok(measure(program, 'impulse', {})[0].every(v => v === 1))
})

test('phase and delay have gaps at response zeros', () => {
  const zero = frequencyResponse([0])
  assert.ok(zero.magnitude.every(v => v === -140))
  for (const view of ['phase', 'groupDelay']) {
    assert.ok(zero[view].every(Number.isNaN))
    assert.ok(bounds(view, [zero[view]]).every(Number.isFinite))
  }

  const notch = 20 * Math.sqrt(1000)
  const h = Float32Array.of(1, -2 * Math.cos(2 * Math.PI * notch / rate), 1)
  const { phase, groupDelay } = frequencyResponse(h)
  const mid = (phase.length - 1) / 2
  assert.ok(Number.isNaN(phase[mid]))
  assert.ok(Number.isNaN(groupDelay[mid]))
  close(groupDelay[mid - 1], 1)
  close(groupDelay[mid + 1], 1)
})

test('group delay can be negative', () => {
  const { groupDelay } = frequencyResponse([1, -0.5])
  const [, , low, high] = bounds('groupDelay', [groupDelay])
  assert.ok(low <= groupDelay[0] && groupDelay[0] < -0.99)
  assert.ok(high >= groupDelay.at(-1) && groupDelay.at(-1) > 0)
})

test('Hold fits both responses across opposite phase ranges and deep attenuation', () => {
  const live = frequencyResponse([0.25, -0.125])
  const held = frequencyResponse([1e-6, 0.5e-6])
  for (const mode of ['magnitude', 'phase', 'groupDelay']) {
    const a = [live[mode]], b = [held[mode]]
    const fit = bounds(mode, a, b)
    assert.deepEqual(fit, bounds(mode, b, a))
    for (const v of [...live[mode], ...held[mode]])
      assert.ok(v >= fit[2] && v <= fit[3])
  }
})

test('a loud impulse does not crop the tail of a quiet reference', () => {
  const live = new Float32Array(512), held = new Float32Array(512)
  live[0] = 1
  held[0] = 0.01
  held[300] = -0.001
  assert.equal(bounds('impulse', [live])[1], 32)
  const [, end, low, high] = bounds('impulse', [live], [held])
  assert.equal(end, 300)
  assert.ok(low <= held[300] && high >= live[0])
})
