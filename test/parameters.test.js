import test from 'node:test'
import assert from 'node:assert/strict'
import { bindDial, dialScale } from '../js/components/parameters.js'

function dial() {
  const knob = {
    ownerDocument: { documentElement: { clientHeight: 600 } },
    setPointerCapture() {},
    getBoundingClientRect: () => ({ height: 40 })
  }
  const range = { valueAsNumber: 0, focus() {}, oninput() {} }
  bindDial(knob, range, dialScale(0, 1), () => {}, () => { range.valueAsNumber = 0 })
  function pointer(type, clientX, clientY, shiftKey = false, timeStamp = 0) {
    knob['on' + type]({ type, pointerId: 1, pointerType: 'touch', button: 0, clientX, clientY, shiftKey, timeStamp, preventDefault() {} })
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
  pointer('lostpointercapture', 30, 10)
  assert.equal(pointer('pointerdown', 20, 200), 1 - normal)
})

test('a single drag reaches either end near the edge of the screen', () => {
  const pointer = dial()
  pointer('pointerdown', 5, 24)
  assert.equal(pointer('pointermove', 5, 4), 1)
  pointer('lostpointercapture', 5, 4)
  pointer('pointerdown', 5, 576)
  assert.equal(pointer('pointermove', 5, 586), 0.5)
  assert.equal(pointer('pointermove', 5, 596), 0)
  assert.equal(pointer('pointermove', 5, 586), 0.5)
})

test('a double tap resets a dial and a drag does not count as a tap', () => {
  const pointer = dial()
  pointer('pointerdown', 5, 200)
  const changed = pointer('pointermove', 5, 180)
  pointer('pointerup', 5, 180)
  pointer('pointerdown', 5, 180)
  assert.equal(pointer('pointerup', 5, 180, false, 150), changed)
  pointer('pointerdown', 5, 180)
  assert.equal(pointer('pointerup', 5, 180, false, 310), 0)
})

test('a logarithmic dial covers equal ratios in equal distances', () => {
  const scale = dialScale(80, 8000, 'log')
  assert.equal(scale.position(800), 0.5)
  for (const hz of [80, 123, 800, 1420, 8000])
    assert.ok(Math.abs(scale.value(scale.position(hz)) - hz) < 1e-10)
})

test('zero and negative minima keep a linear sweep', () => {
  assert.equal(dialScale(0, 4, 'log').value(0.5), 2)
  assert.equal(dialScale(-18, 18).position(0), 0.5)
})
