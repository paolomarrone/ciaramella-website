import test from 'node:test'
import assert from 'node:assert/strict'
import { bypass, change, play, stop, switchProgram } from '../js/audio.js'
import { examples } from '../js/catalog.js'
import { followAudio } from '../js/components/live-plot.js'

const low = { source: 'low', inputs: 1, outputs: 1 }
const high = { source: 'high', inputs: 1, outputs: 1 }

function audio(t) {
  const owner = { project: { values: { a: 0.1 } }, error(message) { this.message = message } }
  const nodes = []
  const loop = {
    starts: 0,
    start() { this.starts++ },
    connect(node) {
      if (!node.port) this.dry = node
      return node
    },
    disconnect(node) { node.disconnected = true }
  }
  const worklet = { addModule() {} }
  globalThis.AudioContext = class {
    sampleRate = 44100
    audioWorklet = worklet
    resume() {}
    close() {}
    decodeAudioData() { return {} }
    createBufferSource() { return loop }
    createDynamicsCompressor() {
      return { threshold: {}, knee: {}, ratio: {}, attack: {}, connect() {} }
    }
    createGain() {
      const gain = { setTargetAtTime(level) { this.value = level } }
      return { gain, connect() {}, disconnect() {} }
    }
  }
  globalThis.AudioWorkletNode = class {
    constructor(context) { this.context = context; nodes.push(this) }
    port = {
      postMessage: message => {
        if (message === 'stop') this.stopped = true
        else this[message.id] = message.value
      }
    }
    connect(volume) {
      this.gain = volume.gain
      queueMicrotask(() => this.port.onmessage({ data: 'ready' }))
      return volume
    }
    disconnect() {}
  }
  t.after(() => {
    stop(owner)
    delete globalThis.AudioWorkletNode
    delete globalThis.AudioContext
  })
  return { owner, loop, nodes, worklet }
}

test('only the displacement output needs the spring listening gain', async t => {
  const { owner, nodes } = audio(t)
  owner.project = examples.mass_spring_damper
  await play(owner, low, 'file', new Blob())
  assert.ok(nodes[0].gain.value > 1)

  owner.project = examples.spring
  await play(owner, { ...high, inputs: 0 })
  assert.equal(nodes[1].gain.value, 0.15)
})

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

test('switching filters keeps the loop and retires the previous node after the fade', async t => {
  const { owner, loop, nodes, worklet } = audio(t)
  const add = t.mock.method(worklet, 'addModule')
  await play(owner, low, 'file', new Blob())
  await switchProgram(owner, high)
  assert.equal(nodes[0].gain.value, 0)
  assert.ok(nodes[1].gain.value > 0)

  change(owner, 'a', 0.3)
  assert.equal(nodes[1].a, 0.3)
  owner.project.values.a = 0.3
  await switchProgram(owner, low)
  assert.equal(add.mock.callCount(), 2)
  assert.equal(nodes[2].a, 0.3)
  assert.ok(nodes[2].gain.value > 0)
  assert.equal(loop.starts, 1)
  assert.equal(owner.playing, true)
  await new Promise(resolve => setTimeout(resolve, 70))
  assert.ok(nodes[0].stopped && nodes[1].stopped)
  assert.ok(nodes[0].disconnected && nodes[1].disconnected)
  assert.equal(nodes[2].stopped, undefined)
})

test('bypass keeps the effect running across edits at the same playback position', async t => {
  const { owner, loop, nodes } = audio(t)
  await play(owner, low, 'file', new Blob())
  const level = nodes[0].gain.value
  bypass(owner, true)
  assert.equal(loop.dry.gain.value, level)
  assert.equal(loop.dry.channelCount, 1)
  assert.equal(nodes[0].gain.value, 0)
  await switchProgram(owner, high)
  assert.equal(nodes[1].gain.value, 0)
  change(owner, 'a', 0.4)
  assert.equal(nodes[1].a, 0.4)
  bypass(owner, false)
  assert.equal(loop.dry.gain.value, 0)
  assert.equal(nodes[1].gain.value, level)
  assert.equal(loop.starts, 1)
})

