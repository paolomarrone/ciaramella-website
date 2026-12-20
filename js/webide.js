import { examples, exampleId, fillExamples, playground } from './catalog.js'
import { licenses } from './vendor/examples.js'
import { move, position, trackEdits } from './editor-history.js'
import { mobileLayout } from './mobile.js'
import { graphs, settings, exportSettings, buildCommand, formatPairs } from './compiler.js'
import { icon } from './icons.js'
import { zip } from './zip.js'
import { sourceProject, validProject, validSession, snapshot, encodeShare, decodeShare } from './projects.js'

const $ = selector => document.querySelector(selector)
const demo = $('ciaramella-example')
const field = demo.shadowRoot.querySelector('textarea')
const form = $('#settings')
const fields = form.elements
const target = $('#target')
const bindings = $('#bindings')
const headers = $('#headers')
const command = $('#build-command')
const downloadAll = $('#download-all')
const tabs = []
let current

trackEdits(field, () => current)
const showCode = mobileLayout(demo, field)

const storageKey = 'ciaramella.playground'
const hash = location.hash
let shared = hash.startsWith('#share=')
let timer, lastSaved

function remember() {
  current.pos = position(field)
  current.view = demo.view
}

function saveSession() {
  clearTimeout(timer)
  if (!current) return
  remember()
  const files = tabs.map(({ project, link, pos, view, exports }) => ({ project, link, pos, view, exports }))
  try {
    const data = JSON.stringify({ files, active: tabs.indexOf(current), target: target.value })
    // Closing an idle window should not overwrite edits made in another one.
    if (data !== lastSaved) {
      // Edits to a link stay in this browser tab, separate from the local workspace.
      if (shared) sessionStorage.setItem(storageKey + hash, data)
      else localStorage.setItem(storageKey, data)
    }
    lastSaved = data
    $('#storage').hidden = true
  } catch {
    $('#storage').hidden = false
  }
}

function scheduleSave() {
  clearTimeout(timer)
  timer = setTimeout(saveSession, 350)
}

window.addEventListener('pagehide', saveSession)
window.addEventListener('hashchange', () => {
  if (shared || location.hash.startsWith('#share=')) location.reload()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveSession()
})

function clearExport() {
  downloadAll.hidden = true
  downloadAll.onclick = null
  command.hidden = true
  $('#exports').replaceChildren()
  $('#export-error').textContent = ''
}

