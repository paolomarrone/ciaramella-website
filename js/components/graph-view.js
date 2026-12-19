import { diagram } from '../diagram.js'
import { expand, layout, overview } from '../layout.js'
import { icon } from '../icons.js'
import { gestures } from './gestures.js'
import { svg, animateCalls } from './graph-svg.js'

const template = document.createElement('template')
function button(name, title, content = icon(name, 16)) {
  return `<button type="button" class="${name}" title="${title}" aria-label="${title}">${content}</button>`
}
template.innerHTML = `
  <link rel="stylesheet" href="${new URL('../../css/diagram.css', import.meta.url)}">
  <dialog aria-label="Signal graph"></dialog>
  <div class="panel">
    <div class="toolbar">
      <select class="stage" aria-label="Graph stage">
        <option value="blocks">Blocks</option><option value="flat">Flat</option>
        <option value="prepared">Pre-optimization</option><option value="optimized">Optimized</option>
      </select>
      <select class="phase" aria-label="Graph phase" hidden>
        <option value="process">Process</option><option value="init">Init</option>
      </select>
      <button class="scope" hidden></button>
      ${button('expand', 'Expand graph')}
    </div>
    <div class="trail">
      ${button('back', 'Go back')}<strong></strong>
      <select class="root" aria-label="Trace output" hidden></select>
    </div>
    <div class="canvas">
      <svg class="sheet" xmlns="http://www.w3.org/2000/svg" aria-label="Signal flow, left to right"><g></g></svg>
      <div class="empty" hidden>No state to initialize</div>
    </div>
    <div class="tools">
      <span class="audio">Audio</span><span class="control">Control</span><span class="memory">Feedback</span>
      <div class="zoom">
        ${button('minus', 'Zoom out', '−')}${button('fit', 'Fit to view')}${button('plus', 'Zoom in', '+')}
      </div>
    </div>
  </div>`

