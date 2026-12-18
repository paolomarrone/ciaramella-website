import { sources } from './vendor/examples.js'

export const loops = {
  drums: ['Drums', 'drum'], bass: ['Bass', 'bass'], arp: ['Arpeggio', 'trance-arp'],
  beat: ['Disco beat', 'disco-beat'], synth: ['Synth', 'saurus'],
  metal: ['Metal', 'short-metal'], bounce: ['Bounce', 'bouncy-drum']
}

const buffers = new Map()
let active

export function stop(owner) {
  if (!active || (owner && owner !== active.owner)) return
  const { ctx, stream, owner: previous } = active
  active = null
  stream?.getTracks().forEach(track => track.stop())
  ctx.close()
  previous.playing = false
}

function mix({ ctx, owner, program, processors, position }) {
  let level = program.inputs ? 0.45 : 0.15
  if (position) {
    // Listen to spring force instead of a displacement of a few micrometres.
    const omega = 2 * Math.PI * ctx.sampleRate * (0.001 + 0.04 * owner.project.values.frequency)
    level = 0.18 * 0.01 * omega * omega
  }
  const now = ctx.currentTime
  for (const [source, { gain }] of processors)
    gain.setTargetAtTime(source === program.source ? level : 0, now, 0.005)
}

export function change(owner, id, value) {
  if (active?.owner !== owner) return
  for (const { node } of active.processors.values())
    node.port.postMessage({ type: 'paramChange', id, value })
  if (active.position && id === 'frequency') mix(active)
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
  const channels = session.program.inputs
  const key = input + ':' + channels
  let buffer = buffers.get(key)
  if (input === 'file') {
    if (!file) throw new Error('Choose an audio file first.')
    buffer = await ctx.decodeAudioData(await file.arrayBuffer())
  } else if (!buffer) {
    const url = new URL('../assets/audio/' + loops[input][1] + '.mp3', import.meta.url)
    const response = await fetch(url)
    if (active !== session) return
    if (!response.ok) throw new Error('Could not load the audio loop.')
    buffer = await ctx.decodeAudioData(await response.arrayBuffer())
    // Drums and Bass are mono recordings stored on the left channel only.
    if (channels === 2 && buffer.numberOfChannels === 2 && !buffer.getChannelData(1).some(Boolean))
      buffer.copyToChannel(buffer.getChannelData(0), 1)
    buffers.set(key, buffer)
  }
  if (active !== session) return
  const node = ctx.createBufferSource()
  node.buffer = buffer
  node.loop = true
  return node
}

async function addProcessor(session, { source, inputs, outputs }) {
  const { ctx, processors, owner } = session
  // Each generated module registers the same name. Scope it to this version.
  const name = 'PluginProcessor' + processors.size
  const register = `const registerProcessor = (_, Class) => globalThis.registerProcessor("${name}", Class);\n`
  const url = URL.createObjectURL(new Blob([register, source], { type: 'text/javascript' }))
  try {
    await ctx.audioWorklet.addModule(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  if (active !== session) return
  const node = new AudioWorkletNode(ctx, name, {
    numberOfInputs: inputs ? 1 : 0,
    channelCount: inputs || 1, channelCountMode: 'explicit',
    outputChannelCount: [outputs]
  })
  node.onprocessorerror = () => {
    if (session !== active) return
    stop(owner)
    owner.error('The audio processor stopped. Check the block and its external functions.')
  }
  for (const [id, value] of Object.entries(owner.project.values))
    node.port.postMessage({ type: 'paramChange', id, value })
  const volume = ctx.createGain()
  volume.gain.value = 0
  session.src?.connect(node)
  node.connect(volume).connect(session.limiter)
  processors.set(source, { node, gain: volume.gain })
}

// The demo switches between two versions of the same block over one audio loop.
export async function switchProgram(owner, program) {
  const session = active
  if (session?.owner !== owner) return
  session.program = program
  if (!session.ready) return
  session.ready = false
  try {
    // A second edit can arrive while the input or a worklet is loading.
    while (!session.processors.has(session.program.source)) {
      await addProcessor(session, session.program)
      if (active !== session) return
    }
    session.ready = true
    mix(session)
  } catch (error) {
    if (active !== session) return
    stop(owner)
    owner.error(error.message || String(error))
  }
}

export async function play(owner, program, input, file) {
  stop()
  const ctx = new AudioContext()
  const session = active = { owner, ctx, program, processors: new Map(), ready: false }
  owner.playing = true
  try {
    if (!ctx.audioWorklet) throw new Error('Audio requires HTTPS or localhost.')
    await ctx.resume()
    if (session !== active) return
    if (program.inputs) session.src = await inputSource(session, input, file)
    if (session !== active) return
    session.position = owner.project.code === sources['wdf/mass_spring_damper/mass_spring_damper.crm']
    const limiter = session.limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.001
    limiter.connect(ctx.destination)
    session.ready = true
    await switchProgram(owner, session.program)
    if (session === active) session.src?.start?.()
  } catch (error) {
    if (session !== active) return
    stop(owner)
    throw error
  }
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', () => stop())
