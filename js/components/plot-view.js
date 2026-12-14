import { bounds, draw, titles } from '../plot.js'

const clamp = (x, min, max) => Math.max(min, Math.min(max, x))

export function plotView(root) {
  const svg = root.querySelector('.graph')
  const tools = root.querySelector('.plot-tools')
  let view, series, area, cursor, drag
  let auto, range, manual, frame, lastTime

  function paint() {
    if (!series) return
    area = draw(svg, view, series, range)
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

  function show(key, data) {
    series = data
    auto = bounds(key, series)
    if (key !== view) {
      view = key
      manual = false
      range = auto
      svg.classList.remove('manual')
    }
    svg.setAttribute('aria-label', titles[view] + ' at 48 kHz, ' + series.length + ' outputs')
    if (!frame) {
      lastTime = performance.now() - 16
      frame = requestAnimationFrame(animate)
    }
  }

  function clear() {
    cancelAnimationFrame(frame)
    frame = view = series = area = drag = cursor = null
    svg.replaceChildren()
    tools.hidden = true
  }

  function fit() {
    if (!series) return
    manual = false
    svg.classList.remove('manual')
    range = auto
    paint()
  }

  function navigate(x, y, width, height) {
    if (y + height === y) return
    const end = series[0].length - 1
    x = clamp(x, 0, end - width)
    range = [x, Math.min(end, x + width), y, y + height]
    manual = true
    svg.classList.add('manual')
    paint()
  }

  function zoom(factor, x, y) {
    if (!series) return
    const [first, last, low, high] = range
    const dx = last - first, dy = high - low
    const end = series[0].length - 1
    // Buttons keep a point of the trace in view. The wheel follows the pointer.
    if (x == null) {
      x = view === 'impulse' && first === 0 ? 0 : 0.5
      const sample = series[0][Math.round(first + x * dx)]
      y = clamp((high - sample) / dy, 0, 1)
    }
    const width = clamp(dx * factor, 4, end)
    const span = auto[3] - auto[2]
    const height = clamp(dy * factor, span / 64, span * 2)
    navigate(first + x * (dx - width), low + (1 - y) * (dy - height), width, height)
  }

  tools.querySelector('.zoom-in').onclick = () => zoom(1 / 1.5)
  tools.querySelector('.zoom-out').onclick = () => zoom(1.5)
  tools.querySelector('.auto-scale').onclick = svg.ondblclick = fit

  function point(e) {
    const box = svg.getBoundingClientRect()
    return {
      x: (e.clientX - box.left - area.left) / area.width,
      y: (e.clientY - box.top - area.top) / area.height
    }
  }

  svg.onwheel = e => {
    if (!area || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    const { x, y } = point(e)
    zoom(Math.exp(clamp(e.deltaY * 0.004, -1, 1)), clamp(x, 0, 1), clamp(y, 0, 1))
  }
  svg.onpointerdown = e => {
    if (!area || e.button !== 0 || !e.isPrimary) return
    svg.setPointerCapture(e.pointerId)
    drag = { ...point(e), range }
  }
  svg.onpointermove = e => {
    if (!area || !e.isPrimary) return
    const { x, y } = point(e)
    if (drag) {
      if (drag.x === x && drag.y === y) return
      const [first, last, low, high] = drag.range
      const dx = last - first, dy = high - low
      cursor = null
      navigate(first + (drag.x - x) * dx, low + (y - drag.y) * dy, dx, dy)
    } else {
      cursor = x >= 0 && x <= 1 ? x : null
      area.inspect(cursor)
    }
  }
  svg.onlostpointercapture = () => { drag = null }
  svg.onpointerleave = () => {
    cursor = null
    area?.inspect(null)
  }

  return { show, clear, paint }
}