class CiaramellaGraph extends HTMLElement {
  constructor() {
    super()
    this.attachShadow({ mode: 'open' }).append(template.content.cloneNode(true))
    const $ = this.$ = selector => this.shadowRoot.querySelector(selector)
    this.sheet = $('.sheet')
    this.drawing = $('.sheet g')
    // Fractional grid changes can trigger a resize without changing the viewport.
    let width, height
    this.resize = new ResizeObserver(() => {
      const w = this.sheet.clientWidth, h = this.sheet.clientHeight
      if (!w || !h || (width === w && height === h)) return
      if (this.manual && width) {
        this.x += (w - width) / 2
        this.y += (h - height) / 2
        this.transform()
      } else this.fit(true)
      width = w
      height = h
    })
    this.stage = $('.stage')
    this.phase = $('.phase')
    this.stage.onchange = this.phase.onchange = () => this.reset(this.view.all)
    $('.root').onchange = e => this.showOutputs(false, e.target.value)
    $('.scope').onclick = () => this.showOutputs(!this.view.all)
    $('.back').onclick = () => this.back(this.path.length - 2)
    $('.fit').onclick = () => this.fit()
    $('.plus').onclick = () => this.zoom(1.3)
    $('.minus').onclick = () => this.zoom(1 / 1.3)
    const dialog = $('dialog')
    const panel = $('.panel')
    const fullscreen = $('.expand')
    fullscreen.onclick = () => {
      if (dialog.open) return dialog.close()
      dialog.append(panel)
      dialog.showModal()
      dialog.focus()
      fullscreen.innerHTML = icon('close', 16)
      fullscreen.ariaLabel = fullscreen.title = 'Close expanded graph'
    }
    dialog.onclose = () => {
      this.shadowRoot.append(panel)
      fullscreen.innerHTML = icon('expand', 16)
      fullscreen.ariaLabel = fullscreen.title = 'Expand graph'
      fullscreen.focus({ preventScroll: true })
    }
    this.sheet.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.activate(e.target, e)
      }
    }
    const hover = e => {
      const el = e.target.closest('[data-node]')
      const layer = el?.closest('[data-layer]')
      this.onHover?.(layer ? this.layers[layer.dataset.layer].scene.nodes[el.dataset.node] : null)
    }
    this.sheet.onfocusin = e => { if (e.target.matches(':focus-visible')) hover(e) }
    this.sheet.onfocusout = this.sheet.onpointerleave = () => this.onHover?.(null)
    gestures(this.sheet, {
      hover: e => { if (e.pointerType !== 'touch') hover(e) },
      tap: (e, target) => {
        if (this.sheet.contains(target)) this.activate(target, e)
      },
      move: (center, dx, dy, factor) => {
        this.lastTap = null
        if (!this.scale) return
        this.manual = true
        this.x += dx
        this.y += dy
        if (!factor) return this.transform()
        const box = this.sheet.getBoundingClientRect()
        this.zoom(factor, center.clientX - box.left, center.clientY - box.top)
      }
    })
    this.sheet.addEventListener('wheel', e => {
      if (!dialog.open && !e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const rect = this.sheet.getBoundingClientRect()
      this.zoom(Math.exp(-e.deltaY * 0.002), e.clientX - rect.x, e.clientY - rect.y)
    }, { passive: false })
  }

  connectedCallback() {
    if (this.hasAttribute('studio') && !this.$('.stages')) {
      const row = document.createElement('div')
      row.className = 'stages'
      row.innerHTML = icon('graph', 16)
      const hints = ['Show block calls', 'Expand all calls', 'Init and process graphs before optimization', 'Show optimized init and process graphs']
      for (const option of this.stage.options) {
        const tab = document.createElement('button')
        tab.textContent = option.text
        tab.title = hints[option.index]
        tab.value = option.value
        tab.onclick = () => {
          if (this.stage.value === tab.value) return
          this.stage.value = tab.value
          this.reset(this.view.all)
        }
        row.append(tab)
      }
      this.stage.before(row)
    }
    this.resize.observe(this.sheet)
  }

  disconnectedCallback() {
    this.resize.disconnect()
    this.cancelUpdate()
  }

  cancelUpdate() {
    clearTimeout(this.timer)
    this.timer = null
  }

  clear() {
    this.cancelUpdate()
    this.model = null
    this.scene = null
    this.layers = []
    this.path = []
    this.controls = []
    this.lastTap = null
    this.selected = null
    this.drawing.replaceChildren()
    this.$('.panel').hidden = true
  }

  show(model) {
    if (model === this.model) return this.updateValues()
    // Preserve open calls and zoom when only comments or whitespace changed.
    if (this.model && this.model.values === model.values &&
        JSON.stringify(this.model.definitions) === JSON.stringify(model.definitions)) {
      this.model = model
      this.onRender?.()
      return this.updateValues()
    }
    this.model = model
    this.$('.panel').hidden = false
    this.reset()
  }

  get view() {
    return this.path.at(-1)
  }

  reset(all = false) {
    this.path = [{ instance: 1, title: this.model.flat.name, all }]
    this.render()
  }

  camera() {
    const { x, y, scale, manual } = this
    return { x, y, scale, manual, width: this.sheet.clientWidth, height: this.sheet.clientHeight }
  }

  enter(level, next) {
    const before = this.camera()
    if (level === this.path.length - 1) this.view.camera = before
    this.path.length = level + 1
    this.path.push(next)
    this.navigate(before)
    if (next.instance !== this.path[level].instance) this.onBlock?.(next.instance)
  }

  back(level) {
    const previous = this.view.instance
    this.path.length = level + 1
    this.navigate(this.camera(), this.view.camera)
    if (this.view.instance !== previous) this.onBlock?.(this.view.instance)
  }

  navigate(before, restore) {
    const layers = this.layers
    this.render()
    if (restore && restore.width === before.width && restore.height === before.height) {
      this.x = restore.x
      this.y = restore.y
      this.scale = restore.scale
      this.manual = restore.manual
      this.transform()
    }
    if (this.stage.value === 'blocks' && this.drawing.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      animateCalls(this.drawing, before, layers, this.camera(), this.layers)
  }

  showOutputs(all, output = this.view.output) {
    while (this.view.focus != null) this.path.pop()
    this.view.output = output
    this.view.all = all
    this.render()
  }

  activate(target, event) {
    const keyboard = event.type === 'keydown'
    const last = this.lastTap
    this.lastTap = null
    const el = target.closest('[data-node]')
    if (!el) return this.select(null)
    const group = el.closest('[data-layer]')
    const layer = group.dataset.layer
    const { scene, level } = this.layers[layer]
    const n = scene.nodes[el.dataset.node]
    const focus = n.traceId ?? n.id
    const arm = target.closest('[data-arm]')
    const child = arm ? n.links[arm.dataset.arm] : n.kind === 'block' && n.links[0]
    if (n.inside && (!arm || child.instance === n.inside.instance)) this.back(level)
    else if (child?.instance >= 0) {
      const caller = this.path[level].base.items.find(item => item.id === n.id)
      this.enter(level, { ...child, parent: level, caller })
    } else {
      const follow = keyboard || (last?.node === n && event.timeStamp - last.time < 400)
      const traceable = (n.prefix || n.inputs.length) && focus !== scene.focus
      if (!follow) this.lastTap = { node: n, time: event.timeStamp }
      if (!follow || !traceable)
        return this.select(n === this.selected ? null : n)
      const { instance, parent, caller, output } = this.path[level]
      this.enter(level, { instance, parent, caller, output, focus, title: n.label + ' #' + focus })
    }

    if (keyboard) {
      const index = this.layers[layer].scene.nodes.findIndex(node => node.id === focus)
      const next = this.drawing.children[layer].querySelector(`[data-node="${index}"]`)
      next?.focus({ preventScroll: true })
    }
  }

  select(n) {
    this.highlight(item => item === n, n)
    this.onSelect?.(n)
  }

  highlight(matches, selected = null) {
    this.selected = selected
    let hidden = false
    for (const [i, { scene }] of this.layers.entries()) {
      const group = this.drawing.children[i]
      const { nodes, items } = scene
      const active = new Set(nodes.filter(matches).map(n => String(n.id)))
      group.classList.toggle('selected', active.size > 0)
      if (!active.size) {
        if (items.length > nodes.length && items.some(matches)) hidden = true
        continue
      }
      for (const el of group.querySelectorAll('[data-node],[data-from]')) {
        const { from, to, node } = el.dataset
        const match = node != null ? active.has(String(nodes[node].id)) : active.has(from) || active.has(to)
        el.classList.toggle('active', match)
      }
    }
    const scope = this.$('.scope')
    scope.classList.toggle('match', hidden)
    scope.title = hidden ? 'Show the selected expression' : ''
  }

  // Size the open calls from the inside out. Draw each scope in its own
  // group so repeated calls can use the same local node and signal IDs.
  compose() {
    const layers = []
    let scene = this.scene
    let level = this.path.length - 1
    for (;;) {
      scene.instance = this.path[level].instance
      layers.unshift({ scene, level })
      level = this.path[level].parent
      if (level == null) break
      scene = expand(this.path[level].base, scene)
    }
    this.layers = layers
    let x = 0, y = 0
    this.frame = null
    let markup = ''
    for (const [i, layer] of layers.entries()) {
      const { scene } = layer
      layer.x = x
      layer.y = y
      markup += `<g transform="translate(${x},${y})" data-layer="${i}">${svg(scene)}</g>`
      const open = scene.nodes.find(n => n.inside)
      if (!open) break
      this.frame = { x: x + open.x, y: y + open.y, width: open.w, height: open.h }
      x = this.frame.x + open.innerX
      y = this.frame.y + open.innerY
    }
    this.drawing.innerHTML = markup
  }

  traceRoot(items) {
    const root = this.$('.root')
    const { all, focus, output } = this.view
    const outputs = items.filter(n => n.kind === 'output')
    root.hidden = all || outputs.length < 5
    if (root.hidden) return focus
    const options = outputs.map(n => new Option(n.label, n.id))
    if (this.stage.value === 'blocks') options.unshift(new Option('All outputs', ''))
    root.replaceChildren(...options)
    if (output != null) root.value = output
    return focus ?? outputs.find(n => String(n.id) === root.value)?.id
  }

  render(keepView = false) {
    this.cancelUpdate()
    const { instance, focus, caller, all } = this.view
    const stage = this.stage.value
    const phase = this.phase.value
    const { items, pair } = diagram(this.model, { stage, phase, instance })
    for (const button of this.shadowRoot.querySelectorAll('.stages button'))
      button.setAttribute('aria-pressed', button.value === stage)
    this.phase.hidden = !pair
    const start = this.traceRoot(items)
    this.scene = all ? layout(items, null, Infinity, caller) : overview(items, start, caller)
    if (stage === 'blocks') this.view.base = { items, focus: this.scene.focus, depth: this.scene.depth, caller }
    const { nodes } = this.scene
    const scope = this.$('.scope')
    scope.hidden = !all && start == null && !nodes.some(n => n.prefix) && nodes.length >= items.length
    scope.textContent = all && focus == null ? 'Overview' : 'Show all'
    this.$('.back').hidden = this.path.length < 2
    const title = this.$('strong')
    title.textContent = title.title = this.path.map(t => t.title).join(' / ')
    this.$('.empty').hidden = !!nodes.length
    this.lastTap = null
    this.selected = null
    this.compose()
    this.controls = [...this.drawing.querySelectorAll('.reading')].map(el => {
      const { scene } = this.layers[el.closest('[data-layer]').dataset.layer]
      const n = scene.nodes[el.parentNode.dataset.node]
      return { el, name: n.control }
    })
    this.readings()
    if (!keepView || !this.scale) this.fit(true)
    this.onRender?.()
  }

  readings() {
    for (const { el, name } of this.controls)
      el.textContent = +this.model.values[name].toPrecision(4)
  }

  updateValues() {
    if (!this.model) return
    if (this.phase.hidden || this.phase.value !== 'init') return this.readings()
    // Initial values are part of the compiled init graph.
    if (!this.timer) this.timer = setTimeout(() => {
      this.timer = null
      if (!this.hidden && !this.phase.hidden && this.phase.value === 'init') this.render(true)
    }, 140)
  }

  transform() {
    this.drawing.setAttribute('transform', `translate(${this.x},${this.y}) scale(${this.scale})`)
  }

  fit(focus = false) {
    this.manual = false
    if (!this.scene?.width || this.sheet.clientWidth <= 42 || this.sheet.clientHeight <= 28) return
    const { width, height } = this.layers[0].scene
    const w = this.sheet.clientWidth, h = this.sheet.clientHeight
    const box = focus && this.frame
    const maxScale = focus && this.hasAttribute('studio') ? 1 : 1.5
    let scale = Math.min(maxScale, (w - 42) / width, (h - 28) / height)
    if (box) {
      const margin = Math.min(370, w * 0.62)
      scale = Math.max(scale, Math.min(0.82, w / (box.width + margin), h / (box.height + 84)))
    }
    function position(size, total, center) {
      const space = size - total * scale
      if (!box || space >= 0) return space / 2
      return Math.max(space - 16, Math.min(16, size / 2 - center * scale))
    }
    this.scale = scale
    this.x = position(w, width, box && box.x + box.width / 2)
    this.y = position(h, height, box && box.y + box.height / 2)
    this.transform()
  }

  zoom(factor, x = this.sheet.clientWidth / 2, y = this.sheet.clientHeight / 2) {
    if (!this.scale) return
    this.manual = true
    const scale = Math.max(0.01, Math.min(4, this.scale * factor))
    this.x = x + (this.x - x) * scale / this.scale
    this.y = y + (this.y - y) * scale / this.scale
    this.scale = scale
    this.transform()
  }
}

customElements.define('ciaramella-graph', CiaramellaGraph)
