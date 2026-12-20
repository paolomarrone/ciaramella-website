import { sources } from './vendor/examples.js'
import { loops } from './loops.js'

const buffers = new Map()
const inputLevel = 0.45
const fade = 0.005
let active

export function currentAudio(owner) {
  return active?.owner === owner ? active.current : null
}

export function stop(owner) {
  if (!active || (owner && owner !== active.owner)) return
  const { ctx, stream, owner: previous } = active
  active = null
  stream?.getTracks().forEach(track => track.stop())
  ctx.close()
  previous.playing = false
}

function mix({ ctx, owner, current, dry }, previous) {
  if (!current) return
  const { inputs, volume, position } = current
  let level = inputs ? inputLevel : 0.15
  if (position) {
    // Listen to spring force instead of a displacement of a few micrometres.
    const omega = 2 * Math.PI * ctx.sampleRate * (0.001 + 0.04 * owner.project.values.frequency)
    level = 0.18 * 0.01 * omega * omega
  }
  const now = ctx.currentTime
  dry?.gain.setTargetAtTime(owner.bypassed ? inputLevel : 0, now, fade)
  volume.gain.setTargetAtTime(owner.bypassed ? 0 : level, now, fade)
  previous?.volume.gain.setTargetAtTime(0, now, fade)
}

export function bypass(owner, on) {
  owner.bypassed = on
  if (active?.owner === owner) mix(active)
}

export function change(owner, id, value) {
  if (active?.owner !== owner || !active.current) return
  active.current.node.port.postMessage({ type: 'paramChange', id, value })
  if (active.current.position && id === 'frequency') mix(active)
}

async function inputSource(session, input, file) {
  const { ctx } = session
  if (input === 'mic') {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { autoGainControl: false, echoCancellation: false, noiseSuppression: false }
    })
    if (active !== session) {
      stream.getTracks().forEach(track => track.stop())
      return
    }
    session.stream = stream
    return ctx.createMediaStreamSource(stream)
  }
  let buffer = buffers.get(input)
  if (input === 'file') {
    if (!file) throw new Error('Choose an audio file first.')
    buffer = await ctx.decodeAudioData(await file.arrayBuffer())
  } else if (!buffer) {
    const response = await fetch(loops.get(input).url)
    if (active !== session) return
    if (!response.ok) throw new Error('Could not load the audio loop.')
    buffer = await ctx.decodeAudioData(await response.arrayBuffer())
    if (active !== session) return
    buffers.set(input, buffer)
    if (buffers.size > 4) buffers.delete(buffers.keys().next().value)
  }
  if (active !== session) return
  const node = ctx.createBufferSource()
  node.buffer = buffer
  node.loop = true
  return node
}

// A generated processor keeps running even when disconnected. Retire it
// explicitly and signal when its replacement has rendered its first block.
async function register(session, source) {
  const name = 'PluginProcessor' + session.nextId++
  const wrapper = `const registerProcessor = (_, Processor) =>
    globalThis.registerProcessor("${name}", class extends Processor {
      constructor() {
        super()
        this.port.addEventListener('message', e => {
          if (e.data === 'stop') this.done = true
        })
      }
      process(inputs, outputs, params) {
        if (this.done) return false
        const keep = super.process(inputs, outputs, params)
        if (!this.ready) {
          this.ready = true
          this.port.postMessage('ready')
        }
        return keep
      }
    })
`
  const url = URL.createObjectURL(new Blob([wrapper, source], { type: 'text/javascript' }))
  try {
    await session.ctx.audioWorklet.addModule(url)
    session.modules.set(source, name)
    return name
  } finally {
    URL.revokeObjectURL(url)
  }
}

function processor(session, name) {
  const { ctx, program, owner, src, limiter } = session
  const { source, inputs, outputs } = program
  const node = new AudioWorkletNode(ctx, name, {
    numberOfInputs: inputs ? 1 : 0,
    channelCount: inputs || 1, channelCountMode: 'explicit',
    outputChannelCount: [outputs]
  })
  const volume = ctx.createGain()
  volume.gain.value = 0
  const ready = new Promise((resolve, reject) => {
    node.port.onmessage = resolve
    node.onprocessorerror = () => {
      const message = 'Audio error. Check the block and its external functions.'
      if (session.current?.node !== node) return reject(new Error(message))
      if (active !== session) return
      stop(owner)
      owner.error(message)
    }
  })
  src?.connect(node)
  node.connect(volume).connect(limiter)

  function release() {
    node.port.postMessage('stop')
    src?.disconnect(node)
    node.disconnect(volume)
    volume.disconnect()
  }
  const { entry, code, values } = owner.project
  const position = entry === 'mass_spring_damper' && Number.isFinite(values.frequency)
    && sources['wdf/mass_spring_damper.crm'].includes(code)
  return { source, inputs, outputs, src, position, node, volume, ready, release }
}

export async function switchProgram(owner, program) {
  const session = active
  if (session?.owner !== owner) return
  const { source, inputs } = program
  // Switching between a synth and an effect requires a new input choice.
  if (!!inputs !== !!session.program.inputs) return stop(owner)
  session.program = program
  const { modules, current } = session
  if (!session.limiter || current?.source === source) return

  // Another edit can arrive while a module loads or its first block runs.
  const stale = () => active !== session || program !== session.program
  let next
  try {
    const name = modules.get(source) ?? await register(session, source)
    if (stale()) return
    next = processor(session, name)
    // At startup the loop is still stopped. Only replacements need a trial block.
    if (current) await next.ready
  } catch (error) {
    next?.release()
    if (stale()) return
    if (!current) stop(owner)
    owner.error((error.message || String(error)) + (current ? ' Kept the previous version.' : ''))
    return
  }
  if (stale()) return next.release()
  session.current = next
  if (session.dry) session.dry.channelCount = inputs
  for (const [id, value] of Object.entries(owner.project.values))
    next.node.port.postMessage({ type: 'paramChange', id, value })
  mix(session, current)
  if (current) setTimeout(current.release, 50)
  else session.src?.start?.()
}

export async function play(owner, program, input, file) {
  stop()
  const ctx = new AudioContext()
  const session = active = { owner, ctx, program, modules: new Map(), nextId: 0 }
  owner.playing = true
  try {
    if (!ctx.audioWorklet) throw new Error('Audio requires HTTPS or localhost.')
    await ctx.resume()
    if (session !== active) return
    if (program.inputs) session.src = await inputSource(session, input, file)
    if (session !== active) return
    const limiter = session.limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.001
    limiter.connect(ctx.destination)
    if (session.src) {
      const dry = session.dry = ctx.createGain()
      dry.channelCountMode = 'explicit'
      dry.gain.value = 0
      session.src.connect(dry)
      dry.connect(limiter)
    }
    await switchProgram(owner, session.program)
  } catch (error) {
    if (session !== active) return
    stop(owner)
    throw error
  }
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', () => stop())
