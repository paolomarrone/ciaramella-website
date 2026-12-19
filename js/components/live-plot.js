import { currentAudio } from '../audio.js'
import { spectrum } from '../spectrum.js'

// Tap the processor ports before playback gain and limiting. Keep channels
// separate so opposite phases cannot cancel in a mono analyser.
function monitor({ src, node, inputs, outputs }, view) {
  const ctx = node.context
  const fft = view === 'spectrum'
  const size = fft ? 8192 : 1024
  const analysers = []
  function tap(source, channels) {
    // Match the worklet's speaker mix, including stereo files feeding mono effects.
    const mix = ctx.createGain()
    mix.channelCountMode = 'explicit'
    mix.channelCount = channels
    const split = ctx.createChannelSplitter(channels)
    source.connect(mix).connect(split)
    for (let i = 0; i < channels; ++i) {
      const analyser = ctx.createAnalyser()
      analyser.fftSize = size
      split.connect(analyser, i)
      analysers.push(analyser)
    }
    return () => source.disconnect(mix)
  }
  const disconnectInput = src && tap(src, inputs)
  const disconnectOutput = tap(node, outputs)
  const samples = analysers.map(() => new Float32Array(size))
  return {
    layout: {
      inputs, sampleRate: ctx.sampleRate,
      range: fft ? [0, size / 2, -100, 6] : [0, size - 1, -1, 1]
    },
    read() {
      analysers.forEach((analyser, i) => analyser.getFloatTimeDomainData(samples[i]))
      return fft ? samples.map(channel => spectrum(channel)) : samples
    },
    disconnect() {
      disconnectInput?.()
      disconnectOutput()
    }
  }
}

export function followAudio(owner, view) {
  const surface = owner.$('.graph')
  let frame, source, meter, last = 0
  function tick(now) {
    frame = requestAnimationFrame(tick)
    if (now - last < 32) return
    last = now
    const audio = currentAudio(owner)
    if (!audio || !surface.clientWidth || !surface.clientHeight) return
    if (surface.checkVisibility && !surface.checkVisibility({ visibilityProperty: true })) return
    if (source !== audio) {
      meter?.disconnect()
      source = audio
      meter = monitor(audio, view)
    }
    owner.plot.show(view, meter.read(), meter.layout)
  }
  frame = requestAnimationFrame(tick)
  return () => {
    cancelAnimationFrame(frame)
    meter?.disconnect()
  }
}