function download(name, data) {
  const link = document.createElement('a')
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data
  link.download = name.split('/').pop()
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function downloadArchive(entry, sources, files) {
  try {
    const build = files.map(({ name, str }) => ({ name: 'build/' + target.value + '/' + name, str }))
    download(entry + '.zip', zip([...sources, ...build]))
  } catch (e) {
    $('#export-error').textContent = e.message
  }
}

function showFile({ name, str }) {
  const file = document.createElement('details')
  const summary = document.createElement('summary')
  const button = document.createElement('button')
  button.textContent = 'Download'
  button.setAttribute('aria-label', 'Download ' + name)
  button.onclick = () => download(name, str)
  summary.append(name, button)
  const code = document.createElement('pre')
  code.textContent = str
  file.append(summary, code)
  $('#exports').append(file)
}

function exportFiles() {
  clearExport()
  const { filename, code, entry } = demo.project
  const sources = [{ name: filename, str: code }]
  try {
    const options = exportSettings(bindings.value, headers.value)
    const model = graphs(demo.project, options)
    for (const [name, str] of model.includes) sources.push({ name, str })
    for (const [name, str] of Object.entries(licenses)) {
      const source = name.replace(/\.LICENSE$/, '.crm')
      if (filename === source || model.includes.has(source)) sources.push({ name, str })
    }
    const files = model.compile(target.value)
    command.querySelector('code').textContent = buildCommand(demo.project, target.value, options)
    command.hidden = false
    files.forEach(showFile)
    downloadAll.hidden = false
    downloadAll.onclick = () => downloadArchive(entry, sources, files)
  } catch (e) {
    $('#export-error').textContent = e.message
  }
  sources.forEach(showFile)
}

function selectTarget() {
  const options = current.exports[target.value]
  bindings.value = options?.bindings || ''
  headers.parentElement.hidden = !['C', 'cpp', 'tibia', 'VST2'].includes(target.value)
  headers.value = headers.parentElement.hidden ? '' : options?.headers || ''
  exportFiles()
}

function configure() {
  demo.pauseParameters()
  const { entry, values, initial, includePaths = [], optimizations, debug } = demo.project
  fields.entry.value = entry
  fields.controls.value = Object.keys(values).join(', ')
  fields.initial.value = formatPairs({ ...initial, ...values }, ', ')
  fields.includePaths.value = includePaths.join(', ')
  fields.optimizations.value = optimizations ? optimizations.join(', ') || 'none' : 'all'
  fields.debug.checked = !!debug
  $('.notice').textContent = ''
  $('#config').showModal()
}

function activate(tab) {
  if (tab !== current) showCode(tab.project)
  if (current) {
    remember()
    if (current !== tab && location.hash && !shared) history.replaceState(null, '', location.pathname + location.search)
  }
  current = tab
  for (const t of tabs) t.button.classList.toggle('active', t === tab)
  const files = Object.fromEntries(tabs.map(t => [t.project.filename, t.project.code]))
  demo.load({ ...tab.project, view: tab.view, files })
  move(field, tab.pos)
  scheduleSave()
  clearExport()
  requestAnimationFrame(() => tab.button.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
}

function saveProject() {
  const { files, view, ...project } = demo.project
  current.project = { ...project, values: { ...project.values } }
  scheduleSave()
}

function rename(tab) {
  if (tab.input) return tab.input.focus()
  const file = tab.project.filename
  const input = tab.input = document.createElement('input')
  input.setAttribute('aria-label', 'Filename')
  input.enterKeyHint = 'done'
  input.autocapitalize = 'off'
  input.spellcheck = false
  input.value = file
  tab.label.replaceWith(input)
  tab.edit.hidden = true
  input.focus()
  const start = file.lastIndexOf('/') + 1
  const ext = file.lastIndexOf('.')
  input.setSelectionRange(start, ext > start ? ext : file.length)
  function finish(focus = true) {
    tab.input = null
    input.replaceWith(tab.label)
    tab.edit.hidden = false
    if (focus) tab.label.focus()
  }
  input.onblur = () => { if (tab.input) finish(false) }
  input.oninput = () => input.setCustomValidity('')
  input.onkeydown = event => {
    if (event.isComposing) return
    if (event.key === 'Escape') return finish()
    if (event.key !== 'Enter') return
    event.preventDefault()
    let name = input.value.trim()
    if (!name || name.split('/').some(part => !part || part === '.' || part === '..')) {
      input.setCustomValidity('Enter a filename.')
      return input.reportValidity()
    }
    if (!name.split('/').pop().includes('.')) name += '.crm'
    if (tabs.some(t => t !== tab && t.project.filename === name)) {
      input.setCustomValidity('A file with this name is already open.')
      return input.reportValidity()
    }
    finish()
    if (name === file) return
    tab.project.filename = name
    setName(tab)
    activate(tab)
  }
}

function setName(tab) {
  const { filename } = tab.project
  tab.label.textContent = filename.split('/').pop()
  tab.label.title = filename + ' · Double-click or press F2 to rename'
  tab.close.setAttribute('aria-label', 'Close ' + filename)
}

function add(project, saved) {
  let filename = project.filename || (project.entry || 'untitled') + '.crm'
  const base = filename.replace(/\.crm$/, '')
  for (let n = 2; tabs.some(t => t.project.filename === filename); ++n)
    filename = base + '-' + n + '.crm'
  const button = document.createElement('div')
  button.className = 'tab'
  const label = document.createElement('button')
  label.className = 'name'
  const edit = document.createElement('button')
  edit.className = 'rename'
  edit.title = 'Rename file (F2)'
  edit.setAttribute('aria-label', 'Rename file')
  edit.innerHTML = icon('pencil', 13)
  const close = document.createElement('button')
  close.innerHTML = icon('close', 15)
  const tab = { project: { defaults: project.values, ...project, filename }, button, label, close, edit }
  tab.exports = saved?.exports || {}
  tab.link = saved?.link
  tab.view = saved?.view ?? project.view
  tab.pos = saved?.pos
  tab.undo = []
  tab.redo = []
  setName(tab)
  label.onclick = () => { if (current !== tab) activate(tab) }
  label.ondblclick = edit.onclick = () => rename(tab)
  close.onclick = () => {
    const index = tabs.indexOf(tab)
    button.remove()
    tabs.splice(index, 1)
    if (!tabs.length) return newFile()
    if (current === tab) return activate(tabs[Math.min(index, tabs.length - 1)])
    const path = tab.project.filename
    delete demo.project.files[path]
    if (!demo.program || demo.model.includes.has(path)) return activate(current)
    clearExport()
    scheduleSave()
  }
  button.append(label, edit, close)
  $('#tabs').append(button)
  tabs.push(tab)
  if (!saved) activate(tab)
}

function newFile() {
  add({ entry: 'main', filename: 'untitled.crm', code: 'y = main(x) {\n    y = x\n}', values: {} })
  rename(current)
}

function apply() {
  const options = settings(Object.fromEntries(new FormData(form)))
  current.project = { ...current.project, ...options, defaults: options.values }
  activate(current)
  $('#config').close()
}

demo.addEventListener('projectchange', saveProject)
$('#configure').onclick = configure
demo.addEventListener('openline', ({ detail }) => {
  const tab = tabs.find(t => t.project.filename === detail.file)
  if (!tab) return
  if (tab !== current) activate(tab)
  else showCode()
  demo.goToLine(detail.line)
})
form.onsubmit = e => {
  e.preventDefault()
  try { apply() } catch (error) { $('.notice').textContent = error.message }
}

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.cancel').onclick = () => dialog.close()
  dialog.onclick = e => {
    if (e.target === dialog &&
        (e.offsetX < 0 || e.offsetY < 0 || e.offsetX > dialog.clientWidth || e.offsetY > dialog.clientHeight))
      dialog.close()
  }
}
document.onkeydown = e => {
  if (e.key === 'F2' && !document.querySelector('dialog[open]')) {
    e.preventDefault()
    rename(current)
  }
}

function splitter(id, initial) {
  const handle = $('#' + id)
  const vertical = id === 'column'
  const min = vertical ? 31 : 25
  const max = vertical ? 69 : 77
  handle.setAttribute('aria-valuemin', min)
  handle.setAttribute('aria-valuemax', max)
  let value
  function set(percent) {
    value = Math.max(min, Math.min(max, percent))
    if (vertical) demo.style.setProperty('--column', value + '%')
    else {
      demo.style.setProperty('--upper', value + 'fr')
      demo.style.setProperty('--lower', (100 - value) + 'fr')
    }
    handle.setAttribute('aria-valuenow', Math.round(value))
  }
  set(initial)
  handle.title = 'Drag to resize · Double-click to reset'
  handle.ondblclick = () => set(initial)
  handle.onkeydown = e => {
    const less = vertical ? 'ArrowLeft' : 'ArrowUp'
    const more = vertical ? 'ArrowRight' : 'ArrowDown'
    if (e.key !== less && e.key !== more) return
    e.preventDefault()
    set(value + (e.key === less ? -3 : 3))
  }
  handle.onpointerdown = e => {
    if (e.button !== 0) return
    handle.setPointerCapture(e.pointerId)
    const box = demo.getBoundingClientRect()
    const error = demo.shadowRoot.querySelector('.error').offsetHeight
    const height = demo.shadowRoot.querySelector('ciaramella-graph').offsetHeight - error
    handle.onpointermove = event => {
      const t = vertical ? (event.clientX - box.x) / box.width : (event.clientY - box.y - error) / height
      set(t * 100)
    }
    handle.onlostpointercapture = () => { handle.onpointermove = null }
  }
}

splitter('column', 42)
splitter('row', 58)

fillExamples($('#examples'), playground)
$('#examples').onchange = e => {
  if (e.target.value) add(examples[e.target.value])
  e.target.value = ''
}
$('#add').onclick = newFile
demo.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key !== 's' || e.isComposing) return
  e.preventDefault()
  if (!e.repeat) download(demo.project.filename, demo.project.code)
})
$('#import').onclick = () => $('#file').click()
$('#file').onchange = async e => {
  for (const file of e.target.files) add(sourceProject(file.name, await file.text()))
  e.target.value = ''
}
target.onchange = () => {
  selectTarget()
  scheduleSave()
}
$('#output').onclose = clearExport
bindings.oninput = headers.oninput = () => {
  current.exports[target.value] = { bindings: bindings.value, headers: headers.value }
  scheduleSave()
  exportFiles()
}
$('#export').onclick = () => {
  demo.pauseParameters()
  selectTarget()
  $('#output').showModal()
}

