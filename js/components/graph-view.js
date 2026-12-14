import { diagram } from '../diagram.js'
import { expand, layout, overview } from '../layout.js'
import { icon } from '../icons.js'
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
        <option value="prepared">Prepared</option><option value="optimized">Optimized</option>
      </select>
      <select class="phase" aria-label="Graph phase" hidden>
        <option value="process">Process</option><option value="init">Init</option>
      </select>
      <label title="Common subexpression elimination in this view only" hidden><input type="checkbox" checked> CSE</label>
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
      <div class="detail" hidden><span></span><button class="trace">Trace</button>${button('close', 'Dismiss details')}</div>
    </div>
    <div class="tools">
      <span class="audio">Audio</span><span class="control">Control</span><span class="memory">Feedback</span>
      <div class="zoom">
        ${button('minus', 'Zoom out', '−')}${button('fit', 'Fit to view')}${button('plus', 'Zoom in', '+')}
      </div>
    </div>
  </div>`

function describe(n, model) {
  const parts = [n.label]
  const origin = model.flat.instances[n.raw?.instance]
  if (origin && n.raw.instance > 1) {
    const name = model.definitions[origin.definition].name || 'branch'
    parts.push(name + ' [' + n.raw.instance + ']')
  }
  if (n.raw) parts.push('#' + n.id)
  if (n.rate) parts.push(n.rate)
  if (n.order) parts.push('step ' + n.order)
  if (n.controls?.length) parts.push('controls ' + n.controls.join(', '))
  for (const [s, arm] of n.raw?.guards || []) parts.push((arm ? 'else' : 'then') + ' s' + s)
  if (n.inputs.length) {
    const names = n.inputs.map(p => (p.name ? p.name + ' = ' : '') + (p.literal || p.label + ' (s' + p.signal + ')'))
    parts.push('in ' + names.join(', '))
  }
  if (n.outputs.length) parts.push('out ' + n.outputs.map(p => 's' + p.signal).join(', '))
  return parts.join(' · ')
}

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
      if (width === this.sheet.clientWidth && height === this.sheet.clientHeight) return
      width = this.sheet.clientWidth
      height = this.sheet.clientHeight
      this.fit(true)
    })
    this.stage = $('.stage')
    this.phase = $('.phase')
    this.cse = $('input')
    this.stage.onchange = this.phase.onchange = () => this.reset()
    this.cse.onchange = () => {
      this.path.length = 1
      this.render()
    }
    $('.root').onchange = e => this.showOutputs(false, e.target.value)
    $('.scope').onclick = () => this.showOutputs(!this.view.all)
    $('.back').onclick = () => this.back(this.path.length - 2)
    $('.trace').onclick = () => this.trace(this.selected, this.selectedLevel)
    $('.close').onclick = () => this.select(null)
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
        this.activate(e.target, true)
      }
    }
    this.sheet.onpointerdown = e => this.drag(e)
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
      const hints = ['Show block calls', 'Expand all calls', 'Separate initialization and processing', 'Show schedule and optimizations']
      for (const option of this.stage.options) {
        const tab = document.createElement('button')
        tab.textContent = option.text
        tab.title = hints[option.index]
        tab.value = option.value
        tab.onclick = () => {
          if (this.stage.value === tab.value) return
          this.stage.value = tab.value
          this.reset()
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
      return this.updateValues()
    }
    this.model = model
    this.$('.panel').hidden = false
    this.reset()
  }

  get view() {
    return this.path.at(-1)
  }

  reset() {
    this.path = [{ instance: 1, title: this.model.flat.name }]
    this.render()
  }

  camera() {
    const { x, y, scale } = this
    return { x, y, scale, width: this.sheet.clientWidth, height: this.sheet.clientHeight }
  }

  enter(level, next) {
    const before = this.camera()
    if (level === this.path.length - 1) this.view.camera = before
    this.path.length = level + 1
    this.path.push(next)
    this.navigate(before)
  }

  back(level) {
    this.path.length = level + 1
    this.navigate(this.camera(), this.view.camera)
  }

  navigate(before, restore) {
    const layers = this.layers
    this.render()
    if (restore && restore.width === before.width && restore.height === before.height) {
      this.x = restore.x
      this.y = restore.y
      this.scale = restore.scale
      this.transform()
    }
    if (this.stage.value === 'blocks' && this.drawing.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      animateCalls(this.drawing, before, layers, this.camera(), this.layers)
  }

  trace(n, level) {
    const { instance, parent, caller, output } = this.path[level]
    this.enter(level, { instance, parent, caller, output, focus: n.id, title: n.label + ' #' + n.id })
  }

  showOutputs(all, output = this.view.output) {
    while (this.view.focus != null) this.path.pop()
    this.view.output = output
    this.view.all = all
    this.render()
  }

  activate(target, keyboard = false) {
    const el = target.closest('[data-node]')
    if (!el) return this.select(null)
    const group = el.closest('[data-layer]')
    const layer = group.dataset.layer
    const { scene, level } = this.layers[layer]
    const n = scene.nodes[el.dataset.node]
    const arm = target.closest('[data-arm]')
    const child = arm ? n.links[arm.dataset.arm] : n.kind === 'block' && n.links[0]
    if (n.prefix) this.trace(n, level)
    else if (n.inside && (!arm || child.instance === n.inside.instance)) this.back(level)
    else if (child?.instance >= 0 && !target.closest('[data-fixed]')) {
      const caller = this.path[level].base.items.find(item => item.id === n.id)
      this.enter(level, { ...child, parent: level, caller })
    } else return this.select(n === this.selected ? null : n, level, group)

    if (keyboard) {
      const index = this.layers[layer].scene.nodes.findIndex(node => node.id === n.id)
      const next = this.drawing.children[layer].querySelector(`[data-node="${index}"]`)
      next?.focus({ preventScroll: true })
    }
  }

  select(n, level, group) {
    this.selected = n
    this.selectedLevel = level
    this.$('.detail').hidden = !n
    this.drawing.querySelector('.selected')?.classList.remove('selected')
    if (!n) return
    group.classList.add('selected')
    const details = this.$('.detail span')
    details.textContent = describe(n, this.model)
    details.scrollTop = 0
    this.$('.trace').hidden = !n.inputs.length || n.id === this.path[level].focus
    const id = String(n.id)
    const nodes = this.layers[group.dataset.layer].scene.nodes
    for (const el of group.querySelectorAll('[data-node],[data-from]')) {
      const { from, to, node } = el.dataset
      el.classList.toggle('active', node != null ? nodes[node] === n : from === id || to === id)
    }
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
    root.replaceChildren(...outputs.map(n => new Option(n.label, n.id)))
    if (outputs.some(n => String(n.id) === output)) root.value = output
    return focus ?? outputs[root.selectedIndex].id
  }

  render(keepView = false) {
    this.cancelUpdate()
    const { instance, focus, caller, all } = this.view
    const stage = this.stage.value
    const phase = this.phase.value
    const { items, pair } = diagram(this.model, { stage, phase, instance, cse: this.cse.checked })
    for (const button of this.shadowRoot.querySelectorAll('.stages button'))
      button.setAttribute('aria-pressed', button.value === stage)
    this.phase.hidden = !pair
    this.cse.parentElement.hidden = stage !== 'optimized'
    const start = this.traceRoot(items)
    this.scene = all ? layout(items, null, Infinity, caller) : overview(items, start, caller)
    if (stage === 'blocks') this.view.base = { items, focus: this.scene.focus, depth: this.scene.depth, caller }
    const { nodes } = this.scene
    const scope = this.$('.scope')
    scope.hidden = !all && focus == null && !nodes.some(n => n.prefix) && nodes.length === items.length
    scope.textContent = all && focus == null ? 'Trace' : 'Show all'
    this.$('.back').hidden = this.path.length < 2
    const title = this.$('strong')
    title.textContent = title.title = this.path.map(t => t.title).join(' / ')
    this.$('.empty').hidden = !!nodes.length
    this.select(null)
    this.compose()
    this.controls = [...this.drawing.querySelectorAll('.reading')].map(el => {
      const { scene } = this.layers[el.closest('[data-layer]').dataset.layer]
      const n = scene.nodes[el.parentNode.dataset.node]
      return { el, name: n.control }
    })
    this.readings()
    if (!keepView || !this.scale) this.fit(true)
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
    const scale = Math.max(0.01, Math.min(4, this.scale * factor))
    this.x = x + (this.x - x) * scale / this.scale
    this.y = y + (this.y - y) * scale / this.scale
    this.scale = scale
    this.transform()
  }

  drag(start) {
    if (start.button !== 0 || !start.isPrimary || !this.scene?.width) return
    const x = this.x, y = this.y, target = start.target
    let moved = false
    this.sheet.setPointerCapture(start.pointerId)
    this.sheet.onpointermove = e => {
      const dx = e.clientX - start.clientX, dy = e.clientY - start.clientY
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return
      moved = true
      this.x = x + dx
      this.y = y + dy
      this.transform()
    }
    this.sheet.onpointerup = this.sheet.onpointercancel = e => {
      this.sheet.onpointermove = this.sheet.onpointerup = this.sheet.onpointercancel = null
      if (!moved && e.type === 'pointerup' && this.sheet.contains(target)) this.activate(target)
    }
  }
}

customElements.define('ciaramella-graph', CiaramellaGraph)
