import test from 'node:test'
import assert from 'node:assert/strict'
import { bindDial } from '../js/components/parameters.js'

function dial(step = 0.001) {
  const knob = {
    setPointerCapture() {},
    getBoundingClientRect: () => ({ height: 40 })
  }
  const range = { min: 0, max: 1, step, valueAsNumber: 0, focus() {}, oninput() {} }
  bindDial(knob, range, () => {})
  function pointer(type, clientX, clientY, shiftKey = false) {
    knob['on' + type]({ type, pointerId: 1, button: 0, clientX, clientY, shiftKey, preventDefault() {} })
    return range.valueAsNumber
  }
  return pointer
}

test('knobs follow vertical motion and reverse immediately at the limit', () => {
  const pointer = dial()
  assert.equal(pointer('pointerdown', 5, 200), 0)
  assert.equal(pointer('pointermove', 30, 200), 0)
  const normal = pointer('pointermove', 30, 190)
  assert.ok(normal > 0)
  const fine = pointer('pointermove', 30, 180, true)
  assert.ok(Math.abs(fine - 1.1 * normal) < 1e-12)
  assert.equal(pointer('pointermove', 30, 0), 1)
  assert.equal(pointer('pointermove', 30, 10), 1 - normal)
  pointer('pointerup', 30, 10)
  assert.equal(pointer('pointerdown', 20, 200), 1 - normal)
})

test('only a completed tap toggles a binary control', () => {
  const pointer = dial(1)
  pointer('pointerdown', 0, 0)
  pointer('pointercancel', 0, 0)
  assert.equal(pointer('pointerup', 0, 0), 0)
  pointer('pointerdown', 0, 0)
  pointer('pointermove', 10, 0)
  assert.equal(pointer('pointerup', 0, 0), 0)
  pointer('pointerdown', 0, 0)
  assert.equal(pointer('pointerup', 0, 0), 1)
})
