// Render the generated processor with a repeatable test signal, independent of playback.
const rate = 48000
const bins = 320

function response(h) {
  // Goertzel at logarithmically spaced frequencies from 20 Hz to 20 kHz.
  const data = []
  for (let i = 0; i <= bins; ++i) {
    const hz = 20 * 1000 ** (i / bins)
    const c = 2 * Math.cos(2 * Math.PI * hz / rate)
    let a = 0, b = 0
    for (let j = 0; j < h.length; ++j) {
      const t = h[j] + c * a - b
      b = a
      a = t
    }
    data.push(10 * Math.log10(Math.max(1e-14, a * a + b * b - c * a * b)))
  }
  return data
}

export function measure({ source, inputs, outputs }, view, values) {
  let processor
  const load = new Function('AudioWorkletProcessor', 'sampleRate', 'registerProcessor', source)
  load(class { port = {} }, rate, (_, Processor) => { processor = new Processor() })
  for (const [id, value] of Object.entries(values))
    processor.port.onmessage({ data: { type: 'paramChange', id, value } })

  const size = { frequency: 8192, impulse: 512, transfer: 321, samples: 32, waveform: 480,
    envelope: rate, step: rate / 40 }[view]
  const skip = view === 'waveform' ? 4800 : 0
  const x = new Float32Array(skip + size)
  if (view === 'frequency' || view === 'impulse') x[0] = 1
  if (view === 'envelope') x.fill(1)
  if (view === 'step') x.fill(1, size / 10, size / 2)
  if (view === 'transfer' || view === 'samples')
    for (let i = 0; i < size; i++) x[i] = 2 * i / (size - 1) - 1
  if (view === 'waveform')
    for (let i = 0; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * 300 * i / rate)

  const channels = Array.from({ length: outputs }, () => new Float32Array(x.length))
  processor.process([Array(inputs).fill(x)], [channels], {})
  return channels.map(channel => {
    if (!channel.every(Number.isFinite)) throw new Error('Non-finite samples. Check the coefficients.')
    const y = channel.subarray(skip)
    if (view === 'frequency') return response(y)
    if (view !== 'envelope') return y
    return Array.from({ length: bins + 1 }, (_, i) => y[Math.round(i * (size - 1) / bins)])
  })
}
