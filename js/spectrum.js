// One-sided peak amplitudes in dBFS. The input length must be a power of two.
export function spectrum(samples) {
  const n = samples.length
  const re = new Float64Array(n)
  const im = new Float64Array(n)

  // Apply a periodic Hann window and store the samples in bit-reversed order.
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = samples[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n))
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
  }

  // Radix-2 FFT. Reuse each rotation across the blocks at this stage.
  for (let half = 1; half < n; half *= 2) {
    for (let k = 0; k < half; k++) {
      const angle = -Math.PI * k / half
      const c = Math.cos(angle), s = Math.sin(angle)
      for (let i = k; i < n; i += 2 * half) {
        const j = i + half
        const x = c * re[j] - s * im[j]
        const y = s * re[j] + c * im[j]
        re[j] = re[i] - x
        im[j] = im[i] - y
        re[i] += x
        im[i] += y
      }
    }
  }

  // The Hann gain is 1/2. Only interior bins have a negative-frequency partner.
  const db = new Float32Array(n / 2 + 1)
  for (let i = 0; i < db.length; i++) {
    const scale = i === 0 || i === n / 2 ? 2 / n : 4 / n
    const amplitude = scale * Math.hypot(re[i], im[i])
    db[i] = 20 * Math.log10(Math.max(1e-7, amplitude))
  }
  return db
}
