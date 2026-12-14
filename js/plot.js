export const titles = {
  frequency: 'Frequency', impulse: 'Impulse', waveform: 'Waveform', samples: 'Samples',
  transfer: 'Transfer', step: 'Step', envelope: 'Envelope', graph: 'Graph', code: 'C code'
}

let worker
let next = 0
const waiting = new Map()

export function measure(program, view, values) {
  if (!worker) {
    // A worker URL must share the host page's origin, even for an embedded demo.
    const script = new URL('./measure-worker.js', import.meta.url)
    const url = URL.createObjectURL(new Blob(['import ' + JSON.stringify(script.href)], { type: 'text/javascript' }))
    worker = new Worker(url, { type: 'module' })
    URL.revokeObjectURL(url)
    worker.onmessage = ({ data }) => {
      waiting.get(data.id)?.(data)
      waiting.delete(data.id)
    }
    worker.onerror = () => {
      waiting.forEach(done => done({ error: 'Could not load the analysis worker.' }))
      waiting.clear()
      worker.terminate()
      worker = null
    }
  }
  return new Promise(done => {
    const id = ++next
    waiting.set(id, done)
    worker.postMessage({ id, program, view, values })
  })
}

const axes = {
  frequency: [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000],
  impulse: [0, 4, 8, 12, 16, 20, 24, 28, 32],
  transfer: [-1, -0.5, 0, 0.5, 1],
  samples: [0, 5, 10, 15, 20, 25, 30],
  waveform: [0, 2, 4, 6, 8, 10],
  envelope: [0, 200, 400, 600, 800, 1000],
  step: [0, 50, 100, 150, 200, 250]
}

function label(n) {
  return Math.abs(n) > 0 && Math.abs(n) < 0.001 ? n.toExponential(0) : +n.toPrecision(3)
}

export function draw(svg, view, series) {
  const db = view === 'frequency'
  const ticks = axes[view]
  const w = Math.max(230, svg.clientWidth)
  const h = Math.max(120, svg.clientHeight)
  const end = w - 24
  const bottom = h - 26
  const top = 11
  let size = series[0].length
  if (view === 'impulse') {
    size = 33
    const peak = Math.max(...series.flatMap(s => Array.from(s, Math.abs)))
    while (size < 512 && series.some(s => s.slice(size).some(v => Math.abs(v) > peak * 0.02)))
      size = Math.min(512, 2 * size - 1)
  }

  const max = Math.max(...series.map(s => Math.max(...s)))
  const min = Math.min(...series.map(s => Math.min(...s)))
  let high = db ? Math.max(0, Math.ceil((max - 0.01) / 6) * 6) : Math.max(0, max)
  let low = db ? Math.min(-12, Math.floor(min / 6) * 6) : Math.min(0, min)
  if (db) low = Math.max(high - 60, low)
  else {
    const scale = Math.max(high, -low) || 1
    high = Math.max(scale, view === 'waveform' ? 1 : 0)
    if (low < 0 || view === 'waveform') low = -high
  }
  const left = db ? 49 : 46
  const x = t => left + (end - left) * t
  const y = v => top + (bottom - top) * (high - Math.max(low, Math.min(v, high))) / (high - low)
  let html = ''
  const rows = db ? Math.min(5, Math.max(2, Math.round((high - low) / 6))) : 4
  for (let i = 0; i <= rows; ++i) {
    const value = high - i * (high - low) / rows
    html += `<path class="grid" d="M${left} ${y(value)}H${end}"/><text x="${left-9}" y="${y(value)+4}" text-anchor="end">${label(value)}${db && !i ? ' dB' : ''}</text>`
  }
  let last = -Infinity
  for (const tick of ticks) {
    const t = db ? Math.log10(tick / 20) / 3 : (tick - ticks[0]) / (ticks.at(-1) - ticks[0])
    html += `<path class="grid" d="M${x(t)} ${top}V${bottom}"/>`
    if (x(t) - last < 33 || (t < 1 && end - x(t) < 42)) continue
    last = x(t)
    let name = db && tick >= 1000 ? tick / 1000 + 'k' : tick
    if (view === 'impulse') name = Math.round(t * (size - 1))
    if (t === 1 && ['envelope','step','waveform'].includes(view)) name += ' ms'
    if (t === 1 && db) name += ' Hz'
    html += `<text x="${x(t)}" y="${h - 5}" text-anchor="middle">${name}</text>`
  }
  series.forEach((s, channel) => {
    let path = ''
    for (let i = 0; i < size; i++)
      path += (i ? 'L' : 'M') + x(i / (size - 1)).toFixed(2) + ',' + y(s[i]).toFixed(2)
    const color = ['var(--accent)', 'var(--second)', 'var(--third)'][channel % 3]
    if (series.length === 1 && db)
      html += `<path fill="${color}" opacity=".07" d="${path} L${end},${bottom} H${left}Z"/>`
    html += `<path class="trace" stroke="${color}" d="${path}"/>`
  })
  svg.innerHTML = html + '<g class="cursor" visibility="hidden"></g>'
  const cursor = svg.lastElementChild
  function inspect(t) {
    const index = Math.round(t * (size - 1))
    const pos = x(index / (size - 1))
    t = index / (size - 1)
    const value = db ? Math.round(20 * 1000 ** t) + ' Hz'
      : view === 'samples' || view === 'impulse' ? 'n = ' + index
      : view === 'transfer' ? 'x = ' + label(t * 2 - 1)
      : label(t * ticks.at(-1)) + ' ms'
    const side = pos > w * 0.53 ? -1 : 1
    const names = [value, ...series.map((s, i) => {
      const prefix = series.length > 1 ? i + 1 + ' · ' : ''
      return prefix + label(s[index]) + (db ? ' dB' : '')
    })]
    const tx = pos + 9 * side
    const anchor = side === 1 ? 'start' : 'end'
    cursor.innerHTML = `<path stroke="var(--muted)" d="M${pos} ${top}V${bottom}"/>` +
      names.map((s, i) => `<text x="${tx}" y="${top + 12 + i * 16}" text-anchor="${anchor}">${s}</text>`).join('')
    cursor.setAttribute('visibility', 'visible')
  }
  svg.onpointermove = e => inspect(Math.max(0, Math.min(1, (e.clientX - svg.getBoundingClientRect().left - left) / (end - left))))
  svg.onpointerleave = () => cursor.setAttribute('visibility', 'hidden')

  svg.setAttribute('aria-label', titles[view] + ' at 48 kHz, ' + series.length + ' outputs. Peak ' + label(max) + (db ? ' dB' : ''))
}