$('#share').onclick = async () => {
  const link = $('#share-link')
  const note = $('#share-note')
  demo.pauseParameters()
  const { project, view } = demo
  const notes = []
  let includes = []
  try {
    includes = (demo.program ? demo.model : graphs(project)).includes
  } catch {
    notes.push('Could not resolve dependencies. Only the current file is included.')
  }
  if (project.input === 'file' || project.input === 'mic')
    notes.push('Local audio and microphone input are omitted.')
  const session = snapshot(project, includes, { view, target: target.value, exports: current.exports })
  $('#share-files').textContent = session.files.map(f => f.project.filename).join(', ')
  note.textContent = notes.join(' ')
  link.hidden = true
  $('#sharing').showModal()
  try {
    const url = new URL(location.pathname, location.origin)
    url.hash = 'share=' + await encodeShare(session)
    link.querySelector('code').textContent = url.href
    link.hidden = false
  } catch (error) {
    note.textContent = error.message
  }
}

function restoreSession(session) {
  if (!validSession(session)) return
  for (const file of session.files) add(file.project, file)
  if (session.target) target.value = session.target
  if (!target.value) target.selectedIndex = 0
  return tabs[session.active]
}

function savedSession() {
  try {
    lastSaved = shared ? sessionStorage.getItem(storageKey + hash) : localStorage.getItem(storageKey)
    return JSON.parse(lastSaved)
  } catch { /* Storage unavailable or invalid session. */ }
}

