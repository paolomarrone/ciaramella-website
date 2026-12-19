import { bounds, logRange, responses, titles, zoomX } from '../plot.js'
import { plotCanvas } from './plot-canvas.js'
import { gestures } from './gestures.js'

const clamp = (x, min, max) => Math.max(min, Math.min(max, x))

export function plotView(root) {
  const surface = root.querySelector('.graph')
  const tools = root.querySelector('.plot-tools')
  const log = tools.querySelector('.log-scale')
  const hold = tools.querySelector('.hold')
  let view, series, draw, area, cursor
  let current, held, reference
  let logBins = false, manual = false
  let auto, range, frame, lastTime

  function visibleRange() {
    return logBins ? logRange(range) : range
  }

  function paint() {
    if (!series) return
    area = draw(series, visibleRange(), logBins, reference)
    if (cursor != null) area?.inspect(cursor)
  }

  // Ease the axes only. The trace and cursor always use measured samples.
  function animate(now) {
    frame = null
    if (!manual && range !== auto) {
      const t = 1 - Math.exp(-Math.max(1, now - lastTime) / 65)
      lastTime = now
      range = range.map((v, i) => v + (auto[i] - v) * t)
      const dx = (auto[1] - auto[0]) / 2000
      const dy = (auto[3] - auto[2]) / 2000
      if (range.every((v, i) => Math.abs(v - auto[i]) < (i < 2 ? dx : dy))) range = auto
      else frame = requestAnimationFrame(animate)
    }
    paint()
  }

  function show(key, measurement) {
    const frequency = Object.hasOwn(responses, key)
    const kind = frequency ? 'frequency' : key
    const channels = data => frequency ? data.map(channel => channel[key]) : data
    current = { kind, measurement }
    const data = channels(measurement)
    if (held && held.measurement.length !== measurement.length) held = null
    reference = held?.kind === kind ? channels(held.measurement) : null
    if (reference && reference[0].length !== data[0].length) held = reference = null

    hold.hidden = !frequency && key !== 'impulse' && key !== 'spectrum'
    hold.setAttribute('aria-pressed', !!reference)
    hold.title = reference ? 'Remove the reference curve' : 'Keep this curve for comparison'
    auto = bounds(key, data, reference)
    if (key !== view || data.length !== series.length || data[0].length !== series[0].length) {
      // Keep the zoomed frequency band, but fit the new vertical units.
      manual = manual && Object.hasOwn(responses, view) && frequency
      range = manual ? [range[0], range[1], auto[2], auto[3]] : auto
      surface.classList.toggle('manual', manual)
      view = key
      log.hidden = view !== 'spectrum'
      logBins = !log.hidden && log.getAttribute('aria-pressed') === 'true'
      draw = plotCanvas(surface, view, data[0])
      const outputs = data.length === 1 ? '1 output' : data.length + ' outputs'
      surface.setAttribute('aria-label', (responses[view] || titles[view]) + ' at 48 kHz, ' + outputs)
      cursor = null
    }
    series = data
    if (!frame) {
      lastTime = performance.now() - 16
      frame = requestAnimationFrame(animate)
    }
  }

  function clear({ keepHold = false } = {}) {
    cancelAnimationFrame(frame)
    frame = view = series = draw = area = cursor = null
    if (!keepHold) held = null
    current = reference = null
    hold.hidden = true
    hold.setAttribute('aria-pressed', false)
    log.hidden = true
    surface.querySelector('canvas').width = 0
    surface.querySelector('.cursor').hidden = true
    tools.hidden = true
  }

  function fit() {
    if (!series) return
    cursor = null
    manual = false
    surface.classList.remove('manual')
    range = auto
    paint()
  }

  function zoom(factor, x, y, panX = 0, panY = 0) {
    if (!series) return
    cursor = null
    const [first, last, low, high] = visibleRange()
    const dx = last - first, dy = high - low
    const end = series[0].length - 1
    // Buttons keep a point of the trace in view. The wheel follows the pointer.
    if (x == null) {
      x = first === 0 && (view === 'impulse' || view === 'spectrum') ? 0 : 0.5
      const sample = series[0][Math.round(first + x * dx)]
      y = Number.isFinite(sample) ? clamp((high - sample) / dy, 0, 1) : 0.5
    }
    const [left, right] = zoomX(first, last, end, factor, x, panX, logBins)
    // Keep harmonic levels comparable when zooming in on a frequency band.
    if (view === 'spectrum') range = [left, right, low, high]
    else {
      const span = auto[3] - auto[2]
      const height = factor === 1 ? dy : clamp(dy * factor, span / 64, span * 2)
      const bottom = low + (1 - y) * (dy - height) + panY * dy
      if (bottom + height === bottom) return
      range = [left, right, bottom, bottom + height]
    }
    manual = true
    surface.classList.add('manual')
    paint()
  }

  hold.onclick = () => {
    // The worker returns fresh samples on every measurement.
    held = reference ? null : current
    show(view, current.measurement)
  }
  log.onclick = () => {
    logBins = !logBins
    log.setAttribute('aria-pressed', logBins)
    cursor = null
    paint()
  }
  tools.querySelector('.zoom-in').onclick = () => zoom(1 / 1.5)
  tools.querySelector('.zoom-out').onclick = () => zoom(1.5)
  tools.querySelector('.auto-scale').onclick = surface.ondblclick = fit

  function point(e) {
    const box = surface.getBoundingClientRect()
    return {
      x: (e.clientX - box.left - area.left) / area.width,
      y: (e.clientY - box.top - area.top) / area.height
    }
  }

  surface.onwheel = e => {
    if (!area || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    const { x, y } = point(e)
    zoom(Math.exp(clamp(e.deltaY * 0.004, -1, 1)), clamp(x, 0, 1), clamp(y, 0, 1))
  }
  function inspect(e) {
    if (!area) return
    const { x } = point(e)
    cursor = x >= 0 && x <= 1 ? x : null
    area.inspect(cursor)
  }
  gestures(surface, {
    tap: inspect,
    hover: inspect,
    move(e, dx, dy, factor) {
      if (!area) return
      if (!manual && !factor && e.pointerType === 'touch') return inspect(e)
      const { x, y } = point(e)
      zoom(factor ? 1 / factor : 1, x, y, dx / area.width, dy / area.height)
    }
  })
  surface.onpointerleave = e => {
    if (e.pointerType === 'touch') return
    cursor = null
    area?.inspect(null)
  }

  return { show, clear, paint }
}
