import { icon } from '../icons.js'

const traversal = 4000 // ms from one end to the other
const sweep = 270 // degrees

// Only the dial and its animation use normalized positions.
export function dialScale(min, max, scale) {
  if (scale === 'log' && min > 0 && min < max) {
    const span = Math.log(max / min)
    return {
      position: value => Math.log(value / min) / span,
      value: position => min * Math.exp(position * span)
    }
  }
  return {
    position: value => (value - min) / (max - min || 1),
    value: position => min + position * (max - min)
  }
}

export function bindDial(knob, range, scale, pause, reset) {
  let drag, lastTap
  knob.onpointerdown = e => {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    pause()
    range.focus({ preventScroll: true })
    knob.setPointerCapture(e.pointerId)

    // Use the dial's arc length unless a screen edge would cut the drag short.
    const travel = knob.getBoundingClientRect().height * Math.PI * sweep / 360
    const position = scale.position(range.valueAsNumber)
    const below = knob.ownerDocument.documentElement.clientHeight - e.clientY
    const perPixel = Math.max(1 / travel,
      position / Math.max(1, below - 4),
      (1 - position) / Math.max(1, e.clientY - 4))
    drag = { id: e.pointerId, y: e.clientY, position, perPixel, moved: false }
  }
  knob.onpointermove = e => {
    if (e.pointerId !== drag?.id || e.clientY === drag.y) return
    const delta = (drag.y - e.clientY) * drag.perPixel * (e.shiftKey ? 0.1 : 1)
    drag.moved = true
    drag.y = e.clientY
    drag.position = Math.max(0, Math.min(1, drag.position + delta))
    range.valueAsNumber = scale.value(drag.position)
    range.oninput()
  }
  knob.ondblclick = reset
  knob.onpointerup = knob.onlostpointercapture = e => {
    if (e.pointerId !== drag?.id) return
    // Touch browsers don't always synthesize a double click.
    const tap = e.pointerType === 'touch' && e.type === 'pointerup' && !drag.moved
    if (tap && e.timeStamp - lastTap < 400) reset()
    lastTap = tap ? e.timeStamp : undefined
    drag = null
  }
}

function valueField(key, values, range, pause) {
  const field = document.createElement('input')
  field.className = 'value'
  field.inputMode = +range.min < 0 ? 'text' : 'decimal'
  field.enterKeyHint = 'done'
  field.setAttribute('aria-label', key + ' value')
  let display
  field.onfocus = () => {
    pause()
    display = field.value
    field.value = values[key]
    field.select()
  }
  field.onkeydown = e => {
    if (e.key === 'Escape') field.value = ''
    if (e.key === 'Enter' || e.key === 'Escape') field.blur()
  }
  field.onblur = () => {
    const text = field.value.trim().replace(',', '.')
    field.value = display
    // The initial value can be more precise than the dial's step.
    if (text && Number.isFinite(+text) && +text !== values[key]) {
      range.valueAsNumber = +text
      range.oninput()
    }
  }
  return field
}

export function parameters(root, { values, ranges, defaults = values }, send, refresh) {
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
    const [lo, hi, step, unit, mode] = Object.hasOwn(ranges, key) ? ranges[key] : [0, 1, 0.001]
    const initial = Number.isFinite(defaults?.[key]) ? defaults[key] : value
    const min = Math.min(lo, value, initial)
    const max = Math.max(hi, value, initial)
    const scale = dialScale(min, max, mode)
    const binary = min === 0 && max === 1 && step === 1
    const row = document.createElement('div')
    const button = document.createElement('button')
    const label = document.createElement('div')
    const range = document.createElement('input')
    const knob = document.createElement('span')
    row.className = 'parameter'
    button.type = 'button'
    button.setAttribute('aria-label', 'Animate ' + key)
    button.disabled = min === max
    range.setAttribute('aria-label', key)
    knob.append(range)
    let out
    if (binary) {
      knob.className = 'switch'
      range.type = 'checkbox'
      range.setAttribute('role', 'switch')
      out = document.createElement('output')
    } else {
      Object.assign(range, { type: 'range', min, max, step, value })
      knob.className = 'dial'
      knob.title = 'Drag up or down · Shift for fine adjustment · Double-click to reset'
      bindDial(knob, range, scale, pause, () => set(initial))
      out = valueField(key, values, range, pause)
    }

    // Keep a continuous position even for switches and other coarse steps.
    let position = scale.position(value)
    let direction = position === 1 ? -1 : 1
    const control = { advance, pause }

    function paint() {
      const current = values[key]
      if (binary) {
        range.checked = current >= 0.5
        out.value = range.checked ? 'On' : 'Off'
        return
      }
      range.valueAsNumber = current
      out.value = current + (unit ? ' ' + unit : '')
      range.setAttribute('aria-valuetext', out.value)
      knob.style.setProperty('--angle', sweep * scale.position(current) + 'deg')
    }

    function update(next) {
      if (values[key] === next) return false
      values[key] = next
      paint()
      send(key, next)
      return true
    }

    function set(next) {
      pause()
      position = scale.position(next)
      direction = position === 1 ? -1 : 1
      if (update(next)) refresh()
    }

    function advance(delta) {
      position = Math.max(0, Math.min(1, position + direction * delta))
      if (position === 0) direction = 1
      if (position === 1) direction = -1
      if (binary) return update(Math.round(position))
      range.valueAsNumber = scale.value(position)
      return update(range.valueAsNumber)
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
    range.oninput = () => set(binary ? Number(range.checked) : range.valueAsNumber)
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
