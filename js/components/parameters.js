import { icon } from '../icons.js'

const traversal = 4000 // ms from one end to the other

export function parameters(root, { values, ranges }, send, refresh) {
  const running = new Set()
  let frame, last

  function tick(now) {
    // Limit the jump when a background tab becomes visible again.
    const delta = Math.min(100, Math.max(0, now - last)) / traversal
    last = now
    let changed = false
    for (const slider of running)
      if (slider.advance(delta)) changed = true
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
    const label = document.createElement('label')
    const range = document.createElement('input')
    const out = document.createElement('output')
    row.className = 'parameter'
    button.type = 'button'
    button.setAttribute('aria-label', 'Animate ' + key)
    button.disabled = min === max
    Object.assign(range, { type: 'range', min, max, step, value })
    range.setAttribute('aria-label', key)
    out.setAttribute('aria-live', 'off')
    if (unit) out.style.minWidth = (6 + unit.length) + 'ch'

    // Keep a continuous position even for switches and other coarse steps.
    let position = range.valueAsNumber
    let direction = position === max ? -1 : 1
    const slider = { advance, pause }

    function paint() {
      out.value = +range.value + (unit ? ' ' + unit : '')
      range.style.setProperty('--pos', 100 * (range.valueAsNumber - min) / (max - min || 1) + '%')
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
      if (!running.delete(slider)) return
      if (!running.size) cancelAnimationFrame(frame)
      show(false)
    }

    button.onclick = () => {
      if (running.has(slider)) return pause()
      if (!running.size) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
      running.add(slider)
      show(true)
    }
    range.onpointerdown = pause
    range.oninput = () => {
      pause()
      position = range.valueAsNumber
      direction = position === max ? -1 : 1
      if (update()) refresh()
    }
    paint()
    show(false)
    label.append(key, range, out)
    row.append(button, label)
    root.append(row)
  }

  return () => {
    for (const slider of running) slider.pause()
  }
}
