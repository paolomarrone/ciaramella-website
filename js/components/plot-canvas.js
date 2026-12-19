import canvasPlot from '../vendor/canvasPlot.js'
import { testTone } from '../analysis.js'
import { axis, sampleIndex } from '../plot.js'

function label(n) {
  return Math.abs(n) > 0 && Math.abs(n) < 0.001 ? n.toExponential(1) : +n.toPrecision(4)
}

export function channelColor(i, inputs) {
  if (i < inputs) return i % 2 ? 'input2' : 'input1'
  return ['accent', 'second', 'third'][(i - inputs) % 3]
}

function readings(value, unit, index, series, reference, inputs) {
  const db = unit === ' dB' || unit === ' dBFS'
  function level(s, suffix = unit) {
    const v = s[index]
    if (!Number.isFinite(v)) return '—'
    if (db && v <= -140) return '≤ -140' + suffix
    const n = db && Math.abs(v) < 1e-8 ? 0 : label(v)
    return n + (suffix === ' samples' && Math.abs(n) === 1 ? ' sample' : suffix)
  }
  if (series.length === 1)
    return value + '\n' + level(series[0]) + (reference ? '\nHold ' + level(reference[0]) : '')
  function channel(i) {
    if (!inputs) return String(i + 1)
    if (i < inputs) return inputs === 1 ? 'In' : 'I' + (i + 1)
    return series.length === inputs + 1 ? 'Out' : 'O' + (i - inputs + 1)
  }
  if (!reference)
    return [value, ...series.map((s, i) => channel(i) + ' · ' + level(s))].join('\n')

  // Use one row per output so comparisons fit above the axis on phones.
  const rows = [['Now', 'Hold'], ...series.map((s, i) => [level(s, ''), level(reference[i], '')])]
  const widths = [0, 1].map(col => Math.max(...rows.map(row => row[col].length)))
  const lines = rows.map(([a, b], i) => (i ? channel(i - 1) : '').padEnd(inputs ? 3 : 1)
    + ' ' + a.padStart(widths[0]) + '  ' + b.padStart(widths[1]))
  return [value + (unit ? ' · ' + unit.trim() : ''), ...lines].join('\n')
}

function ticks(start, end, count, minStep = 0) {
  const step = Math.max(minStep, (end - start) / Math.max(1, count))
  const base = 10 ** Math.floor(Math.log10(step))
  const interval = base * [1, 2, 5, 10].find(n => n * base >= step)
  const values = []
  const first = Math.ceil(start / interval)
  for (let i = 0; i <= count + 1; ++i) {
    const value = (first + i) * interval
    if (value > end) break
    values.push(value)
  }
  return values
}

function degrees(low, high, height) {
  const step = [15, 30, 45, 90, 180].find(s => s * height >= 22 * (high - low))
  if (!step || high - low < 45) return ticks(low, high, height / 26)
  const rows = []
  for (let v = Math.ceil(low / step) * step; v <= high; v += step) rows.push(v)
  return rows
}

function grid(ctx, map, scale, log, unit, width, height) {
  const { min: from, max: to } = map.xRange
  const { min: low, max: high } = map.yRange
  const rows = unit === '°' ? degrees(low, high, height) : ticks(low, high, height / 26)
  const cols = log && to / from >= 10
    ? [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter(v => v >= from && v <= to)
    : ticks(from, to, width / 48, scale.minStep)
  const p = {}
  ctx.beginPath()
  ctx.setLineDash([3, 3])
  ctx.textAlign = 'right'
  for (const v of rows) {
    map.mapPoint(from, v, p)
    ctx.moveTo(0, p.y)
    ctx.lineTo(width, p.y)
    ctx.fillText(label(v) + (unit === '°' || v === rows.at(-1) ? unit : ''), -8, p.y + 4, 47)
  }
  ctx.textAlign = 'center'
  let previous = -Infinity
  map.mapPoint(cols.at(-1), low, p)
  const right = p.x
  for (const v of cols) {
    map.mapPoint(v, low, p)
    ctx.moveTo(p.x, 0)
    ctx.lineTo(p.x, height)
    if (p.x !== right && (p.x - previous < 34 || right - p.x < 46)) continue
    const name = scale.unit === ' Hz' && v >= 1000 ? label(v / 1000) + 'k' : label(v)
    ctx.fillText(name + (p.x === right ? scale.unit : ''), p.x, height + 20, 48)
    previous = p.x
  }
  ctx.stroke()
  ctx.setLineDash([])
}

function fill(ctx, points, start, end, width, height, color) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  ctx.beginPath()
  ctx.moveTo(points.x[start], height)
  for (let i = start; i <= end; ++i) ctx.lineTo(points.x[i], points.y[i])
  ctx.lineTo(points.x[end], height)
  ctx.fillStyle = color
  ctx.globalAlpha = 0.07
  ctx.fill()
  ctx.restore()
}

function context(canvas, width, height) {
  const ratio = window.devicePixelRatio || 1
  const w = Math.round(width * ratio), h = Math.round(height * ratio)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0)
  ctx.clearRect(0, 0, width, height)
  return ctx
}