function linkedProject() {
  const id = exampleId(new URLSearchParams(location.hash.slice(1)).get('example'))
  if (Object.hasOwn(examples, id)) return examples[id]
  if (location.hash.startsWith('#project=')) {
    try {
      const project = JSON.parse(decodeURIComponent(location.hash.slice(9)))
      if (validProject(project)) return project
    } catch { /* Incomplete link. */ }
  }
}

let restored = restoreSession(savedSession())
if (shared && !restored) {
  try {
    restored = restoreSession(await decodeShare(hash.slice(7)))
  } catch { /* Invalid or truncated link. */ }
}
const invalidLink = shared && !restored
if (invalidLink) {
  // A broken link must never turn into a saved copy of the default example.
  shared = false
  history.replaceState(null, '', location.pathname + location.search)
  restored = restoreSession(savedSession())
}

const linked = !shared && linkedProject()
if (linked) {
  const match = tabs.find(t => t.link === location.hash) || tabs.find(({ project }) =>
    project.entry === linked.entry && project.code === linked.code && project.input === linked.input &&
    JSON.stringify(project.values) === JSON.stringify(linked.values))
  if (match) {
    if (linked.view && match.link !== location.hash) {
      match.view = linked.view
      match.project.response = linked.response
    }
    activate(match)
  } else add(linked)
  current.link = location.hash
} else if (restored) activate(restored)
else {
  add({
    entry: 'lowpass', input: 'sky-guide', values: { a: 0.1 }, ranges: { a: [0.001, 1, 0.001] },
    code: 'y = lowpass(x, a) {\n    y = a * x + (1 - a) * delay1(y)\n    @y = 0\n}'
  })
}
if (invalidLink) demo.error('Could not open this shared project. Check that the link is complete.')
