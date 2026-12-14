import test from 'node:test'
import assert from 'node:assert/strict'
import { gestures } from '../js/components/gestures.js'

function pointer(pointerId, clientX, clientY) {
  return { pointerId, clientX, clientY, button: 0, target: 'node' }
}

test('a tap activates the original target despite pointer capture and slight movement', () => {
  const surface = { setPointerCapture() {} }
  const taps = []
  gestures(surface, { tap: (e, target) => taps.push(target), move: assert.fail })
  surface.onpointerdown(pointer(1, 10, 10))
  surface.onpointermove(pointer(1, 11, 11))
  surface.onpointerup({ pointerId: 1, type: 'pointerup', target: surface })
  assert.deepEqual(taps, ['node'])
})

test('pinching continues as a pan when a finger lifts, without triggering a tap', () => {
  const surface = { setPointerCapture() {} }
  const moves = []
  gestures(surface, {
    tap: assert.fail,
    move: (p, dx, dy, scale) => moves.push([p.clientX, p.clientY, dx, dy, scale])
  })
  surface.onpointerdown(pointer(1, 10, 10))
  surface.onpointerdown(pointer(2, 30, 10))
  surface.onpointermove(pointer(2, 50, 10))
  surface.onpointerup({ pointerId: 2, type: 'pointerup' })
  surface.onpointermove(pointer(1, 10, 18))
  surface.onpointerup({ pointerId: 1, type: 'pointerup' })
  assert.deepEqual(moves, [[30, 10, 10, 0, 2], [10, 18, 0, 8, undefined]])
})
