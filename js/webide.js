import { examples, fillExamples } from './catalog.js'
import { graphs } from './compiler.js'
import { icon } from './icons.js'
import { titles } from './plot.js'

const $ = selector => document.querySelector(selector)
const demo = $('ciaramella-example')
const settings = $('#settings')
const fields = settings.elements
const tabs = []
let current
let urls = []

function clearExport() {
  urls.forEach(url => URL.revokeObjectURL(url))
  urls = []
  $('#exports').replaceChildren()
  $('#export-error').textContent = ''
}

function download(name, text) {
  const link = document.createElement('a')
  link.download = name.split('/').pop()
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  link.textContent = 'Download'
  urls.push(link.href)
  return link
}

function exportFiles() {
  demo.pauseParameters()
  clearExport()
  try {
    const files = graphs(demo.project).compile($('#target').value)
    files.forEach(({ name, str }, index) => {
      const file = document.createElement('details')
      file.open = index === 0
      const summary = document.createElement('summary')
      summary.append(name, download(name, str))
      const code = document.createElement('pre')
      code.textContent = str
      file.append(summary, code)
      $('#exports').append(file)
    })
  } catch (e) {
    $('#export-error').textContent = e.message
  }
}

function showSettings() {
  const { entry, filename, values } = demo.project
  fields.filename.value = filename
  fields.entry.value = entry
  fields.controls.value = Object.keys(values).join(', ')
  fields.values.value = Object.entries(values).map(([k, v]) => k + '=' + v).join(', ')
}

function activate(tab) {
  current = tab
  for (const t of tabs) t.button.classList.toggle('active', t === tab)
  const files = Object.fromEntries(tabs.map(t => [t.project.filename, t.project.code]))
  demo.load({ ...tab.project, files })
  demo.original = { ...tab.original, files }
  showSettings()
  clearExport()
  $('.notice').textContent = ''
  tab.button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function saveProject() {
  const { files, ...project } = demo.project
  current.project = { ...project, values: { ...project.values } }
  current.button.firstChild.textContent = project.filename.split('/').pop()
  clearExport()
}

function add(project) {
  let filename = project.filename || (project.entry || 'untitled') + '.crm'
  const base = filename.replace(/\.crm$/, '')
  for (let n = 2; tabs.some(t => t.project.filename === filename); ++n)
    filename = base + '-' + n + '.crm'
  const button = document.createElement('div')
  button.className = 'tab'
  const tab = { project: { ...project, filename }, button }
  tab.original = tab.project
  const label = document.createElement('button')
  label.textContent = filename.split('/').pop()
  label.onclick = () => { if (current !== tab) activate(tab) }
  const close = document.createElement('button')
  close.setAttribute('aria-label', 'Close ' + filename)
  close.innerHTML = icon('close', 14)
  close.onclick = () => {
    const index = tabs.indexOf(tab)
    button.remove()
    tabs.splice(index, 1)
    if (!tabs.length) newFile()
    else activate(current === tab ? tabs[Math.min(index, tabs.length - 1)] : current)
  }
  button.append(label, close)
  $('#tabs').append(button)
  tabs.push(tab)
  activate(tab)
}

function newFile() {
  add({ entry: 'main', filename: 'untitled.crm', code: 'y = main(x) {\n    y = x\n}', values: {} })
  fields.filename.select()
}

function apply() {
  const filename = fields.filename.value.trim()
  const entry = fields.entry.value.trim()
  const names = fields.controls.value.split(',').map(s => s.trim()).filter(Boolean)
  const values = Object.fromEntries(names.map(name => [name, 0]))
  if (!filename || tabs.some(t => t !== current && t.project.filename === filename))
    throw new Error('Choose a unique filename.')
  if (!entry || new Set(names).size !== names.length)
    throw new Error('Set an entry block and list each control once.')
  for (const pair of fields.values.value.split(',').filter(s => s.trim())) {
    const [key, value, extra] = pair.split('=').map(s => s.trim())
    if (!Object.hasOwn(values, key)) throw new Error('Add ' + key + ' to Controls first.')
    if (extra !== undefined || !value || !Number.isFinite(+value)) throw new Error('Expected a number for ' + key + '.')
    values[key] = +value
  }
  demo.project = { ...demo.project, filename, entry, values }
  current.original = { ...current.original, filename }
  saveProject()
  activate(current)
}

demo.addEventListener('projectchange', event => {
  saveProject()
  if (event.detail === 'reset') showSettings()
  if (event.detail === 'value')
    fields.values.value = Object.entries(demo.project.values).map(([k, v]) => k + '=' + v).join(', ')
})
settings.addEventListener('focusin', () => demo.pauseParameters())
settings.onsubmit = e => {
  e.preventDefault()
  try { apply() } catch (error) { $('.notice').textContent = error.message }
}

fillExamples($('#examples'))
$('#examples').onchange = e => {
  if (e.target.value) add(examples[e.target.value])
  e.target.value = ''
}
$('#add').onclick = newFile
$('#save').onclick = () => download(demo.project.filename, demo.project.code).click()
demo.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key !== 's' || e.isComposing) return
  e.preventDefault()
  if (!e.repeat) $('#save').click()
})
$('#import').onclick = () => $('#file').click()
$('#file').onchange = async e => {
  for (const file of e.target.files) {
    const code = await file.text()
    const block = code.match(/=\s*(\w+)\s*\([^)]*\)\s*\{/)
    add({ code, entry: block?.[1] || 'main', filename: file.name, values: {} })
  }
  e.target.value = ''
}
$('#target').onchange = clearExport
$('#export').onclick = exportFiles

function initialProject() {
  const id = new URLSearchParams(location.hash.slice(1)).get('example')
  if (Object.hasOwn(examples, id)) return examples[id]
  if (location.hash.startsWith('#project=')) {
    try {
      const project = JSON.parse(decodeURIComponent(location.hash.slice(9)))
      if (typeof project.code === 'string' && typeof project.entry === 'string' &&
          (!project.filename || typeof project.filename === 'string') &&
          project.values && Object.values(project.values).every(Number.isFinite) &&
          project.ranges && Object.values(project.ranges).every(Array.isArray) &&
          Object.hasOwn(titles, project.plot)) return project
    } catch { /* Incomplete link. */ }
  }
  return {
    entry: 'lowpass', values: { a: 0.1 }, ranges: { a: [0.001, 1, 0.001] },
    code: 'y = lowpass(x, a) {\n    y = a * x + (1 - a) * delay1(y)\n    @y = 0\n}'
  }
}

add(initialProject())