// Keep the strongest bin in each pixel column of a dense spectrum.
function peaks({ x, y }, first, last) {
  let end = first
  for (let i = first; i <= last;) {
    const column = Math.round(x[i])
    let peak = i++
    while (i <= last && Math.round(x[i]) === column) {
      if (y[i] < y[peak]) peak = i
      ++i
    }
    x[end] = x[peak]
    y[end++] = y[peak]
  }
  return end - 1
}

// The sample positions and drawing buffers stay the same as the knobs move.
export function plotCanvas(surface, view, samples, sampleRate, inputs) {
  const canvas = surface.querySelector('canvas')
  const cursor = surface.querySelector('.cursor')
  const readout = cursor.querySelector('span')
  const spectrum = view === 'spectrum'
  const db = view === 'magnitude' || view === 'level' || view === 'burst'
  const phase = view === 'phase', delay = view === 'groupDelay'
  const unit = db ? ' dB' : spectrum ? ' dBFS' : phase ? '°' : delay ? ' samples' : ''
  const scale = axis(view, samples.length - 1, sampleRate)
  const x = Float64Array.from(samples, (_, i) => scale.value(i))
  const tone = view === 'tone' && x.map((_, i) => testTone(i))
  const curve = Object.create(canvasPlot.curve)
  curve.init({ x, y: samples })
  curve.pointRadius = 1.5
  const drawer = Object.create(canvasPlot.curveDrawerLinear)
  const area = Object.create(canvasPlot.area)
  area.init({ x: 0, y: 0 })
  const left = 55, top = 11

  return function draw(series, [first, last, low, high], logBins, reference) {
    const width = surface.clientWidth - left - 25
    const height = surface.clientHeight - top - 26
    if (width <= 0 || height <= 0) return
    const style = getComputedStyle(surface)
    const color = key => style.getPropertyValue('--' + key).trim()
    const ctx = context(canvas, surface.clientWidth, surface.clientHeight)
    ctx.translate(left, top)
    ctx.font = style.font
    ctx.strokeStyle = color('line')
    ctx.fillStyle = color('muted')

    const log = scale.log || logBins
    const map = Object.create(log ? canvasPlot.mapSemiLogX : canvasPlot.mapLinear)
    map.init({ min: scale.value(first), max: scale.value(last) }, { min: low, max: high })
    // mapSemiLogX shifts both axes by half a pixel.
    area.p.x = area.p.y = log ? 0.5 : 0
    area.width = width
    area.height = height
    area.update()
    map.update(area)
    grid(ctx, map, scale, log, delay ? '' : unit, width, height)

    // Keep the entire stroke visible for signals right on a boundary.
    area.p.x = 0
    area.p.y = -2
    area.height += 4
    area.update()
    const start = Math.floor(first), end = Math.ceil(last)
    let visible = false
    function trace(y, stroke, weight) {
      curve.samples.y = y
      curve.lineStyle = stroke
      curve.lineWidth = weight
      curve.updatePart(map, start, end - start + 1)
      if (spectrum && inputs) return curve.drawPart(ctx, area, drawer, start, peaks(curve.mSamples, start, end))
      if (!phase && !delay) return curve.drawPart(ctx, area, drawer, start, end)
      // Break at response zeros and at the ±180° seam.
      for (let i = start; i <= end; ++i) {
        if (!Number.isFinite(y[i])) continue
        const from = i
        while (i < end && Number.isFinite(y[i + 1]) && (!phase || Math.abs(y[i + 1] - y[i]) <= 180)) ++i
        curve.drawPart(ctx, area, drawer, from, i)
        visible = true
      }
    }
    if (tone) {
      ctx.setLineDash([4, 4])
      trace(tone, color('muted'), 1)
      ctx.setLineDash([])
    }
    const stroke = i => color(channelColor(i, inputs))
    if (reference) {
      ctx.save()
      ctx.globalAlpha = 0.65
      ctx.setLineDash([6, 4])
      reference.forEach((s, i) => trace(s, stroke(i), spectrum ? 1.25 : 1.8))
      ctx.restore()
      visible = false
    }
    series.forEach((s, i) => trace(s, stroke(i), spectrum ? 1.25 : i < inputs ? 1.5 : 2.4))
    if (series.length === 1 && db)
      fill(ctx, curve.mSamples, start, end, width, height, curve.lineStyle)
    if ((phase || delay) && !visible)
      ctx.fillText(reference ? 'No current response' : 'No measurable response', width / 2, height / 2, width)

    cursor.hidden = true
    const traces = spectrum && reference ? series.concat(reference) : series
    function inspect(t) {
      cursor.hidden = t == null
      if (cursor.hidden) return
      const index = sampleIndex(view, traces, first, last, t, width, logBins)
      const point = {}
      map.mapPoint(x[index], low, point)
      const pos = point.x
      const prefix = view === 'samples' || view === 'impulse' ? 'n = ' : view === 'transfer' ? 'x = ' : ''
      const value = prefix + (spectrum ? Math.round(x[index]) : label(x[index])) + scale.unit
      cursor.classList.toggle('right', left + pos > surface.clientWidth / 2)
      cursor.style.left = left + pos + 'px'
      cursor.style.top = top + 'px'
      cursor.style.height = height + 'px'
      readout.textContent = readings(value, unit, index, series, reference, inputs)
    }
    return { left, top, width, height, inspect }
  }
}
