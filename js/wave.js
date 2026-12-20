// Sweep a bank of phase-shifted partials across the page.
export function wavePath(a, s) {
  let d = ''
  for (let x = 0; x <= 600; x += 2) {
    const t = x / 600
    const w = Math.PI * (t * (4.8 + a) - 0.63 * s + 0.35)
    const amp = Math.sin(Math.PI * t) ** 1.5
    const v = 78 * Math.sin(w) + 32 * Math.sin(w * 1.94 + s * 3.5)
    const y = 135 + amp * v + (s - 0.5) * (8 + 47 * Math.sin(Math.PI * t))
    d += (x ? 'L' : 'M') + x + ' ' + y.toFixed(1)
  }
  return d
}
