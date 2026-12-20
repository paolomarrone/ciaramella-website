import { examples, exampleId } from './catalog.js'
import './components/graph-view.js'
import { graphs, diagnostic } from './compiler.js'
import { play, stop, change, bypass, switchProgram } from './audio.js'
import { fillLoops, loops } from './loops.js'
import { measure, measurements, plotOptions, responses, signals, titles } from './plot.js'
import { plotView } from './components/plot-view.js'
import { followAudio } from './components/live-plot.js'
import { parameters } from './components/parameters.js'
import { linkSource } from './components/source-links.js'
import { icon } from './icons.js'

const relative = path => new URL('../' + path, import.meta.url)
const list = text => (text || '').split(',').map(s => s.trim()).filter(Boolean)
const defaults = { input: 'drums', plot: 'frequency', response: 'magnitude', ranges: {}, values: {} }

function inline(element) {
  const values = Object.fromEntries(list(element.getAttribute('controls')).map(key => [key, 0]))
  for (const pair of list(element.getAttribute('values'))) {
    const [key, value] = pair.split('=')
    values[key.trim()] = Number(value)
  }
  const ranges = {}
  for (const pair of list(element.getAttribute('ranges'))) {
    const [key, value] = pair.split('=')
    const [min, max, step, unit, scale] = value.split(':')
    ranges[key.trim()] = [+min, +max, +step || 0.01, unit, scale]
  }
  const attributes = {}
  for (const key of ['entry', 'input'])
    if (element.hasAttribute(key)) attributes[key] = element.getAttribute(key)
  return { code: element.textContent.trim(), ...attributes, ranges, values }
}

const template = document.createElement('template')
template.innerHTML = `
  <link rel="stylesheet" href="${relative('css/example.css')}">
  <div class="instrument">
    <div class="workspace">
      <div class="source">
        <div class="head">
          <slot name="files"><strong>${icon('code')}<span class="filename"></span></strong></slot>
          <a class="open" title="Open in Playground" aria-label="Open in Playground">Playground ${icon('external', 15)}</a>
        </div>
        <div class="editor">
          <pre aria-hidden="true"></pre>
          <textarea spellcheck="false" wrap="off" autocomplete="off" autocapitalize="off" autocorrect="off" aria-label="Ciaramella source"></textarea>
        </div>
      </div>
      <div class="analysis">
        <div class="head">
          <div class="views" role="group" aria-label="Output view">
            <select class="tests" aria-label="Test signal"><option value="" hidden>Test signal</option></select>
          </div>
          <select class="plot-select" aria-label="Output view"></select>
          <div class="plot-tools" role="group" aria-label="Plot controls" hidden>
            <button class="log-scale" title="Logarithmic frequency scale" aria-label="Logarithmic frequency scale" aria-pressed="false" hidden>Log</button>
            <button class="hold" aria-pressed="false" hidden>Hold</button>
            <button class="zoom-out" title="Zoom out" aria-label="Zoom out of plot">−</button>
            <button class="auto-scale" title="Fit plot and follow changes" aria-label="Fit plot">${icon('fit', 14)}</button>
            <button class="zoom-in" title="Zoom in · Ctrl + wheel" aria-label="Zoom into plot">+</button>
          </div>
        </div>
        <div class="display" part="display">
          <ciaramella-graph hidden></ciaramella-graph>
          <div class="response" role="group" aria-label="Frequency response" hidden></div>
          <div class="graph" role="img">
            <canvas></canvas>
            <span class="play-hint" hidden>Press Play to compare input and output.</span>
            <div class="cursor" hidden><span></span></div>
          </div>
          <pre class="generated" tabindex="0" hidden></pre>
          <div class="legend"></div>
        </div>
      </div>
    </div>
    <slot name="column"></slot><slot name="row"></slot>
    <div class="error" role="alert" hidden></div>
    <div class="transport">
      <slot name="panes"></slot>
      <slot name="keys"></slot>
      <div class="audio">
        <button class="play" disabled></button>
        <div class="picker">
          <button class="bypass" hidden aria-pressed="false" aria-label="Bypass" title="Bypass · Listen to the unprocessed input">${icon('bypass', 20)}</button>
          <select class="input" aria-label="Audio input"></select>
          <input hidden class="upload" type="file" accept="audio/*">
          <button hidden class="choose" title="Choose audio file">Choose file</button>
        </div>
      </div>
      <div class="params"></div>
    </div>
  </div>`

