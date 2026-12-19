import { icon } from './icons.js'

const ease = t => t * t * (3 - 2 * t)

function highlight(element, pattern) {
  const text = element.textContent
  const match = text.match(pattern)
  if (!match) return
  const span = document.createElement('span')
  span.part.add('match')
  span.textContent = match[0]
  element.replaceChildren(text.slice(0, match.index), span, text.slice(match.index + match[0].length))
  return span
}

export function filterDemo(root) {
  const example = root.querySelector('ciaramella-example')
  const toggle = root.querySelector('.demo-toggle')
  const title = root.querySelector('h2')
  const pointer = root.querySelector('.demo-pointer')
  const generated = example.$('.generated')
  const audio = example.$('.audio')
  const animate = example.$('.parameter button')
  const range = example.$('.dial input')
  const source = example.project.code
  const initial = example.project.values.a
  const output = 'y = lp'
  const line = source.split('\n').findIndex(s => s.trim() === output)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (line < 0) return

  let expression, statement, fromX, fromY
  let frame, last, step, elapsed, progress
  let autoplay = !reduced.matches
  let visible = false
  let playing = false
  let sweeping = false

  function center(element) {
    const box = element.getBoundingClientRect()
    const origin = root.getBoundingClientRect()
    return [box.x - origin.x + box.width / 2, box.y - origin.y + box.height / 2]
  }

  function point(x, y) {
    pointer.style.transform = `translate(${x}px,${y}px)`
    pointer.hidden = false
  }

  function move(target) {
    return [650, t => {
      const [left, top] = center(target())
      fromX ??= left + 130
      fromY ??= top + 45
      point(fromX + (left - fromX) * ease(t), fromY + (top - fromY) * ease(t) - 22 * Math.sin(Math.PI * t))
      if (t === 1) {
        fromX = left
        fromY = top
      }
    }]
  }

  function press(down) {
    return [0, () => pointer.classList.toggle('down', down)]
  }

  function markOutput() {
    return highlight(example.$('.editor pre').children[line], /(?:x - )?lp$/)
  }

  function showFilter(value) {
    example.replaceCode(source.replace(output, 'y = ' + value))
    title.textContent = value === 'lp' ? 'One-pole lowpass' : 'One-pole highpass'
  }

  // Type into the highlighting layer. The editor always holds a complete program.
  function edit(value) {
    return [
      move(() => expression), press(true),
      [320, () => { expression.part.value = 'selection' }],
      press(false),
      [value.length * 140, t => {
        pointer.hidden = true
        expression.part.value = 'typing'
        expression.textContent = value.slice(0, Math.ceil(t * value.length))
      }],
      [0, () => {
        showFilter(value)
        expression = markOutput()
      }]
    ]
  }

  function runKnob(on) {
    if (animate.getAttribute('aria-pressed') !== String(on)) animate.click()
  }

  function resetKnob() {
    range.valueAsNumber = initial
    range.oninput()
  }

  function sweep(on) {
    return [
      move(() => animate), press(true),
      [0, () => {
        sweeping = on
        runKnob(on)
        // The knob has its own animation clock. Restore the exact starting value.
        if (!on) resetKnob()
      }],
      [180], press(false)
    ]
  }

  function view(key) {
    return [
      move(() => example.viewSelect.offsetWidth ? example.viewSelect
        : key === 'frequency' ? example.$('.tests') : example.$('[data-view=' + key + ']')),
      press(true),
      [0, () => example.selectView(key)],
      [350], press(false)
    ]
  }

  // [duration in ms, draw]. Zero runs once. A missing draw is a pause.
  const steps = [
    [800], ...edit('x - lp'), [650],
    ...sweep(true), [1100],
    ...view('graph'), [3500],
    ...sweep(false), [400],
    ...view('code'),
    [0, () => {
      generated.scrollTop = 0
      statement = highlight(generated, /const float y = .+;/)
    }],
    [800, t => {
      if (statement) generated.scrollTop = ease(t) * (statement.offsetTop - generated.clientHeight / 2)
    }],
    [2050],
    ...view('frequency'), [500], ...edit('lp'), [700]
  ]
  const duration = steps.reduce((n, [ms]) => n + ms, 0)

  function update() {
    cancelAnimationFrame(frame)
    const running = playing && visible && !document.hidden
    if (sweeping) runKnob(running)
    if (running) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
    const label = playing ? 'Pause' : step != null ? 'Resume' : progress ? 'Replay' : 'Run'
    toggle.innerHTML = '<span>' + icon(playing ? 'pause' : 'play') + '</span>' + label + ' demo'
  }

  function finish() {
    autoplay = false
    if (step == null) return
    playing = false
    if (sweeping) runKnob(false)
    sweeping = false
    pointer.hidden = true
    pointer.classList.remove('down')
    example.renderCode(example.project.code)
    statement?.replaceWith(statement.textContent)
    statement = step = null
    toggle.style.removeProperty('--progress')
    update()
  }

  function tick(now) {
    const delta = Math.max(0, Math.min(now - last, 80))
    last = now
    elapsed += delta
    progress += delta
    toggle.style.setProperty('--progress', 100 * progress / duration + '%')
    while (step < steps.length) {
      const [ms, draw] = steps[step]
      draw?.(ms ? Math.min(1, elapsed / ms) : 1)
      if (elapsed < ms) break
      elapsed -= ms
      step++
    }
    if (step === steps.length) rewind()
    frame = requestAnimationFrame(tick)
  }

  // The last edit already restored the lowpass. Keep the audio and plot running.
  function rewind() {
    step = elapsed = progress = 0
    fromX = fromY = undefined
    expression.part.remove('match')
    statement = null
    generated.replaceChildren()
    toggle.style.removeProperty('--progress')
  }

  function start() {
    if (!autoplay) {
      example.view = 'frequency'
      example.plot.clear()
      resetKnob()
      showFilter('lp')
    }
    autoplay = false
    playing = true
    expression = markOutput()
    rewind()
    update()
  }

  toggle.hidden = false
  toggle.onclick = () => {
    if (step == null) return start()
    playing = !playing
    update()
  }

  function takeOver(e) {
    const path = e.composedPath()
    if (path.includes(audio)) return
    // Let a swipe scroll the page. A tap still fires click.
    if (e.type === 'pointerdown' && e.pointerType === 'touch' && e.isPrimary &&
        !path[0].closest('.dial, .sheet, .generated')) return
    if (path.includes(animate)) {
      if (!e.isTrusted) return
      sweeping = false
    }
    finish()
  }
  for (const event of ['pointerdown', 'focusin', 'click', 'change'])
    example.shadowRoot.addEventListener(event, takeOver, true)
  example.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey || e.composedPath().includes(generated)) finish()
  }, { passive: true })
  example.addEventListener('projectchange', e => {
    if (e.detail !== 'code') return
    finish()
    title.textContent = 'One-pole filter'
    toggle.hidden = true
  })
  document.addEventListener('visibilitychange', update)
  reduced.addEventListener('change', finish)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (autoplay && entry.intersectionRatio >= 0.45) start()
    else update()
  }, { threshold: [0, 0.45] }).observe(example)
}
