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

export function change(owner, id, value) {
  if (active?.owner !== owner) return
  active.node?.port.postMessage({ type: 'paramChange', id, value })
  if (active.position && id === 'frequency') {
    // Listen to spring force instead of a displacement of a few micrometres.
    const omega = 2 * Math.PI * active.ctx.sampleRate * (0.001 + 0.04 * value)
    const stiffness = 0.01 * omega * omega
    active.gain.gain.setTargetAtTime(0.18 * stiffness, active.ctx.currentTime, 0.005)
  }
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
  const channels = session.node.channelCount
  const key = input + ':' + channels
  let buffer = buffers.get(key)
  if (input === 'file') {
    if (!file) throw new Error('Choose an audio file first.')
    buffer = await ctx.decodeAudioData(await file.arrayBuffer())
  } else if (!buffer) {
    const url = new URL('../assets/audio/' + loops[input][1] + '.mp3', import.meta.url)
    const response = await fetch(url)
    if (!response.ok) throw new Error('Could not load the audio loop.')
    buffer = await ctx.decodeAudioData(await response.arrayBuffer())
    // Drums and Bass are mono recordings stored on the left channel only.
    if (channels === 2 && buffer.numberOfChannels === 2 && !buffer.getChannelData(1).some(Boolean))
      buffer.copyToChannel(buffer.getChannelData(0), 1)
    buffers.set(key, buffer)
  }
  const node = ctx.createBufferSource()
  node.buffer = buffer
  node.loop = true
  return node
}

export async function play(owner, program, input, file) {
  stop()
  const { source, inputs, outputs } = program
  const ctx = new AudioContext()
  const session = active = { owner, ctx }
  owner.playing = true
  try {
    if (!ctx.audioWorklet) throw new Error('Audio requires HTTPS or localhost.')
    await ctx.resume()
    if (session !== active) return
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    try {
      await ctx.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    if (session !== active) return
    const node = session.node = new AudioWorkletNode(ctx, 'PluginProcessor', {
      numberOfInputs: inputs ? 1 : 0,
      channelCount: inputs || 1, channelCountMode: 'explicit',
      outputChannelCount: [outputs]
    })
    node.onprocessorerror = () => {
      if (session !== active) return
      stop(owner)
      owner.error('The audio processor stopped. Check the block and its external functions.')
    }

    const src = inputs && await inputSource(session, input, file)
    if (session !== active) return
    if (src) {
      src.connect(node)
      src.start?.()
    }
    const gain = session.gain = ctx.createGain()
    session.position = owner.project.code === sources['wdf/mass_spring_damper/mass_spring_damper.crm']
    gain.gain.value = 0
    if (!session.position) gain.gain.setTargetAtTime(inputs ? 0.45 : 0.15, ctx.currentTime, 0.005)
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.001
    node.connect(gain).connect(limiter).connect(ctx.destination)
    for (const [id, value] of Object.entries(owner.project.values)) change(owner, id, value)
  } catch (error) {
    if (session !== active) return
    stop(owner)
    throw error
  }
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', () => stop())
