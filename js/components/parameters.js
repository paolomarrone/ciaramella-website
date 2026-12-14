import { icon } from '../icons.js'

const traversal = 4000 // ms from one end to the other

function dial(range, pause) {
  const knob = document.createElement('span')
  knob.className = 'dial'
  knob.title = 'Drag up or right to increase · Shift for fine adjustment'
  knob.append(range)
  range.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    pause()
    range.focus({ preventScroll: true })
    range.setPointerCapture(event.pointerId)
    const span = range.max - range.min
    let value = range.valueAsNumber
    let start = event.clientX - event.clientY
    range.onpointermove = e => {
      const position = e.clientX - e.clientY
      value += (position - start) * span / (e.shiftKey ? 1600 : 160)
      value = Math.max(+range.min, Math.min(+range.max, value))
      start = position
      range.valueAsNumber = value
      range.oninput()
    }
    range.onpointerup = e => {
      if (span === +range.step && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 3) {
        range.value = range.value === range.min ? range.max : range.min
        range.oninput()
      }
    }
    range.onlostpointercapture = () => { range.onpointermove = range.onpointerup = null }
  }
  return knob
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
    const knob = dial(range, pause)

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
      knob.style.setProperty('--angle', 270 * (current - min) / (max - min || 1) + 'deg')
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
