import test from 'node:test'
import assert from 'node:assert/strict'
import { change, play, stop, switchProgram } from '../js/audio.js'

const low = { source: 'low', inputs: 1, outputs: 1 }
const high = { source: 'high', inputs: 1, outputs: 1 }

function audio(t) {
  const owner = { project: { values: { a: 0.1 } } }
  const nodes = []
  const loop = {
    starts: 0,
    start() { this.starts++ },
    connect(node) { nodes.push(node) }
  }
  globalThis.AudioContext = class {
    audioWorklet = { addModule() {} }
    resume() {}
    close() {}
    decodeAudioData() { return {} }
    createBufferSource() { return loop }
    createDynamicsCompressor() {
      return { threshold: {}, knee: {}, ratio: {}, attack: {}, connect() {} }
    }
    createGain() {
      const gain = { setTargetAtTime(level) { this.value = level } }
      return { gain, connect() {} }
    }
  }
  globalThis.AudioWorkletNode = class {
    port = { postMessage: ({ id, value }) => { this[id] = value } }
    connect(volume) {
      this.gain = volume.gain
      return volume
    }
  }
  t.after(() => {
    stop(owner)
    delete globalThis.AudioWorkletNode
    delete globalThis.AudioContext
  })
  return { owner, loop, nodes }
}

test('switching loops while a download is pending starts only the latest choice', async t => {
  const { owner, loop, nodes } = audio(t)
  let finish
  t.mock.method(globalThis, 'fetch', url => {
    if (url.pathname.endsWith('/bass.mp3')) return new Promise(resolve => { finish = resolve })
    return new Response()
  })

  const first = play(owner, low, 'bass')
  await Promise.resolve()
  await play(owner, high, 'drums')
  finish(new Response())
  await first
  assert.equal(loop.starts, 1)
  assert.equal(nodes.length, 1)
  assert.equal(owner.playing, true)
})

test('switching filters keeps the loop and the controls in sync', async t => {
  const { owner, loop, nodes } = audio(t)
  await play(owner, low, 'file', new Blob())
  await switchProgram(owner, high)
  assert.equal(nodes[0].gain.value, 0)
  assert.ok(nodes[1].gain.value > 0)

  change(owner, 'a', 0.3)
  await switchProgram(owner, low)
  assert.deepEqual(nodes.map(n => n.a), [0.3, 0.3])
  assert.ok(nodes[0].gain.value > 0)
  assert.equal(nodes[1].gain.value, 0)
  assert.equal(loop.starts, 1)
  assert.equal(owner.playing, true)
})

test('stopping during a switch discards the pending worklet', async t => {
  const { owner, loop, nodes } = audio(t)
  await play(owner, low, 'file', new Blob())
  const pending = switchProgram(owner, high)
  stop(owner)
  await pending
  assert.equal(nodes.length, 1)
  assert.equal(loop.starts, 1)
  assert.equal(owner.playing, false)
})
