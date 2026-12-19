import { sourceIndex } from '../source-map.js'
import { icon } from '../icons.js'
import { editor } from './code-editor.js'

// Inspect includes without switching the entry point or touching its undo stack.
export function linkSource(root, graph, project) {
  const head = root.querySelector('.head')
  const body = root.querySelector('.editor')
  const main = editor(body, project, follow)
  const preview = document.createElement('div')
  preview.className = 'included'
  preview.innerHTML = `
    <div class="head">
      <button title="Back to source" aria-label="Back to source">${icon('back')}</button>
      <strong class="filename"></strong><small>Read only</small>
    </div>
    <div class="editor">
      <pre aria-hidden="true"></pre>
      <textarea readonly spellcheck="false" wrap="off" aria-label="Included source"></textarea>
    </div>`
  const included = editor(preview.querySelector('.editor'), () => ({}), follow)
  let model, index, file, selection, hover, pinned = []

  function showFile(name) {
    if (file === name) return
    file = name
    const other = name && name !== model.filename
    body.inert = head.inert = !!other
    if (!other) return preview.remove()
    preview.querySelector('strong').textContent = name
    included.load(model.sourceMap.files[name])
    root.append(preview)
  }

  function mark(ranges, reveal = false) {
    const current = preview.isConnected ? included : main
    current.mark(ranges.filter(loc => loc.file === file), reveal)
  }

  function pin(ranges) {
    hover = selection = null
    pinned = ranges
    if (ranges.length && !ranges.some(loc => loc.file === file)) showFile(ranges[0].file)
    mark(ranges, true)
  }

  function close() {
    showFile(model.filename)
    graph.select(null)
  }
  preview.querySelector('button').onclick = close
  preview.onkeydown = e => { if (e.key === 'Escape') close() }

  function highlight() {
    const open = graph.layers.map(layer => layer.scene.instance)
    graph.highlight(index.match(selection, open))
  }

  function follow(range) {
    if (!index) return
    if (!range) return graph.select(null)
    if (selection?.file === file && selection.start === range.start && selection.end === range.end) return
    pin([])
    selection = { file, ...range }
    highlight()
  }

  function updateIndex() {
    if (!model || model !== graph.model) return
    index = sourceIndex(model, graph.stage.value, graph.phase.value)
    hover = null
    if (selection) highlight()
    else pin([])
  }
  graph.onRender = updateIndex
  graph.onHover = node => {
    if (!index || node === hover) return
    hover = node
    mark(node ? index.locations(node) : pinned)
  }
  graph.onSelect = node => {
    if (index) pin(node ? index.locations(node) : [])
  }
  graph.onBlock = instance => {
    if (!index) return
    const { definition } = model.flat.instances[instance]
    const loc = model.sourceMap.definitions[definition]
    if (loc) {
      graph.select(null)
      pin([loc])
    }
  }

  function connect(next) {
    if (model === next) return
    if (index) graph.select(null)
    model = next
    index = null
    showFile(model?.filename)
    updateIndex()
  }
  body.addEventListener('input', () => connect(null))
  return { load: main.load, connect }
}