test('live plots follow the playing block and release taps when the view changes', async t => {
  const { owner, nodes } = audio(t)
  let tick, frame
  globalThis.requestAnimationFrame = fn => { tick = fn }
  globalThis.cancelAnimationFrame = () => { tick = null }
  t.after(() => {
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  })
  owner.$ = () => ({ clientWidth: 400, clientHeight: 200 })
  owner.plot = { show(view, samples, layout) { frame = { view, samples, layout } } }
  await play(owner, low, 'file', new Blob())
  const ctx = nodes[0].context
  const levels = [1, 0.5, 1, 0.25, -0.25]
  ctx.createChannelSplitter = () => ({ connect() {} })
  ctx.createAnalyser = () => {
    const level = levels.shift()
    return { getFloatTimeDomainData: data => data.fill(level) }
  }
  const disconnect = t.mock.method(nodes[0], 'disconnect')
  const end = followAudio(owner, 'spectrum')
  tick(40)
  assert.equal(frame.layout.sampleRate, 44100)
  assert.equal(frame.layout.inputs, 1)
  assert.equal(frame.samples[0][0], 0)
  assert.ok(Math.abs(frame.samples[1][0] + 6.0206) < 0.001)
  await switchProgram(owner, { ...high, outputs: 2 })
  tick(80)
  assert.equal(disconnect.mock.callCount(), 1)
  assert.equal(frame.samples.length, 3)
  assert.equal(frame.samples[1][0], frame.samples[2][0])
  assert.ok(Math.abs(frame.samples[1][0] + 12.0412) < 0.001)
  end()
  assert.equal(tick, null)
  assert.equal(owner.playing, true)
})

test('a failed module load leaves the current filter playing and can be retried', async t => {
  const { owner, nodes, worklet } = audio(t)
  await play(owner, low, 'file', new Blob())
  worklet.addModule = () => { throw new Error('Bad module') }
  await switchProgram(owner, high)
  assert.match(owner.message, /Bad module .*previous version/)
  assert.equal(owner.playing, true)
  assert.ok(nodes[0].gain.value > 0)

  worklet.addModule = () => {}
  await switchProgram(owner, high)
  assert.ok(nodes[1].gain.value > 0)
})

test('a processor that fails on its first block never reaches the output', async t => {
  const { owner, nodes } = audio(t)
  await play(owner, low, 'file', new Blob())
  t.mock.method(AudioWorkletNode.prototype, 'connect', function(volume) {
    this.onprocessorerror()
    return volume
  })
  await switchProgram(owner, high)
  assert.match(owner.message, /previous version/)
  assert.ok(nodes[0].gain.value > 0)
  assert.ok(nodes[1].stopped)
  assert.equal(owner.playing, true)
})

test('only the latest edit can replace the playing filter', async t => {
  const { owner, nodes, worklet } = audio(t)
  await play(owner, low, 'file', new Blob())
  let finish
  worklet.addModule = () => new Promise(resolve => { finish = resolve })
  const pending = switchProgram(owner, high)
  await switchProgram(owner, low)
  finish()
  await pending
  assert.equal(nodes.length, 1)
  assert.ok(nodes[0].gain.value > 0)
})

test('the loop waits for its first processor, even when edited during startup', async t => {
  const { owner, nodes, worklet, loop } = audio(t)
  let finish
  const loading = new Promise(resolve => {
    worklet.addModule = () => new Promise(done => {
      finish = done
      resolve()
    })
  })
  const first = play(owner, low, 'file', new Blob())
  await loading
  assert.equal(loop.starts, 0)
  worklet.addModule = () => {}
  await switchProgram(owner, high)
  finish()
  await first
  assert.equal(loop.starts, 1)
  assert.equal(nodes.length, 1)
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
