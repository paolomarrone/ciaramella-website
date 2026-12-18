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
  const dial = example.$('.dial')
  const range = dial.querySelector('input')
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

  function drag(from, to, duration) {
    return [duration, t => {
      const value = from + (to - from) * ease(t)
      const [left, top] = center(dial)
      range.valueAsNumber = value
      range.oninput()
      const travel = dial.offsetHeight * Math.PI * 270 / 360
      point(left, top - (value - initial) * travel)
    }]
  }

  function view(key) {
    return [
      move(() => example.viewSelect.offsetWidth ? example.viewSelect : example.$('[data-view=' + key + ']')),
      press(true),
      [0, () => example.selectView(key)],
      [350], press(false)
    ]
  }

  // [duration in ms, draw]. Zero runs once. A missing draw is a pause.
  const steps = [
    [800], ...edit('x - lp'), [650],
    move(() => dial), press(true),
    drag(initial, 0.62, 1150), drag(0.62, 0.025, 1500), drag(0.025, initial, 650),
    press(false), [400],
    ...view('graph'), [2050],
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
    if (playing && visible && !document.hidden) {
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
    if (step === steps.length) finish()
    else frame = requestAnimationFrame(tick)
  }

  function start() {
    if (!autoplay) {
      example.view = 'frequency'
      example.plot.clear()
      range.valueAsNumber = initial
      range.oninput()
      showFilter('lp')
    }
    autoplay = false
    playing = true
    step = elapsed = progress = 0
    fromX = fromY = undefined
    expression = markOutput()
    expression.part.remove('match')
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