class CiaramellaExample extends HTMLElement {
  constructor() {
    super()
    this.attachShadow({ mode: 'open' }).append(document.importNode(template.content, true))
    this.$ = selector => this.shadowRoot.querySelector(selector)
    this.diagram = this.$('ciaramella-graph')
    this.response = this.$('.response')
    for (const [mode, title] of Object.entries(responses)) {
      const button = document.createElement('button')
      button.value = mode
      button.textContent = title
      button.onclick = () => {
        if (mode === this.project.response) return
        this.selectResponse(mode)
        this.showResponse()
        this.notify('response')
      }
      this.response.append(button)
    }
    this.studio = this.hasAttribute('studio')
    this.setupViews()
    if (this.studio) {
      this.diagram.setAttribute('studio', '')
      this.$('.workspace').append(this.diagram)
      const fold = document.createElement('button')
      fold.innerHTML = icon('collapse')
      fold.className = 'fold'
      this.foldPlot = folded => {
        this.toggleAttribute('folded', folded)
        fold.title = folded ? 'Show plot' : 'Collapse plot'
        fold.setAttribute('aria-expanded', !folded)
      }
      this.foldPlot(false)
      fold.onclick = () => this.foldPlot(!this.hasAttribute('folded'))
      const rate = document.createElement('small')
      rate.textContent = '48 kHz'
      this.$('.analysis .head').append(rate, fold)
    }
    this.source = linkSource(this.$('.source'), this.diagram, () => this.project)
    this.renderCode = this.source.load
    this.$('textarea').oninput = e => {
      this.pauseParameters()
      this.project.code = e.target.value
      this.version = this.program = null
      this.$('.play').disabled = !this.isPlaying
      this.notify('code')
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.refresh(), 260)
    }
    this.$('.play').onclick = () => {
      if (this.isPlaying) return stop(this)
      this.error('')
      play(this, this.program, this.project.input, this.$('.upload').files[0]).catch(e => this.error(e.message || String(e)))
    }
    this.$('.bypass').onclick = () => this.setBypass(!this.bypassed)
    const input = this.$('.input')
    if (this.studio) input.append(new Option('Audio file…', 'file'), new Option('Microphone', 'mic'))
    fillLoops(input)
    input.onchange = () => {
      const wasPlaying = this.isPlaying
      stop(this)
      this.project.input = input.value
      this.$('.choose').hidden = input.value !== 'file'
      if (wasPlaying && loops.has(input.value)) this.$('.play').click()
      this.notify('input')
    }
    this.$('.choose').onclick = () => this.$('.upload').click()
    this.$('.upload').onchange = e => {
      stop(this)
      this.$('.choose').textContent = e.target.files[0]?.name || 'Choose file'
    }
    this.$('.open').addEventListener('click', () => stop(this))
    this.plot = plotView(this.shadowRoot)
    this.resize = new ResizeObserver(this.plot.paint)
    this.theme = new MutationObserver(this.plot.paint)
    this.visible = new IntersectionObserver(entries => {
      if (entries.some(item => item.isIntersecting)) {
        this.visible.disconnect()
        this.refresh()
      }
    }, { rootMargin: '350px' })
  }

  setupViews() {
    const views = this.$('.views')
    const tests = this.$('.tests')
    this.viewSelect = this.$('.plot-select')
    tests.onchange = this.viewSelect.onchange = e => this.selectView(e.target.value)
    const groups = { 'Test signals': measurements, Audio: signals }
    if (!this.studio) groups.Source = ['graph', 'code']
    for (const [label, keys] of Object.entries(groups)) {
      const group = document.createElement('optgroup')
      group.label = label
      for (const key of keys) {
        group.append(new Option(titles[key], key))
        if (measurements.includes(key)) {
          tests.add(new Option(titles[key], key))
          continue
        }
        const tab = document.createElement('button')
        tab.dataset.view = key
        if (key === 'graph') {
          tab.innerHTML = icon('graph', 15)
          tab.title = titles[key]
        }
        tab.append(titles[key])
        tab.onclick = () => this.selectView(key)
        views.append(tab)
      }
      this.viewSelect.append(group)
    }
  }

  connectedCallback() {
    this.resize.observe(this.$('.graph'))
    this.theme.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    if (this.project) return this.refresh()
    if (this.studio) return
    const id = exampleId(this.getAttribute('example'))
    if (id && !Object.hasOwn(examples, id)) {
      this.error('Unknown example: ' + id)
      return
    }
    const project = id ? { ...examples[id] } : inline(this)
    for (const key of ['plot', 'response'])
      if (this.hasAttribute(key)) project[key] = this.getAttribute(key)
    this.load(project, true)
    this.visible.observe(this)
  }

  disconnectedCallback() {
    this.version = null
    stop(this)
    clearTimeout(this.timer)
    this.pending = false
    this.pauseParameters?.()
    this.resize.disconnect()
    this.theme.disconnect()
    this.visible.disconnect()
    this.plot.clear()
  }

  load(project, lazy = false) {
    clearTimeout(this.timer)
    this.pending = false
    this.pauseParameters?.()
    stop(this)
    this.project = { ...defaults, ...project, values: { ...project.values } }
    this.selectResponse(this.project.response)
    this.responseData = null
    this.response.hidden = true
    this.view = this.project.view || this.project.plot
    this.model = null
    this.program = null
    this.setBypass(false)
    this.$('.bypass').hidden = true
    this.source.connect(null)
    this.diagram.clear()
    this.plot.clear()
    this.$('.generated').textContent = ''
    this.$('.filename').textContent = this.project.filename?.split('/').pop() || this.project.entry + '.crm'
    this.renderCode(this.project.code)
    if (!this.studio) {
      if (document.readyState === 'complete') this.showEntry()
      else window.addEventListener('load', () => this.showEntry(), { once: true })
    }
    const input = this.$('.input')
    input.value = this.project.input
    if (!input.value) input.value = defaults.input
    this.project.input = input.value
    this.$('.choose').hidden = this.project.input !== 'file'
    this.playing = false
    this.pauseParameters = parameters(this.$('.params'), this.project,
      (key, value) => change(this, key, value), () => this.updateValues())
    this.link()
    if (!lazy) this.refresh()
  }

  showEntry() {
    const field = this.$('.editor textarea')
    const row = this.$('.editor .entry')?.parentElement
    if (row && !field.scrollTop && row.offsetTop > field.clientHeight / 2)
      field.scrollTop = row.offsetTop
  }

  replaceCode(code) {
    this.project.code = code
    this.renderCode(code)
    this.link()
    this.refresh()
  }

  setBypass(on) {
    bypass(this, on)
    this.$('.bypass').setAttribute('aria-pressed', on)
  }

  set playing(on) {
    this.isPlaying = on
    this.toggleAttribute('playing', on)
    const button = this.$('.play')
    button.disabled = !on && !this.program
    button.title = button.ariaLabel = on ? 'Stop audio' : 'Play audio'
    button.innerHTML = on ? icon('stop', 15) + ' Stop' : icon('play', 15) + ' Play'
    if (signals.includes(this.view)) {
      this.stopLive()
      if (this.program && this.isConnected) this.preview()
    }
    this.dispatchEvent(new Event('playchange', { bubbles: true }))
  }

  error(message, location) {
    const box = this.$('.error')
    box.hidden = !message
    box.textContent = message
    const here = location?.file === (this.project?.filename || 'main.crm')
    this.$('.invalid')?.classList.remove('invalid')
    if (here) this.$('.editor pre').children[location.line - 1]?.classList.add('invalid')
    if (!location) return
    const { file, line } = location
    if (here || Object.hasOwn(this.project.files || {}, file)) {
      const link = document.createElement('button')
      link.textContent = file + ':' + line
      link.onclick = () => {
        if (here && !this.studio) this.goToLine(line)
        else this.dispatchEvent(new CustomEvent('openline', { detail: location }))
      }
      box.prepend(link, ' ')
    } else box.prepend(file + ':' + line + ' ')
  }

  goToLine(line) {
    const field = this.$('textarea')
    const lines = field.value.split('\n')
    const start = lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0)
    field.focus()
    field.setSelectionRange(start, start + (lines[line - 1]?.length || 0))
    const row = this.$('.editor pre').children[line - 1]
    if (row) field.scrollTop = row.offsetTop - field.clientHeight / 2
  }

  link() {
    if (this.studio) return
    const url = relative('webide.html')
    url.hash = 'project=' + encodeURIComponent(JSON.stringify({ ...this.project, view: this.view }))
    this.$('.open').href = url.href
  }

  notify(detail) {
    this.link()
    this.dispatchEvent(new CustomEvent('projectchange', { bubbles: true, detail }))
  }

  selectView(key) {
    if (!this.program) return
    this.foldPlot?.(false)
    this.view = key
    this.preview()
    this.notify('view')
  }

  selectResponse(mode) {
    this.project.response = Object.hasOwn(responses, mode) ? mode : defaults.response
    for (const button of this.response.children)
      button.setAttribute('aria-pressed', button.value === this.project.response)
  }

  showResponse() {
    this.response.hidden = false
    this.plot.show(this.project.response, this.responseData)
  }

  async updateValues() {
    this.notify('value')
    if (!this.program) return
    // Live plots read the playing processor. Only a stopped generator needs a new preview.
    if (this.view === 'graph' || (signals.includes(this.view) && (this.isPlaying || this.program.inputs)))
      return this.diagram.updateValues()
    // Keep one measurement in flight and use the latest values for the next one.
    if (this.measuring) {
      this.pending = true
      return
    }
    this.measuring = true
    do {
      this.pending = false
      await this.preview()
      // The C view recompiles the block, unlike the live audio processor.
      if (this.view === 'code') await new Promise(done => setTimeout(done, 200))
    } while (this.pending && this.isConnected)
    this.measuring = false
  }

  refresh() {
    this.error('')
    this.version = null
    this.program = null
    try {
      const model = graphs(this.project)
      this.program = model.processor()
      this.model = model
    } catch (e) {
      this.source.connect(null)
      this.$('.play').disabled = !this.isPlaying
      const { message, location } = diagnostic(e)
      this.error(message + (this.model ? ' · Last valid preview' : ''), location)
      return
    }
    const { inputs } = this.program
    if (!inputs) this.setBypass(false)
    this.$('.bypass').hidden = !inputs || Object.hasOwn(this.project.values, 'bypass')
    if (this.isPlaying) switchProgram(this, this.program)
    this.toggleAttribute('has-controls', inputs > 0 || this.$('.params').childElementCount > 0)
    this.$('.input').hidden = !inputs
    this.$('.choose').hidden = !inputs || this.project.input !== 'file'
    this.$('.play').disabled = false
    const options = plotOptions(this.program, this.studio)
    if (!options.includes(this.view)) this.view = inputs ? 'frequency' : 'waveform'
    this.$('.tests').disabled = !inputs
    this.$('.tests').title = inputs ? 'Measure with a test signal' : 'Test signals require an audio input'
    for (const option of this.shadowRoot.querySelectorAll('.analysis option'))
      option.disabled = !options.includes(option.value)
    this.preview()
  }

  stopLive() {
    this.unsubscribe?.()
    this.unsubscribe = null
    this.liveView = null
  }

  async preview() {
    if (!this.program || this.matches('[hide~="plot"]')) return
    const version = this.version = Symbol()
    const c = this.view === 'code'
    const graph = this.view === 'graph'
    const signal = signals.includes(this.view)
    const live = signal && this.isPlaying
    const waiting = signal && !live && this.program.inputs > 0
    if (this.liveView && this.liveView !== this.view) this.stopLive()
    this.$('.play-hint').hidden = !waiting
    this.viewSelect.value = this.view
    this.$('.tests').value = measurements.includes(this.view) ? this.view : ''
    for (const tab of this.shadowRoot.querySelectorAll('.views button'))
      tab.setAttribute('aria-pressed', tab.dataset.view === this.view)
    this.$('.generated').hidden = !c
    this.diagram.hidden = !this.studio && !graph
    this.$('.graph').style.display = c || graph ? 'none' : ''
    this.$('.legend').hidden = c || graph
    this.$('.plot-tools').hidden = c || graph || waiting
    if (this.view !== 'frequency') this.response.hidden = true
    try {
      this.error('')
      if (this.studio || graph) {
        this.source.connect(this.model)
        this.diagram.show(this.model)
      } else this.source.connect(null)
      if (graph) return
      if (c) {
        this.$('.generated').textContent = this.model.compile('C').find(f => f.name.endsWith('.c')).str
        return
      }
      if (waiting) return this.plot.clear({ keepHold: true })
      if (live) {
        if (!this.unsubscribe) {
          this.liveView = this.view
          this.unsubscribe = followAudio(this, this.view)
        }
        return
      }
      const result = await measure(this.program, this.view, this.project.values)
      if (version !== this.version) return
      if (result.error) {
        this.response.hidden = true
        this.plot.clear({ keepHold: true })
        throw new Error(result.error)
      }
      if (this.view === 'frequency') {
        this.responseData = result.series
        this.showResponse()
      } else this.plot.show(this.view, result.series)
    } catch (e) {
      if (version === this.version) this.error(e.message || String(e))
    }
  }
}

customElements.define('ciaramella-example', CiaramellaExample)
