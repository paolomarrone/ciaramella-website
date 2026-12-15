import { icon } from '../icons.js'

const traversal = 4000 // ms from one end to the other
const sweep = 270 // degrees

export function bindDial(knob, range, pause) {
  const min = +range.min, max = +range.max
  let drag
  knob.onpointerdown = e => {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    pause()
    range.focus({ preventScroll: true })
    knob.setPointerCapture(e.pointerId)

    // Use the dial's arc length unless a screen edge would cut the drag short.
    const travel = knob.getBoundingClientRect().height * Math.PI * sweep / 360
    const value = range.valueAsNumber
    const below = knob.ownerDocument.documentElement.clientHeight - e.clientY
    const perPixel = Math.max((max - min) / travel,
      (value - min) / Math.max(1, below - 4),
      (max - value) / Math.max(1, e.clientY - 4))
    drag = { start: e, y: e.clientY, value, perPixel, tap: max - min === +range.step }
  }
  knob.onpointermove = e => {
    if (e.pointerId !== drag?.start.pointerId) return
    const { start, y, perPixel } = drag
    if (drag.tap && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) >= 3) drag.tap = false
    if (e.clientY === y) return
    const delta = (y - e.clientY) * perPixel * (e.shiftKey ? 0.1 : 1)
    drag.y = e.clientY
    drag.value = Math.max(min, Math.min(max, drag.value + delta))
    range.valueAsNumber = drag.value
    range.oninput()
  }
  knob.onpointerup = knob.onpointercancel = knob.onlostpointercapture = e => {
    if (e.pointerId !== drag?.start.pointerId) return
    if (drag.tap && e.type === 'pointerup') {
      range.valueAsNumber = range.valueAsNumber === min ? max : min
      range.oninput()
    }
    drag = null
  }
}

export function parameters(root, { values, ranges }, send, refresh) {
  const running = new Set()
  let frame, last

  function tick(now) {
    // Limit the jump when a background tab becomes visible again.
    const delta = Math.min(100, Math.max(0, now - last)) / traversal
    last = now
    let changed = false
    for (const control of running)
      if (control.advance(delta)) changed = true
    if (changed) refresh()
    if (running.size) frame = requestAnimationFrame(tick)
  }

  root.replaceChildren()
  for (const [key, value] of Object.entries(values)) {
    const [lo, hi, step, unit] = ranges[key] || [0, 1, 0.001]
    const min = Math.min(lo, value)
    const max = Math.max(hi, value)
    const row = document.createElement('div')
    const button = document.createElement('button')
    const label = document.createElement('div')
    const range = document.createElement('input')
    const out = document.createElement('output')
    row.className = 'parameter'
    button.type = 'button'
    button.setAttribute('aria-label', 'Animate ' + key)
    button.disabled = min === max
    Object.assign(range, { type: 'range', min, max, step, value })
    range.setAttribute('aria-label', key)
    out.setAttribute('aria-live', 'off')
    const knob = document.createElement('span')
    knob.className = 'dial'
    knob.title = 'Drag up or down · Shift for fine adjustment'
    knob.append(range)
    bindDial(knob, range, pause)

    // Keep a continuous position even for switches and other coarse steps.
    let position = value
    let direction = position === max ? -1 : 1
    const control = { advance, pause }

    function paint() {
      // Initial values can be more precise than the knob's step.
      const current = values[key]
      out.value = current + (unit ? ' ' + unit : '')
      out.title = out.value
      range.setAttribute('aria-valuetext', out.value)
      knob.style.setProperty('--angle', sweep * (current - min) / (max - min || 1) + 'deg')
    }

    function update() {
      if (values[key] === range.valueAsNumber) return false
      values[key] = range.valueAsNumber
      paint()
      send(key, values[key])
      return true
    }

    function advance(delta) {
      position += direction * delta * (max - min)
      position = Math.max(min, Math.min(max, position))
      if (position === min) direction = 1
      if (position === max) direction = -1
      range.valueAsNumber = position
      return update()
    }

    function show(active) {
      button.setAttribute('aria-pressed', active)
      button.title = (active ? 'Pause ' : 'Animate ') + key
      button.innerHTML = icon(active ? 'pause' : 'play', 12)
    }

    function pause() {
      if (!running.delete(control)) return
      if (!running.size) cancelAnimationFrame(frame)
      show(false)
    }

    button.onclick = () => {
      if (running.has(control)) return pause()
      if (!running.size) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
      running.add(control)
      show(true)
    }
    range.oninput = () => {
      pause()
      position = range.valueAsNumber
      direction = position === max ? -1 : 1
      if (update()) refresh()
    }
    paint()
    show(false)
    label.title = key
    label.append(key, out)
    row.append(knob, label, button)
    root.append(row)
  }

  return () => {
    for (const control of running) control.pause()
  }
}
